"""
backend/services/provenance_service.py

Unified execution provenance classification and filtering service for Trading Intelligence V2.
Classifies every execution deterministically into:
- 'native': created directly in V2 journal/terminal without import provenance
- 'imported': imported from historical sources (e.g. Notion CSV/PDF import batch)
- 'unknown': provenance cannot be verified (never assumed to be native)
"""

from typing import Dict, List, Set, Optional, Tuple, Any
from sqlalchemy.orm import Session
from sqlalchemy import or_, and_, not_

from backend.models.trade import Execution, TradingIdea
from backend.models.import_batch import ImportRecord, ImportBatch


def get_imported_execution_ids(db: Session) -> Set[int]:
    """
    Returns the set of execution IDs that have confirmed import provenance
    from completed import batches.
    Handles both direct execution links (created_execution_id) and
    idea-level links (created_idea_id with NULL created_execution_id, e.g. Row 97).
    """
    records = (
        db.query(
            ImportRecord.created_execution_id,
            ImportRecord.created_idea_id
        )
        .join(ImportBatch, ImportRecord.batch_id == ImportBatch.id)
        .filter(
            ImportBatch.status == "completed",
            ImportRecord.status == "imported"
        )
        .all()
    )

    imported_ids: Set[int] = set()
    idea_only_ids: Set[int] = set()

    for exec_id, idea_id in records:
        if exec_id is not None:
            imported_ids.add(exec_id)
        elif idea_id is not None:
            idea_only_ids.add(idea_id)

    # For import records linked only to ideas, resolve all executions under those ideas
    if idea_only_ids:
        idea_execs = (
            db.query(Execution.id)
            .filter(Execution.idea_id.in_(idea_only_ids))
            .all()
        )
        for (eid,) in idea_execs:
            imported_ids.add(eid)

    return imported_ids


def get_imported_idea_ids(db: Session) -> Set[int]:
    """
    Returns the set of trading idea IDs that have confirmed import provenance
    from completed import batches.
    """
    records = (
        db.query(ImportRecord.created_idea_id)
        .join(ImportBatch, ImportRecord.batch_id == ImportBatch.id)
        .filter(
            ImportBatch.status == "completed",
            ImportRecord.status == "imported",
            ImportRecord.created_idea_id.isnot(None)
        )
        .all()
    )
    return set(r[0] for r in records if r[0] is not None)


def classify_execution(execution: Execution, idea: Optional[TradingIdea], imported_exec_ids: Set[int]) -> str:
    """
    Determines single execution provenance: 'imported', 'native', or 'unknown'.
    """
    if execution.id in imported_exec_ids:
        return "imported"

    # If execution has no idea or parent idea is missing, cannot confirm native
    if not idea:
        return "unknown"

    # If parent idea starts with import prefix or has corrupt provenance
    if idea.client_id and str(idea.client_id).startswith("imp_"):
        # Belongs to imported idea but was not in completed import batch
        return "unknown"

    # Valid native execution
    return "native"


def classify_all_executions(db: Session) -> Dict[str, List[int]]:
    """
    Categorizes all executions in the database into 'native', 'imported', and 'unknown'.
    """
    imported_exec_ids = get_imported_execution_ids(db)
    executions = db.query(Execution).all()
    ideas = {i.id: i for i in db.query(TradingIdea).all()}

    classification: Dict[str, List[int]] = {
        "native": [],
        "imported": [],
        "unknown": []
    }

    for ex in executions:
        parent_idea = ideas.get(ex.idea_id)
        prov = classify_execution(ex, parent_idea, imported_exec_ids)
        classification[prov].append(ex.id)

    return classification


def get_execution_ids_for_source(db: Session, trade_source: str) -> Optional[Set[int]]:
    """
    Returns the set of execution IDs corresponding to the requested trade_source:
    - 'native': strictly confirmed native executions
    - 'imported': strictly confirmed imported executions
    - 'all': None (meaning no provenance filtering needed)
    """
    norm_source = (trade_source or "native").lower().strip()
    if norm_source == "all":
        return None

    classified = classify_all_executions(db)
    if norm_source == "imported":
        return set(classified["imported"])
    elif norm_source == "native":
        return set(classified["native"])
    elif norm_source == "unknown":
        return set(classified["unknown"])

    # Fallback to native
    return set(classified["native"])


def get_idea_ids_for_source(db: Session, trade_source: str) -> Optional[Set[int]]:
    """
    Returns the set of trading idea IDs corresponding to the requested trade_source:
    - 'native': ideas whose executions are native (or native ideas without imports)
    - 'imported': ideas with confirmed import provenance
    - 'all': None (no filtering needed)
    """
    norm_source = (trade_source or "native").lower().strip()
    if norm_source == "all":
        return None

    imported_idea_ids = get_imported_idea_ids(db)
    all_ideas = db.query(TradingIdea.id, TradingIdea.client_id).all()

    if norm_source == "imported":
        return imported_idea_ids
    elif norm_source == "native":
        native_ids = set()
        for i_id, c_id in all_ideas:
            if i_id not in imported_idea_ids:
                if not (c_id and str(c_id).startswith("imp_")):
                    native_ids.add(i_id)
        return native_ids

    return None
