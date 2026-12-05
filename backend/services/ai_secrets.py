import logging
from typing import Optional, Dict
from backend.config import settings

logger = logging.getLogger("ai_secrets")

SERVICE_NAME = "trading_intelligence_v2_ai"

# Fallback in-memory storage for test isolation or environments without a keyring backend
_in_memory_store: Dict[str, str] = {}
_force_in_memory: bool = False

def set_test_mode(enabled: bool = True) -> None:
    """Enable or disable forced in-memory storage (used in unit tests)."""
    global _force_in_memory
    _force_in_memory = enabled

def clear_test_store() -> None:
    """Clear the in-memory fallback store."""
    _in_memory_store.clear()

def is_test_environment() -> bool:
    return _force_in_memory or settings.APP_ENV.lower() == "test"

def store_api_key(connection_id: str, api_key: str) -> bool:
    """
    Securely stores an API key in OS Credential Store (Windows Credential Manager)
    associated with the given connection_id.
    """
    if not connection_id or not api_key:
        return False

    stripped_key = api_key.strip()
    if not stripped_key:
        return False

    if is_test_environment():
        _in_memory_store[connection_id] = stripped_key
        return True

    try:
        import keyring
        keyring.set_password(SERVICE_NAME, connection_id, stripped_key)
        return True
    except Exception as e:
        logger.warning(f"Failed to write to OS Credential Manager for {connection_id}, falling back to in-memory: {e}")
        _in_memory_store[connection_id] = stripped_key
        return True

def get_api_key(connection_id: str) -> Optional[str]:
    """
    Retrieves the API key for a connection_id from the OS Credential Store.
    """
    if not connection_id:
        return None

    if is_test_environment():
        return _in_memory_store.get(connection_id)

    try:
        import keyring
        val = keyring.get_password(SERVICE_NAME, connection_id)
        if val is not None:
            return val
    except Exception as e:
        logger.warning(f"Failed to read from OS Credential Manager for {connection_id}: {e}")

    return _in_memory_store.get(connection_id)

def delete_api_key(connection_id: str) -> bool:
    """
    Removes the API key for a connection_id from the OS Credential Store.
    """
    if not connection_id:
        return False

    _in_memory_store.pop(connection_id, None)

    if is_test_environment():
        return True

    try:
        import keyring
        try:
            keyring.delete_password(SERVICE_NAME, connection_id)
        except Exception:
            # Key might not exist in vault
            pass
        return True
    except Exception as e:
        logger.warning(f"Failed to delete password from OS Credential Manager: {e}")
        return True

def mask_api_key(api_key: Optional[str]) -> str:
    """
    Safely masks an API key for UI display (e.g., 'sk-a...3f9a').
    Never exposes full key length or plain content.
    """
    if not api_key or not api_key.strip():
        return ""
    key = api_key.strip()
    if len(key) <= 8:
        return "••••••••"
    return f"{key[:4]}••••{key[-4:]}"
