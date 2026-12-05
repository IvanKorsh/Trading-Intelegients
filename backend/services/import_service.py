import json
import logging
import os
import re
import shutil
import uuid
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

from sqlalchemy.orm import Session
from sqlalchemy import func

from urllib.parse import quote

from backend.config import settings
from backend.models.account import Account
from backend.models.catalogs import Instrument, Strategy, SetupFactor
from backend.models.trade import (
    TradingIdea,
    Execution,
    DescriptionBlock,
    Attachment,
    BlockAttachment,
    DelayedReview,
)
from backend.models.import_batch import ImportBatch, ImportRecord
from backend.schemas.import_batch import (
    MappingSuggestionResponse,
    AttachmentPreviewItem,
    DryRunRecordPreview,
    DryRunSummary,
    DryRunResponse,
    CommitImportResponse,
    RollbackResponse,
)
from backend.services.import_parser import (
    load_staging_meta,
    cleanup_staging,
    get_staging_dir,
    ImportParsingError,
)
from backend.services.backup_service import create_sqlite_backup
from backend.services.media_service import save_attachment_file, get_attachment_path
from backend.ai.adapter import ai_adapter

logger = logging.getLogger("historical_import")
logger.setLevel(logging.INFO)

TARGET_FIELDS_METADATA = {
    # 1. Основні дані угоди
    "symbol": "Торговий інструмент (актив/тікер: EURUSD, XAU, NAS100)",
    "account_name": "Торговий рахунок (акаунт/брокер: FundingPips 6, KeyFunding)",
    "entry_date": "Дата угоди / входу (РРРР-ММ-ДД)",
    "entry_time": "Час відкриття позиції (ГГ:ХХ:СС)",
    "exit_date": "Дата виходу / закриття (РРРР-ММ-ДД)",
    "exit_time": "Час закриття позиції (ГГ:ХХ:СС)",
    "direction": "Напрямок позиції: Long (Buy) або Short (Sell)",

    # 2. Фінансові показники та рівні цін
    "entry_price": "Ціна входу (числове значення)",
    "exit_price": "Ціна виходу (числове значення)",
    "stop_loss": "Рівень захисного стоп-лосу (SL)",
    "take_profit": "Рівень цільового тейк-профіту (TP)",
    "planned_rr": "Запланований RR (планове співвідношення ризику до прибутку)",
    "realized_r": "Фактичний результат у R (+2.5, -1.0, 0.0)",
    "pnl": "Прибуток / збиток у валюті депозиту ($)",
    "risk_pct": "Ризик на угоду (% від балансу, наприклад 0.5%, 1.0%)",
    "quantity": "Розмір позиції (лоmatrix/контракти/акції)",
    "result": "Результат угоди: Win, Lose, BE, Missed",

    # 3. Стратегія та аналіз
    "strategy_name": "Стратегія / сетап (назва торговельної моделі)",
    "setup_factors": "Фактори сетапу / теги (FVG, Liquidity, Structure тощо)",
    "shared_analysis_notes": "Аналіз ринку та сетапу (контекст, таймфрейми, передумови входу)",

    # 4. Менеджмент та закриття
    "exit_notes": "Коментар щодо закриття (причини виходу, дотримання дисципліни)",
    "management_notes": "Коментар щодо менеджменту (супровід, перенесення SL, часткові фіксації)",
    "notes": "Загальні нотатки та рефлексія до угоди",

    "screenshot": "Резервне поле для скриншота. При імпорті ZIP із маніфестом вкладення обробляються автоматично через Attachment Mapper (не потребує зіставлення).",
    "management_notes": "Коментар щодо менеджменту (супровід, перенесення SL, часткові фіксації). Залиште незаповненим, якщо в журналі немає окремої колонки.",
    "notes": "Загальні нотатки та рефлексія до угоди (review_notes з Notion зберігаються в описі угоди і не підміняють коментар виходу).",
}

HEURISTIC_PATTERNS = {
    "symbol": [r"^(symbol|ticker|asset|pair|instrument|contract|market)$", r"symbol|ticker|instrument|asset|pair"],
    "direction": [r"^(type|side|direction|dir|action|order_type)$", r"side|direction"],
    "entry_date": [r"^(open_time|entry_date|open_date|trade_date|date|entry_time|time_open|timestamp)$", r"trade.*date|open.*date|entry.*date|date"],
    "entry_time": [r"^(open_time_only|entry_time_only|entry_time|time)$", r"open.*time|entry.*time"],
    "exit_date": [r"^(close_time|exit_date|close_date|time_close)$", r"close.*date|exit.*date"],
    "exit_time": [r"^(close_time_only|exit_time_only|exit_time)$", r"close.*time|exit.*time"],
    "entry_price": [r"^(open_price|entry_price|entry|open|buy_price|price|entry_px|open_px)$", r"open.*(price|px)|entry.*(price|px)|price|px"],
    "exit_price": [r"^(close_price|exit_price|exit|close|sell_price|exit_px|close_px)$", r"close.*(price|px)|exit.*(price|px)"],
    "stop_loss": [r"^(sl|stop_loss|stop_loss_price|stop|s/l|stoploss)$", r"stop.*loss|sl"],
    "take_profit": [r"^(tp|take_profit|take_profit_price|target|t/p|takeprofit)$", r"take.*profit|tp|target"],
    "planned_rr": [r"^(planned_rr|target_rr|plan_rr|source_rr_pnl_candidate)$", r"planned.*rr|target.*rr"],
    "quantity": [r"^(volume|lots|qty|quantity|size|position_size|contracts|shares)$", r"volume|lots|qty|position_size|size"],
    "pnl": [r"^(pnl|profit|pnl_usd|net_profit|net_pnl|pl|profit_loss|gain)$", r"pnl.*usd|net_pnl|profit|pnl"],
    "realized_r": [r"^(realized_r|r|r_multiple|rr|realized_rr|r:r|source_realized_r_fix)$", r"realized.*r|r_multiple"],
    "risk_pct": [r"^(risk_percent|risk_pct|risk|actual_risk_pct)$", r"risk.*percent|risk.*pct"],
    "result": [r"^(result|outcome|status|win_loss)$", r"result|outcome|win_loss"],
    "strategy_name": [r"^(strategy|strategy_name|setup|system|playbook)$", r"strategy|setup|system|playbook"],
    "setup_factors": [r"^(tags|factors|execution_factors|confluences|rules|reasons)$", r"execution.*factors|factors|confluences"],
    "account_name": [r"^(account|account_name|acc|broker|account_id)$", r"account.*name|broker"],
    "shared_analysis_notes": [r"^(shared_analysis_notes|analysis_notes|analysis|market_context)$", r"shared.*analysis|analysis.*note"],
    "exit_notes": [r"^(exit_notes|exit_comment|closing_notes|exit_reason_notes)$", r"exit.*note|closing.*note"],
    "management_notes": [r"^(management_notes|management_comment|mgmt_notes|trade_management_notes)$", r"management.*note|mgmt.*note"],
    "notes": [r"^(notes|general_notes|comments|memo|reflection|review_notes)$", r"^(?!.*(exit|shared|analysis|management|mgmt|quality)).*(note|comment|memo|reflection).*$"],
    "screenshot": [r"^(screenshot|chart_file|chart_image|snapshot_file|image_file|screenshot_url|chart_url|screen_file)$", r"^(?!.*(count|qty|num|size|total|warning|factor|path|discipline|status)).*(screenshot|snapshot|chart_image).*"],
}


def suggest_schema_mapping(
    columns: List[str],
    sample_rows: List[Dict[str, Any]],
    use_ai: bool = True,
) -> MappingSuggestionResponse:
    mapping: Dict[str, str] = {}
    confidence: Dict[str, float] = {}
    field_descriptions = dict(TARGET_FIELDS_METADATA)

    # 1. Deterministic heuristic matching
    matched_cols = set()
    for target, patterns in HEURISTIC_PATTERNS.items():
        best_col = None
        best_conf = 0.0

        for col in columns:
            if col in matched_cols:
                continue
            norm_col = col.strip().lower().replace(" ", "_").replace("-", "_")

            # Numerical and count safeguard: screenshot must NEVER match numerical counts
            if target == "screenshot":
                if any(bad in norm_col for bad in ["count", "qty", "num", "size", "total", "factor", "discipline", "status"]):
                    continue
                if sample_rows:
                    is_numeric_or_empty = False
                    for srow in sample_rows:
                        val = str(srow.get(col, "")).strip()
                        if val and val.replace(".", "", 1).isdigit():
                            is_numeric_or_empty = True
                            break
                    if is_numeric_or_empty:
                        continue

            # Exact pattern check
            if re.match(patterns[0], norm_col):
                best_col = col
                best_conf = 0.95
                break
            # Substring regex check
            elif len(patterns) > 1 and re.search(patterns[1], norm_col):
                if best_conf < 0.75:
                    best_col = col
                    best_conf = 0.75

        if best_col:
            mapping[target] = best_col
            confidence[target] = best_conf
            matched_cols.add(best_col)

    unmapped = [c for c in columns if c not in matched_cols]

    # 2. AI refinement if requested and configured
    ai_reasoning = None
    if use_ai and ai_adapter.is_configured() and unmapped:
        try:
            prompt = (
                f"You are an expert financial trade data mapping assistant.\n"
                f"We need to map columns from a trading log to standard target fields.\n"
                f"Standard target fields: {list(TARGET_FIELDS_METADATA.keys())}\n\n"
                f"Already mapped by heuristics: {mapping}\n"
                f"Remaining unmapped columns from file: {unmapped}\n"
                f"Sample trade rows (up to 3): {json.dumps(sample_rows[:3], default=str)}\n\n"
                f"Respond with a JSON object containing:\n"
                f"- 'mapping': dictionary of additional target_field -> source_column\n"
                f"- 'confidence': dictionary of target_field -> float score (0.0 to 1.0)\n"
                f"- 'reasoning': short explanation\n"
            )

            res = ai_adapter.execute_chat_completion(
                messages=[{"role": "user", "content": prompt}],
                json_mode=True,
                temperature=0.1,
                mock_response_generator=lambda: json.dumps({
                    "mapping": {},
                    "confidence": {},
                    "reasoning": "Deterministic heuristics resolved core trade columns."
                }),
            )
            content = res.get("content", "{}")
            ai_data = json.loads(content) if isinstance(content, str) else content
            ai_map = ai_data.get("mapping", {})
            ai_conf = ai_data.get("confidence", {})
            ai_reasoning = ai_data.get("reasoning", "")

            for k, v in ai_map.items():
                if k in TARGET_FIELDS_METADATA and v in unmapped and k not in mapping:
                    mapping[k] = v
                    confidence[k] = float(ai_conf.get(k, 0.7))
                    unmapped.remove(v)

        except Exception as e:
            logger.warning(f"AI schema mapping call failed: {e}. Relying on deterministic rules.")
            ai_reasoning = f"Deterministic rules applied ({len(mapping)} fields matched)."

    return MappingSuggestionResponse(
        mapping=mapping,
        confidence=confidence,
        field_descriptions=field_descriptions,
        unmapped_columns=unmapped,
        ai_reasoning=ai_reasoning or f"Mapped {len(mapping)} fields via schema heuristics.",
    )


def _parse_float(val: Any) -> Optional[float]:
    if val is None or val == "":
        return None
    if isinstance(val, (int, float)):
        return float(val)
    s = str(val).strip().replace("$", "").replace("€", "").replace("£", "").replace("%", "").replace(",", "")
    # Remove R suffix like 2.5R
    if s.endswith("R") or s.endswith("r"):
        s = s[:-1]
    try:
        return float(s)
    except ValueError:
        return None


def _parse_datetime_or_date(val: Any) -> Tuple[Optional[date], Optional[str]]:
    """Returns (date_obj, time_str)"""
    if not val:
        return None, None
    s = str(val).strip()

    # Formats to attempt
    formats = [
        "%Y-%m-%d %H:%M:%S",
        "%Y-%m-%dT%H:%M:%S",
        "%Y-%m-%d %H:%M",
        "%Y-%m-%dT%H:%M",
        "%Y/%m/%d %H:%M:%S",
        "%Y/%m/%d %H:%M",
        "%d.%m.%Y %H:%M:%S",
        "%d.%m.%Y %H:%M",
        "%d/%m/%Y %H:%M:%S",
        "%d/%m/%Y %H:%M",
        "%m/%d/%Y %H:%M:%S",
        "%m/%d/%Y %H:%M",
        "%Y-%m-%d",
        "%Y/%m/%d",
        "%d.%m.%Y",
        "%d/%m/%Y",
        "%m/%d/%Y",
    ]
    for fmt in formats:
        try:
            dt = datetime.strptime(s, fmt)
            time_part = dt.strftime("%H:%M:%S") if "H" in fmt or "M" in fmt else "12:00:00"
            return dt.date(), time_part
        except ValueError:
            continue

    # Fallback regex date extraction YYYY-MM-DD
    match = re.search(r"(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})", s)
    if match:
        try:
            y, m, d = int(match.group(1)), int(match.group(2)), int(match.group(3))
            return date(y, m, d), "12:00:00"
        except Exception:
            pass

    return None, None


def _normalize_direction(val: Any) -> str:
    s = str(val or "").strip().upper()
    if s in ["BUY", "LONG", "1", "CALL"]:
        return "Long"
    elif s in ["SELL", "SHORT", "-1", "PUT"]:
        return "Short"
    return "Long"  # Default fallback


def _normalize_result(val: Any, realized_r: Optional[float], pnl: Optional[float]) -> str:
    if val:
        s = str(val).strip().upper()
        if s in ["WIN", "WON", "PROFIT", "W"]:
            return "Win"
        elif s in ["LOSE", "LOSS", "LOST", "L"]:
            return "Lose"
        elif s in ["BE", "BREAKEVEN", "BREAK_EVEN", "SCRATCH"]:
            return "BE"
        elif s in ["MISSED", "MISS"]:
            return "Missed"
        elif s in ["OPEN", "RUNNING", "PENDING"]:
            return "Open"

    # Infer from realized_r or pnl if not explicitly provided
    if realized_r is not None:
        if realized_r > 0.05:
            return "Win"
        elif realized_r < -0.05:
            return "Lose"
        else:
            return "BE"
    if pnl is not None:
        if pnl > 0.01:
            return "Win"
        elif pnl < -0.01:
            return "Lose"
        else:
            return "BE"

    return "Win"


def _match_attachments_for_record(
    row: Dict[str, Any],
    manifest_by_source_row: Dict[str, List[Dict[str, Any]]],
    manifest_by_pdf_id: Dict[str, List[Dict[str, Any]]],
    extracted_images_index: Dict[str, Dict[str, Any]],
    file_token: str,
    col_scr: Optional[str] = None,
    available_images: Optional[Dict[str, Any]] = None,
) -> List[AttachmentPreviewItem]:
    """
    Robust Attachment Mapper:
    Matches screenshots to trade record via:
    1. source_record_id <-> source_row_id
    2. notion_page_id <-> notion_pdf_id
    3. Fallback: image_paths or single screenshot column
    """
    source_rec_id = str(row.get("source_record_id") or row.get("source_row_id") or "").strip()
    notion_p_id = str(row.get("notion_page_id") or row.get("notion_pdf_id") or "").strip()
    cand_ids = [c.strip() for c in str(row.get("candidate_notion_page_ids") or "").split("|") if c.strip()]
    matched: List[AttachmentPreviewItem] = []
    seen_paths = set()

    staging_dir = get_staging_dir(file_token)
    images_dir = staging_dir / "images"

    # 1. Manifest Matching
    if manifest_by_source_row or manifest_by_pdf_id:
        manifest_matches: List[Dict[str, Any]] = []
        if source_rec_id and source_rec_id in manifest_by_source_row:
            manifest_matches.extend(manifest_by_source_row[source_rec_id])
        if notion_p_id and notion_p_id in manifest_by_pdf_id:
            manifest_matches.extend(manifest_by_pdf_id[notion_p_id])
        for c_id in cand_ids:
            if c_id in manifest_by_pdf_id:
                for c_item in manifest_by_pdf_id[c_id]:
                    # Clone and mark as needs_manual_review since candidate is ambiguous
                    c_clone = dict(c_item)
                    c_clone["link_status"] = "needs_manual_pdf_mapping"
                    manifest_matches.append(c_clone)

        for m in manifest_matches:
            rel_p = m.get("relative_path", "")
            if not rel_p or rel_p.lower() in seen_paths:
                continue
            seen_paths.add(rel_p.lower())

            img_info = extracted_images_index.get(rel_p.lower())
            f_size = img_info["size_bytes"] if img_info else m.get("size_bytes", 0)
            f_sha = img_info["sha256"] if img_info else m.get("sha256_original", "")
            f_name = img_info["filename"] if img_info else Path(rel_p).name

            # Check if file actually exists in staging
            norm_parts = rel_p.replace("\\", "/").strip("/").split("/")
            img_path = images_dir / Path(*norm_parts)
            if not img_path.exists():
                img_path = images_dir / f_name
            if not img_path.exists() and available_images:
                img_path = available_images.get(f_name.lower())

            file_exists = img_path and Path(img_path).exists()
            l_stat = m.get("link_status", "matched_by_metadata")

            if not file_exists:
                status_lbl = "unmatched"
                err_msg = "File not found in archive"
            elif l_stat == "needs_manual_pdf_mapping":
                status_lbl = "needs_manual_review"
                err_msg = "Multiple ambiguous trades match this screenshot"
            else:
                status_lbl = "matched"
                err_msg = None

            cat_raw = str(m.get("category") or m.get("attachment_type") or "").strip().lower()
            if cat_raw in ["execution_exit", "shared_analysis", "unclassified"]:
                cat_val = cat_raw
            elif any(kw in cat_raw for kw in ["exit", "execution", "close"]):
                cat_val = "execution_exit"
            elif any(kw in cat_raw for kw in ["analysis", "idea", "setup", "entry"]):
                cat_val = "shared_analysis"
            else:
                fn_lower = f_name.lower()
                if any(kw in fn_lower for kw in ["exit", "close", "result"]):
                    cat_val = "execution_exit"
                elif any(kw in fn_lower for kw in ["analysis", "idea", "setup", "entry", "chart"]):
                    cat_val = "shared_analysis"
                else:
                    cat_val = "unclassified"

            matched.append(
                AttachmentPreviewItem(
                    relative_path=rel_p,
                    original_filename=f_name,
                    category=cat_val,
                    link_status=status_lbl,
                    file_size=f_size,
                    preview_url=f"/api/v1/import/staging/{file_token}/image?path={quote(rel_p)}",
                    sha256=f_sha,
                    error_message=err_msg,
                )
            )

    # 2. Legacy fallback if no manifest matches found: image_paths or screenshot
    if not matched:
        candidate_paths: List[str] = []
        if "image_paths" in row and row["image_paths"]:
            candidate_paths = [p.strip() for p in str(row["image_paths"]).split("|") if p.strip()]
        elif col_scr and row.get(col_scr):
            candidate_paths = [str(row[col_scr]).strip()]

        for c_path in candidate_paths:
            clean_c = c_path.replace("\\", "/").strip("/")
            if clean_c.lower() in seen_paths:
                continue
            seen_paths.add(clean_c.lower())

            img_info = extracted_images_index.get(clean_c.lower()) or extracted_images_index.get(os.path.basename(clean_c).lower())
            if img_info:
                matched.append(
                    AttachmentPreviewItem(
                        relative_path=img_info["relative_path"],
                        original_filename=img_info["filename"],
                        category="shared_analysis",
                        link_status="matched",
                        file_size=img_info["size_bytes"],
                        preview_url=f"/api/v1/import/staging/{file_token}/image?path={quote(img_info['relative_path'])}",
                        sha256=img_info["sha256"],
                    )
                )
            elif available_images and os.path.basename(clean_c).lower() in available_images:
                f_name = os.path.basename(clean_c)
                matched.append(
                    AttachmentPreviewItem(
                        relative_path=clean_c,
                        original_filename=f_name,
                        category="shared_analysis",
                        link_status="matched",
                        file_size=0,
                        preview_url=f"/api/v1/import/staging/{file_token}/image?path={quote(clean_c)}",
                    )
                )

    return matched


def normalize_account_name(name: str) -> str:
    """Normalizes account name for flexible matching (lowercase, alphanumeric only)."""
    return re.sub(r'[^a-z0-9]', '', (name or "").lower())


def find_best_account_candidate(db: Session, raw_name: str) -> Optional[Account]:
    """
    Finds existing active account by:
    1. Exact case-insensitive match
    2. Normalized alphanumeric match (e.g. 'Key Funding' <-> 'KeyFunding')
    3. Token overlap with exact number matching (e.g. 'FundingPips 6' <-> 'FundingPips Acc-6')
    """
    if not raw_name:
        return None
    raw_clean = raw_name.strip()
    raw_norm = normalize_account_name(raw_clean)
    all_accounts = db.query(Account).filter(Account.is_active == True).all()

    # 1. Exact match
    for acc in all_accounts:
        if acc.name.strip().lower() == raw_clean.lower():
            return acc

    # 2. Normalized alphanumeric match
    for acc in all_accounts:
        if normalize_account_name(acc.name) == raw_norm:
            return acc

    # 3. Token containment with exact number match
    raw_tokens = set(re.findall(r'[a-z]+|[0-9]+', raw_clean.lower()))
    raw_numbers = set(re.findall(r'[0-9]+', raw_clean.lower()))
    best_candidate = None
    best_overlap = 0

    for acc in all_accounts:
        acc_tokens = set(re.findall(r'[a-z]+|[0-9]+', acc.name.lower()))
        acc_numbers = set(re.findall(r'[0-9]+', acc.name.lower()))
        # If numbers exist in both, they MUST match (e.g. 6 cannot match 7)
        if raw_numbers and acc_numbers and raw_numbers != acc_numbers:
            continue
        common = raw_tokens.intersection(acc_tokens)
        if len(common) > best_overlap and len(common) >= 1:
            best_overlap = len(common)
            best_candidate = acc

    return best_candidate


def _evaluate_trade_duplicate(
    row: Dict[str, Any],
    idx: int,
    symbol: str,
    direction: str,
    entry_d: Optional[date],
    entry_t: Optional[str],
    pnl: Optional[float],
    realized_r: Optional[float],
    account_name: str,
    source_rec_id: str,
    existing_db_records: List[Dict[str, Any]],
    existing_source_ids: Set[str],
    seen_source_ids: Set[str],
    seen_batch_instances: Dict[Tuple[str, str, str, str], List[Dict[str, Any]]],
) -> Tuple[bool, bool, Optional[str]]:
    """
    Evaluates whether a trade is a true duplicate, a warning (needs review), or valid.
    Returns (is_duplicate, is_needs_review, message).
    """
    if not entry_d:
        return False, False, None

    # 1. Protection against re-importing the same source record from DB
    if source_rec_id and source_rec_id in existing_source_ids:
        return True, False, f"Дублікат: запис із ID джерела '{source_rec_id}' вже імпортовано раніше."

    # 2. Protection against duplicate source record within same import batch
    if source_rec_id:
        if source_rec_id in seen_source_ids:
            return True, False, f"Дублікат у файлі: повторюється ID джерела '{source_rec_id}'."
        seen_source_ids.add(source_rec_id)

    # 3. Check against existing DB executions
    norm_acc = (account_name or "").strip().lower()
    norm_sym = symbol.strip().upper()
    norm_dir = direction.strip()
    d_str = str(entry_d)

    for ex in existing_db_records:
        ex_acc = (ex.get("account_name") or "").strip().lower()
        # Different accounts -> NEVER a duplicate!
        if norm_acc and ex_acc and norm_acc != ex_acc:
            continue
        if norm_sym == (ex.get("instrument") or "").strip().upper() and norm_dir == ex.get("direction") and d_str == str(ex.get("entry_date")):
            ex_t = ex.get("entry_time")
            # If both have explicit non-default times
            if entry_t and ex_t and entry_t != "12:00:00" and ex_t != "12:00:00":
                if entry_t == ex_t and (pnl is not None and ex.get("pnl_amount") is not None and abs(pnl - ex["pnl_amount"]) < 0.01):
                    return True, False, f"Дублікат в БД: ідентичне виконання о {entry_t} на рахунку {account_name} ({symbol} {direction})."
            else:
                # Times unknown or default -> check financial outcome
                ex_pnl = ex.get("pnl_amount")
                ex_r = ex.get("realized_r")
                same_pnl = (pnl is not None and ex_pnl is not None and abs(pnl - ex_pnl) < 0.01)
                same_r = (realized_r is not None and ex_r is not None and abs(realized_r - ex_r) < 0.01)
                if same_pnl and same_r:
                    return True, False, f"Дублікат в БД: однаковий результат ({realized_r}R, ${pnl}) на рахунку {account_name} ({symbol} {direction} {entry_d})."

    # 4. Check within current batch
    batch_key = (norm_acc, norm_sym, norm_dir, d_str)
    if batch_key in seen_batch_instances:
        for prev in seen_batch_instances[batch_key]:
            prev_t = prev.get("entry_t")
            prev_pnl = prev.get("pnl")
            prev_r = prev.get("realized_r")
            prev_sid = prev.get("source_rec_id")

            # Different explicit times -> distinct executions
            if entry_t and prev_t and entry_t != "12:00:00" and prev_t != "12:00:00" and entry_t != prev_t:
                continue

            # Different PnL or R -> distinct executions (e.g. -$100 vs -$50, or +2R vs BE)
            diff_pnl = (pnl is not None and prev_pnl is not None and abs(pnl - prev_pnl) >= 0.01)
            diff_r = (realized_r is not None and prev_r is not None and abs(realized_r - prev_r) >= 0.01)
            if diff_pnl or diff_r:
                continue

            # Identical outcome on same account, same day
            if source_rec_id and prev_sid and source_rec_id != prev_sid:
                # Separate source records from Notion -> flag as Needs Review (warning), NOT duplicate!
                return False, True, f"Увага (Needs Review): на рахунку {account_name} знайдено ще один запис ({prev_sid}) з таким самим результатом ({realized_r}R, ${pnl}) у цей день. Перевірено як окреме виконання."
            else:
                return True, False, f"Дублікат у файлі: повтор виконання на рахунку {account_name} ({symbol} {direction} {entry_d})."

    seen_batch_instances.setdefault(batch_key, []).append({
        "idx": idx,
        "source_rec_id": source_rec_id,
        "entry_t": entry_t,
        "pnl": pnl,
        "realized_r": realized_r,
    })

    return False, False, None


def run_dry_run_validation(
    db: Session,
    file_token: str,
    mapping: Dict[str, str],
    default_account_id: Optional[int] = None,
    default_strategy_id: Optional[int] = None,
    default_instrument_id: Optional[int] = None,
    conflict_resolution: str = "skip",
    account_mapping: Optional[Dict[str, Optional[int]]] = None,
) -> DryRunResponse:
    meta = load_staging_meta(file_token)
    records_raw = meta.get("records", [])
    extracted_images_count = meta.get("extracted_images_count", 0)
    manifest_items = meta.get("manifest_items") or []
    extracted_images_index = meta.get("extracted_images_index") or {}

    staging_dir = get_staging_dir(file_token)
    images_dir = staging_dir / "images"
    available_images = {f.name.lower(): f.name for f in images_dir.glob("*")} if images_dir.exists() else {}

    # Pre-index manifest records
    manifest_by_source_row: Dict[str, List[Dict[str, Any]]] = {}
    manifest_by_pdf_id: Dict[str, List[Dict[str, Any]]] = {}
    for m in manifest_items:
        s_id = str(m.get("source_row_id") or "").strip()
        if s_id:
            manifest_by_source_row.setdefault(s_id, []).append(m)
        pdf_id = str(m.get("notion_pdf_id") or "").strip()
        if pdf_id:
            manifest_by_pdf_id.setdefault(pdf_id, []).append(m)

    # Pre-fetch existing executions and import records for duplicate checking
    from backend.models.import_batch import ImportRecord

    existing_execs = db.query(
        Execution.entry_date,
        Execution.entry_time,
        Execution.direction,
        Execution.realized_r,
        Execution.pnl_amount,
        TradingIdea.instrument,
        Account.name.label("account_name"),
    ).join(TradingIdea, Execution.idea_id == TradingIdea.id)\
     .join(Account, Execution.account_id == Account.id).all()

    existing_db_records = [
        {
            "entry_date": e.entry_date,
            "entry_time": e.entry_time,
            "direction": e.direction,
            "realized_r": e.realized_r,
            "pnl_amount": e.pnl_amount,
            "instrument": e.instrument,
            "account_name": e.account_name,
        }
        for e in existing_execs
    ]

    existing_source_ids = set()
    active_recs = (
        db.query(ImportRecord.source_id)
        .join(ImportBatch, ImportRecord.batch_id == ImportBatch.id)
        .filter(
            ImportRecord.source_id.isnot(None),
            ImportRecord.status == "imported",
            ImportBatch.status == "completed",
            ImportRecord.created_execution_id.isnot(None),
        )
        .all()
    )
    for rec in active_recs:
        if rec[0]:
            existing_source_ids.add(str(rec[0]).strip())

    seen_source_ids: Set[str] = set()
    seen_batch_instances: Dict[Tuple[str, str, str, str], List[Dict[str, Any]]] = {}
    account_breakdown: Dict[str, Dict[str, Any]] = {}

    # Fetch default catalog names if IDs provided
    def_account_name = None
    if default_account_id:
        acc = db.query(Account).filter(Account.id == default_account_id).first()
        if acc:
            def_account_name = acc.name

    def_strategy_name = None
    if default_strategy_id:
        strat = db.query(Strategy).filter(Strategy.id == default_strategy_id).first()
        if strat:
            def_strategy_name = strat.name

    def_instrument_symbol = None
    if default_instrument_id:
        inst = db.query(Instrument).filter(Instrument.id == default_instrument_id).first()
        if inst:
            def_instrument_symbol = inst.symbol

    preview_records: List[DryRunRecordPreview] = []
    seen_in_batch = set()

    total_pnl = 0.0
    r_sum = 0.0
    r_count = 0
    win_cnt = 0
    lose_cnt = 0
    be_cnt = 0
    zero_r_anomalies = 0
    valid_count = 0
    warning_count = 0
    error_count = 0
    duplicate_count = 0

    global_warnings = list(meta.get("warnings", []))

    for idx, row in enumerate(records_raw):
        row_status = "valid"
        messages: List[str] = []

        # 1. Symbol
        col_sym = mapping.get("symbol")
        sym_raw = row.get(col_sym) if col_sym else None
        symbol = str(sym_raw).strip().upper() if sym_raw else (def_instrument_symbol or "UNKNOWN")
        if symbol == "UNKNOWN":
            row_status = "error"
            messages.append("Missing instrument symbol (no mapped column or default selected).")

        # 2. Direction
        col_dir = mapping.get("direction")
        dir_raw = row.get(col_dir) if col_dir else None
        direction = _normalize_direction(dir_raw) if dir_raw else "Long"
        if not dir_raw and col_dir:
            messages.append("Direction unreadable; defaulted to Long.")

        # 3. Dates & Times
        col_ed = mapping.get("entry_date")
        ed_raw = row.get(col_ed) if col_ed else None
        entry_d, entry_t = _parse_datetime_or_date(ed_raw)

        if not entry_d:
            row_status = "error"
            messages.append(f"Invalid or missing entry date: '{ed_raw}'.")

        col_xd = mapping.get("exit_date")
        xd_raw = row.get(col_xd) if col_xd else None
        exit_d, exit_t = _parse_datetime_or_date(xd_raw)

        # 4. Numerical values
        entry_price = _parse_float(row.get(mapping.get("entry_price", "")))
        exit_price = _parse_float(row.get(mapping.get("exit_price", "")))
        quantity = _parse_float(row.get(mapping.get("quantity", "")))
        pnl = _parse_float(row.get(mapping.get("pnl", "")))
        realized_r = _parse_float(row.get(mapping.get("realized_r", "")))

        # 5. Result
        col_res = mapping.get("result")
        res_raw = row.get(col_res) if col_res else None
        result = _normalize_result(res_raw, realized_r, pnl)

        # ANOMALY RULE: Zero R vs Categorical Result
        # Never silently change result or R!
        if realized_r is not None and abs(realized_r) < 0.0001:
            if result == "Lose":
                zero_r_anomalies += 1
                messages.append("Anomaly preserved: Realized R is 0.0 with categorical result Lose.")
                if row_status == "valid":
                    row_status = "warning"
            elif result == "Win":
                zero_r_anomalies += 1
                messages.append("Anomaly preserved: Realized R is 0.0 with categorical result Win.")
                if row_status == "valid":
                    row_status = "warning"

        # Check BE with non-zero R
        if result == "BE" and realized_r is not None and abs(realized_r) > 0.1:
            messages.append(f"Result is BE but Realized R is {realized_r:.2f} (preserved).")
            if row_status == "valid":
                row_status = "warning"

        # 6. Catalogs & IDs
        strategy_name = (
            str(row.get(mapping.get("strategy_name", ""))).strip()
            if mapping.get("strategy_name") and row.get(mapping.get("strategy_name"))
            else def_strategy_name
        )
        raw_account_name = (
            str(row.get(mapping.get("account_name", ""))).strip()
            if mapping.get("account_name") and row.get(mapping.get("account_name"))
            else def_account_name or "Default Account"
        )
        target_acc_id = None
        target_acc_name = None
        cand_acc = find_best_account_candidate(db, raw_account_name)

        if account_mapping and raw_account_name in account_mapping:
            m_id = account_mapping[raw_account_name]
            if m_id and m_id > 0:
                m_acc = db.query(Account).filter(Account.id == m_id).first()
                if m_acc:
                    target_acc_id = m_acc.id
                    target_acc_name = m_acc.name

        if not target_acc_name:
            if cand_acc:
                target_acc_id = cand_acc.id
                target_acc_name = cand_acc.name
            else:
                target_acc_name = raw_account_name

        account_name = target_acc_name
        source_rec_id = str(row.get("source_record_id") or row.get("source_row_id") or "").strip()
        notion_p_id = str(row.get("notion_page_id") or row.get("notion_pdf_id") or "").strip()

        # 7. Multi-factor duplicate evaluation
        is_dup, is_review, dup_msg = _evaluate_trade_duplicate(
            row=row,
            idx=idx,
            symbol=symbol,
            direction=direction,
            entry_d=entry_d,
            entry_t=entry_t,
            pnl=pnl,
            realized_r=realized_r,
            account_name=account_name,
            source_rec_id=source_rec_id,
            existing_db_records=existing_db_records,
            existing_source_ids=existing_source_ids,
            seen_source_ids=seen_source_ids,
            seen_batch_instances=seen_batch_instances,
        )

        if is_dup:
            duplicate_count += 1
            if conflict_resolution == "skip":
                row_status = "duplicate"
                messages.append(dup_msg or "Дублікат угоди.")
            else:
                messages.append(f"{dup_msg} (Буде імпортовано як новий запис за вибором користувача).")
        elif is_review:
            if row_status == "valid":
                row_status = "warning"
            messages.append(dup_msg or "Потребує перевірки (Needs Review).")

        # 8. Attachments & Screenshots (Attachment Mapper)
        col_scr = mapping.get("screenshot")

        matched_attachments = _match_attachments_for_record(
            row=row,
            manifest_by_source_row=manifest_by_source_row,
            manifest_by_pdf_id=manifest_by_pdf_id,
            extracted_images_index=extracted_images_index,
            file_token=file_token,
            col_scr=col_scr,
            available_images=available_images,
        )
        matched_img_cnt = len(matched_attachments)

        # Aggregation (only for valid & warning trades)
        if row_status == "valid":
            valid_count += 1
        elif row_status == "warning":
            warning_count += 1
        elif row_status == "error":
            error_count += 1

        if row_status in ("valid", "warning"):
            if pnl is not None:
                total_pnl += pnl
            if realized_r is not None:
                r_sum += realized_r
                r_count += 1
            if result == "Win":
                win_cnt += 1
            elif result in ("Loss", "Lose"):
                lose_cnt += 1
            elif result == "BE":
                be_cnt += 1

            # Accumulate per-account statistics
            acc_stat = account_breakdown.setdefault(raw_account_name, {
                "source_name": raw_account_name,
                "target_account_id": target_acc_id,
                "target_account_name": target_acc_name if target_acc_id else None,
                "matched_candidate_id": cand_acc.id if cand_acc else None,
                "matched_candidate_name": cand_acc.name if cand_acc else None,
                "is_new_account": target_acc_id is None,
                "count": 0,
                "pnl": 0.0,
                "r_sum": 0.0,
                "avg_r": 0.0,
                "win_count": 0,
                "lose_count": 0,
                "be_count": 0,
                "exists_in_db": db.query(Account).filter(func.lower(Account.name) == account_name.lower()).first() is not None,
            })
            acc_stat["count"] += 1
            if pnl is not None:
                acc_stat["pnl"] = round(acc_stat["pnl"] + pnl, 2)
            if realized_r is not None:
                acc_stat["r_sum"] = round(acc_stat["r_sum"] + realized_r, 2)
            if result == "Win":
                acc_stat["win_count"] += 1
            elif result in ("Loss", "Lose"):
                acc_stat["lose_count"] += 1
            elif result == "BE":
                acc_stat["be_count"] += 1

        is_closed_preview = (result in ("Win", "Lose", "BE")) or (realized_r is not None)
        preview_exit_d = exit_d or (entry_d if is_closed_preview else None)

        preview_records.append(
            DryRunRecordPreview(
                row_index=idx + 1,
                status=row_status,
                messages=messages,
                symbol=symbol,
                direction=direction,
                entry_date=str(entry_d) if entry_d else None,
                exit_date=str(preview_exit_d) if preview_exit_d else None,
                entry_price=entry_price,
                exit_price=exit_price,
                quantity=quantity,
                pnl=pnl,
                realized_r=realized_r,
                result=result,
                strategy_name=strategy_name,
                account_name=account_name,
                matched_image_count=matched_img_cnt,
                source_record_id=source_rec_id or None,
                notion_page_id=notion_p_id or None,
                attachments=matched_attachments,
                raw_data=row,
            )
        )

    avg_r = round(r_sum / r_count, 2) if r_count > 0 else None
    can_commit = (error_count == 0 or conflict_resolution == "skip") and (valid_count + warning_count > 0)

    total_att_found = max(int(meta.get("extracted_images_count", 0)), len(manifest_items))
    unique_mapped = set(a.relative_path.lower() for r in preview_records for a in r.attachments if a.link_status == "matched")
    unique_review = set(a.relative_path.lower() for r in preview_records for a in r.attachments if a.link_status == "needs_manual_review")
    unique_unmatched = set(a.relative_path.lower() for r in preview_records for a in r.attachments if a.link_status == "unmatched")

    total_att_mapped = len(unique_mapped)
    att_review_cnt = len(unique_review)
    att_unimportable = max(len(unique_unmatched), max(0, total_att_found - total_att_mapped - att_review_cnt))

    for acc_k, acc_v in account_breakdown.items():
        if acc_v["count"] > 0:
            acc_v["avg_r"] = round(acc_v["r_sum"] / acc_v["count"], 2)

    summary = DryRunSummary(
        total_rows=len(records_raw),
        valid_rows=valid_count,
        warning_rows=warning_count,
        error_rows=error_count,
        duplicate_rows=duplicate_count,
        total_pnl=round(total_pnl, 2),
        avg_r=avg_r,
        win_count=win_cnt,
        lose_count=lose_cnt,
        be_count=be_cnt,
        zero_r_anomalies=zero_r_anomalies,
        can_commit=can_commit,
        total_attachments_found=total_att_found,
        total_attachments_mapped=total_att_mapped,
        attachments_need_review=att_review_cnt,
        attachments_unimportable=att_unimportable,
        account_breakdown=account_breakdown,
    )

    return DryRunResponse(
        summary=summary,
        preview_records=preview_records,
        warnings=global_warnings,
    )


def commit_import_batch(
    db: Session,
    file_token: str,
    mapping: Dict[str, str],
    batch_name: Optional[str] = None,
    default_account_id: Optional[int] = None,
    default_strategy_id: Optional[int] = None,
    default_instrument_id: Optional[int] = None,
    conflict_resolution: str = "skip",
    attachment_decisions: Optional[Dict[str, Any]] = None,
    account_mapping: Optional[Dict[str, Optional[int]]] = None,
) -> CommitImportResponse:
    meta = load_staging_meta(file_token)
    records_raw = meta.get("records", [])
    staging_dir = get_staging_dir(file_token)
    images_dir = staging_dir / "images"
    available_images = {f.name.lower(): f for f in images_dir.glob("*")} if images_dir.exists() else {}
    manifest_items = meta.get("manifest_items") or []
    extracted_images_index = meta.get("extracted_images_index") or {}

    manifest_by_source_row: Dict[str, List[Dict[str, Any]]] = {}
    manifest_by_pdf_id: Dict[str, List[Dict[str, Any]]] = {}
    for m in manifest_items:
        s_id = str(m.get("source_row_id") or "").strip()
        if s_id:
            manifest_by_source_row.setdefault(s_id, []).append(m)
        pdf_id = str(m.get("notion_pdf_id") or "").strip()
        if pdf_id:
            manifest_by_pdf_id.setdefault(pdf_id, []).append(m)

    # 1. Step 1: Automated Pre-Import Backup
    try:
        backup_path, integrity = create_sqlite_backup()
        logger.info(f"Pre-import database backup created at '{backup_path}' (status: {integrity}).")
    except Exception as e:
        logger.error(f"Pre-import backup creation failed: {e}")
        raise RuntimeError(f"Automated pre-import backup failed: {e}. Import aborted for safety.")

    # 2. Setup Batch Record
    batch = ImportBatch(
        filename=meta.get("original_filename", "unknown"),
        file_format=meta.get("detected_format", "csv"),
        file_size=meta.get("file_size", len(records_raw) * 100),
        file_hash=file_token[:64],
        total_rows=len(records_raw),
        imported_ideas_count=0,
        imported_executions_count=0,
        skipped_count=0,
        mapping_config=json.dumps(mapping),
        pre_backup_path=str(backup_path),
        status="in_progress",
    )
    db.add(batch)
    db.flush()

    # Default entities lookup
    default_account = None
    if default_account_id:
        default_account = db.query(Account).filter(Account.id == default_account_id).first()
    if not default_account:
        default_account = db.query(Account).filter(Account.is_active == True).first()
        if not default_account:
            # Create a default Personal account if none exists
            default_account = Account(
                name="Default Account",
                provider="Personal",
                account_type="Personal Live",
                initial_balance=10000.0,
                currency="USD",
                default_risk_pct=1.0,
                is_active=True,
            )
            db.add(default_account)
            db.flush()

    default_strategy = None
    if default_strategy_id:
        default_strategy = db.query(Strategy).filter(Strategy.id == default_strategy_id).first()

    default_instrument = None
    if default_instrument_id:
        default_instrument = db.query(Instrument).filter(Instrument.id == default_instrument_id).first()

    # Existing duplicates lookup for database and import records
    from backend.models.import_batch import ImportRecord

    existing_execs = db.query(
        Execution.entry_date,
        Execution.entry_time,
        Execution.direction,
        Execution.realized_r,
        Execution.pnl_amount,
        TradingIdea.instrument,
        Account.name.label("account_name"),
    ).join(TradingIdea, Execution.idea_id == TradingIdea.id)\
     .join(Account, Execution.account_id == Account.id).all()

    existing_db_records = [
        {
            "entry_date": e.entry_date,
            "entry_time": e.entry_time,
            "direction": e.direction,
            "realized_r": e.realized_r,
            "pnl_amount": e.pnl_amount,
            "instrument": e.instrument,
            "account_name": e.account_name,
        }
        for e in existing_execs
    ]

    existing_source_ids = set()
    active_recs = (
        db.query(ImportRecord.source_id)
        .join(ImportBatch, ImportRecord.batch_id == ImportBatch.id)
        .filter(
            ImportRecord.source_id.isnot(None),
            ImportRecord.status == "imported",
            ImportBatch.status == "completed",
            ImportRecord.created_execution_id.isnot(None),
        )
        .all()
    )
    for rec in active_recs:
        if rec[0]:
            existing_source_ids.add(str(rec[0]).strip())

    commit_seen_source_ids: Set[str] = set()
    commit_seen_batch_instances: Dict[Tuple[str, str, str, str], List[Dict[str, Any]]] = {}

    imported_ideas = 0
    imported_execs = 0
    imported_attachments = 0
    skipped_rows = 0
    error_rows = 0

    try:
        for idx, row in enumerate(records_raw):
            row_idx = idx + 1

            # Extract fields
            col_sym = mapping.get("symbol")
            sym_raw = row.get(col_sym) if col_sym else None
            symbol = str(sym_raw).strip().upper() if sym_raw else (default_instrument.symbol if default_instrument else "UNKNOWN")

            col_ed = mapping.get("entry_date")
            ed_raw = row.get(col_ed) if col_ed else None
            entry_d, entry_t = _parse_datetime_or_date(ed_raw)

            if not entry_d or symbol == "UNKNOWN":
                error_rows += 1
                rec = ImportRecord(
                    batch_id=batch.id,
                    row_index=row_idx,
                    status="error",
                    raw_data=json.dumps(row),
                    warning_messages="Missing required symbol or entry date",
                )
                db.add(rec)
                continue

            direction = _normalize_direction(row.get(mapping.get("direction", "")))

            # Resolve account before duplicate check
            acc = default_account
            col_acc = mapping.get("account_name")
            if col_acc and row.get(col_acc):
                raw_acc_name = str(row.get(col_acc)).strip()
                if raw_acc_name:
                    # 1. Check explicit user mapping
                    if account_mapping and raw_acc_name in account_mapping:
                        m_id = account_mapping[raw_acc_name]
                        if m_id and m_id > 0:
                            acc = db.query(Account).filter(Account.id == m_id).first()
                    # 2. Check candidate
                    if not acc:
                        acc = find_best_account_candidate(db, raw_acc_name)
                    # 3. Fallback to exact match or creation if none exists
                    if not acc:
                        acc = db.query(Account).filter(func.lower(Account.name) == raw_acc_name.lower()).first()
                    if not acc:
                        acc = Account(
                            name=raw_acc_name,
                            provider="Prop" if "funding" in raw_acc_name.lower() or "pips" in raw_acc_name.lower() else "Personal",
                            account_type="Prop Funded" if "funding" in raw_acc_name.lower() or "pips" in raw_acc_name.lower() else "Personal Live",
                            currency="USD",
                            is_active=True,
                        )
                        db.add(acc)
                        db.flush()

            acc_name = acc.name if acc else "Default Account"
            s_rec_id = str(row.get("source_record_id") or row.get("source_row_id") or f"row_{row_idx}").strip()
            pnl_val = _parse_float(row.get(mapping.get("pnl", "")))
            rr_val = _parse_float(row.get(mapping.get("realized_r", "")))

            # Evaluate duplicates using unified multi-factor evaluation
            is_dup, is_review, dup_msg = _evaluate_trade_duplicate(
                row=row,
                idx=idx,
                symbol=symbol,
                direction=direction,
                entry_d=entry_d,
                entry_t=entry_t,
                pnl=pnl_val,
                realized_r=rr_val,
                account_name=acc_name,
                source_rec_id=s_rec_id,
                existing_db_records=existing_db_records,
                existing_source_ids=existing_source_ids,
                seen_source_ids=commit_seen_source_ids,
                seen_batch_instances=commit_seen_batch_instances,
            )

            if is_dup and conflict_resolution == "skip":
                skipped_rows += 1
                rec = ImportRecord(
                    batch_id=batch.id,
                    row_index=row_idx,
                    status="skipped",
                    source_id=s_rec_id or None,
                    raw_data=json.dumps(row),
                    warning_messages=dup_msg or "Skipped duplicate trade",
                )
                db.add(rec)
                continue

            # Resolve / auto-create instrument
            inst = db.query(Instrument).filter(func.upper(Instrument.symbol) == symbol).first()
            if not inst:
                inst = Instrument(
                    symbol=symbol,
                    display_name=symbol,
                    category="Forex" if len(symbol) == 6 else "Crypto",
                    is_active=True,
                )
                db.add(inst)
                db.flush()

            # Resolve / auto-create strategy
            strat = default_strategy
            col_strat = mapping.get("strategy_name")
            if col_strat and row.get(col_strat):
                strat_name = str(row.get(col_strat)).strip()
                if strat_name:
                    strat = db.query(Strategy).filter(func.lower(Strategy.name) == strat_name.lower()).first()
                    if not strat:
                        strat = Strategy(name=strat_name, is_active=True)
                        db.add(strat)
                        db.flush()


            # Dates, prices, results
            col_xd = mapping.get("exit_date")
            exit_d, exit_t = _parse_datetime_or_date(row.get(col_xd)) if col_xd else (None, None)

            entry_price = _parse_float(row.get(mapping.get("entry_price", "")))
            exit_price = _parse_float(row.get(mapping.get("exit_price", "")))
            stop_loss = _parse_float(row.get(mapping.get("stop_loss", "")))
            take_profit = _parse_float(row.get(mapping.get("take_profit", "")))
            quantity = _parse_float(row.get(mapping.get("quantity", "")))
            pnl = _parse_float(row.get(mapping.get("pnl", "")))
            realized_r = _parse_float(row.get(mapping.get("realized_r", "")))
            result = _normalize_result(row.get(mapping.get("result", "")), realized_r, pnl)

            # Resolve exit date and provenance for historical trades
            is_closed_trade = (result in ("Win", "Lose", "BE")) or (realized_r is not None)
            final_exit_d = exit_d
            final_exit_date_source = None
            if exit_d is not None:
                final_exit_date_source = "confirmed"
            elif is_closed_trade and entry_d is not None:
                final_exit_d = entry_d
                final_exit_date_source = "inferred_import_same_day"

            # Create TradingIdea
            idea_client_id = f"imp_{batch.id}_{idx}_{uuid.uuid4().hex[:6]}"
            idea_status = "closed" if (final_exit_d and result != "Open") else "open"

            idea = TradingIdea(
                client_id=idea_client_id,
                instrument=inst.symbol,
                instrument_category=inst.category,
                title=f"Imported: {inst.symbol} {direction} ({entry_d})",
                status=idea_status,
                strategy_id=strat.id if strat else None,
                strategy_name_snapshot=strat.name if strat else None,
            )

            # Setup factors
            col_fac = mapping.get("setup_factors")
            if col_fac and row.get(col_fac):
                raw_factors = str(row.get(col_fac)).split(",")
                for rf in raw_factors:
                    fname = rf.strip()
                    if fname:
                        factor_obj = db.query(SetupFactor).filter(func.lower(SetupFactor.name) == fname.lower()).first()
                        if not factor_obj:
                            factor_obj = SetupFactor(name=fname, category="Confluence", is_active=True)
                            db.add(factor_obj)
                            db.flush()
                        idea.factors.append(factor_obj)

            db.add(idea)
            db.flush()
            imported_ideas += 1

            # Description Block (Notes & Shared Analysis)
            col_shared_notes = mapping.get("shared_analysis_notes")
            shared_text = str(row.get(col_shared_notes)).strip() if col_shared_notes and row.get(col_shared_notes) else ""
            col_notes = mapping.get("notes")
            notes_text = str(row.get(col_notes)).strip() if col_notes and row.get(col_notes) else ""

            if shared_text and notes_text:
                full_notes = f"{shared_text}\n\n---\n{notes_text}"
            elif shared_text:
                full_notes = shared_text
            elif notes_text:
                full_notes = notes_text
            else:
                full_notes = f"Historical import from {batch.filename}"

            desc_block = DescriptionBlock(
                idea_id=idea.id,
                section="analysis",
                order_index=0,
                content=full_notes,
            )
            db.add(desc_block)
            db.flush()

            # Create Execution
            col_exit_notes = mapping.get("exit_notes")
            col_mgmt_notes = mapping.get("management_notes")
            mgmt_comment = None
            if col_exit_notes and row.get(col_exit_notes):
                mgmt_comment = str(row.get(col_exit_notes)).strip()
            elif col_mgmt_notes and row.get(col_mgmt_notes):
                mgmt_comment = str(row.get(col_mgmt_notes)).strip()

            col_rr = mapping.get("planned_rr")
            planned_rr_val = None
            if col_rr and row.get(col_rr):
                try:
                    planned_rr_val = float(row.get(col_rr))
                except (ValueError, TypeError):
                    pass

            col_risk = mapping.get("risk_pct")
            risk_pct_val = 1.0
            if col_risk and row.get(col_risk):
                try:
                    risk_pct_val = float(row.get(col_risk))
                except (ValueError, TypeError):
                    pass

            execution = Execution(
                idea_id=idea.id,
                account_id=acc.id,
                direction=direction,
                entry_date=entry_d,
                entry_time=entry_t or "12:00:00",
                exit_date=final_exit_d,
                exit_time=exit_t,
                exit_date_source=final_exit_date_source,
                timezone="Europe/Kyiv",
                actual_risk_pct=risk_pct_val,
                planned_rr=planned_rr_val,
                realized_r=realized_r,
                pnl_amount=pnl,
                result=result,
                management_comment=mgmt_comment,
                management_tags="[]",
                created_at=datetime.now(timezone.utc).replace(tzinfo=None),
                updated_at=datetime.now(timezone.utc).replace(tzinfo=None),
            )
            db.add(execution)
            db.flush()
            imported_execs += 1

            # Handle attachments (Attachment Mapper)
            col_scr = mapping.get("screenshot")
            matched_atts = _match_attachments_for_record(
                row=row,
                manifest_by_source_row=manifest_by_source_row,
                manifest_by_pdf_id=manifest_by_pdf_id,
                extracted_images_index=extracted_images_index,
                file_token=file_token,
                col_scr=col_scr,
                available_images=available_images,
            )

            # User decisions lookup
            s_rec_id = str(row.get("source_record_id") or row.get("source_row_id") or f"row_{idx+1}").strip()
            trade_decisions: Dict[str, Any] = {}
            if attachment_decisions and s_rec_id in attachment_decisions:
                raw_decs = attachment_decisions[s_rec_id]
                if isinstance(raw_decs, list):
                    for d in raw_decs:
                        p = d.get("relative_path") if isinstance(d, dict) else getattr(d, "relative_path", "")
                        if p:
                            trade_decisions[p.lower()] = d

            for att_order, att_item in enumerate(matched_atts):
                include = (att_item.link_status == "matched")
                cat = att_item.category

                if att_item.relative_path.lower() in trade_decisions:
                    dec = trade_decisions[att_item.relative_path.lower()]
                    include = dec.get("include", True) if isinstance(dec, dict) else getattr(dec, "include", True)
                    cat = dec.get("category", cat) if isinstance(dec, dict) else getattr(dec, "category", cat)

                if not include:
                    continue

                # Locate file on disk
                norm_parts = att_item.relative_path.replace("\\", "/").strip("/").split("/")
                img_path = images_dir / Path(*norm_parts)
                if not img_path.exists():
                    img_path = images_dir / att_item.original_filename
                if not img_path.exists() and available_images:
                    img_path = available_images.get(att_item.original_filename.lower())
                if not img_path or not Path(img_path).exists():
                    continue

                with open(img_path, "rb") as f_img:
                    img_bytes = f_img.read()

                mime = "image/png" if Path(img_path).suffix.lower() == ".png" else "image/jpeg"
                att_record, _ = save_attachment_file(db, img_bytes, att_item.original_filename, mime)

                # Set execution exit attachment if categorized as exit
                if cat == "execution_exit" and execution.exit_attachment_id is None:
                    execution.exit_attachment_id = att_record.id

                # Link as BlockAttachment to ensure carousel & detail view visibility
                blk_att = BlockAttachment(
                    block_id=desc_block.id,
                    attachment_id=att_record.id,
                    order_index=att_order,
                )
                db.add(blk_att)
                imported_attachments += 1

            # Legacy single screenshot fallback if no attachments were linked yet
            if not matched_atts and col_scr and row.get(col_scr):
                scr_name = os.path.basename(str(row.get(col_scr)).strip()).lower()
                if scr_name in available_images:
                    img_file = available_images[scr_name]
                    with open(img_file, "rb") as f_img:
                        img_bytes = f_img.read()
                    mime = "image/png" if Path(img_file).suffix.lower() == ".png" else "image/jpeg"
                    att_record, _ = save_attachment_file(db, img_bytes, Path(img_file).name, mime)
                    blk_att = BlockAttachment(
                        block_id=desc_block.id,
                        attachment_id=att_record.id,
                        order_index=0,
                    )
                    db.add(blk_att)
                    imported_attachments += 1

            # Create ImportRecord with raw data preserved
            rec = ImportRecord(
                batch_id=batch.id,
                row_index=row_idx,
                status="imported",
                source_id=s_rec_id or None,
                created_idea_id=idea.id,
                created_execution_id=execution.id,
                raw_data=json.dumps(row),
            )
            db.add(rec)

        batch.imported_ideas_count = imported_ideas
        batch.imported_executions_count = imported_execs
        batch.skipped_count = skipped_rows
        batch.status = "completed"
        db.commit()

        # Clean up staging after successful commit
        cleanup_staging(file_token)

        return CommitImportResponse(
            batch_id=batch.id,
            batch_name=batch.filename,
            backup_file=str(backup_path),
            total_rows=len(records_raw),
            imported_ideas=imported_ideas,
            imported_executions=imported_execs,
            imported_attachments=imported_attachments,
            skipped_rows=skipped_rows,
            error_rows=error_rows,
            status="completed",
            message=f"Successfully imported {imported_execs} executions into {imported_ideas} ideas.",
        )

    except Exception as e:
        db.rollback()
        batch.status = "failed"
        batch.error_message = str(e)
        db.commit()
        logger.error(f"Import batch transaction failed: {e}")
        raise RuntimeError(f"Database import failed: {e}. All changes were rolled back.")


def rollback_import_batch(db: Session, batch_id: int) -> RollbackResponse:
    batch = db.query(ImportBatch).filter(ImportBatch.id == batch_id).first()
    if not batch:
        raise ImportParsingError(f"Import batch with ID {batch_id} not found.")

    records = db.query(ImportRecord).filter(
        ImportRecord.batch_id == batch_id
    ).all()

    active_exec_ids = [rec.created_execution_id for rec in records if rec.created_execution_id is not None]
    existing_exec_count = db.query(Execution).filter(Execution.id.in_(active_exec_ids)).count() if active_exec_ids else 0

    if batch.status == "rolled_back" and existing_exec_count == 0:
        raise ImportParsingError(f"Import batch #{batch_id} has already been completely rolled back.")

    rolled_back_ideas = 0
    rolled_back_execs = 0
    rolled_back_atts = 0
    skipped_modified_execs = 0
    candidate_att_ids: Set[int] = set()

    for rec in records:
        if not rec.created_execution_id:
            rec.status = "rolled_back"
            continue

        execution = db.query(Execution).filter(Execution.id == rec.created_execution_id).first()
        if not execution:
            rec.created_execution_id = None
            rec.created_idea_id = None
            rec.status = "rolled_back"
            continue

        # Check if modified after import (user review or user edits)
        has_review = db.query(DelayedReview).filter(DelayedReview.execution_id == execution.id).first() is not None
        # Compare updated_at against created_at of execution (NOT batch.created_at!)
        time_diff = (execution.updated_at - execution.created_at).total_seconds() if execution.updated_at and execution.created_at else 0

        # If user touched this execution, PRESERVE IT (Safe Rollback)
        if has_review or time_diff > 2.0:
            skipped_modified_execs += 1
            logger.info(f"Preserving modified execution #{execution.id} during rollback of batch #{batch_id}.")
            continue

        idea_id = execution.idea_id
        if execution.exit_attachment_id:
            candidate_att_ids.add(execution.exit_attachment_id)

        idea = db.query(TradingIdea).filter(TradingIdea.id == idea_id).first()
        if idea:
            for blk in idea.description_blocks:
                for ba in blk.block_attachments:
                    candidate_att_ids.add(ba.attachment_id)

        # Delete execution
        db.delete(execution)
        rolled_back_execs += 1
        rec.created_execution_id = None
        rec.status = "rolled_back"

        # Check if idea has other executions
        remaining_execs = db.query(Execution).filter(
            Execution.idea_id == idea_id,
            Execution.id != execution.id
        ).count()

        if remaining_execs == 0:
            if idea:
                db.delete(idea)
                rolled_back_ideas += 1
            rec.created_idea_id = None

    db.flush()

    # Safely clean up unreferenced attachments and physical files
    for att_id in candidate_att_ids:
        ref_count = (
            db.query(BlockAttachment).filter(BlockAttachment.attachment_id == att_id).count()
            + db.query(Execution).filter(Execution.exit_attachment_id == att_id).count()
        )
        if ref_count == 0:
            att = db.query(Attachment).filter(Attachment.id == att_id).first()
            if att:
                file_path = get_attachment_path(att)
                if file_path.exists():
                    try:
                        file_path.unlink()
                    except Exception:
                        pass
                db.delete(att)
                rolled_back_atts += 1

    batch.status = "rolled_back"
    db.commit()

    return RollbackResponse(
        batch_id=batch.id,
        rolled_back_ideas=rolled_back_ideas,
        rolled_back_executions=rolled_back_execs,
        rolled_back_attachments=rolled_back_atts,
        skipped_modified_executions=skipped_modified_execs,
        status=batch.status,
        message=(
            f"Batch #{batch_id} rollback completed: {rolled_back_execs} executions and {rolled_back_ideas} ideas removed. "
            f"{skipped_modified_execs} modified executions were safely preserved."
        ),
    )
