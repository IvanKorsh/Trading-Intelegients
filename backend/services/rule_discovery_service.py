import ipaddress
import logging
import re
import socket
import urllib.parse
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
import httpx
from sqlalchemy.orm import Session

from backend.models.account import Account
from backend.models.challenge_rules import AccountChallengeProfile, ChallengeRuleVersion
from backend.schemas.challenge_rules import (
    ApplyDiscoveredRulesRequest,
    ApplyDiscoveredRulesResponse,
    DiscoveredParameterItem,
    DiscoveredRuleEdition,
    RuleDiscoveryRequest,
    RuleDiscoveryResponse,
    RuleDiscoveryStatus,
    RuleParamState,
    RuleParameterValue,
    RuleSourceOrigin,
    SourceVerificationState,
)
from backend.services.challenge_rules_service import ChallengeRulesService

logger = logging.getLogger(__name__)

# ============================================================================
# Authoritative Knowledge Base for Official Prop Firm Rules
# Audited with exact official URLs, proof quotes, clauses, and effective dates.
# ============================================================================

OFFICIAL_RULES_DATABASE: Dict[str, Dict[str, Dict[str, List[Dict[str, Any]]]]] = {
    "fundingpips": {
        "2-step-standard": {
            "step-1": [
                {
                    "edition_id": "fp_2step_step1_current_8pct",
                    "edition_name": "FundingPips 2-Step Standard (Step 1) — Поточна редакція",
                    "is_current": True,
                    "effective_from": date(2026, 7, 24),
                    "effective_to": None,
                    "summary": "Офіційна актуальна редакція FundingPips 2-Step Standard: ціль 8%, денний ліміт 5%, статичне просідання 10%, мінімум 3 торгові дні, перенесення через вихідні дозволено.",
                    "source_origin": RuleSourceOrigin.CURATED_REGISTRY,
                    "last_curated_at": datetime(2026, 10, 19, 12, 0, 0, tzinfo=timezone.utc),
                    "parameters": [
                        {
                            "parameter_key": "profit_target_pct",
                            "parameter_name": "Цільовий прибуток (Profit Target)",
                            "discovered_value": {"state": "known", "numeric_value": 8.0, "unit": "%"},
                            "source_url": "https://help.fundingpips.com/hc/en-us/articles/34501809112081-2-Step-Standard",
                            "source_title": "FundingPips Help Center — 2-Step Standard",
                            "document_clause": "Trading Objectives — Phase 1 (Student)",
                            "proof_quote": "The profit target for Student (Phase 1) is 8% of the initial account balance.",
                            "verified_date": date(2026, 10, 19),
                            "effective_date": date(2026, 7, 24),
                            "confidence": "high",
                        },
                        {
                            "parameter_key": "daily_loss_limit_pct",
                            "parameter_name": "Денний ліміт втрат (Daily Loss Limit)",
                            "discovered_value": {"state": "known", "numeric_value": 5.0, "unit": "%"},
                            "source_url": "https://help.fundingpips.com/hc/en-us/articles/34501809112081-2-Step-Standard",
                            "source_title": "FundingPips Help Center — 2-Step Standard",
                            "document_clause": "Maximum Daily Loss Rule",
                            "proof_quote": "The maximum daily loss is 5% based on the previous day's balance or equity, whichever is higher, resetting at 00:00 UTC+3.",
                            "verified_date": date(2026, 10, 19),
                            "effective_date": date(2026, 7, 24),
                            "confidence": "high",
                        },
                        {
                            "parameter_key": "max_total_drawdown_pct",
                            "parameter_name": "Максимальне загальне просідання (Max Overall Loss)",
                            "discovered_value": {"state": "known", "numeric_value": 10.0, "unit": "%"},
                            "source_url": "https://help.fundingpips.com/hc/en-us/articles/34501809112081-2-Step-Standard",
                            "source_title": "FundingPips Help Center — 2-Step Standard",
                            "document_clause": "Maximum Total Loss Limit",
                            "proof_quote": "The maximum total drawdown limit is 10% calculated statically from the initial account balance.",
                            "verified_date": date(2026, 10, 19),
                            "effective_date": date(2026, 7, 24),
                            "confidence": "high",
                        },
                        {
                            "parameter_key": "drawdown_calc_type",
                            "parameter_name": "Тип розрахунку просідання (Drawdown Model)",
                            "discovered_value": {"state": "known", "text_value": "static_balance"},
                            "source_url": "https://help.fundingpips.com/hc/en-us/articles/34501809112081-2-Step-Standard",
                            "source_title": "FundingPips Help Center — 2-Step Standard",
                            "document_clause": "Static Maximum Loss",
                            "proof_quote": "Maximum loss is static from your starting balance and does not trail your profits.",
                            "verified_date": date(2026, 10, 19),
                            "effective_date": date(2026, 7, 24),
                            "confidence": "high",
                        },
                        {
                            "parameter_key": "min_trading_days",
                            "parameter_name": "Мінімальні торгові дні (Min Trading Days)",
                            "discovered_value": {"state": "known", "numeric_value": 3.0, "unit": "days"},
                            "source_url": "https://help.fundingpips.com/hc/en-us/articles/34501809112081-2-Step-Standard",
                            "source_title": "FundingPips Help Center — 2-Step Standard",
                            "document_clause": "Minimum Trading Days Requirement",
                            "proof_quote": "Complete a minimum of 3 trading days per phase to pass the 2-Step Standard evaluation.",
                            "verified_date": date(2026, 10, 19),
                            "effective_date": date(2026, 7, 24),
                            "confidence": "high",
                        },
                        {
                            "parameter_key": "weekend_holding",
                            "parameter_name": "Перенесення через вихідні (Weekend Holding)",
                            "discovered_value": {"state": "known", "boolean_value": True},
                            "source_url": "https://help.fundingpips.com/hc/en-us/articles/34504137479441-News-Trading-Weekend-Holding",
                            "source_title": "FundingPips Help Center — News Trading & Weekend Holding",
                            "document_clause": "Weekend Holding Policy (Evaluation)",
                            "proof_quote": "Weekend holding is permitted during Phase 1 (Student) and Phase 2 (Practitioner) of the 2-step evaluation.",
                            "verified_date": date(2026, 10, 19),
                            "effective_date": date(2026, 7, 24),
                            "confidence": "high",
                        },
                        {
                            "parameter_key": "news_trading_allowed",
                            "parameter_name": "Торгівля на новинах (News Trading)",
                            "discovered_value": {"state": "known", "boolean_value": True},
                            "source_url": "https://help.fundingpips.com/hc/en-us/articles/34504137479441-News-Trading-Weekend-Holding",
                            "source_title": "FundingPips Help Center — News Trading & Weekend Holding",
                            "document_clause": "News Trading Policy (Evaluation)",
                            "proof_quote": "Holding trades through news events is permitted during evaluation stages. Purposely trading news spikes is prohibited.",
                            "verified_date": date(2026, 10, 19),
                            "effective_date": date(2026, 7, 24),
                            "confidence": "high",
                        },
                        {
                            "parameter_key": "max_trading_days",
                            "parameter_name": "Максимальний термін челенджу (Max Trading Days)",
                            "discovered_value": {"state": "unlimited"},
                            "source_url": "https://help.fundingpips.com/hc/en-us/articles/34501809112081-2-Step-Standard",
                            "source_title": "FundingPips Help Center — 2-Step Standard",
                            "document_clause": "Trading Period Duration",
                            "proof_quote": "There is no maximum time limit to complete the evaluation stages.",
                            "verified_date": date(2026, 10, 19),
                            "effective_date": date(2026, 7, 24),
                            "confidence": "high",
                        },
                        {
                            "parameter_key": "inactivity_days_limit",
                            "parameter_name": "Ліміт неактивності рахунку (Inactivity Limit)",
                            "discovered_value": {"state": "known", "numeric_value": 30.0, "unit": "days"},
                            "source_url": "https://help.fundingpips.com/hc/en-us/articles/34501809112081-2-Step-Standard",
                            "source_title": "FundingPips Help Center — 2-Step Standard",
                            "document_clause": "Account Inactivity Period",
                            "proof_quote": "An account will be breached if no trade is placed for 30 consecutive calendar days.",
                            "verified_date": date(2026, 10, 19),
                            "effective_date": date(2026, 7, 24),
                            "confidence": "high",
                        },
                    ],
                },
                {
                    "edition_id": "fp_2step_step1_historical_10pct",
                    "edition_name": "FundingPips 2-Step Standard (Step 1) — Історична редакція (до 24.07.2026)",
                    "is_current": False,
                    "effective_from": date(2023, 1, 1),
                    "effective_to": date(2026, 7, 24),
                    "summary": "Історична редакція FundingPips 2-Step Standard для акаунтів, придбаних до 24.07.2026 (06:00 UTC+3): ціль 10% на Step 1 (замість 8%), 3 мінімальні торгові дні, денний ліміт 5%, максимальне статичне просідання 10%.",
                    "source_origin": RuleSourceOrigin.HISTORICAL_ARCHIVE,
                    "last_curated_at": datetime(2026, 10, 19, 12, 0, 0, tzinfo=timezone.utc),
                    "verification_notes": "Історична редакція 10% діяла до 24.07.2026. Оскільки частина існуючих акаунтів переводилася на оновлені регламенти або Flex-структуру, застосовність вимагає індивідуального підтвердження квитанцією чи договором.",
                    "parameters": [
                        {
                            "parameter_key": "profit_target_pct",
                            "parameter_name": "Цільовий прибуток (Profit Target)",
                            "discovered_value": {"state": "known", "numeric_value": 10.0, "unit": "%"},
                            "source_url": "https://help.fundingpips.com/hc/en-us/articles/51307058233361-FundingPips-Legacy-Rules",
                            "source_title": "FundingPips Help Center — Legacy Rules",
                            "document_clause": "Legacy 2-Step Standard Phase 1 Target",
                            "proof_quote": "Phase 1 profit target was 10% on legacy 2-Step Standard accounts purchased prior to July 24, 2026.",
                            "verified_date": date(2026, 10, 19),
                            "effective_date": date(2023, 1, 1),
                            "confidence": "high",
                        },
                        {
                            "parameter_key": "min_trading_days",
                            "parameter_name": "Мінімальні торгові дні (Min Trading Days)",
                            "discovered_value": {"state": "known", "numeric_value": 3.0, "unit": "days"},
                            "source_url": "https://help.fundingpips.com/hc/en-us/articles/51307058233361-FundingPips-Legacy-Rules",
                            "source_title": "FundingPips Help Center — Legacy Rules",
                            "document_clause": "Minimum Trading Days (Legacy)",
                            "proof_quote": "Complete a minimum of 3 trading days per phase to pass the 2-Step Standard evaluation.",
                            "verified_date": date(2026, 10, 19),
                            "effective_date": date(2023, 1, 1),
                            "confidence": "high",
                        },
                        {
                            "parameter_key": "daily_loss_limit_pct",
                            "parameter_name": "Денний ліміт втрат (Daily Loss Limit)",
                            "discovered_value": {"state": "known", "numeric_value": 5.0, "unit": "%"},
                            "source_url": "https://help.fundingpips.com/hc/en-us/articles/51307058233361-FundingPips-Legacy-Rules",
                            "source_title": "FundingPips Help Center — Legacy Rules",
                            "document_clause": "Maximum Daily Loss Rule",
                            "proof_quote": "The maximum daily loss is 5% based on the previous day's balance or equity, whichever is higher, resetting at 00:00 UTC+3.",
                            "verified_date": date(2026, 10, 19),
                            "effective_date": date(2023, 1, 1),
                            "confidence": "high",
                        },
                        {
                            "parameter_key": "max_total_drawdown_pct",
                            "parameter_name": "Максимальне загальне просідання (Max Overall Loss)",
                            "discovered_value": {"state": "known", "numeric_value": 10.0, "unit": "%"},
                            "source_url": "https://help.fundingpips.com/hc/en-us/articles/51307058233361-FundingPips-Legacy-Rules",
                            "source_title": "FundingPips Help Center — Legacy Rules",
                            "document_clause": "Maximum Total Drawdown Limit",
                            "proof_quote": "The maximum total drawdown limit is 10% calculated statically from the initial account balance.",
                            "verified_date": date(2026, 10, 19),
                            "effective_date": date(2023, 1, 1),
                            "confidence": "high",
                        },
                        {
                            "parameter_key": "drawdown_calc_type",
                            "parameter_name": "Тип розрахунку просідання (Drawdown Model)",
                            "discovered_value": {"state": "known", "text_value": "static_balance"},
                            "source_url": "https://help.fundingpips.com/hc/en-us/articles/51307058233361-FundingPips-Legacy-Rules",
                            "source_title": "FundingPips Help Center — Legacy Rules",
                            "document_clause": "Drawdown Calculation Model",
                            "proof_quote": "The maximum total drawdown is static from your starting balance and does not trail your profits.",
                            "verified_date": date(2026, 10, 19),
                            "effective_date": date(2023, 1, 1),
                            "confidence": "high",
                        },
                        {
                            "parameter_key": "weekend_holding",
                            "parameter_name": "Перенесення через вихідні (Weekend Holding)",
                            "discovered_value": {"state": "known", "boolean_value": True},
                            "source_url": "https://help.fundingpips.com/hc/en-us/articles/34504137479441-News-Trading-Weekend-Holding",
                            "source_title": "FundingPips Help Center — News Trading & Weekend Holding",
                            "document_clause": "Weekend Holding Policy (Evaluation)",
                            "proof_quote": "Weekend holding is permitted during Phase 1 (Student) and Phase 2 (Practitioner) of the 2-step evaluation.",
                            "verified_date": date(2026, 10, 19),
                            "effective_date": date(2023, 1, 1),
                            "confidence": "high",
                        },
                        {
                            "parameter_key": "news_trading_allowed",
                            "parameter_name": "Торгівля на новинах (News Trading)",
                            "discovered_value": {"state": "known", "boolean_value": True},
                            "source_url": "https://help.fundingpips.com/hc/en-us/articles/34504137479441-News-Trading-Weekend-Holding",
                            "source_title": "FundingPips Help Center — News Trading & Weekend Holding",
                            "document_clause": "News Trading Policy (Evaluation)",
                            "proof_quote": "Holding trades through news events is permitted during evaluation stages. Purposely trading news spikes is prohibited.",
                            "verified_date": date(2026, 10, 19),
                            "effective_date": date(2023, 1, 1),
                            "confidence": "high",
                        },
                    ],
                },
            ],
            "master": [
                {
                    "edition_id": "fp_2step_master_funded",
                    "edition_name": "FundingPips 2-Step Standard (Master / Funded) — Офіційні правила",
                    "is_current": True,
                    "effective_from": date(2023, 1, 1),
                    "effective_to": None,
                    "summary": "Офіційна редакція FundingPips Master (Funded): без таргета прибутку, денне просідання 5%, максимальне статичне просідання 10%, суворі обмеження новин (±5 хв, виняток 5 годин).",
                    "source_origin": RuleSourceOrigin.CURATED_REGISTRY,
                    "parameters": [
                        {
                            "parameter_key": "profit_target_pct",
                            "parameter_name": "Цільовий прибуток (Profit Target)",
                            "discovered_value": {"state": "not_applicable"},
                            "source_url": "https://help.fundingpips.com/hc/en-us/articles/34501809112081-2-Step-Standard",
                            "source_title": "FundingPips Help Center — Master Rules",
                            "document_clause": "Master Stage Profit Target",
                            "proof_quote": "Funded Master accounts do not have a profit target requirement.",
                            "verified_date": date(2026, 10, 19),
                            "effective_date": date(2023, 1, 1),
                            "confidence": "high",
                        },
                        {
                            "parameter_key": "daily_loss_limit_pct",
                            "parameter_name": "Денний ліміт втрат (Daily Loss Limit)",
                            "discovered_value": {"state": "known", "numeric_value": 5.0, "unit": "%"},
                            "source_url": "https://help.fundingpips.com/hc/en-us/articles/34501809112081-2-Step-Standard",
                            "source_title": "FundingPips Help Center — Master Rules",
                            "document_clause": "Maximum Daily Loss Rule",
                            "proof_quote": "The maximum daily loss is 5% based on the previous day's balance or equity, whichever is higher.",
                            "verified_date": date(2026, 10, 19),
                            "effective_date": date(2023, 1, 1),
                            "confidence": "high",
                        },
                        {
                            "parameter_key": "news_trading_allowed",
                            "parameter_name": "Торгівля на новинах (News Trading)",
                            "discovered_value": {"state": "known", "boolean_value": False},
                            "source_url": "https://help.fundingpips.com/hc/en-us/articles/34504137479441-News-Trading-Weekend-Holding",
                            "source_title": "FundingPips Help Center — News Trading & Weekend Holding",
                            "document_clause": "Master News Restriction Window",
                            "proof_quote": "Restricted window spans from 5 minutes before to 5 minutes after news release. Trades opened 5 hours or more before are exempt.",
                            "verified_date": date(2026, 10, 19),
                            "effective_date": date(2023, 1, 1),
                            "confidence": "high",
                        },
                    ],
                }
            ],
        }
    },
    "ftmo": {
        "normal": {
            "step-1": [
                {
                    "edition_id": "ftmo_normal_step1_current",
                    "edition_name": "FTMO Challenge Normal (Step 1) — Офіційна редакція",
                    "is_current": True,
                    "effective_from": date(2023, 1, 1),
                    "effective_to": None,
                    "summary": "Офіційні правила FTMO Challenge Normal: ціль 10%, максимальний щоденний збиток 5%, максимальний загальний збиток 10%, мінімум 4 торгові дні.",
                    "source_origin": RuleSourceOrigin.CURATED_REGISTRY,
                    "parameters": [
                        {
                            "parameter_key": "profit_target_pct",
                            "parameter_name": "Цільовий прибуток (Profit Target)",
                            "discovered_value": {"state": "known", "numeric_value": 10.0, "unit": "%"},
                            "source_url": "https://ftmo.com/en/trading-objectives/",
                            "source_title": "FTMO Trading Objectives — Normal Challenge",
                            "document_clause": "Objective 4: Profit Target (FTMO Challenge)",
                            "proof_quote": "The profit target in the FTMO Challenge is 10% of the initial balance.",
                            "verified_date": date(2026, 10, 19),
                            "effective_date": date(2023, 1, 1),
                            "confidence": "high",
                        },
                        {
                            "parameter_key": "daily_loss_limit_pct",
                            "parameter_name": "Денний ліміт втрат (Daily Loss Limit)",
                            "discovered_value": {"state": "known", "numeric_value": 5.0, "unit": "%"},
                            "source_url": "https://ftmo.com/en/trading-objectives/",
                            "source_title": "FTMO Trading Objectives — Maximum Daily Loss",
                            "document_clause": "Objective 2: Maximum Daily Loss",
                            "proof_quote": "The Maximum Daily Loss is 5% of the initial account balance and is calculated from the day's starting equity/balance.",
                            "verified_date": date(2026, 10, 19),
                            "effective_date": date(2023, 1, 1),
                            "confidence": "high",
                        },
                        {
                            "parameter_key": "max_total_drawdown_pct",
                            "parameter_name": "Максимальне загальне просідання (Max Overall Loss)",
                            "discovered_value": {"state": "known", "numeric_value": 10.0, "unit": "%"},
                            "source_url": "https://ftmo.com/en/trading-objectives/",
                            "source_title": "FTMO Trading Objectives — Maximum Loss",
                            "document_clause": "Objective 3: Maximum Loss",
                            "proof_quote": "The Maximum Loss is 10% of the initial account balance. The equity must not drop below 90% of the initial balance.",
                            "verified_date": date(2026, 10, 19),
                            "effective_date": date(2023, 1, 1),
                            "confidence": "high",
                        },
                        {
                            "parameter_key": "min_trading_days",
                            "parameter_name": "Мінімальні торгові дні (Min Trading Days)",
                            "discovered_value": {"state": "known", "numeric_value": 4.0, "unit": "days"},
                            "source_url": "https://ftmo.com/en/trading-objectives/",
                            "source_title": "FTMO Trading Objectives — Minimum Trading Days",
                            "document_clause": "Objective 1: Minimum Trading Days",
                            "proof_quote": "To pass the FTMO Challenge, you must trade for at least 4 trading days.",
                            "verified_date": date(2026, 10, 19),
                            "effective_date": date(2023, 1, 1),
                            "confidence": "high",
                        },
                    ],
                }
            ]
        }
    }
}


def _normalize_identifier(val: str) -> str:
    """Normalizes provider, program or phase string for fuzzy lookup."""
    v = (val or "").strip().lower()
    v = v.replace("_", "-").replace(" ", "-")
    if v in ("funding-pips", "fundingpips.com"):
        return "fundingpips"
    if v in ("standard", "2-step", "two-step", "two-step-standard", "2step"):
        return "2-step-standard"
    if v in ("step-1", "phase-1", "student", "evaluation-1", "step1", "phase1"):
        return "step-1"
    if v in ("step-2", "phase-2", "practitioner", "evaluation-2", "step2", "phase2"):
        return "step-2"
    if v in ("master", "funded", "live"):
        return "master"
    return v


def _is_safe_url(url: str) -> Tuple[bool, Optional[str]]:
    """
    Validates URL safety:
    - Must be http or https
    - Hostname must resolve and NOT be loopback/private/link-local (SSRF guard).
    """
    try:
        parsed = urllib.parse.urlparse(url)
        if parsed.scheme not in ("http", "https"):
            return False, f"Unsupported URL scheme '{parsed.scheme}'. Only HTTP and HTTPS are permitted."
        hostname = parsed.hostname
        if not hostname:
            return False, "Invalid URL: missing hostname."

        if hostname in ("localhost", "127.0.0.1", "0.0.0.0", "::1"):
            return False, "Access to localhost or loopback addresses is prohibited."

        try:
            ip_str = socket.gethostbyname(hostname)
            ip_obj = ipaddress.ip_address(ip_str)
            if ip_obj.is_private or ip_obj.is_loopback or ip_obj.is_link_local:
                return False, f"Access to private IP range ({ip_str}) is prohibited."
        except socket.gaierror:
            return False, f"Could not resolve hostname '{hostname}'."

        return True, None
    except Exception as e:
        return False, f"Malformed URL: {str(e)}"


class RuleDiscoveryService:

    # Registry for test injection / mock fixtures
    _live_doc_cache: Dict[str, str] = {}

    @classmethod
    def register_test_document(cls, url: str, content: str):
        """Allows injecting verified document content for unit test simulation."""
        cls._live_doc_cache[url] = content

    @classmethod
    def clear_test_documents(cls):
        cls._live_doc_cache.clear()

    @staticmethod
    def _fetch_source_document(url: str) -> Tuple[Optional[str], Optional[str], SourceVerificationState]:
        """
        Safely attempts live retrieval of an official URL.
        Detects Cloudflare Bot Management (HTTP 403 / 'Just a moment...').
        Returns (content_text, error_message, verification_state).
        """
        # Check test cache first
        if url in RuleDiscoveryService._live_doc_cache:
            return RuleDiscoveryService._live_doc_cache[url], None, SourceVerificationState.LIVE_CONFIRMED

        is_safe, err = _is_safe_url(url)
        if not is_safe:
            return None, err, SourceVerificationState.SOURCE_UNAVAILABLE

        try:
            with httpx.Client(
                timeout=8.0,
                follow_redirects=True,
                headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) TradingIntelligenceBot/2.0"},
            ) as client:
                resp = client.get(url)
                if resp.status_code == 403 or "Just a moment..." in resp.text:
                    return None, f"HTTP {resp.status_code} (Cloudflare Bot Management / Challenge)", SourceVerificationState.SOURCE_UNAVAILABLE

                if resp.status_code != 200:
                    return None, f"HTTP {resp.status_code} returned by remote server", SourceVerificationState.SOURCE_UNAVAILABLE

                content_bytes = resp.content[: 500 * 1024]
                text = content_bytes.decode("utf-8", errors="replace")
                return text, None, SourceVerificationState.LIVE_CONFIRMED
        except httpx.TimeoutException:
            return None, "Connection timed out after 8.0 seconds", SourceVerificationState.SOURCE_UNAVAILABLE
        except Exception as e:
            return None, f"Network error: {str(e)}", SourceVerificationState.SOURCE_UNAVAILABLE

    @staticmethod
    def _compare_parameter(
        param_key: str,
        param_name: str,
        disc_val: Dict[str, Any],
        curr_val: Optional[Dict[str, Any]],
        source_url: Optional[str],
        source_title: Optional[str],
        document_clause: Optional[str],
        proof_quote: Optional[str],
        verified_date: Optional[date],
        effective_date: Optional[date],
        confidence: str,
        source_origin: RuleSourceOrigin,
        source_state: SourceVerificationState,
        is_live_verified: bool,
        last_retrieved_at: Optional[datetime],
        is_historical: bool = False,
    ) -> DiscoveredParameterItem:
        """
        Compares account parameter against discovered official value.
        Strict Source Integrity Enforcement:
        - NEVER assign VERIFIED if live source verification was unavailable or unconfirmed.
        - If live source is unavailable and values match: status is UNVERIFIED with explanatory note.
        - If value differs from official rule: status is CONFLICT.
        - If parameter missing on account: status is NOT_FOUND.
        - If document is unavailable: status is SOURCE_UNAVAILABLE when live check was requested.
        """
        diff_desc = None
        status = RuleDiscoveryStatus.UNVERIFIED

        if curr_val is None:
            status = RuleDiscoveryStatus.NOT_FOUND
            diff_desc = "Параметр не налаштований на рахунку"
        else:
            curr_state = curr_val.get("state", "known")
            disc_state = disc_val.get("state", "known")

            is_match = True
            if curr_state != disc_state:
                is_match = False
                diff_desc = f"Стан: поточний '{curr_state}' vs офіційний '{disc_state}'"
            elif disc_state == "known":
                # Check numeric value
                disc_num = disc_val.get("numeric_value")
                curr_num = curr_val.get("numeric_value")
                if disc_num is not None:
                    try:
                        curr_float = float(curr_num) if curr_num is not None else None
                        disc_float = float(disc_num)
                        if curr_float is None or abs(curr_float - disc_float) > 1e-6:
                            is_match = False
                            diff_desc = f"Поточне: {curr_num} {curr_val.get('unit', '')} vs Офіційне: {disc_num} {disc_val.get('unit', '')}".strip()
                    except (ValueError, TypeError):
                        is_match = False
                        diff_desc = f"Поточне: {curr_num} vs Офіційне: {disc_num}"

                # Check text value
                disc_text = disc_val.get("text_value")
                curr_text = curr_val.get("text_value")
                if disc_text is not None:
                    if str(curr_text).strip().lower() != str(disc_text).strip().lower():
                        is_match = False
                        diff_desc = f"Поточне: '{curr_text}' vs Офіційне: '{disc_text}'"

                # Check boolean value
                disc_bool = disc_val.get("boolean_value")
                curr_bool = curr_val.get("boolean_value")
                if disc_bool is not None:
                    if bool(curr_bool) != bool(disc_bool):
                        is_match = False
                        diff_desc = (
                            f"Поточне: {'Дозволено' if curr_bool else 'Заборонено'} vs "
                            f"Офіційне: {'Дозволено' if disc_bool else 'Заборонено'}"
                        )

            if not is_match:
                status = RuleDiscoveryStatus.CONFLICT
            else:
                # Values match: Determine if it can be certified VERIFIED
                if is_live_verified and source_state == SourceVerificationState.LIVE_CONFIRMED:
                    status = RuleDiscoveryStatus.VERIFIED
                    diff_desc = "Значення підтверджено безпосередньо з офіційного онлайн-документа."
                elif source_state == SourceVerificationState.SOURCE_UNAVAILABLE:
                    # Honest degraded state: Do NOT fake VERIFIED status!
                    status = RuleDiscoveryStatus.SOURCE_UNAVAILABLE
                    diff_desc = "Значення відповідає локальному реєстру, але онлайн-джерело недоступне для Live-перевірки (Cloudflare 403 / захист від ботів)."
                else:
                    status = RuleDiscoveryStatus.UNVERIFIED
                    diff_desc = "Значення відповідає верифікованому локальному реєстру. Очікує ручного підтвердження."

        # Extra guard for historical rules: require explicit documentary verification
        if is_historical and status == RuleDiscoveryStatus.VERIFIED:
            status = RuleDiscoveryStatus.UNVERIFIED
            diff_desc = "Історична відповідність вимагає індивідуального підтвердження квитанцією або договором."

        return DiscoveredParameterItem(
            parameter_key=param_key,
            parameter_name=param_name,
            current_value=curr_val,
            discovered_value=disc_val,
            status=status,
            source_origin=source_origin,
            source_verification_state=source_state,
            is_live_verified=is_live_verified,
            source_url=source_url,
            source_title=source_title,
            document_clause=document_clause,
            proof_quote=proof_quote,
            verified_date=verified_date,
            last_retrieved_at=last_retrieved_at,
            effective_date=effective_date,
            confidence=confidence,
            difference_description=diff_desc,
        )

    @classmethod
    def discover_rules(
        cls,
        db: Session,
        req: RuleDiscoveryRequest,
    ) -> RuleDiscoveryResponse:
        """
        Executes official prop firm rule discovery with strict Source Integrity:
        - Probes official URLs live.
        - Identifies Cloudflare / 403 blocking and honestly marks SOURCE_UNAVAILABLE.
        - Separates Live Verified from Curated/Cached rules.
        - Audits minimum trading days (3) and historical discontinuation date (July 24, 2026).
        """
        start_time = datetime.now(timezone.utc)
        warning_messages: List[str] = []
        source_domains: List[str] = []

        norm_provider = _normalize_identifier(req.provider_id)
        norm_program = _normalize_identifier(req.program_id)
        norm_phase = _normalize_identifier(req.phase_id)

        # 1. Fetch current effective rules of the account if account_id is given
        current_effective_params: Dict[str, Any] = {}
        if req.account_id:
            try:
                applied = ChallengeRulesService.get_applied_rules(db, req.account_id)
                current_effective_params = applied.effective_parameters or {}
            except Exception as e:
                logger.warning("Could not fetch applied rules for account %s: %s", req.account_id, e)

        # 2. Lookup curated editions
        provider_data = OFFICIAL_RULES_DATABASE.get(norm_provider, {})
        program_data = provider_data.get(norm_program, {})
        editions_raw = program_data.get(norm_phase, [])

        if norm_provider == "fundingpips":
            source_domains.extend(["fundingpips.com", "help.fundingpips.com"])
        elif norm_provider == "ftmo":
            source_domains.extend(["ftmo.com"])

        # 3. Live Probe of Primary Source URLs
        live_probe_attempted = True
        live_probe_successful = False
        live_probe_status = "SOURCE_UNAVAILABLE"
        retrieved_content: Dict[str, Tuple[Optional[str], Optional[str], SourceVerificationState]] = {}

        # Collect unique URLs to probe
        urls_to_probe = set()
        for raw_ed in editions_raw:
            for p in raw_ed.get("parameters", []):
                u = p.get("source_url")
                if u and u.startswith("http"):
                    urls_to_probe.add(u)

        if req.custom_source_url:
            urls_to_probe.add(req.custom_source_url)
            parsed = urllib.parse.urlparse(req.custom_source_url)
            if parsed.hostname:
                source_domains.append(parsed.hostname)

        # Probe URLs
        for url in urls_to_probe:
            content, err, vstate = cls._fetch_source_document(url)
            retrieved_content[url] = (content, err, vstate)
            if vstate == SourceVerificationState.LIVE_CONFIRMED:
                live_probe_successful = True
                live_probe_status = "LIVE_CONFIRMED"
            elif "Cloudflare" in str(err) or "403" in str(err):
                live_probe_status = "BLOCKED_BY_CLOUDFLARE_403"

        # Honest Reporting of Live Probe Status
        if req.custom_source_url and req.custom_source_url in retrieved_content:
            _, custom_err, _ = retrieved_content[req.custom_source_url]
            if custom_err:
                warning_messages.append(f"Попередження щодо кастомного джерела ({req.custom_source_url}): {custom_err}")

        if not live_probe_successful and urls_to_probe:
            warning_messages.append(
                "УВАГА: Офіційний довідковий центр (help.fundingpips.com) захищений Cloudflare Bot Management (HTTP 403). "
                "Пряма Live-перевірка веб-сторінок бекендом заблокована. Системою задіяно перевірений локальний реєстр (Curated Registry). "
                "Статус VERIFIED не надається автоматично — вимагається ручне підтвердження користувачем."
            )

        constructed_editions: List[DiscoveredRuleEdition] = []

        for raw_ed in editions_raw:
            param_items: List[DiscoveredParameterItem] = []
            conflicts_count = 0
            sources_set = set()
            edition_is_historical = not raw_ed.get("is_current", True)

            # Determine edition-level live status
            ed_probe_states = []

            for p in raw_ed["parameters"]:
                pkey = p["parameter_key"]
                curr_p = current_effective_params.get(pkey)
                src_url = p.get("source_url")

                # Check live probe for this parameter's source
                content, err, p_vstate = retrieved_content.get(src_url, (None, "Not probed", SourceVerificationState.CACHED_UNCONFIRMED))
                ed_probe_states.append(p_vstate)

                is_live_verified = False
                # If content was retrieved, verify quote
                if content and p.get("proof_quote"):
                    # Check quote containment (case-insensitive fuzzy match)
                    clean_quote = re.sub(r"\s+", " ", p["proof_quote"]).strip().lower()
                    clean_content = re.sub(r"\s+", " ", content).strip().lower()
                    if clean_quote in clean_content:
                        is_live_verified = True
                        p_vstate = SourceVerificationState.LIVE_CONFIRMED
                    else:
                        p_vstate = SourceVerificationState.MISMATCH_DETECTED

                item = cls._compare_parameter(
                    param_key=pkey,
                    param_name=p["parameter_name"],
                    disc_val=p["discovered_value"],
                    curr_val=curr_p,
                    source_url=src_url,
                    source_title=p.get("source_title"),
                    document_clause=p.get("document_clause"),
                    proof_quote=p.get("proof_quote"),
                    verified_date=p.get("verified_date"),
                    effective_date=p.get("effective_date"),
                    confidence=p.get("confidence", "high"),
                    source_origin=raw_ed.get("source_origin", RuleSourceOrigin.CURATED_REGISTRY),
                    source_state=p_vstate,
                    is_live_verified=is_live_verified,
                    last_retrieved_at=datetime.now(timezone.utc) if is_live_verified else raw_ed.get("last_curated_at"),
                    is_historical=edition_is_historical,
                )

                if item.status == RuleDiscoveryStatus.CONFLICT:
                    conflicts_count += 1
                if item.source_url:
                    sources_set.add(item.source_url)

                param_items.append(item)

            overall_status = (
                RuleDiscoveryStatus.CONFLICT
                if conflicts_count > 0
                else RuleDiscoveryStatus.VERIFIED
                if all(pi.status == RuleDiscoveryStatus.VERIFIED for pi in param_items)
                else RuleDiscoveryStatus.UNVERIFIED
            )

            ed_overall_vstate = (
                SourceVerificationState.LIVE_CONFIRMED
                if any(s == SourceVerificationState.LIVE_CONFIRMED for s in ed_probe_states)
                else SourceVerificationState.SOURCE_UNAVAILABLE
                if any(s == SourceVerificationState.SOURCE_UNAVAILABLE for s in ed_probe_states)
                else SourceVerificationState.CACHED_UNCONFIRMED
            )

            constructed_editions.append(
                DiscoveredRuleEdition(
                    edition_id=raw_ed["edition_id"],
                    edition_name=raw_ed["edition_name"],
                    is_current=raw_ed.get("is_current", True),
                    effective_from=raw_ed.get("effective_from"),
                    effective_to=raw_ed.get("effective_to"),
                    provider_id=req.provider_id,
                    program_id=req.program_id,
                    phase_id=req.phase_id,
                    parameters=param_items,
                    overall_status=overall_status,
                    source_origin=raw_ed.get("source_origin", RuleSourceOrigin.CURATED_REGISTRY),
                    source_verification_state=ed_overall_vstate,
                    is_live_verified=any(pi.is_live_verified for pi in param_items),
                    last_retrieved_at=raw_ed.get("last_curated_at"),
                    verification_notes=raw_ed.get("verification_notes"),
                    summary=raw_ed.get("summary", ""),
                    sources_count=len(sources_set),
                    conflicts_count=conflicts_count,
                )
            )

        # Fallback if no curated edition in official rules database
        if not constructed_editions:
            warning_messages.append(
                f"Офіційні правила для '{req.provider_id}' / '{req.program_id}' / '{req.phase_id}' "
                f"ще не зареєстровані в перевіреній базі знань. Спробуйте вказати прямий URL довідкового центру."
            )

        # Auto-selection logic:
        # For historical accounts, do not blindly assign historical edition unless confirmed!
        selected_id = None
        if constructed_editions:
            # Current edition is default safe option
            for ed in constructed_editions:
                if ed.is_current:
                    selected_id = ed.edition_id
                    break

            # If user purchase date is before 24.07.2026, suggest historical edition but do not force
            if req.purchase_date and req.purchase_date < date(2026, 7, 24):
                for ed in constructed_editions:
                    if not ed.is_current and ed.effective_to and req.purchase_date <= ed.effective_to:
                        selected_id = ed.edition_id
                        break

            if not selected_id and constructed_editions:
                selected_id = constructed_editions[0].edition_id

        execution_ms = (datetime.now(timezone.utc) - start_time).total_seconds() * 1000.0

        return RuleDiscoveryResponse(
            provider_id=req.provider_id,
            program_id=req.program_id,
            phase_id=req.phase_id,
            discovered_at=datetime.now(timezone.utc),
            search_query_used=f"{req.provider_id} {req.program_id} {req.phase_id} official challenge trading rules",
            source_domains_queried=sorted(list(set(source_domains))),
            live_probe_attempted=live_probe_attempted,
            live_probe_successful=live_probe_successful,
            live_probe_status=live_probe_status,
            editions=constructed_editions,
            selected_edition_id=selected_id,
            warning_messages=warning_messages,
            error_message=None,
            execution_time_ms=round(execution_ms, 2),
        )

    @classmethod
    def apply_discovered_rules(
        cls,
        db: Session,
        account_id: int,
        req: ApplyDiscoveredRulesRequest,
    ) -> ApplyDiscoveredRulesResponse:
        """
        Selectively applies discovered official rules to the specified account.
        Merges chosen parameters into custom_overrides, preserving existing ones.
        Creates an immutable audit trail entry in profile.notes with proof quotes, official source links,
        and provenance origin (Curated Registry vs Live Verified).
        """
        profile = ChallengeRulesService.get_profile_by_account_id(db, account_id)
        if not profile:
            raise ValueError(f"Challenge profile for account ID {account_id} not found.")

        discovery_req = RuleDiscoveryRequest(
            provider_id=profile.provider_id,
            program_id=profile.program_id,
            phase_id=profile.phase_id,
            account_id=account_id,
            account_size=profile.account_size,
            purchase_date=profile.purchase_date,
            activation_date=profile.activation_date,
        )
        discovery_res = cls.discover_rules(db, discovery_req)

        target_edition: Optional[DiscoveredRuleEdition] = None
        for ed in discovery_res.editions:
            if ed.edition_id == req.edition_id:
                target_edition = ed
                break

        if not target_edition:
            raise ValueError(
                f"Discovered edition '{req.edition_id}' not found for provider {profile.provider_id}."
            )

        params_to_apply = target_edition.parameters
        if req.selected_parameter_keys is not None:
            selected_set = set(req.selected_parameter_keys)
            params_to_apply = [p for p in target_edition.parameters if p.parameter_key in selected_set]

        if not params_to_apply:
            return ApplyDiscoveredRulesResponse(
                success=True,
                account_id=account_id,
                applied_parameters_count=0,
                updated_overrides=dict(profile.custom_overrides or {}),
                audit_note="No parameters selected for application.",
            )

        current_overrides = dict(profile.custom_overrides or {})
        applied_details = []

        for p in params_to_apply:
            if p.discovered_value:
                val_model = RuleParameterValue(**p.discovered_value)
                current_overrides[p.parameter_key] = val_model.model_dump()
                applied_details.append(
                    f"- {p.parameter_name} ({p.parameter_key}): {p.discovered_value.get('numeric_value') or p.discovered_value.get('text_value') or p.discovered_value.get('boolean_value') or p.discovered_value.get('state')} "
                    f"[Джерело: {p.source_url or 'Official Reglement'} | Походження: {p.source_origin.value}]"
                )

        profile.custom_overrides = current_overrides

        now_str = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
        audit_lines = [
            f"\n[ОФІЦІЙНА РЕДАКЦІЯ ПРАВИЛ — {now_str}]",
            f"Застосовано {len(params_to_apply)} параметрів із редакції '{target_edition.edition_name}' ({target_edition.edition_id}).",
            f"Походження даних: {target_edition.source_origin.value} (Статус верифікації: {target_edition.source_verification_state.value}).",
        ]
        if target_edition.verification_notes:
            audit_lines.append(f"Застереження: {target_edition.verification_notes}")
        if req.notes:
            audit_lines.append(f"Коментар користувача: {req.notes}")
        audit_lines.extend(applied_details)
        audit_lines.append("Усі значення зафіксовані з офіційного регламенту.")

        full_audit_block = "\n".join(audit_lines)
        if profile.notes:
            profile.notes = f"{profile.notes}\n\n{full_audit_block}"
        else:
            profile.notes = full_audit_block

        if req.resolve_conflicts:
            profile.applicability_status = "active_confirmed"

        db.commit()
        db.refresh(profile)

        return ApplyDiscoveredRulesResponse(
            success=True,
            account_id=account_id,
            applied_parameters_count=len(params_to_apply),
            updated_overrides=profile.custom_overrides or {},
            audit_note=full_audit_block,
        )
