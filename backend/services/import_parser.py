import csv
import hashlib
import io
import json
import os
import shutil
import uuid
import zipfile
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import openpyxl
import pymupdf

from backend.config import settings

IMPORTS_STAGING_DIR = Path("data/imports_staging")
MAX_FILE_SIZE = getattr(settings, "MAX_IMPORT_FILE_SIZE", 50 * 1024 * 1024)  # 50 MB
MAX_UNCOMPRESSED_ZIP_SIZE = getattr(settings, "MAX_UNCOMPRESSED_ZIP_SIZE", 100 * 1024 * 1024)  # 100 MB
MAX_ZIP_RATIO = getattr(settings, "MAX_ZIP_RATIO", 100.0)  # Max compression ratio to prevent zip bombs
MAX_ZIP_FILE_COUNT = getattr(settings, "MAX_ZIP_FILE_COUNT", 1000)

IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"}
DATA_EXTENSIONS = {".csv", ".xlsx", ".json", ".pdf"}
ARCHIVE_EXTENSIONS = {".zip", ".tar", ".gz", ".bz2", ".7z", ".rar", ".tgz"}
AUXILIARY_NAME_KEYWORDS = ["manifest", "report", "metadata", "summary", "attachment"]


class ImportParsingError(Exception):
    pass


def get_staging_dir(file_token: str) -> Path:
    token_dir = IMPORTS_STAGING_DIR / file_token
    token_dir.mkdir(parents=True, exist_ok=True)
    return token_dir


def cleanup_staging(file_token: str) -> None:
    token_dir = IMPORTS_STAGING_DIR / file_token
    if token_dir.exists():
        try:
            shutil.rmtree(token_dir)
        except Exception:
            pass


def save_staging_meta(file_token: str, meta: Dict[str, Any]) -> None:
    token_dir = get_staging_dir(file_token)
    meta_path = token_dir / "meta.json"
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2, default=str)


def load_staging_meta(file_token: str) -> Dict[str, Any]:
    meta_path = IMPORTS_STAGING_DIR / file_token / "meta.json"
    if not meta_path.exists():
        raise ImportParsingError(f"Import session token '{file_token}' expired or not found.")
    with open(meta_path, "r", encoding="utf-8") as f:
        return json.load(f)


def _safe_str(val: Any) -> str:
    if val is None:
        return ""
    if isinstance(val, (datetime, date)):
        return val.isoformat()
    return str(val).strip()


def parse_csv_bytes(file_bytes: bytes, filename: str) -> Tuple[List[str], List[Dict[str, Any]], List[str]]:
    warnings: List[str] = []
    text = None
    detected_encoding = None

    for enc in ["utf-8-sig", "utf-8", "cp1251", "latin-1"]:
        try:
            text = file_bytes.decode(enc)
            detected_encoding = enc
            break
        except UnicodeDecodeError:
            continue

    if text is None:
        raise ImportParsingError("Could not decode CSV file with supported encodings (UTF-8, CP1251, Latin-1).")

    if detected_encoding != "utf-8" and detected_encoding != "utf-8-sig":
        warnings.append(f"Decoded CSV using fallback encoding '{detected_encoding}'.")

    # Delimiter sniffing
    sample = text[:8192]
    delimiter = ","
    try:
        sniffer = csv.Sniffer()
        dialect = sniffer.sniff(sample, delimiters=[",", ";", "\t", "|"])
        delimiter = dialect.delimiter
    except Exception:
        # Fallback heuristic
        line1 = sample.split("\n")[0]
        counts = {d: line1.count(d) for d in [",", ";", "\t", "|"]}
        best = max(counts, key=counts.get)
        if counts[best] > 0:
            delimiter = best

    reader = csv.reader(io.StringIO(text), delimiter=delimiter)
    rows_raw = list(reader)

    if not rows_raw:
        return [], [], ["CSV file is empty."]

    # Find first non-empty header row
    header_idx = 0
    while header_idx < len(rows_raw) and not any(cell.strip() for cell in rows_raw[header_idx]):
        header_idx += 1

    if header_idx >= len(rows_raw):
        return [], [], ["CSV file contains only empty lines."]

    headers = [col.strip().lstrip("\ufeff") for col in rows_raw[header_idx] if col is not None]
    # Clean duplicate or empty header names
    cleaned_headers: List[str] = []
    seen: Dict[str, int] = {}
    for i, h in enumerate(headers):
        name = h if h else f"Column_{i+1}"
        if name in seen:
            seen[name] += 1
            cleaned_headers.append(f"{name}_{seen[name]}")
        else:
            seen[name] = 1
            cleaned_headers.append(name)

    records: List[Dict[str, Any]] = []
    for row in rows_raw[header_idx + 1:]:
        if not any(cell.strip() for cell in row):
            continue
        record = {}
        for i, col in enumerate(cleaned_headers):
            val = row[i].strip() if i < len(row) else ""
            record[col] = val
        records.append(record)

    return cleaned_headers, records, warnings


def parse_xlsx_bytes(file_bytes: bytes, filename: str) -> Tuple[List[str], List[Dict[str, Any]], List[str]]:
    warnings: List[str] = []
    wb = openpyxl.load_workbook(io.BytesIO(file_bytes), data_only=True)
    sheet = wb.active
    if not sheet:
        raise ImportParsingError("XLSX workbook has no active sheet.")

    rows = list(sheet.iter_rows(values_only=True))
    if not rows:
        return [], [], ["XLSX sheet is empty."]

    header_idx = 0
    while header_idx < len(rows) and not any(rows[header_idx]):
        header_idx += 1

    if header_idx >= len(rows):
        return [], [], ["XLSX sheet contains only empty lines."]

    raw_headers = rows[header_idx]
    cleaned_headers: List[str] = []
    seen: Dict[str, int] = {}
    for i, h in enumerate(raw_headers):
        name = _safe_str(h) if h is not None else f"Column_{i+1}"
        if not name:
            name = f"Column_{i+1}"
        if name in seen:
            seen[name] += 1
            cleaned_headers.append(f"{name}_{seen[name]}")
        else:
            seen[name] = 1
            cleaned_headers.append(name)

    records: List[Dict[str, Any]] = []
    for row in rows[header_idx + 1:]:
        if not any(row):
            continue
        record = {}
        for i, col in enumerate(cleaned_headers):
            val = row[i] if i < len(row) else None
            record[col] = _safe_str(val)
        records.append(record)

    return cleaned_headers, records, warnings


def parse_json_bytes(file_bytes: bytes, filename: str) -> Tuple[List[str], List[Dict[str, Any]], List[str]]:
    warnings: List[str] = []
    text = file_bytes.decode("utf-8-sig")
    parsed = json.loads(text)

    records_list: List[Dict[str, Any]] = []
    if isinstance(parsed, list):
        records_list = [r for r in parsed if isinstance(r, dict)]
    elif isinstance(parsed, dict):
        for candidate in ["trades", "executions", "records", "data", "items", "rows"]:
            if candidate in parsed and isinstance(parsed[candidate], list):
                records_list = [r for r in parsed[candidate] if isinstance(r, dict)]
                break
        if not records_list:
            # Single object or dict of trades
            if all(isinstance(v, dict) for v in parsed.values()):
                records_list = list(parsed.values())
            else:
                records_list = [parsed]

    if not records_list:
        return [], [], ["No valid trade record objects found in JSON."]

    # Collect union of all keys
    all_keys = []
    for r in records_list:
        for k in r.keys():
            if k not in all_keys:
                all_keys.append(str(k))

    normalized: List[Dict[str, Any]] = []
    for r in records_list:
        normalized.append({k: _safe_str(r.get(k)) for k in all_keys})

    return all_keys, normalized, warnings


def parse_pdf_bytes(file_bytes: bytes, filename: str) -> Tuple[List[str], List[Dict[str, Any]], List[str]]:
    warnings: List[str] = [
        "PDF format limitation: Tabular parsing from PDF documents is experimental. Verify mapped columns carefully."
    ]
    doc = pymupdf.open(stream=file_bytes, filetype="pdf")
    all_headers: List[str] = []
    records: List[Dict[str, Any]] = []

    for page_num in range(len(doc)):
        page = doc[page_num]
        tables = page.find_tables()
        if tables.tables:
            for tab in tables.tables:
                df_rows = tab.extract()
                if not df_rows or len(df_rows) < 2:
                    continue
                headers = [_safe_str(c) or f"Col_{i+1}" for i, c in enumerate(df_rows[0])]
                if not all_headers:
                    all_headers = headers
                for row in df_rows[1:]:
                    if not any(row):
                        continue
                    rec = {}
                    for i, h in enumerate(all_headers):
                        rec[h] = _safe_str(row[i]) if i < len(row) else ""
                    records.append(rec)

    if not records:
        # Fallback: extract line by line text
        lines = []
        for page in doc:
            lines.extend(page.get_text().split("\n"))
        lines = [line.strip() for line in lines if line.strip()]
        if not lines:
            return [], [], ["No readable text or tables found in PDF."]

        all_headers = ["Line_Number", "Extracted_Text"]
        for idx, line in enumerate(lines[:500]):
            records.append({"Line_Number": str(idx + 1), "Extracted_Text": line})
        warnings.append("No structured tables detected in PDF; converted text lines into records.")

    return all_headers, records, warnings


def parse_zip_bytes(
    file_bytes: bytes, filename: str, file_token: str
) -> Tuple[str, List[str], List[Dict[str, Any]], int, List[str]]:
    """
    Safely inspects and unpacks a ZIP archive.
    Enforces zip-bomb limits, path traversal protection, extracts table file and images.
    """
    warnings: List[str] = []
    staging_dir = get_staging_dir(file_token)
    images_dir = staging_dir / "images"
    images_dir.mkdir(parents=True, exist_ok=True)

    compressed_size = len(file_bytes)
    if compressed_size == 0:
        raise ImportParsingError("Uploaded ZIP file is empty.")

    zf = zipfile.ZipFile(io.BytesIO(file_bytes))
    infolist = zf.infolist()

    if len(infolist) > MAX_ZIP_FILE_COUNT:
        raise ImportParsingError(
            f"ZIP archive contains {len(infolist)} files, exceeding security limit of {MAX_ZIP_FILE_COUNT}."
        )

    total_uncompressed = 0
    table_members: List[zipfile.ZipInfo] = []
    image_members: List[zipfile.ZipInfo] = []

    for info in infolist:
        # Path traversal guard
        clean_name = os.path.basename(info.filename)
        if ".." in info.filename or info.filename.startswith(("/", "\\")):
            warnings.append(f"Skipped suspicious path in ZIP: {info.filename}")
            continue

        if info.is_dir():
            continue

        total_uncompressed += info.file_size
        ratio = info.file_size / max(info.compress_size, 1)
        if ratio > MAX_ZIP_RATIO and info.file_size > 1_000_000:
            raise ImportParsingError(
                f"Suspicious zip compression ratio ({ratio:.1f}:1) detected for '{info.filename}'. Archive rejected."
            )

        ext = Path(clean_name).suffix.lower()
        if ext in ARCHIVE_EXTENSIONS:
            warnings.append(f"Skipped nested archive file in ZIP: {info.filename}")
            continue

        if ext in DATA_EXTENSIONS:
            table_members.append(info)
        elif ext in IMAGE_EXTENSIONS:
            image_members.append(info)

    if total_uncompressed > MAX_UNCOMPRESSED_ZIP_SIZE:
        raise ImportParsingError(
            f"Uncompressed ZIP size ({total_uncompressed / (1024*1024):.1f} MB) exceeds maximum security limit of 100 MB."
        )

    if not table_members:
        raise ImportParsingError("ZIP archive must contain at least one tabular data file (.csv, .xlsx, .json, or .pdf).")

    # Select primary data member with intelligent priority (prefer trades_normalized, trades/journal tables over auxiliary manifests/reports)
    def _table_priority(info: zipfile.ZipInfo) -> Tuple[int, int, int]:
        clean_fname = os.path.basename(info.filename).lower()
        stem = Path(clean_fname).stem
        ext = Path(clean_fname).suffix

        format_weight = 0 if ext == ".csv" else 1 if ext == ".xlsx" else 2 if ext == ".json" else 3

        # Priority rank:
        # Rank 0: Exact match for trades_normalized
        if stem == "trades_normalized":
            rank = 0
        # Rank 1: Basename contains trades_normalized
        elif "trades_normalized" in stem:
            rank = 1
        # Rank 2: Basename indicates trades/journal/orders/executions/deals
        elif any(kw in stem for kw in ["trade", "journal", "order", "execution", "deal"]):
            rank = 2
        # Rank 3: Any other structured table not matching auxiliary keywords
        elif not any(kw in stem for kw in AUXILIARY_NAME_KEYWORDS):
            rank = 3
        # Rank 4: Auxiliary manifests or reports (lowest priority for trade data)
        else:
            rank = 4

        return (rank, format_weight, -info.file_size)

    sorted_tables = sorted(table_members, key=_table_priority)
    data_info = sorted_tables[0]

    # Extract images safely preserving directory structure and preventing basename collisions
    extracted_image_count = 0
    extracted_images_index: Dict[str, Dict[str, Any]] = {}
    for img_info in image_members:
        norm_rel = img_info.filename.replace("\\", "/").strip("/")
        parts = [p for p in norm_rel.split("/") if p and p != "." and p != ".."]
        if not parts:
            continue
        clean_rel_path = "/".join(parts)
        dest_path = images_dir / Path(*parts)
        dest_path.parent.mkdir(parents=True, exist_ok=True)

        hasher = hashlib.sha256()
        with zf.open(img_info) as src, open(dest_path, "wb") as dst:
            while chunk := src.read(65536):
                hasher.update(chunk)
                dst.write(chunk)

        sha256_hash = hasher.hexdigest()
        file_sz = dest_path.stat().st_size
        item_meta = {
            "relative_path": clean_rel_path,
            "filename": dest_path.name,
            "size_bytes": file_sz,
            "sha256": sha256_hash,
        }
        extracted_images_index[clean_rel_path.lower()] = item_meta
        # Also index by basename if not yet present (secondary fallback)
        base_lower = dest_path.name.lower()
        if base_lower not in extracted_images_index:
            extracted_images_index[base_lower] = item_meta
        extracted_image_count += 1

    # Detect and parse attachment manifest (CSV or JSON)
    manifest_items: List[Dict[str, Any]] = []
    manifest_file_info = None
    for info in infolist:
        b_name = os.path.basename(info.filename).lower()
        if b_name in [
            "attachment_manifest.csv",
            "attachments_manifest.csv",
            "manifest.csv",
            "attachment_manifest.json",
            "manifest.json",
        ]:
            manifest_file_info = info
            break

    if manifest_file_info:
        try:
            m_bytes = zf.read(manifest_file_info)
            m_name = os.path.basename(manifest_file_info.filename).lower()
            if m_name.endswith(".csv"):
                for enc in ["utf-8-sig", "utf-8", "cp1251", "latin-1"]:
                    try:
                        m_text = m_bytes.decode(enc)
                        break
                    except UnicodeDecodeError:
                        continue
                else:
                    m_text = m_bytes.decode("utf-8", errors="replace")

                m_reader = csv.DictReader(io.StringIO(m_text))
                for raw_m_row in m_reader:
                    m_row = {k.strip().lstrip("\ufeff"): v for k, v in raw_m_row.items() if k}
                    s_row_id = (m_row.get("source_row_id") or "").strip()
                    n_pdf_id = (m_row.get("notion_pdf_id") or "").strip()
                    rel_p = (m_row.get("relative_path") or "").strip().replace("\\", "/").strip("/")
                    orig_zip = (m_row.get("original_zip_path") or "").strip()
                    att_type = (m_row.get("attachment_type") or m_row.get("category") or "original_image").strip()
                    category = (m_row.get("category") or m_row.get("attachment_type") or "unclassified").strip()
                    link_stat = (m_row.get("link_status") or "matched_by_metadata").strip()
                    sha_orig = (m_row.get("sha256_original") or m_row.get("sha256") or "").strip()
                    sz = int(m_row.get("size_bytes") or m_row.get("file_size") or 0) if (m_row.get("size_bytes") or m_row.get("file_size")) else 0
                    manifest_items.append({
                        "source_row_id": s_row_id,
                        "notion_pdf_id": n_pdf_id,
                        "relative_path": rel_p,
                        "original_zip_path": orig_zip,
                        "attachment_type": att_type,
                        "category": category,
                        "link_status": link_stat,
                        "size_bytes": sz,
                        "sha256_original": sha_orig,
                    })
            elif m_name.endswith(".json"):
                m_json = json.loads(m_bytes.decode("utf-8-sig"))
                if isinstance(m_json, list):
                    for item in m_json:
                        if isinstance(item, dict):
                            manifest_items.append({
                                "source_row_id": str(item.get("source_row_id") or item.get("trade_id") or "").strip(),
                                "notion_pdf_id": str(item.get("notion_pdf_id") or "").strip(),
                                "relative_path": str(item.get("relative_path") or item.get("path") or "").strip().replace("\\", "/").strip("/"),
                                "original_zip_path": str(item.get("original_zip_path") or "").strip(),
                                "attachment_type": str(item.get("attachment_type") or "original_image").strip(),
                                "link_status": str(item.get("link_status") or "matched_by_metadata").strip(),
                                "size_bytes": int(item.get("size_bytes") or 0) if item.get("size_bytes") else 0,
                                "sha256_original": str(item.get("sha256_original") or item.get("sha256") or "").strip(),
                            })
                elif isinstance(m_json, dict):
                    for k, v in m_json.items():
                        paths = v if isinstance(v, list) else [v]
                        for p in paths:
                            p_str = p if isinstance(p, str) else (p.get("relative_path") or p.get("path") if isinstance(p, dict) else "")
                            manifest_items.append({
                                "source_row_id": str(k).strip(),
                                "notion_pdf_id": "",
                                "relative_path": str(p_str).strip().replace("\\", "/").strip("/"),
                                "original_zip_path": "",
                                "attachment_type": "original_image",
                                "link_status": "matched_by_metadata",
                                "size_bytes": 0,
                                "sha256_original": "",
                            })

            warnings.append(
                f"Attachment manifest '{os.path.basename(manifest_file_info.filename)}' detected with {len(manifest_items)} records. Automated Attachment Mapper active."
            )
        except Exception as e:
            warnings.append(f"Warning: Failed to parse attachment manifest: {str(e)}")

    # Detect other auxiliary files and report cleanly
    for tbl in table_members:
        tbl_name = os.path.basename(tbl.filename).lower()
        if any(kw in tbl_name for kw in AUXILIARY_NAME_KEYWORDS) and tbl != data_info and tbl != manifest_file_info:
            warnings.append(
                f"Auxiliary file '{tbl_name}' detected and safely isolated from trade table records."
            )

    # Parse primary table
    table_bytes = zf.read(data_info)
    table_ext = Path(data_info.filename).suffix.lower()
    table_name = os.path.basename(data_info.filename)

    if table_ext == ".csv":
        headers, records, sub_warn = parse_csv_bytes(table_bytes, table_name)
    elif table_ext == ".xlsx":
        headers, records, sub_warn = parse_xlsx_bytes(table_bytes, table_name)
    elif table_ext == ".json":
        headers, records, sub_warn = parse_json_bytes(table_bytes, table_name)
    elif table_ext == ".pdf":
        headers, records, sub_warn = parse_pdf_bytes(table_bytes, table_name)
    else:
        raise ImportParsingError(f"Unsupported table format in ZIP: {table_ext}")

    warnings.extend(sub_warn)
    warnings.append(f"Loaded tabular file '{table_name}' and extracted {extracted_image_count} screenshots from ZIP.")

    return table_ext.lstrip("."), headers, records, extracted_image_count, warnings, manifest_items, extracted_images_index


def parse_uploaded_file(
    file_bytes: bytes, filename: str
) -> Tuple[str, str, List[str], List[Dict[str, Any]], int, List[str]]:
    """
    Main parsing dispatch.
    Returns: (file_token, detected_format, columns, records, extracted_images_count, warnings)
    """
    if len(file_bytes) > MAX_FILE_SIZE:
        raise ImportParsingError(f"File size ({len(file_bytes) / (1024*1024):.1f} MB) exceeds maximum allowed 50 MB.")

    file_token = str(uuid.uuid4())
    ext = Path(filename).suffix.lower()
    extracted_images_count = 0
    warnings: List[str] = []
    manifest_items: List[Dict[str, Any]] = []
    extracted_images_index: Dict[str, Dict[str, Any]] = {}

    if ext == ".zip":
        detected_format, columns, records, extracted_images_count, warnings, manifest_items, extracted_images_index = parse_zip_bytes(
            file_bytes, filename, file_token
        )
    elif ext == ".csv":
        detected_format = "csv"
        columns, records, warnings = parse_csv_bytes(file_bytes, filename)
    elif ext == ".xlsx":
        detected_format = "xlsx"
        columns, records, warnings = parse_xlsx_bytes(file_bytes, filename)
    elif ext == ".json":
        detected_format = "json"
        columns, records, warnings = parse_json_bytes(file_bytes, filename)
    elif ext == ".pdf":
        detected_format = "pdf"
        columns, records, warnings = parse_pdf_bytes(file_bytes, filename)
    else:
        raise ImportParsingError(
            f"Unsupported file extension '{ext}'. Supported formats: .csv, .xlsx, .json, .zip, .pdf"
        )

    # Save parsed records and metadata to staging
    meta = {
        "file_token": file_token,
        "original_filename": filename,
        "detected_format": detected_format,
        "columns": columns,
        "records": records,
        "extracted_images_count": extracted_images_count,
        "warnings": warnings,
        "manifest_items": manifest_items,
        "extracted_images_index": extracted_images_index,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    save_staging_meta(file_token, meta)

    return file_token, detected_format, columns, records, extracted_images_count, warnings
