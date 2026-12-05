import pytest
from fastapi.testclient import TestClient
from fastapi import HTTPException

from backend.main import app
from backend.config import settings
from backend.services.ai_secrets import (
    store_api_key,
    get_api_key,
    delete_api_key,
    mask_api_key,
    set_test_mode,
    clear_test_store,
)
from backend.services.ai_connections_service import (
    create_connection,
    update_connection,
    delete_connection,
    activate_connection,
    get_active_connection,
    list_connections,
    get_global_settings,
    update_global_settings,
)
from backend.ai.adapter import ai_adapter

client = TestClient(app)

@pytest.fixture(autouse=True)
def setup_teardown():
    set_test_mode(True)
    clear_test_store()
    yield
    clear_test_store()

def test_secrets_storage_and_masking():
    conn_id = "test_conn_1"
    raw_key = "sk-proj-1234567890abcdefghijklmnop"
    
    assert store_api_key(conn_id, raw_key) is True
    assert get_api_key(conn_id) == raw_key

    # Masking check
    masked = mask_api_key(raw_key)
    assert masked.startswith("sk-p")
    assert masked.endswith("mnop")
    assert raw_key not in masked
    assert "••••" in masked

    # Delete
    assert delete_api_key(conn_id) is True
    assert get_api_key(conn_id) is None

def test_connections_crud():
    # Create connection
    created = create_connection(
        name="Test OpenAI",
        provider="openai",
        model="gpt-4o",
        base_url="https://api.openai.com/v1",
        api_key="sk-test-secret-key-123",
        is_active=True
    )
    assert created["id"].startswith("conn_")
    assert created["name"] == "Test OpenAI"
    assert created["is_active"] is True
    assert created["has_api_key"] is True
    assert "sk-test-secret-key-123" not in created["masked_key"]

    conn_id = created["id"]

    # Read back
    active = get_active_connection()
    assert active is not None
    assert active["id"] == conn_id
    assert active["model"] == "gpt-4o"
    assert active["api_key"] == "sk-test-secret-key-123"

    # Update connection
    updated = update_connection(
        conn_id=conn_id,
        name="Test OpenAI Renamed",
        model="gpt-4o-mini"
    )
    assert updated["name"] == "Test OpenAI Renamed"
    assert updated["model"] == "gpt-4o-mini"

    # Delete connection
    deleted = delete_connection(conn_id)
    assert deleted is True
    assert get_api_key(conn_id) is None

def test_activate_connection_and_adapter_switching():
    c1 = create_connection(name="Mock Provider", provider="mock", model="mock", is_active=True)
    c2 = create_connection(name="Gemini Flash", provider="gemini", model="gemini-1.5-flash", is_active=False)

    assert ai_adapter.provider == "mock"
    assert ai_adapter.model == "mock"

    # Switch to Gemini
    activate_connection(c2["id"])
    assert ai_adapter.provider == "gemini"
    assert ai_adapter.model == "gemini-1.5-flash"

def test_ai_connections_api_endpoints():
    # 1. Create via API
    resp = client.post("/api/v1/ai/connections", json={
        "name": "Anthropic Claude",
        "provider": "anthropic",
        "model": "claude-3-5-sonnet",
        "api_key": "sk-ant-api-key-9999",
        "is_active": True
    })
    assert resp.status_code == 201
    data = resp.json()
    conn_id = data["id"]
    assert data["name"] == "Anthropic Claude"
    assert data["has_api_key"] is True
    assert "sk-ant-api-key-9999" not in str(data)  # Key MUST NEVER be returned in plaintext

    # 2. List connections
    list_resp = client.get("/api/v1/ai/connections")
    assert list_resp.status_code == 200
    all_conns = list_resp.json()
    assert any(c["id"] == conn_id for c in all_conns)

    # 3. Modify connection
    put_resp = client.put(f"/api/v1/ai/connections/{conn_id}", json={
        "name": "Anthropic Claude Updated"
    })
    assert put_resp.status_code == 200
    assert put_resp.json()["name"] == "Anthropic Claude Updated"

    # 4. Status endpoint reflects active connection
    status_resp = client.get("/api/v1/ai/status")
    assert status_resp.status_code == 200
    status_data = status_resp.json()
    assert status_data["provider"] == "anthropic"
    assert status_data["model"] == "claude-3-5-sonnet"
    assert status_data["active_connection_id"] == conn_id
    assert status_data["has_api_key"] is True

    # 5. Delete connection
    del_resp = client.delete(f"/api/v1/ai/connections/{conn_id}")
    assert del_resp.status_code == 200
    assert del_resp.json()["ok"] is True

def test_test_connection_probe():
    # Test mock connection probe
    resp = client.post("/api/v1/ai/connections/test", json={
        "provider": "mock",
        "model": "mock"
    })
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["latency_ms"] >= 0

    # Test missing key for real provider
    resp_bad = client.post("/api/v1/ai/connections/test", json={
        "provider": "openai",
        "model": "gpt-4o",
        "api_key": ""
    })
    assert resp_bad.status_code == 200
    assert resp_bad.json()["status"] == "error"
    assert "missing" in resp_bad.json()["message"].lower()

def test_global_ai_toggle():
    # Check default is enabled
    settings_resp = client.get("/api/v1/ai/settings")
    assert settings_resp.status_code == 200
    assert settings_resp.json()["ai_enabled"] is True

    # Disable AI globally
    post_resp = client.post("/api/v1/ai/settings", json={"ai_enabled": False})
    assert post_resp.status_code == 200
    assert post_resp.json()["ai_enabled"] is False

    # Attempt chat completion should now raise 403 Forbidden
    with pytest.raises(HTTPException) as exc_info:
        ai_adapter.execute_chat_completion([{"role": "user", "content": "hi"}])
    assert exc_info.value.status_code == 403
    assert "вимкнено" in exc_info.value.detail

    # Re-enable
    update_global_settings(True)

def test_no_silent_mock_in_standard_mode(monkeypatch):
    # Set active connection to OpenAI without a key
    c = create_connection(name="Empty Key OpenAI", provider="openai", model="gpt-4o", api_key="", is_active=True)

    # In standard mode (non-test), adapter must raise 400 instead of silently running mock
    monkeypatch.setattr(settings, "APP_ENV", "production")
    with pytest.raises(HTTPException) as exc_info:
        ai_adapter.execute_chat_completion([{"role": "user", "content": "test"}])
    assert exc_info.value.status_code == 400
    assert "не налаштовано" in exc_info.value.detail
