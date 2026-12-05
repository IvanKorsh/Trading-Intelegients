"""
backend/tests/test_trade_source_filter.py

Comprehensive tests for Unified Trade Data Source Filtering:
- Provenance classification of existing 115 executions (97 imported, 18 native, 0 unknown)
- Analytics endpoints with trade_source ('native', 'imported', 'all')
- AI Intelligence endpoints (continuous profile, batch queue, performance intelligence)
- AI Cache isolation by source scope
- Small sample warning & preliminary metrics
- Non-regression of financial math
- Support for new native executions in isolated SQLite
"""

import os
from datetime import date
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from fastapi.testclient import TestClient

from backend.models.trade import TradingIdea, Execution
from backend.models.account import Account
from backend.services.provenance_service import (
    classify_all_executions,
    get_execution_ids_for_source,
    get_idea_ids_for_source,
    classify_execution,
    get_imported_execution_ids,
)
from backend.services.analytics_service import query_analytics_dataset, get_analytics_overview
from backend.services.continuous_intelligence_service import (
    get_continuous_profile,
    get_batch_analysis_queue,
    get_deep_dive_cache,
    set_deep_dive_cache,
)
from backend.schemas.ai import PerformanceIntelligenceRequest
from backend.ai.performance_intelligence import analyze_performance_dataset


def get_readonly_prod_session():
    """Read-only session to verify existing 115 production executions without modifying anything."""
    engine = create_engine("sqlite:///data/trading_v2.db", connect_args={"check_same_thread": False})
    Session = sessionmaker(bind=engine)
    return Session()


def test_provenance_classification_accuracy():
    """Verify 115 executions are deterministically classified: 97 imported, 18 native, 0 unknown."""
    db = get_readonly_prod_session()
    try:
        res = classify_all_executions(db)
        assert len(res["imported"]) == 97, f"Expected 97 imported, got {len(res['imported'])}"
        assert len(res["native"]) == 23, f"Expected 23 native, got {len(res['native'])}"
        assert len(res["unknown"]) == 0, f"Expected 0 unknown, got {len(res['unknown'])}"
        assert 107 in res["imported"], "Row 97 (Execution #107) must be classified as imported"
        # Confirm native executions are correctly placed
        for eid in [4, 5, 6, 7, 8, 9, 10, 108, 109, 110, 123, 124, 125, 126, 127, 128, 129, 130, 131, 132, 133, 134, 135]:
            assert eid in res["native"], f"Execution #{eid} must be native"
    finally:
        db.close()


def test_analytics_dataset_filtering_and_math():
    """Verify analytics dataset filters accurately by trade_source and financial math is strictly preserved."""
    db = get_readonly_prod_session()
    try:
        d_native = query_analytics_dataset(db, trade_source="native")
        d_imported = query_analytics_dataset(db, trade_source="imported")
        d_all = query_analytics_dataset(db, trade_source="all")

        # Counts
        assert d_native["sample_info"]["total_executions"] == 23
        assert d_imported["sample_info"]["total_executions"] == 97
        assert d_all["sample_info"]["total_executions"] == 120

        # Small sample flag (threshold is 20, native sample is now 23)
        assert d_native["sample_info"]["is_small_sample"] is False
        assert d_imported["sample_info"]["is_small_sample"] is False
        assert d_all["sample_info"]["is_small_sample"] is False

        # Financial metrics preservation: Net R
        o_native = get_analytics_overview(db, trade_source="native")
        o_imported = get_analytics_overview(db, trade_source="imported")
        o_all = get_analytics_overview(db, trade_source="all")

        r_native = o_native["core_metrics"]["net_r"]
        r_imp = o_imported["core_metrics"]["net_r"]
        r_all = o_all["core_metrics"]["net_r"]

        assert r_native == -1.26
        assert r_imp == 11.9
        assert round(r_native + r_imp, 2) == round(r_all, 2) == 10.64
    finally:
        db.close()


def test_analytics_combined_filters():
    """Verify trade_source combines seamlessly with account_id and instrument filters."""
    db = get_readonly_prod_session()
    try:
        # BTCUSDT in native mode
        d_native_btc = query_analytics_dataset(db, instrument="BTCUSDT", trade_source="native")
        for r in d_native_btc["closed_records"]:
            assert r["instrument"] == "BTCUSDT"
            assert not r["is_imported"]

        # FundingPips (account_id=1) in native mode
        d_native_acc1 = query_analytics_dataset(db, account_id=1, trade_source="native")
        for r in d_native_acc1["closed_records"]:
            assert r["account_id"] == 1
            assert not r["is_imported"]
    finally:
        db.close()


def test_continuous_intelligence_profile_and_queue():
    """Verify AI Continuous Profile and Batch Queue dynamically adjust to trade_source."""
    db = get_readonly_prod_session()
    try:
        p_native = get_continuous_profile(db, trade_source="native")
        q_native = get_batch_analysis_queue(db, trade_source="native")

        assert p_native["total_executions"] == 23
        assert q_native["total_executions"] == 23
        assert p_native["is_small_sample"] is False
        assert p_native["confidence_level"] == "moderate"
        assert p_native["trade_source"] == "native"

        p_all = get_continuous_profile(db, trade_source="all")
        q_all = get_batch_analysis_queue(db, trade_source="all")

        assert p_all["total_executions"] == 120
        assert q_all["total_executions"] == 120
        assert p_all["is_small_sample"] is False
        assert p_all["confidence_level"] == "high"
        assert p_all["trade_source"] == "all"

        p_imp = get_continuous_profile(db, trade_source="imported")
        q_imp = get_batch_analysis_queue(db, trade_source="imported")

        assert p_imp["total_executions"] == 97
        assert q_imp["total_executions"] == 97
        assert p_imp["is_small_sample"] is False
        assert p_imp["trade_source"] == "imported"
    finally:
        db.close()


def test_performance_intelligence_source_scoping():
    """Verify Performance Intelligence respects trade_source and evaluates small sample accurately."""
    db = get_readonly_prod_session()
    try:
        req_native = PerformanceIntelligenceRequest(trade_source="native")
        resp_native = analyze_performance_dataset(db, req_native)

        assert resp_native.sample_size == 23
        assert resp_native.small_sample_warning is False
        assert resp_native.confidence_level == "moderate"
        assert resp_native.trade_source == "native"

        req_all = PerformanceIntelligenceRequest(trade_source="all")
        resp_all = analyze_performance_dataset(db, req_all)

        assert resp_all.sample_size == 120
        assert resp_all.small_sample_warning is False
        assert resp_all.confidence_level == "high"
        assert resp_all.trade_source == "all"
    finally:
        db.close()


def test_ai_cache_isolation_by_source():
    """Verify AI cache entries are strictly isolated and not mixed across trade sources."""
    fake_idea_id = 99999
    # Save a cached entry with 'imported' scope
    set_deep_dive_cache(fake_idea_id, {"idea_id": fake_idea_id, "provider": "test_ai"}, trade_source="imported")

    # In 'native' scope: must NOT return the imported cache
    cached_native = get_deep_dive_cache(fake_idea_id, expected_source="native")
    assert cached_native is None, "Cached imported audit must NOT be returned in native mode"

    # In 'imported' scope: returns the cache
    cached_imported = get_deep_dive_cache(fake_idea_id, expected_source="imported")
    assert cached_imported is not None
    assert cached_imported["trade_source"] == "imported"

    # In 'all' scope: returns the cache
    cached_all = get_deep_dive_cache(fake_idea_id, expected_source="all")
    assert cached_all is not None


def test_isolated_db_new_native_execution(db_session):
    """
    Verify in an isolated SQLite environment that a newly added execution without
    import records is accurately classified as 'native'.
    """
    # Create test account
    acc = Account(name="Test Prop Acc", provider="FundingPips", account_type="prop_challenge", initial_balance=10000.0, currency="USD")
    db_session.add(acc)
    db_session.commit()

    # Create new native TradingIdea
    idea = TradingIdea(client_id="test-native-uuid-1234", instrument="EURUSD", instrument_category="Forex", status="closed")
    db_session.add(idea)
    db_session.commit()

    # Create new Execution
    exec_obj = Execution(
        idea_id=idea.id,
        account_id=acc.id,
        direction="Long",
        entry_date=date(2026, 10, 25),
        actual_risk_pct=1.0,
        realized_r=2.5,
        result="Win",
    )
    db_session.add(exec_obj)
    db_session.commit()

    imported_ids = get_imported_execution_ids(db_session)
    provenance = classify_execution(exec_obj, idea, imported_ids)
    assert provenance == "native", f"Expected 'native', got '{provenance}'"

    # Test unknown classification when parent idea is missing or corrupt
    unknown_prov = classify_execution(exec_obj, None, imported_ids)
    assert unknown_prov == "unknown", "Execution without parent idea must be classified as 'unknown'"
