from typing import Optional, Tuple, Any
from datetime import date
from sqlalchemy import case, and_, or_
from backend.models.trade import Execution
from backend.models.import_batch import ImportRecord

def resolve_effective_analytics_date(
    exit_date: Optional[date],
    entry_date: Optional[date],
    is_imported: bool,
    result: Optional[str],
    idea_status: Optional[str] = "closed",
    realized_r: Optional[float] = None,
    exit_date_source: Optional[str] = None,
) -> Tuple[Optional[date], str]:
    """
    Standardized helper to resolve the effective analytics date of a trade according to
    the strict three-tier precedence rules:

    Priority 1 (Actual Exit Date):
      If Execution has a valid exit_date and is not an inferred same-day import, use it. Source: "exit_date".

    Priority 2 (Historical Trade Date Fallback):
      If Execution is verified as imported from an external historical journal (ImportRecord),
      or has exit_date_source == "inferred_import_same_day",
      is closed (result in Win/Lose/BE/Unspecified with R, and not open/planned),
      use exit_date or entry_date.
      Source: "historical_trade_date".

    Priority 3 (Undefined / Excluded):
      If no confirmed date exists, or if the trade is open, or if it is a regular native trade
      without exit_date, return None. Do NOT invent dates or times.
      Source: "missing".
    """
    if exit_date_source == "inferred_import_same_day":
        return exit_date or entry_date, "historical_trade_date"

    # Priority 1: Confirmed actual exit date
    if exit_date is not None:
        return exit_date, "exit_date"

    # Strict check: Never apply fallback to OPEN executions
    is_open_execution = (result == "Open") or (result == "Unspecified" and realized_r is None)
    if is_open_execution:
        return None, "missing"

    # Priority 2: Historical imported closed execution with entry date
    is_closed_execution = (result in ("Win", "Lose", "BE")) or (realized_r is not None)
    if is_imported and is_closed_execution and entry_date is not None:
        return entry_date, "historical_trade_date"

    # Priority 3: Native trades without exit_date or missing entry_date
    return None, "missing"


def get_effective_date_sql_expressions():
    """
    Returns (effective_exit_date_expr, date_source_expr) for use in SQLAlchemy queries
    where ImportRecord is outer-joined on created_execution_id and status='imported'.
    """
    effective_exit_date_expr = case(
        (Execution.exit_date.isnot(None), Execution.exit_date),
        (
            and_(
                ImportRecord.id.isnot(None),
                Execution.result.in_(["Win", "Lose", "BE", "Unspecified"]),
                Execution.entry_date.isnot(None),
            ),
            Execution.entry_date,
        ),
        else_=None,
    )

    date_source_expr = case(
        (Execution.exit_date_source == "inferred_import_same_day", "historical_trade_date"),
        (Execution.exit_date.isnot(None), "exit_date"),
        (
            and_(
                ImportRecord.id.isnot(None),
                Execution.result.in_(["Win", "Lose", "BE", "Unspecified"]),
                Execution.entry_date.isnot(None),
            ),
            "historical_trade_date",
        ),
        else_="missing",
    )

    return effective_exit_date_expr, date_source_expr
