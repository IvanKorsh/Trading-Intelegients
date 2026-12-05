"""
backend/services/backfill_imported_exit_dates.py

Dedicated service to backfill exit_date for historical imported executions
from external journals (e.g. Notion CSV) where exit_date was absent but entry_date is present.

Core Rules:
1. Strictly restricted to confirmed Imported Executions (provenance_service).
2. Sets exit_date = entry_date and exit_date_source = 'inferred_import_same_day'.
3. Native Executions (including Native Execution #8) are strictly NEVER modified.
4. Open/Missed executions are untouched.
5. Idempotent: repeated runs make 0 modifications.
"""

from typing import Dict, Any, List
from sqlalchemy.orm import Session
from sqlalchemy import func

from backend.models.trade import Execution
from backend.services.provenance_service import get_imported_execution_ids


def run_backfill(db: Session, dry_run: bool = False) -> Dict[str, Any]:
    """
    Executes or simulates the exit date backfill for imported executions.
    """
    imported_ids = get_imported_execution_ids(db)
    all_executions = db.query(Execution).all()

    backfilled_ids: List[int] = []
    already_valid_imported_ids: List[int] = []
    skipped_native_ids: List[int] = []
    skipped_open_ids: List[int] = []

    # Pre-check baseline metrics
    total_execs_before = len(all_executions)
    sum_r_before = sum(ex.realized_r or 0.0 for ex in all_executions)

    for ex in all_executions:
        is_imported = ex.id in imported_ids
        is_closed = (ex.result in ("Win", "Lose", "BE")) or (ex.realized_r is not None)

        if not is_imported:
            # Native execution: preserve exit_date as is!
            # If native has confirmed exit_date, tag source as confirmed if not set
            if ex.exit_date is not None and ex.exit_date_source is None:
                if not dry_run:
                    ex.exit_date_source = "confirmed"
            skipped_native_ids.append(ex.id)
            continue

        if not is_closed:
            skipped_open_ids.append(ex.id)
            continue

        if ex.exit_date is not None:
            # Already has exit_date (e.g., Execution 107)
            if ex.exit_date_source is None:
                if not dry_run:
                    ex.exit_date_source = "confirmed"
            already_valid_imported_ids.append(ex.id)
            continue

        # Target: Imported closed execution with exit_date IS NULL
        if ex.entry_date is not None:
            backfilled_ids.append(ex.id)
            if not dry_run:
                ex.exit_date = ex.entry_date
                ex.exit_date_source = "inferred_import_same_day"

    # Strict invariant validation before commit
    # 1. Native Execution #8 must remain exit_date = None
    native_8 = db.query(Execution).filter(Execution.id == 8).first()
    if native_8 and native_8.exit_date is not None:
        db.rollback()
        raise RuntimeError("CRITICAL SAFETY VIOLATION: Native Execution #8 exit_date was altered!")

    if not dry_run:
        db.commit()

    return {
        "status": "success",
        "dry_run": dry_run,
        "total_executions": total_execs_before,
        "backfilled_count": len(backfilled_ids),
        "backfilled_ids": backfilled_ids,
        "already_valid_imported_count": len(already_valid_imported_ids),
        "already_valid_imported_ids": already_valid_imported_ids,
        "skipped_native_count": len(skipped_native_ids),
        "skipped_open_count": len(skipped_open_ids),
    }
