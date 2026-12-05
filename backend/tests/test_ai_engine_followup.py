import pytest
from unittest.mock import patch, MagicMock
from fastapi import HTTPException
from backend.ai.adapter import AIProviderAdapter, ai_adapter
from backend.services.ai_secrets import set_test_mode
from backend.schemas.ai import TradeIntelligenceResponse
from backend.routes.ai import get_trade_intelligence, get_cached_trade_intelligence
from backend.schemas.ai import TradeIntelligenceRequest

def test_no_gemini_1_5_flash_routing():
    """Verify gemini-1.5-flash is never used as an automatic target."""
    adapter = AIProviderAdapter()
    
    # Mock httpx.Client to inspect requested URL
    with patch("httpx.Client.post") as mock_post:
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "candidates": [{"content": {"parts": [{"text": "{\"ok\": true}"}]}}],
            "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 10}
        }
        mock_post.return_value = mock_resp

        # Call with modern gemini-3.6-flash
        res = adapter._call_gemini(
            model="gemini-3.6-flash",
            api_key="test-key",
            base_url=None,
            messages=[{"role": "user", "content": "hi"}],
            json_mode=True,
            temperature=0.2
        )
        assert res["actual_model"] == "gemini-3.6-flash"
        assert res["is_fallback"] is False
        assert mock_post.called
        call_url = mock_post.call_args[0][0]
        assert "models/gemini-3.6-flash:generateContent" in call_url
        assert "gemini-1.5" not in call_url

def test_production_429_raises_without_mock_fallback():
    """Verify 429 raises real HTTPException in production/non-test mode."""
    adapter = AIProviderAdapter()
    
    # Force test mode OFF
    set_test_mode(False)
    
    with patch("backend.ai.adapter.is_test_environment", return_value=False):
        with patch("backend.config.settings.APP_ENV", "production"):
            with patch("httpx.Client.post") as mock_post:
                mock_resp = MagicMock()
                mock_resp.status_code = 429
                mock_resp.text = "RESOURCE_EXHAUSTED: Rate limit reached"
                mock_post.return_value = mock_resp

                with pytest.raises(HTTPException) as exc_info:
                    adapter._call_gemini(
                        model="gemini-3.6-flash",
                        api_key="test-key",
                        base_url=None,
                        messages=[{"role": "user", "content": "hi"}],
                        json_mode=True,
                        temperature=0.2,
                        mock_response_generator=lambda: "{\"mock\": true}"
                    )
                assert exc_info.value.status_code == 429
                assert "RESOURCE_EXHAUSTED" in exc_info.value.detail

def test_explicit_fallback_policy():
    """Verify model switches only when fallback_model is explicitly configured."""
    adapter = AIProviderAdapter()
    
    with patch("backend.ai.adapter.is_test_environment", return_value=False):
        with patch("backend.config.settings.APP_ENV", "production"):
            with patch("httpx.Client.post") as mock_post:
                # First call returns 404, fallback call returns 200
                first_resp = MagicMock()
                first_resp.status_code = 404
                first_resp.text = "Model not found"
                
                second_resp = MagicMock()
                second_resp.status_code = 200
                second_resp.json.return_value = {
                    "candidates": [{"content": {"parts": [{"text": "{\"ok\": true}"}]}}],
                    "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 10}
                }
                mock_post.side_effect = [first_resp, second_resp]

                res = adapter._call_gemini(
                    model="gemini-3.8-flash",
                    api_key="test-key",
                    base_url=None,
                    messages=[{"role": "user", "content": "hi"}],
                    json_mode=True,
                    temperature=0.2,
                    fallback_model="gemini-3.5-flash-lite"
                )
                assert res["requested_model"] == "gemini-3.8-flash"
                assert res["actual_model"] == "gemini-3.5-flash-lite"
                assert res["is_fallback"] is True
                assert "gemini-3.5-flash-lite" in res["fallback_reason"]

def test_mock_results_not_persisted_in_deep_dive_cache():
    """Verify mock results are excluded from deep dive cache."""
    from backend.services.continuous_intelligence_service import get_deep_dive_cache, set_deep_dive_cache
    
    mock_res = {
        "idea_id": 9999,
        "instrument": "EURUSD",
        "provider": "mock",
        "model": "mock",
        "analysis_status": "COMPLETED",
        "strategy_adherence": "moderate",
        "strategy_adherence_explanation": "Test",
        "entry_quality_score": 4,
        "entry_quality_assessment": "Test",
        "management_quality_score": 4,
        "management_quality_assessment": "Test",
        "exit_quality_score": 4,
        "exit_quality_assessment": "Test",
    }
    
    # Ensure cached mock is rejected
    with patch("backend.routes.ai.set_deep_dive_cache") as mock_set:
        with patch("backend.routes.ai.analyze_trade_idea") as mock_analyze:
            mock_analyze.return_value = TradeIntelligenceResponse(**mock_res)
            
            # Call router endpoint
            db_mock = MagicMock()
            req = TradeIntelligenceRequest(idea_id=9999)
            res = get_trade_intelligence(req, db_mock)
            
            # mock_set must NOT be called for mock provider!
            mock_set.assert_not_called()
