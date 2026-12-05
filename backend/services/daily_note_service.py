import calendar
from datetime import date, datetime, timezone
from typing import List, Dict, Optional, Tuple, Set, Any
from sqlalchemy.orm import Session
from sqlalchemy import func

from backend.models.daily_note import DailyTradingNote
from backend.models.trade import Execution
from backend.schemas.daily_note import DailyNoteResponse, DailyNoteDayStats
from backend.services.provenance_service import get_execution_ids_for_source
from backend.services.calculation_service import classify_financial_result


def get_day_stats_for_dates(db: Session, target_dates: List[date]) -> Dict[date, DailyNoteDayStats]:
    """
    Computes daily performance stats strictly from Native executions across All Accounts
    for the specified list of dates.
    Uses Execution.exit_date. If exit_date is missing, it is not included in the date stats.
    """
    if not target_dates:
        return {}

    native_ids = get_execution_ids_for_source(db, "native")
    if native_ids is not None and len(native_ids) == 0:
        return {d: DailyNoteDayStats() for d in target_dates}

    query = db.query(
        Execution.exit_date,
        Execution.realized_r,
        Execution.result
    ).filter(
        Execution.exit_date.in_(target_dates)
    )

    if native_ids is not None:
        query = query.filter(Execution.id.in_(native_ids))

    records = query.all()

    stats_by_date: Dict[date, Dict[str, Any]] = {
        d: {"net_r": 0.0, "trades_count": 0, "wins": 0, "losses": 0, "be": 0}
        for d in target_dates
    }

    for ex_date, r_val, res_str in records:
        if ex_date not in stats_by_date:
            continue
        day_slot = stats_by_date[ex_date]
        day_slot["trades_count"] += 1

        if r_val is not None:
            day_slot["net_r"] += r_val
            classified = classify_financial_result(r_val)
            if classified == "Win":
                day_slot["wins"] += 1
            elif classified == "Lose":
                day_slot["losses"] += 1
            elif classified == "BE":
                day_slot["be"] += 1
        else:
            if res_str == "Win":
                day_slot["wins"] += 1
            elif res_str == "Lose":
                day_slot["losses"] += 1
            elif res_str == "BE":
                day_slot["be"] += 1

    result_map: Dict[date, DailyNoteDayStats] = {}
    for d, st in stats_by_date.items():
        result_map[d] = DailyNoteDayStats(
            net_r=round(st["net_r"], 2),
            trades_count=st["trades_count"],
            wins=st["wins"],
            losses=st["losses"],
            be=st["be"],
            scope="Native executions • All Accounts"
        )

    return result_map


def get_daily_notes(
    db: Session,
    month: Optional[str] = None,
    from_date: Optional[date] = None,
    to_date: Optional[date] = None,
    search: Optional[str] = None,
    limit: int = 50,
    offset: int = 0
) -> Tuple[List[DailyNoteResponse], int]:
    """
    Retrieves daily notes with optional month, range, or text search filtering.
    Sorted descending by note_date.
    """
    query = db.query(DailyTradingNote)

    if month:
        try:
            parts = month.strip().split("-")
            year = int(parts[0])
            m = int(parts[1])
            _, last_day = calendar.monthrange(year, m)
            start_dt = date(year, m, 1)
            end_dt = date(year, m, last_day)
            query = query.filter(DailyTradingNote.note_date >= start_dt, DailyTradingNote.note_date <= end_dt)
        except Exception:
            pass

    if from_date:
        query = query.filter(DailyTradingNote.note_date >= from_date)

    if to_date:
        query = query.filter(DailyTradingNote.note_date <= to_date)

    if search and search.strip():
        search_term = f"%{search.strip()}%"
        query = query.filter(DailyTradingNote.content.ilike(search_term))

    total = query.count()
    notes = query.order_by(DailyTradingNote.note_date.desc()).offset(offset).limit(limit).all()

    note_dates = [n.note_date for n in notes]
    stats_map = get_day_stats_for_dates(db, note_dates)

    items: List[DailyNoteResponse] = []
    for n in notes:
        d_stats = stats_map.get(n.note_date, DailyNoteDayStats())
        items.append(
            DailyNoteResponse(
                id=n.id,
                note_date=n.note_date,
                content=n.content,
                created_at=n.created_at,
                updated_at=n.updated_at,
                day_stats=d_stats
            )
        )

    return items, total


def get_daily_note_by_date(db: Session, target_date: date) -> Optional[DailyNoteResponse]:
    """
    Retrieves a single daily note for the specified date, along with its day stats.
    """
    note = db.query(DailyTradingNote).filter(DailyTradingNote.note_date == target_date).first()
    if not note:
        return None

    stats_map = get_day_stats_for_dates(db, [target_date])
    d_stats = stats_map.get(target_date, DailyNoteDayStats())

    return DailyNoteResponse(
        id=note.id,
        note_date=note.note_date,
        content=note.content,
        created_at=note.created_at,
        updated_at=note.updated_at,
        day_stats=d_stats
    )


def upsert_daily_note(db: Session, target_date: date, content: str) -> DailyNoteResponse:
    """
    Performs an idempotent upsert of a daily note for target_date.
    """
    note = db.query(DailyTradingNote).filter(DailyTradingNote.note_date == target_date).first()
    if note:
        note.content = content
        note.updated_at = datetime.now(timezone.utc)
    else:
        note = DailyTradingNote(
            note_date=target_date,
            content=content
        )
        db.add(note)

    db.commit()
    db.refresh(note)

    stats_map = get_day_stats_for_dates(db, [target_date])
    d_stats = stats_map.get(target_date, DailyNoteDayStats())

    return DailyNoteResponse(
        id=note.id,
        note_date=note.note_date,
        content=note.content,
        created_at=note.created_at,
        updated_at=note.updated_at,
        day_stats=d_stats
    )


def delete_daily_note(db: Session, target_date: date) -> bool:
    """
    Deletes the daily note for target_date if it exists.
    """
    note = db.query(DailyTradingNote).filter(DailyTradingNote.note_date == target_date).first()
    if not note:
        return False
    db.delete(note)
    db.commit()
    return True
