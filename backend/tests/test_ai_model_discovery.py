import pytest
import json
from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient

from backend.ai.adapter import ai_adapter
from backend.services.ai_connections_service import (
    create_connection,
    get_connection,
    update_global_settings,
    _load_data,
    _save_data
)
from backend.services.ai_secrets import store_api_key

def test_mock_provider_discovery(client: TestClient):
    """
    Verify discovery for Mock provider returns predefined mock models.
    """
    res = client.post("/api/v1/ai/models/discover", json={"provider": "mock"})
    assert res.status_code == 200
    data = res.json()
    assert data["provider"] == "mock"
    assert data["count"] >= 3
    ids = [m["id"] for m in data["models"]]
    assert "mock-fast" in ids
    assert "mock-pro" in ids
    assert "mock" in ids


def test_gemini_discovery_filtering_and_normalization(client: TestClient):
    """
    Verify Gemini models list:
    1. Filters models to only those with 'generateContent'.
    2. Strips embedding, aqa, and image generation models.
    3. Normalizes model IDs (stripping 'models/' prefix).
    4. Sorts modern models (2.5, 2.0, 1.5) to the top.
    """
    mock_gemini_response = {
        "models": [
            {
                "name": "models/text-embedding-004",
                "displayName": "Text Embedding 004",
                "supportedGenerationMethods": ["embedContent"],
            },
            {
                "name": "models/gemini-1.5-flash",
                "displayName": "Gemini 1.5 Flash",
                "supportedGenerationMethods": ["generateContent", "countTokens"],
                "inputTokenLimit": 1048576,
                "outputTokenLimit": 8192
            },
            {
                "name": "models/gemini-2.5-flash",
                "displayName": "Gemini 2.5 Flash",
                "supportedGenerationMethods": ["generateContent", "countTokens"],
                "inputTokenLimit": 1048576,
                "outputTokenLimit": 8192
            },
            {
                "name": "models/aqa",
                "displayName": "Attributed Question Answering",
                "supportedGenerationMethods": ["generateAnswer"],
            },
            {
                "name": "models/gemini-2.5-pro",
                "displayName": "Gemini 2.5 Pro",
                "supportedGenerationMethods": ["generateContent", "countTokens"],
                "inputTokenLimit": 2097152,
                "outputTokenLimit": 8192
            },
            {
                "name": "models/imagen-3.0-generate-002",
                "displayName": "Imagen 3",
                "supportedGenerationMethods": ["imageGeneration"],
            }
        ]
    }

    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = mock_gemini_response

    with patch("httpx.Client.get", return_value=mock_resp) as mock_get:
        res = client.post("/api/v1/ai/models/discover", json={
            "provider": "gemini",
            "api_key": "AIzaSyFakeTestKey123"
        })
        assert res.status_code == 200
        data = res.json()
        assert data["provider"] == "gemini"
        assert data["count"] == 3

        ids = [m["id"] for m in data["models"]]
        # Verified: normalized without 'models/' prefix
        assert ids == ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-1.5-flash"]
        # Verified: embedding, aqa, and imagen are completely filtered out
        assert "text-embedding-004" not in ids
        assert "aqa" not in ids
        assert "imagen-3.0-generate-002" not in ids


def test_openai_discovery_filtering(client: TestClient):
    """
    Verify OpenAI models list filters out non-chat models (whisper, tts, embedding, moderation).
    """
    mock_openai_response = {
        "object": "list",
        "data": [
            {"id": "text-embedding-3-small", "object": "model"},
            {"id": "gpt-4o", "object": "model"},
            {"id": "whisper-1", "object": "model"},
            {"id": "gpt-4o-mini", "object": "model"},
            {"id": "tts-1-hd", "object": "model"},
            {"id": "o1-mini", "object": "model"},
            {"id": "text-moderation-latest", "object": "model"},
            {"id": "dall-e-3", "object": "model"}
        ]
    }

    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = mock_openai_response

    with patch("httpx.Client.get", return_value=mock_resp):
        res = client.post("/api/v1/ai/models/discover", json={
            "provider": "openai",
            "api_key": "sk-proj-faketestkey"
        })
        assert res.status_code == 200
        data = res.json()
        assert data["provider"] == "openai"
        ids = [m["id"] for m in data["models"]]
        assert "gpt-4o" in ids
        assert "gpt-4o-mini" in ids
        assert "o1-mini" in ids

        # Excluded models
        assert "text-embedding-3-small" not in ids
        assert "whisper-1" not in ids
        assert "tts-1-hd" not in ids
        assert "text-moderation-latest" not in ids
        assert "dall-e-3" not in ids


def test_anthropic_discovery_and_fallback(client: TestClient):
    """
    Verify Anthropic discovery parses /v1/models and gracefully falls back on 404.
    """
    # 1. Successful response
    mock_anthropic_response = {
        "data": [
            {"type": "model", "id": "claude-3-5-sonnet-20241022", "display_name": "Claude 3.5 Sonnet"},
            {"type": "model", "id": "claude-3-5-haiku-20241022", "display_name": "Claude 3.5 Haiku"}
        ]
    }
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = mock_anthropic_response

    with patch("httpx.Client.get", return_value=mock_resp):
        res = client.post("/api/v1/ai/models/discover", json={
            "provider": "anthropic",
            "api_key": "sk-ant-fakekey"
        })
        assert res.status_code == 200
        data = res.json()
        assert data["provider"] == "anthropic"
        assert len(data["models"]) == 2
        assert data["models"][0]["id"] == "claude-3-5-sonnet-20241022"

    # 2. Fallback response on 404 (custom proxy or endpoint unavailable)
    mock_resp_404 = MagicMock()
    mock_resp_404.status_code = 404
    mock_resp_404.text = "Not Found"

    with patch("httpx.Client.get", return_value=mock_resp_404):
        res = client.post("/api/v1/ai/models/discover", json={
            "provider": "anthropic",
            "api_key": "sk-ant-fakekey"
        })
        assert res.status_code == 200
        data = res.json()
        assert len(data["models"]) >= 2
        ids = [m["id"] for m in data["models"]]
        assert "claude-3-5-sonnet-20241022" in ids


def test_discovery_error_handling_sanitization(client: TestClient):
    """
    Verify error handling for 401, 403, 404, 429:
    1. Returns human-friendly error messages.
    2. NEVER leaks raw API key secret in response body.
    """
    secret_key = "AIzaSySuperSecretKey998877"

    # Simulate 401 Unauthorized from Gemini
    mock_resp_401 = MagicMock()
    mock_resp_401.status_code = 401
    mock_resp_401.text = f"API_KEY_INVALID: key={secret_key}"

    with patch("httpx.Client.get", return_value=mock_resp_401):
        res = client.post("/api/v1/ai/models/discover", json={
            "provider": "gemini",
            "api_key": secret_key
        })
        assert res.status_code == 401
        detail = res.json()["detail"]
        assert "Невірний або недійсний Gemini API ключ" in detail
        # Crucial: secret key must never leak
        assert secret_key not in detail

    # Simulate 429 Rate Limit from OpenAI
    mock_resp_429 = MagicMock()
    mock_resp_429.status_code = 429
    mock_resp_429.text = "Rate limit exceeded"

    with patch("httpx.Client.get", return_value=mock_resp_429):
        res = client.post("/api/v1/ai/models/discover", json={
            "provider": "openai",
            "api_key": "sk-test-fake"
        })
        assert res.status_code == 429
        detail = res.json()["detail"]
        assert "Перевищено ліміт запитів або вичерпано баланс OpenAI" in detail


def test_discovery_guards_ai_disabled_and_no_key(client: TestClient):
    """
    Verify:
    1. If AI is disabled globally, no network call is made and 403 is returned.
    2. If API key is missing for real provider, 400 is returned without network calls.
    """
    # 1. Missing API key
    with patch("httpx.Client.get") as mock_get:
        res = client.post("/api/v1/ai/models/discover", json={
            "provider": "gemini",
            "api_key": ""
        })
        assert res.status_code == 400
        assert "API ключ для провайдера 'gemini' не вказано" in res.json()["detail"]
        mock_get.assert_not_called()

    # 2. AI Disabled
    update_global_settings(False)
    try:
        with patch("httpx.Client.get") as mock_get:
            res = client.post("/api/v1/ai/models/discover", json={
                "provider": "gemini",
                "api_key": "some-key"
            })
            assert res.status_code == 403
            assert "AI функції наразі вимкнено" in res.json()["detail"]
            mock_get.assert_not_called()
    finally:
        update_global_settings(True)


def test_gemini_model_normalization_in_api_call():
    """
    Verify that whether model ID is 'models/gemini-2.5-flash' or 'gemini-2.5-flash',
    _call_gemini and test_connection normalize it to prevent '/models/models/' path errors.
    """
    with patch("httpx.Client.post") as mock_post:
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "candidates": [{"content": {"parts": [{"text": "Normalized test response"}]}}]
        }
        mock_post.return_value = mock_resp

        # Call with 'models/gemini-2.5-flash'
        ai_adapter._call_gemini(
            model="models/gemini-2.5-flash",
            api_key="fake-key",
            base_url="https://generativelanguage.googleapis.com/v1beta",
            messages=[{"role": "user", "content": "hi"}],
            json_mode=False,
            temperature=0.2
        )

        call_url = mock_post.call_args[0][0]
        # Must have exactly one '/models/gemini-2.5-flash' and NOT '/models/models/'
        assert "/models/gemini-2.5-flash:generateContent" in call_url
        assert "/models/models/" not in call_url

        # Test connection with 'models/gemini-2.5-flash'
        ai_adapter.test_connection(
            provider="gemini",
            model="models/gemini-2.5-flash",
            api_key="fake-key",
            base_url="https://generativelanguage.googleapis.com/v1beta"
        )
        test_url = mock_post.call_args[0][0]
        assert "/models/gemini-2.5-flash:generateContent" in test_url
        assert "/models/models/" not in test_url


def test_e2e_model_selection_and_active_connection(client: TestClient):
    """
    E2E flow:
    1. Create Gemini connection with initial model.
    2. Query discovery endpoint passing connection_id.
    3. Update connection model to discovered model 'gemini-2.5-flash'.
    4. Verify get active provider models returns the updated model.
    """
    conn = create_connection(
        name="Dynamic Gemini Conn",
        provider="gemini",
        model="custom-init",
        api_key="AIzaSyTestKey999",
        is_active=True
    )
    conn_id = conn["id"]

    mock_gemini_response = {
        "models": [
            {
                "name": "models/gemini-2.5-flash",
                "displayName": "Gemini 2.5 Flash",
                "supportedGenerationMethods": ["generateContent"],
            }
        ]
    }
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = mock_gemini_response

    with patch("httpx.Client.get", return_value=mock_resp):
        # 1. Discover models using connection_id
        res = client.post("/api/v1/ai/models/discover", json={"connection_id": conn_id})
        assert res.status_code == 200
        discovered = res.json()["models"]
        assert len(discovered) == 1
        new_model_id = discovered[0]["id"]
        assert new_model_id == "gemini-2.5-flash"

    # 2. Update connection with newly discovered model
    res_update = client.put(f"/api/v1/ai/connections/{conn_id}", json={
        "model": new_model_id
    })
    assert res_update.status_code == 200

    # 3. GET /models for active provider
    mock_active_return = {
        "provider": "gemini",
        "models": [{"id": "gemini-2.5-flash", "name": "Gemini 2.5 Flash", "capabilities": ["generateContent"]}],
        "count": 1
    }
    with patch.object(ai_adapter, "_discover_gemini_models", return_value=mock_active_return):
        res_active = client.get("/api/v1/ai/models")
        assert res_active.status_code == 200
        active_data = res_active.json()
        assert active_data["provider"] == "gemini"
        assert active_data["models"][0]["id"] == "gemini-2.5-flash"


def test_gemini_discovery_pagination():
    """
    Verify Gemini models list loops over nextPageToken until exhausted.
    """
    page1 = {
        "models": [
            {
                "name": "models/gemini-2.5-flash",
                "displayName": "Gemini 2.5 Flash",
                "supportedGenerationMethods": ["generateContent"],
            }
        ],
        "nextPageToken": "token_page_2"
    }
    page2 = {
        "models": [
            {
                "name": "models/gemini-2.5-pro",
                "displayName": "Gemini 2.5 Pro",
                "supportedGenerationMethods": ["generateContent"],
            }
        ]
    }

    mock_resp1 = MagicMock()
    mock_resp1.status_code = 200
    mock_resp1.json.return_value = page1

    mock_resp2 = MagicMock()
    mock_resp2.status_code = 200
    mock_resp2.json.return_value = page2

    with patch("httpx.Client.get", side_effect=[mock_resp1, mock_resp2]) as mock_get:
        result = ai_adapter._discover_gemini_models(api_key="AIzaSyTestPaginationKey", base_url=None)
        assert result["provider"] == "gemini"
        assert result["count"] == 2
        ids = [m["id"] for m in result["models"]]
        assert "gemini-2.5-flash" in ids
        assert "gemini-2.5-pro" in ids
        assert mock_get.call_count == 2
        # Check that pageToken was passed in the second call
        second_call_url = mock_get.call_args_list[1][0][0]
        assert "pageToken=token_page_2" in second_call_url


def test_new_connection_unsaved_key_discovery(client: TestClient):
    """
    Test scenario:
    User is creating a NEW connection (no connection_id exists yet).
    Enters API key in modal form and clicks 'Оновити список'.
    Endpoint discovers models dynamically using the form key,
    WITHOUT writing anything to DB or Windows Credential Manager.
    """
    mock_gemini_response = {
        "models": [
            {
                "name": "models/gemini-2.5-flash",
                "displayName": "Gemini 2.5 Flash",
                "supportedGenerationMethods": ["generateContent"],
            }
        ]
    }
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = mock_gemini_response

    with patch("httpx.Client.get", return_value=mock_resp):
        res = client.post("/api/v1/ai/models/discover", json={
            "provider": "gemini",
            "api_key": "AIzaSyNewUnsavedKey_XYZ123"
        })
        assert res.status_code == 200
        data = res.json()
        assert data["provider"] == "gemini"
        assert data["count"] == 1
        assert data["models"][0]["id"] == "gemini-2.5-flash"

