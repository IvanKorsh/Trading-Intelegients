import pytest
import io
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.database import Base, get_db
from backend.main import app
from backend.models.account import Account
from backend.models.trade import TradingIdea, Execution, Attachment
from backend.services.continuous_intelligence_service import compute_idea_fingerprint

# Isolated SQLite in-memory test DB
TEST_DATABASE_URL = "sqlite:///:memory:"
engine = create_engine(
    TEST_DATABASE_URL,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

@pytest.fixture(scope="module")
def setup_test_db():
    Base.metadata.create_all(bind=engine)
    yield
    Base.metadata.drop_all(bind=engine)

@pytest.fixture
def db_session(setup_test_db):
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.rollback()
        session.close()

@pytest.fixture
def client(db_session):
    def override_get_db():
        try:
            yield db_session
        finally:
            pass
    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()

def test_execution_exit_attachment_lifecycle(client, db_session):
    """
    Test UX Hotfix Batch 02:
    - Independent exit screenshots on execution level
    - Quick Close saves exit screenshot without creating/polluting review blocks
    - Trade Editor persists separate exit screenshots across multiple executions on different accounts
    - Continuous Intelligence fingerprint is updated when exit screenshot changes
    """
    # 1. Create two test accounts
    acc1 = Account(name="FTMO 100k", provider="FTMO", account_type="Prop Challenge", default_risk_pct=1.0)
    acc2 = Account(name="FundedNext 50k", provider="FundedNext", account_type="Prop Funded", default_risk_pct=0.5)
    db_session.add_all([acc1, acc2])
    db_session.commit()

    # 2. Upload two fake screenshots
    img1_bytes = io.BytesIO(b"fake-image-execution-1-exit")
    upload_res1 = client.post(
        "/api/v1/attachments/upload",
        files={"file": ("exit_acc1.png", img1_bytes, "image/png")}
    )
    assert upload_res1.status_code in (200, 201)
    att1_id = upload_res1.json()["id"]

    img2_bytes = io.BytesIO(b"fake-image-execution-2-exit")
    upload_res2 = client.post(
        "/api/v1/attachments/upload",
        files={"file": ("exit_acc2.png", img2_bytes, "image/png")}
    )
    assert upload_res2.status_code in (200, 201)
    att2_id = upload_res2.json()["id"]

    # 3. Create an idea with 2 executions (Open)
    create_res = client.post("/api/v1/journal/ideas", json={
        "client_id": "test-idea-multi-exit-001",
        "instrument": "EURUSD",
        "title": "Dual Account Scalp",
        "status": "open",
        "factor_ids": [],
        "executions": [
            {
                "account_id": acc1.id,
                "direction": "Long",
                "entry_date": "2026-10-19",
                "actual_risk_pct": 1.0,
                "result": "Open"
            },
            {
                "account_id": acc2.id,
                "direction": "Long",
                "entry_date": "2026-10-19",
                "actual_risk_pct": 0.5,
                "result": "Open"
            }
        ],
        "blocks": [
            {
                "section": "analysis",
                "timeframe": "15M",
                "order_index": 0,
                "content": "Pre-trade liquidity sweep analysis",
                "attachment_ids": []
            }
        ]
    })
    assert create_res.status_code in (200, 201)
    idea_data = create_res.json()
    idea_id = idea_data["id"]
    ex1_id = idea_data["executions"][0]["id"]
    ex2_id = idea_data["executions"][1]["id"]

    # Fingerprint before close
    idea_db = db_session.query(TradingIdea).filter(TradingIdea.id == idea_id).first()
    fp_open = compute_idea_fingerprint(idea_db)

    # 4. Quick close Execution 1 with exit_attachment_id
    qc_res1 = client.post(f"/api/v1/journal/executions/{ex1_id}/quick-close", json={
        "exit_date": "2026-10-19",
        "realized_r": 2.5,
        "result": "Win",
        "exit_reason": "Take Profit",
        "discipline_entry": "followed",
        "discipline_management": "followed",
        "discipline_exit": "followed",
        "management_comment": "Closed at target",
        "exit_attachment_id": att1_id
    })
    assert qc_res1.status_code == 200
    qc_data1 = qc_res1.json()

    # Verify execution 1 has exit_attachment_id and exit_attachment object
    ex1_resp = next(e for e in qc_data1["executions"] if e["id"] == ex1_id)
    assert ex1_resp["exit_attachment_id"] == att1_id
    assert ex1_resp["exit_attachment"] is not None
    assert ex1_resp["exit_attachment"]["attachment_id"] == att1_id
    assert ex1_resp["exit_attachment"]["url"] == f"/api/v1/attachments/{att1_id}"

    # Verify Review blocks were NOT polluted/created
    review_blocks = [b for b in qc_data1["blocks"] if b["section"] == "review"]
    assert len(review_blocks) == 0, "Quick close must not create or pollute Review blocks!"

    # 5. Quick close Execution 2 with distinct exit_attachment_id
    qc_res2 = client.post(f"/api/v1/journal/executions/{ex2_id}/quick-close", json={
        "exit_date": "2026-10-19",
        "realized_r": -1.0,
        "result": "Lose",
        "exit_reason": "Stop Loss",
        "discipline_entry": "followed",
        "discipline_management": "deviated",
        "discipline_exit": "followed",
        "management_comment": "SL hit on second account",
        "exit_attachment_id": att2_id
    })
    assert qc_res2.status_code == 200
    qc_data2 = qc_res2.json()

    ex2_resp = next(e for e in qc_data2["executions"] if e["id"] == ex2_id)
    assert ex2_resp["exit_attachment_id"] == att2_id
    assert ex2_resp["exit_attachment"] is not None
    assert ex2_resp["exit_attachment"]["attachment_id"] == att2_id
    assert ex2_resp["exit_attachment_id"] != ex1_resp["exit_attachment_id"], "Executions must retain independent exit screenshots"

    # 6. Verify idea fingerprint changed upon attaching exit screenshots
    db_session.refresh(idea_db)
    fp_closed = compute_idea_fingerprint(idea_db)
    assert fp_closed != fp_open, "Idea fingerprint must change when executions gain exit attachments"
