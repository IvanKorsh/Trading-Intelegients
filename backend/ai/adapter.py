import time
import json
import logging
from typing import Optional, Dict, Any, List
import httpx
from fastapi import HTTPException

from backend.config import settings, is_test_environment
from backend.services.ai_connections_service import (
    get_active_connection,
    get_global_settings,
    get_connection,
)
from backend.services.ai_secrets import get_api_key

logger = logging.getLogger("ai_intelligence")
logger.setLevel(logging.INFO)

# Approximate token cost per 1,000,000 tokens (USD)
MODEL_PRICING = {
    "gpt-4o-mini": {"prompt": 0.15, "completion": 0.60},
    "gpt-4o": {"prompt": 2.50, "completion": 10.00},
    "o1-mini": {"prompt": 3.00, "completion": 12.00},
    "o1-preview": {"prompt": 15.00, "completion": 60.00},
    "claude-3-5-sonnet": {"prompt": 3.00, "completion": 15.00},
    "claude-3-5-sonnet-20241022": {"prompt": 3.00, "completion": 15.00},
    "claude-3-5-haiku": {"prompt": 0.80, "completion": 4.00},
    "claude-3-5-haiku-20241022": {"prompt": 0.80, "completion": 4.00},
    "gemini-3.8-flash": {"prompt": 0.075, "completion": 0.30},
    "gemini-3.6-flash": {"prompt": 0.075, "completion": 0.30},
    "gemini-3.5-flash-lite": {"prompt": 0.040, "completion": 0.15},
    "gemini-3.5-flash": {"prompt": 0.075, "completion": 0.30},
    "gemini-3.5-pro": {"prompt": 1.25, "completion": 5.00},
    "gemini-2.5-flash": {"prompt": 0.075, "completion": 0.30},
    "gemini-2.5-pro": {"prompt": 1.25, "completion": 5.00},
    "gemini-2.0-flash": {"prompt": 0.10, "completion": 0.40},
    "mock": {"prompt": 0.0, "completion": 0.0},
}

class AIUsageTracker:
    def __init__(self, budget_limit_usd: float = 10.0):
        self.total_requests: int = 0
        self.total_prompt_tokens: int = 0
        self.total_completion_tokens: int = 0
        self.total_cost_usd: float = 0.0
        self.budget_limit_usd: float = budget_limit_usd

    def record_usage(self, model: str, prompt_tokens: int, completion_tokens: int) -> float:
        self.total_requests += 1
        self.total_prompt_tokens += prompt_tokens
        self.total_completion_tokens += completion_tokens

        pricing = MODEL_PRICING.get(model, MODEL_PRICING["gpt-4o-mini"])
        cost = (prompt_tokens / 1_000_000 * pricing["prompt"]) + (completion_tokens / 1_000_000 * pricing["completion"])
        self.total_cost_usd += cost
        return round(cost, 6)

    def check_budget_limit(self) -> None:
        if self.total_cost_usd >= self.budget_limit_usd:
            raise HTTPException(
                status_code=429,
                detail=f"AI Intelligence budget limit of ${self.budget_limit_usd:.2f} reached. Further calls restricted."
            )

    def get_stats(self) -> Dict[str, Any]:
        return {
            "total_requests": self.total_requests,
            "total_tokens": self.total_prompt_tokens + self.total_completion_tokens,
            "total_cost_usd": round(self.total_cost_usd, 4),
            "budget_limit_usd": self.budget_limit_usd,
        }

global_usage_tracker = AIUsageTracker(budget_limit_usd=settings.AI_BUDGET_USD_LIMIT)

class AIProviderAdapter:
    """
    Unified AI Provider Adapter:
    - Resolves active connection and secure key dynamically from AIConnectionsService.
    - Supports OpenAI, Google Gemini, Anthropic Claude, and custom OpenAI-compatible providers.
    - Manages timeouts, retries with backoff for 429/503.
    - Strictly forbids silent mock fallback in production/standard mode.
    - Enforces global AI toggle and budget limits.
    """
    def __init__(self):
        self.default_timeout = settings.AI_TIMEOUT_SECONDS
        self.max_retries = settings.AI_MAX_RETRIES

    def _get_active_config(self) -> Dict[str, Any]:
        active = get_active_connection()
        if active:
            return active

        # Fallback to config.py settings if no connections configured in JSON
        return {
            "id": "env_fallback",
            "name": "Environment Fallback",
            "provider": settings.AI_PROVIDER.lower(),
            "model": settings.AI_MODEL,
            "base_url": settings.AI_BASE_URL or "",
            "api_key": settings.AI_API_KEY or "",
            "is_active": True,
        }

    @property
    def provider(self) -> str:
        return self._get_active_config().get("provider", "openai")

    @property
    def active_provider(self) -> str:
        return self.provider

    @property
    def model(self) -> str:
        return self._get_active_config().get("model", "gpt-4o-mini")

    @property
    def active_model(self) -> str:
        return self.model

    @property
    def api_key(self) -> str:
        return self._get_active_config().get("api_key", "")

    @property
    def has_key(self) -> bool:
        return bool(self.api_key and self.api_key.strip())

    @property
    def base_url(self) -> str:
        cfg = self._get_active_config()
        custom = cfg.get("base_url")
        if custom and custom.strip():
            return custom.strip()

        p = cfg.get("provider", "openai").lower()
        if p == "anthropic":
            return "https://api.anthropic.com"
        elif p == "gemini":
            return "https://generativelanguage.googleapis.com/v1beta"
        return "https://api.openai.com/v1"

    def is_configured(self) -> bool:
        cfg = self._get_active_config()
        p = cfg.get("provider", "").lower()
        if p == "mock":
            return True
        key = cfg.get("api_key", "")
        return bool(key and key.strip())

    def test_connection(
        self,
        provider: str,
        model: str,
        api_key: Optional[str] = None,
        base_url: Optional[str] = None
    ) -> Dict[str, Any]:
        """
        Executes a lightweight dry probe against the specified provider API.
        Never exposes the API key in the result.
        """
        p = provider.lower().strip()
        key = (api_key or "").strip()
        b_url = (base_url or "").strip()

        if p == "mock":
            return {
                "status": "ok",
                "latency_ms": 15,
                "message": "Mock AI connection verified successfully."
            }

        if not key:
            return {
                "status": "error",
                "latency_ms": 0,
                "message": "API key is missing or empty."
            }

        start_time = time.time()
        try:
            if p == "anthropic":
                target_url = (b_url or "https://api.anthropic.com").rstrip("/") + "/v1/messages"
                headers = {
                    "x-api-key": key,
                    "anthropic-version": "2023-06-01",
                    "content-type": "application/json"
                }
                payload = {
                    "model": model,
                    "max_tokens": 5,
                    "messages": [{"role": "user", "content": "ping"}]
                }
                with httpx.Client(timeout=10.0) as client:
                    resp = client.post(target_url, headers=headers, json=payload)

            elif p == "gemini":
                # Google Gemini generateContent probe
                base = (b_url or "https://generativelanguage.googleapis.com/v1beta").rstrip("/")
                clean_model = model[7:] if model.startswith("models/") else model
                target_url = f"{base}/models/{clean_model}:generateContent?key={key}"
                payload = {
                    "contents": [{"parts": [{"text": "ping"}]}],
                    "generationConfig": {"maxOutputTokens": 5}
                }
                with httpx.Client(timeout=10.0) as client:
                    resp = client.post(target_url, json=payload)

            else:
                # Default OpenAI / Custom OpenAI-compatible
                base = (b_url or "https://api.openai.com/v1").rstrip("/")
                target_url = f"{base}/chat/completions"
                headers = {
                    "Authorization": f"Bearer {key}",
                    "Content-Type": "application/json"
                }
                payload = {
                    "model": model,
                    "messages": [{"role": "user", "content": "ping"}],
                    "max_tokens": 5
                }
                with httpx.Client(timeout=10.0) as client:
                    resp = client.post(target_url, headers=headers, json=payload)

            latency_ms = round((time.time() - start_time) * 1000)

            if resp.status_code == 200:
                return {
                    "status": "ok",
                    "latency_ms": latency_ms,
                    "message": f"Connection verified. Latency: {latency_ms}ms"
                }
            else:
                error_body = resp.text[:300]
                # Redact API key from any raw error body
                if key and key in error_body:
                    error_body = error_body.replace(key, "[REDACTED]")

                # Try parsing JSON error structure
                detail_msg = ""
                try:
                    err_json = resp.json()
                    detail_msg = (
                        err_json.get("error", {}).get("message")
                        or err_json.get("detail")
                        or err_json.get("message")
                        or ""
                    )
                    if key and key in detail_msg:
                        detail_msg = detail_msg.replace(key, "[REDACTED]")
                except Exception:
                    pass

                if resp.status_code in (401, 403):
                    msg = f"HTTP {resp.status_code}: Невірний або недійсний API ключ. {detail_msg}".strip()
                elif resp.status_code == 404:
                    msg = f"HTTP {resp.status_code}: Модель '{model}' або endpoint не знайдено (перевірте Model ID). {detail_msg}".strip()
                elif resp.status_code == 429:
                    msg = f"HTTP {resp.status_code}: Перевищено ліміт запитів або вичерпано квоту. {detail_msg}".strip()
                else:
                    msg = f"HTTP {resp.status_code}: {detail_msg or error_body}"

                return {
                    "status": "error",
                    "latency_ms": latency_ms,
                    "message": msg
                }

        except Exception as e:
            latency_ms = round((time.time() - start_time) * 1000)
            err_str = str(e)
            if key and key in err_str:
                err_str = err_str.replace(key, "[REDACTED]")
            return {
                "status": "error",
                "latency_ms": latency_ms,
                "message": f"Network error: {err_str}"
            }

    def discover_models(
        self,
        provider: Optional[str] = None,
        api_key: Optional[str] = None,
        base_url: Optional[str] = None,
        connection_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Dynamically fetches available models from the specified or active AI provider.
        - Strict validation of chat/generateContent compatibility.
        - Never leaks API keys or secrets in error messages.
        - Respects the Global AI toggle (no network call if AI disabled).
        - Aborts if API key is absent without making network requests.
        """
        # 1. Enforce Global AI toggle
        ai_settings = get_global_settings()
        if not ai_settings.get("ai_enabled", True):
            raise HTTPException(
                status_code=403,
                detail="AI функції наразі вимкнено в системних налаштуваннях AI Connections."
            )

        # 2. Resolve parameters from connection_id or active configuration
        resolved_provider = provider
        resolved_key = api_key
        resolved_base_url = base_url

        if connection_id:
            conn = get_connection(connection_id)
            if conn:
                if not resolved_provider:
                    resolved_provider = conn.get("provider")
                if not resolved_base_url:
                    resolved_base_url = conn.get("base_url")
                if not resolved_key:
                    resolved_key = get_api_key(connection_id)

        if not resolved_provider:
            active_cfg = self._get_active_config()
            resolved_provider = active_cfg.get("provider", "mock")
            if not resolved_base_url:
                resolved_base_url = active_cfg.get("base_url")
            if not resolved_key:
                resolved_key = active_cfg.get("api_key")

        p = (resolved_provider or "mock").lower().strip()
        key = (resolved_key or "").strip()
        b_url = (resolved_base_url or "").strip()

        # 3. Mock Provider handling
        if p == "mock":
            mock_models = [
                {"id": "mock-fast", "name": "Mock Fast Engine (Симуляція)", "description": "Швидка симуляція без зовнішніх викликів", "capabilities": ["chat", "generateContent"]},
                {"id": "mock-pro", "name": "Mock Professional Trade Analyst (Симуляція)", "description": "Поглиблений аналіз угод для тестування", "capabilities": ["chat", "generateContent"]},
                {"id": "mock", "name": "Default Mock Engine", "description": "Базова симуляція відповідей", "capabilities": ["chat", "generateContent"]},
            ]
            return {
                "provider": "mock",
                "models": mock_models,
                "count": len(mock_models)
            }

        # 4. Require API key before making network requests
        if not key:
            raise HTTPException(
                status_code=400,
                detail=f"API ключ для провайдера '{p}' не вказано. Введіть або збережіть API ключ перед оновленням списку моделей."
            )

        # 5. Dispatch provider-specific discovery
        if p == "gemini":
            return self._discover_gemini_models(api_key=key, base_url=b_url)
        elif p == "openai":
            return self._discover_openai_models(api_key=key, base_url=b_url)
        elif p == "anthropic":
            return self._discover_anthropic_models(api_key=key, base_url=b_url)
        elif p == "custom":
            return self._discover_custom_models(api_key=key, base_url=b_url)
        else:
            raise HTTPException(
                status_code=400,
                detail=f"Невідомий провайдер AI: '{p}'"
            )

    def _discover_gemini_models(self, api_key: str, base_url: Optional[str]) -> Dict[str, Any]:
        target_base = (base_url or "https://generativelanguage.googleapis.com/v1beta").rstrip("/")
        
        all_raw_models = []
        next_page_token = None
        max_pages = 10  # safety limit to prevent runaway loops
        page = 0

        while page < max_pages:
            page += 1
            params = f"key={api_key}"
            if next_page_token:
                params += f"&pageToken={next_page_token}"
            url = f"{target_base}/models?{params}"

            try:
                with httpx.Client(timeout=12.0) as client:
                    resp = client.get(url)
            except Exception as e:
                raise HTTPException(
                    status_code=504,
                    detail=f"Помилка мережі при отриманні моделей Google Gemini: {type(e).__name__}"
                )

            if resp.status_code == 200:
                try:
                    data = resp.json()
                except Exception:
                    raise HTTPException(status_code=502, detail="Некоректна JSON-відповідь від Google Gemini Models API.")

                raw_models = data.get("models", [])
                all_raw_models.extend(raw_models)

                next_page_token = data.get("nextPageToken")
                if not next_page_token:
                    break
            elif resp.status_code in (401, 403):
                raise HTTPException(
                    status_code=resp.status_code,
                    detail="Невірний або недійсний Gemini API ключ (HTTP 401/403). Перевірте ключ у Google AI Studio."
                )
            elif resp.status_code == 404:
                raise HTTPException(
                    status_code=404,
                    detail="Gemini Models API endpoint не знайдено (HTTP 404). Перевірте Base URL."
                )
            elif resp.status_code == 429:
                raise HTTPException(
                    status_code=429,
                    detail="Перевищено ліміт запитів або вичерпано квоту Gemini API (HTTP 429)."
                )
            elif resp.status_code == 400:
                # Sanitize error detail to never leak the api_key if returned in Google message
                err_text = "Некоректний запит до Google Gemini Models API (HTTP 400)."
                try:
                    err_json = resp.json()
                    raw_msg = err_json.get("error", {}).get("message", "")
                    if raw_msg:
                        # strip api_key from msg
                        sanitized_msg = raw_msg.replace(api_key, "[REDACTED]")
                        err_text = f"HTTP 400: {sanitized_msg}"
                except Exception:
                    pass
                raise HTTPException(status_code=400, detail=err_text)
            else:
                raise HTTPException(
                    status_code=resp.status_code,
                    detail=f"Google Gemini Models API повернув помилку (HTTP {resp.status_code})."
                )

        filtered_models = []
        for item in all_raw_models:
            methods = item.get("supportedGenerationMethods", [])
            # Must support generateContent!
            if "generateContent" not in methods:
                continue

            raw_name = item.get("name", "")
            clean_id = raw_name[7:] if raw_name.startswith("models/") else raw_name

            # Exclude embedding, audio-only, imagen, aqa
            lower_id = clean_id.lower()
            if any(x in lower_id for x in ("embedding", "aqa", "imagen", "whisper", "tts")):
                continue

            display_name = item.get("displayName") or clean_id
            desc = item.get("description", "")
            input_limit = item.get("inputTokenLimit")
            output_limit = item.get("outputTokenLimit")

            filtered_models.append({
                "id": clean_id,
                "name": display_name,
                "description": desc,
                "input_token_limit": input_limit,
                "output_token_limit": output_limit,
                "capabilities": methods
            })

        # Sort: modern active models first
        def gemini_sort_key(m):
            mid = m["id"].lower()
            if "3.8-flash" in mid: return 0
            if "3.6-flash" in mid: return 1
            if "3.5-flash-lite" in mid: return 2
            if "3.5-flash" in mid: return 3
            if "3.5-pro" in mid: return 4
            if "2.5-flash" in mid: return 5
            if "2.5-pro" in mid: return 6
            if "2.0-flash" in mid: return 7
            return 15

        filtered_models.sort(key=gemini_sort_key)

        return {
            "provider": "gemini",
            "models": filtered_models,
            "count": len(filtered_models)
        }

    def _discover_openai_models(self, api_key: str, base_url: Optional[str]) -> Dict[str, Any]:
        target_base = (base_url or "https://api.openai.com/v1").rstrip("/")
        url = f"{target_base}/models"
        headers = {"Authorization": f"Bearer {api_key}"}

        try:
            with httpx.Client(timeout=10.0) as client:
                resp = client.get(url, headers=headers)
        except Exception as e:
            raise HTTPException(
                status_code=504,
                detail=f"Помилка мережі при отриманні моделей OpenAI: {type(e).__name__}"
            )

        if resp.status_code == 200:
            try:
                data = resp.json()
            except Exception:
                raise HTTPException(status_code=502, detail="Некоректна JSON-відповідь від OpenAI Models API.")

            raw_list = data.get("data", [])
            filtered_models = []

            # Excluded substrings for non-chat models
            excluded = (
                "embedding", "whisper", "tts", "dall-e", "moderation",
                "babbage", "davinci", "curie", "ada", "realtime", "canary"
            )

            for item in raw_list:
                m_id = item.get("id", "")
                lower_id = m_id.lower()

                # Exclude non-chat / specialized models
                if any(ex in lower_id for ex in excluded):
                    continue

                # Must look like a text/chat model (gpt-, o1-, o3-, chatgpt-)
                if not (lower_id.startswith(("gpt-", "o1", "o3", "chatgpt-")) or "chat" in lower_id):
                    continue

                label = m_id
                if m_id == "gpt-4o-mini":
                    label = "GPT-4o Mini (Швидка та економна)"
                elif m_id == "gpt-4o":
                    label = "GPT-4o (Максимальна якість)"
                elif m_id.startswith("o1-mini"):
                    label = f"o1-mini ({m_id})"
                elif m_id.startswith("o1"):
                    label = f"o1 Reasoning ({m_id})"

                filtered_models.append({
                    "id": m_id,
                    "name": label,
                    "description": f"OpenAI model: {m_id}",
                    "capabilities": ["chat", "completions"]
                })

            def openai_sort_key(m):
                mid = m["id"].lower()
                if "gpt-4o-mini" in mid: return 0
                if "gpt-4o" in mid: return 1
                if "o1-mini" in mid: return 2
                if "o1" in mid: return 3
                if "gpt-4-turbo" in mid: return 4
                if "gpt-4" in mid: return 5
                return 10

            filtered_models.sort(key=openai_sort_key)

            return {
                "provider": "openai",
                "models": filtered_models,
                "count": len(filtered_models)
            }
        elif resp.status_code in (401, 403):
            raise HTTPException(
                status_code=resp.status_code,
                detail="Невірний або відкликаний OpenAI API ключ (HTTP 401/403). Перевірте ключ у кабінеті OpenAI."
            )
        elif resp.status_code == 404:
            raise HTTPException(
                status_code=404,
                detail="OpenAI Models API endpoint не знайдено (HTTP 404). Перевірте Base URL."
            )
        elif resp.status_code == 429:
            raise HTTPException(
                status_code=429,
                detail="Перевищено ліміт запитів або вичерпано баланс OpenAI (HTTP 429)."
            )
        elif resp.status_code == 400:
            raise HTTPException(
                status_code=400,
                detail="Некоректний запит до OpenAI Models API (HTTP 400)."
            )
        else:
            raise HTTPException(
                status_code=resp.status_code,
                detail=f"OpenAI Models API повернув помилку (HTTP {resp.status_code})."
            )

    def _discover_anthropic_models(self, api_key: str, base_url: Optional[str]) -> Dict[str, Any]:
        target_base = (base_url or "https://api.anthropic.com").rstrip("/")
        url = f"{target_base}/v1/models"
        headers = {
            "x-api-key": api_key,
            "anthropic-version": "2023-06-01"
        }

        try:
            with httpx.Client(timeout=10.0) as client:
                resp = client.get(url, headers=headers)
        except Exception as e:
            raise HTTPException(
                status_code=504,
                detail=f"Помилка мережі при отриманні моделей Anthropic: {type(e).__name__}"
            )

        if resp.status_code == 200:
            try:
                data = resp.json()
            except Exception:
                raise HTTPException(status_code=502, detail="Некоректна JSON-відповідь від Anthropic Models API.")

            raw_models = data.get("data", [])
            filtered_models = []

            for item in raw_models:
                m_id = item.get("id", "")
                if not m_id:
                    continue
                disp = item.get("display_name") or m_id
                filtered_models.append({
                    "id": m_id,
                    "name": disp,
                    "description": f"Anthropic model: {m_id}",
                    "capabilities": ["chat", "messages"]
                })

            def anthropic_sort_key(m):
                mid = m["id"].lower()
                if "sonnet" in mid: return 0
                if "haiku" in mid: return 1
                if "opus" in mid: return 2
                return 5

            filtered_models.sort(key=anthropic_sort_key)

            return {
                "provider": "anthropic",
                "models": filtered_models,
                "count": len(filtered_models)
            }
        elif resp.status_code in (401, 403):
            raise HTTPException(
                status_code=resp.status_code,
                detail="Невірний або недійсний Anthropic API ключ (HTTP 401/403). Перевірте ключ у console.anthropic.com."
            )
        elif resp.status_code == 429:
            raise HTTPException(
                status_code=429,
                detail="Перевищено ліміт запитів або вичерпано баланс Anthropic API (HTTP 429)."
            )
        else:
            # Fallback to verified active Anthropic models if /v1/models returns 404 or unsupported on custom gateway
            fallback_models = [
                {"id": "claude-3-5-sonnet-20241022", "name": "Claude 3.5 Sonnet (Latest)", "description": "Флагманська модель Anthropic для аналізу угод", "capabilities": ["chat", "messages"]},
                {"id": "claude-3-5-haiku-20241022", "name": "Claude 3.5 Haiku", "description": "Швидка та економна модель", "capabilities": ["chat", "messages"]},
                {"id": "claude-3-opus-20240229", "name": "Claude 3 Opus", "description": "Глибокий аналіз складних стратегій", "capabilities": ["chat", "messages"]},
            ]
            return {
                "provider": "anthropic",
                "models": fallback_models,
                "count": len(fallback_models)
            }

    def _discover_custom_models(self, api_key: str, base_url: Optional[str]) -> Dict[str, Any]:
        target_base = (base_url or "http://localhost:11434/v1").rstrip("/")
        url = f"{target_base}/models"
        headers = {}
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"

        try:
            with httpx.Client(timeout=10.0) as client:
                resp = client.get(url, headers=headers)
        except Exception as e:
            raise HTTPException(
                status_code=504,
                detail=f"Помилка з'єднання з Custom / Local API ({target_base}): {type(e).__name__}"
            )

        if resp.status_code == 200:
            try:
                data = resp.json()
            except Exception:
                raise HTTPException(status_code=502, detail="Некоректна JSON-відповідь від Custom Models API.")

            raw_models = data.get("data", [])
            models_list = []
            for item in raw_models:
                m_id = item.get("id") or item.get("name")
                if m_id:
                    models_list.append({
                        "id": m_id,
                        "name": m_id,
                        "description": "Custom / Local provider model",
                        "capabilities": ["chat"]
                    })
            return {
                "provider": "custom",
                "models": models_list,
                "count": len(models_list)
            }
        else:
            raise HTTPException(
                status_code=resp.status_code,
                detail=f"Custom Models API повернув помилку HTTP {resp.status_code}: {resp.text[:150]}"
            )

    def execute_chat_completion(
        self,
        messages: List[Dict[str, str]],
        json_mode: bool = False,
        temperature: float = 0.2,
        mock_response_generator: Optional[Any] = None,
    ) -> Dict[str, Any]:
        # Enforce Global AI toggle
        ai_settings = get_global_settings()
        if not ai_settings.get("ai_enabled", True):
            raise HTTPException(
                status_code=403,
                detail="AI функції наразі вимкнено в системних налаштуваннях AI Connections."
            )

        global_usage_tracker.check_budget_limit()

        cfg = self._get_active_config()
        curr_provider = cfg.get("provider", "mock").lower()
        curr_model = cfg.get("model", "gpt-4o-mini")
        curr_key = cfg.get("api_key", "").strip()
        curr_base_url = cfg.get("base_url")

        # Mock Provider Handling
        if curr_provider == "mock":
            if mock_response_generator:
                mock_text = mock_response_generator()
            else:
                mock_text = "AI Mock Response: Processing completed successfully."

            prompt_chars = sum(len(m.get("content", "")) for m in messages)
            comp_chars = len(mock_text)
            prompt_tokens = max(1, prompt_chars // 4)
            completion_tokens = max(1, comp_chars // 4)
            cost = global_usage_tracker.record_usage("mock", prompt_tokens, completion_tokens)

            logger.info(
                f"[AI MOCK] Provider: mock | Model: {curr_model} | Tokens: {prompt_tokens + completion_tokens} | Cost: ${cost:.6f}"
            )
            return {
                "content": mock_text,
                "tokens_used": prompt_tokens + completion_tokens,
                "estimated_cost_usd": cost,
                "provider": "mock",
                "model": curr_model,
                "requested_model": curr_model,
                "actual_model": curr_model,
                "is_fallback": False,
                "fallback_reason": None,
            }

        # Real Provider Check: Disallow silent Mock fallback in standard mode!
        if not curr_key:
            if settings.APP_ENV.lower() == "test":
                # In hermetic test mode without configured key, allow mock generator
                logger.warning("[AI TEST MODE] No API key configured. Utilizing mock response in test environment.")
                mock_text = mock_response_generator() if mock_response_generator else "{}"
                return {
                    "content": mock_text,
                    "tokens_used": 10,
                    "estimated_cost_usd": 0.0,
                    "provider": "mock",
                    "model": curr_model,
                    "requested_model": curr_model,
                    "actual_model": curr_model,
                    "is_fallback": False,
                    "fallback_reason": None,
                }
            else:
                raise HTTPException(
                    status_code=400,
                    detail=f"Ключ API для активного провайдера '{curr_provider}' не налаштовано або порожній. Перейдіть до Settings -> AI Connections для введення ключа."
                )

        # Dispatch real API call
        curr_fallback_model = cfg.get("fallback_model")
        if curr_provider == "anthropic":
            return self._call_anthropic(
                model=curr_model,
                api_key=curr_key,
                base_url=curr_base_url,
                messages=messages,
                json_mode=json_mode,
                temperature=temperature
            )
        elif curr_provider == "gemini":
            return self._call_gemini(
                model=curr_model,
                api_key=curr_key,
                base_url=curr_base_url,
                messages=messages,
                json_mode=json_mode,
                temperature=temperature,
                mock_response_generator=mock_response_generator,
                fallback_model=curr_fallback_model,
            )
        else:
            return self._call_openai(
                provider=curr_provider,
                model=curr_model,
                api_key=curr_key,
                base_url=curr_base_url,
                messages=messages,
                json_mode=json_mode,
                temperature=temperature
            )

    def _call_openai(
        self,
        provider: str,
        model: str,
        api_key: str,
        base_url: Optional[str],
        messages: List[Dict[str, str]],
        json_mode: bool,
        temperature: float
    ) -> Dict[str, Any]:
        target_base = (base_url or "https://api.openai.com/v1").rstrip("/")
        url = f"{target_base}/chat/completions"
        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        }
        payload: Dict[str, Any] = {
            "model": model,
            "messages": messages,
            "temperature": temperature,
        }
        if json_mode:
            payload["response_format"] = {"type": "json_object"}

        start_time = time.time()
        last_error = None

        for attempt in range(self.max_retries + 1):
            try:
                with httpx.Client(timeout=self.default_timeout) as client:
                    response = client.post(url, headers=headers, json=payload)

                if response.status_code == 200:
                    data = response.json()
                    choice = data["choices"][0]
                    content = choice["message"]["content"]
                    usage = data.get("usage", {})
                    p_tok = usage.get("prompt_tokens", len(str(messages)) // 4)
                    c_tok = usage.get("completion_tokens", len(content) // 4)
                    cost = global_usage_tracker.record_usage(model, p_tok, c_tok)

                    duration = round(time.time() - start_time, 2)
                    logger.info(
                        f"[AI CALL OK] Provider: {provider} | Model: {model} | Duration: {duration}s | Tokens: {p_tok + c_tok} | Cost: ${cost:.6f}"
                    )
                    return {
                        "content": content,
                        "tokens_used": p_tok + c_tok,
                        "estimated_cost_usd": cost,
                        "provider": provider,
                        "model": model,
                        "requested_model": model,
                        "actual_model": model,
                        "is_fallback": False,
                        "fallback_reason": None,
                    }

                elif response.status_code in (429, 503):
                    last_error = f"HTTP {response.status_code}: {response.text}"
                    backoff = (2 ** attempt) * 0.5
                    logger.warning(f"[AI RETRY] Attempt {attempt + 1} got {response.status_code}. Sleeping {backoff}s...")
                    time.sleep(backoff)
                    continue
                else:
                    logger.error(f"[AI ERROR] HTTP {response.status_code}: {response.text}")
                    raise HTTPException(
                        status_code=response.status_code,
                        detail=f"AI Provider error ({provider}): {response.text[:200]}"
                    )

            except (httpx.TimeoutException, httpx.ConnectError) as net_err:
                last_error = str(net_err)
                backoff = (2 ** attempt) * 0.5
                logger.warning(f"[AI NETWORK RETRY] {net_err}. Backoff {backoff}s...")
                time.sleep(backoff)
                continue

        raise HTTPException(
            status_code=504,
            detail=f"AI Provider request timed out or throttled after {self.max_retries + 1} attempts. Last error: {last_error}"
        )

    def _call_anthropic(
        self,
        model: str,
        api_key: str,
        base_url: Optional[str],
        messages: List[Dict[str, str]],
        json_mode: bool,
        temperature: float
    ) -> Dict[str, Any]:
        target_base = (base_url or "https://api.anthropic.com").rstrip("/")
        url = f"{target_base}/v1/messages"
        headers = {
            "x-api-key": api_key,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
        }

        # Separate system messages from user/assistant messages for Claude
        system_content = ""
        claude_messages = []
        for m in messages:
            if m.get("role") == "system":
                system_content += m.get("content", "") + "\n"
            else:
                claude_messages.append({"role": m.get("role", "user"), "content": m.get("content", "")})

        payload: Dict[str, Any] = {
            "model": model,
            "max_tokens": 4096,
            "messages": claude_messages,
            "temperature": temperature,
        }
        if system_content.strip():
            payload["system"] = system_content.strip()

        start_time = time.time()
        with httpx.Client(timeout=self.default_timeout) as client:
            response = client.post(url, headers=headers, json=payload)

        if response.status_code == 200:
            data = response.json()
            content = ""
            for block in data.get("content", []):
                if block.get("type") == "text":
                    content += block.get("text", "")

            usage = data.get("usage", {})
            p_tok = usage.get("input_tokens", len(str(messages)) // 4)
            c_tok = usage.get("output_tokens", len(content) // 4)
            cost = global_usage_tracker.record_usage(model, p_tok, c_tok)

            duration = round(time.time() - start_time, 2)
            logger.info(
                f"[AI CALL OK] Provider: anthropic | Model: {model} | Duration: {duration}s | Tokens: {p_tok + c_tok} | Cost: ${cost:.6f}"
            )
            return {
                "content": content,
                "tokens_used": p_tok + c_tok,
                "estimated_cost_usd": cost,
                "provider": "anthropic",
                "model": model,
                "requested_model": model,
                "actual_model": model,
                "is_fallback": False,
                "fallback_reason": None,
            }
        else:
            raise HTTPException(
                status_code=response.status_code,
                detail=f"Anthropic error: {response.text[:200]}"
            )

    def _call_gemini(
        self,
        model: str,
        api_key: str,
        base_url: Optional[str],
        messages: List[Dict[str, str]],
        json_mode: bool,
        temperature: float,
        mock_response_generator: Optional[Any] = None,
        fallback_model: Optional[str] = None,
    ) -> Dict[str, Any]:
        target_base = (base_url or "https://generativelanguage.googleapis.com/v1beta").rstrip("/")
        requested_model = model
        actual_model = model
        is_fallback = False
        fallback_reason = None

        clean_model = model[7:] if model.startswith("models/") else model
        url = f"{target_base}/models/{clean_model}:generateContent?key={api_key}"

        # Convert messages to Gemini contents structure
        contents = []
        for m in messages:
            role = "user" if m.get("role") in ("user", "system") else "model"
            contents.append({"role": role, "parts": [{"text": m.get("content", "")}]})

        payload: Dict[str, Any] = {
            "contents": contents,
            "generationConfig": {
                "temperature": temperature,
                "maxOutputTokens": 4096,
            }
        }
        if json_mode:
            payload["generationConfig"]["responseMimeType"] = "application/json"

        start_time = time.time()
        response = None
        last_net_err = None

        # Execute call with controlled retry on 429
        for attempt in range(self.max_retries + 1):
            try:
                with httpx.Client(timeout=self.default_timeout) as client:
                    response = client.post(url, json=payload)
            except Exception as net_err:
                last_net_err = net_err
                if attempt < self.max_retries:
                    time.sleep(1.0 * (attempt + 1))
                    continue
                break

            if response.status_code == 429:
                if attempt < self.max_retries:
                    backoff = (attempt + 1) * 1.5
                    logger.warning(f"[GEMINI 429] Quota exceeded. Retrying in {backoff}s...")
                    time.sleep(backoff)
                    continue
            break

        if response is None:
            if (is_test_environment() or settings.APP_ENV.lower() == "test") and mock_response_generator:
                mock_text = mock_response_generator()
                return {
                    "content": mock_text,
                    "tokens_used": 20,
                    "estimated_cost_usd": 0.0,
                    "provider": "gemini",
                    "model": actual_model,
                    "requested_model": requested_model,
                    "actual_model": "mock-test",
                    "is_fallback": True,
                    "fallback_reason": f"Network error in test mode: {last_net_err}",
                }
            raise HTTPException(
                status_code=504,
                detail=f"Мережева помилка з'єднання з Gemini API: {last_net_err}"
            )

        # Explicit fallback policy: ONLY switch model if fallback_model is explicitly configured!
        if response.status_code in (404, 503) and fallback_model and clean_model != fallback_model:
            fb_clean = fallback_model[7:] if fallback_model.startswith("models/") else fallback_model
            logger.warning(f"[GEMINI {response.status_code}] Model '{clean_model}' failed. Attempting explicitly configured fallback model '{fb_clean}'...")
            fb_url = f"{target_base}/models/{fb_clean}:generateContent?key={api_key}"
            try:
                with httpx.Client(timeout=self.default_timeout) as client:
                    fb_resp = client.post(fb_url, json=payload)
                if fb_resp.status_code == 200:
                    response = fb_resp
                    actual_model = fallback_model
                    is_fallback = True
                    fallback_reason = f"Первинна модель '{requested_model}' повернула HTTP {response.status_code}. Перемкнуто на налаштований fallback '{actual_model}'."
            except Exception as fb_err:
                logger.error(f"Fallback attempt to '{fallback_model}' failed: {fb_err}")

        # Check for 429 Quota Exceeded: NEVER generate fake AI report in production!
        if response.status_code == 429:
            if (is_test_environment() or settings.APP_ENV.lower() == "test") and mock_response_generator:
                logger.warning("[AI TEST MODE] Gemini 429 in test environment: using mock generator.")
                mock_text = mock_response_generator()
                return {
                    "content": mock_text,
                    "tokens_used": 15,
                    "estimated_cost_usd": 0.0,
                    "provider": "gemini",
                    "model": actual_model,
                    "requested_model": requested_model,
                    "actual_model": "mock-test",
                    "is_fallback": True,
                    "fallback_reason": "Gemini 429 in test environment.",
                }
            raise HTTPException(
                status_code=429,
                detail="Перевищено ліміт запитів або вичерпано квоту Gemini API (HTTP 429 RESOURCE_EXHAUSTED). Зачекайте скидання квоти або змініть ключ/модель у налаштуваннях AI."
            )

        if response.status_code == 200:
            data = response.json()
            content = ""
            candidates = data.get("candidates", [])
            if candidates:
                parts = candidates[0].get("content", {}).get("parts", [])
                if parts:
                    content = parts[0].get("text", "")

            usage = data.get("usageMetadata", {})
            p_tok = usage.get("promptTokenCount", len(str(messages)) // 4)
            c_tok = usage.get("candidatesTokenCount", len(content) // 4)
            cost = global_usage_tracker.record_usage(actual_model, p_tok, c_tok)

            duration = round(time.time() - start_time, 2)
            logger.info(
                f"[AI CALL OK] Provider: gemini | Model: {actual_model} | Duration: {duration}s | Tokens: {p_tok + c_tok} | Cost: ${cost:.6f}"
            )
            return {
                "content": content,
                "tokens_used": p_tok + c_tok,
                "estimated_cost_usd": cost,
                "provider": "gemini",
                "model": actual_model,
                "requested_model": requested_model,
                "actual_model": actual_model,
                "is_fallback": is_fallback,
                "fallback_reason": fallback_reason,
            }
        else:
            if (is_test_environment() or settings.APP_ENV.lower() == "test") and mock_response_generator:
                mock_text = mock_response_generator()
                return {
                    "content": mock_text,
                    "tokens_used": 20,
                    "estimated_cost_usd": 0.0,
                    "provider": "gemini",
                    "model": actual_model,
                    "requested_model": requested_model,
                    "actual_model": "mock-test",
                    "is_fallback": True,
                    "fallback_reason": f"API HTTP {response.status_code} in test environment.",
                }
            raise HTTPException(
                status_code=response.status_code,
                detail=f"Google Gemini error (HTTP {response.status_code}): {response.text[:200]}"
            )

ai_adapter = AIProviderAdapter()
