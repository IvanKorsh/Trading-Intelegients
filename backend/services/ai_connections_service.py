import os
import json
import uuid
import logging
from typing import List, Dict, Any, Optional
from datetime import datetime, timezone
from pathlib import Path

from backend.config import settings
from backend.services.ai_secrets import (
    store_api_key,
    get_api_key,
    delete_api_key,
    mask_api_key,
    is_test_environment
)

logger = logging.getLogger("ai_connections")

DATA_DIR = Path("data")
CONNECTIONS_FILE = DATA_DIR / "ai_connections.json"

DEFAULT_SETTINGS = {
    "ai_enabled": True
}

def _get_storage_path() -> Path:
    if os.environ.get("AI_CONNECTIONS_FILE"):
        p = Path(os.environ["AI_CONNECTIONS_FILE"])
        p.parent.mkdir(parents=True, exist_ok=True)
        return p
    data_dir_env = os.environ.get("DATA_DIR")
    if data_dir_env:
        d = Path(data_dir_env)
        d.mkdir(parents=True, exist_ok=True)
        return d / "ai_connections.json"
    if is_test_environment():
        test_dir = Path("data/test")
        test_dir.mkdir(parents=True, exist_ok=True)
        return test_dir / "ai_connections_test.json"
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    return CONNECTIONS_FILE

def _load_data() -> Dict[str, Any]:
    file_path = _get_storage_path()
    if not file_path.exists():
        # Initialize default structure
        initial_data = {
            "settings": DEFAULT_SETTINGS.copy(),
            "connections": []
        }
        # If env has AI configuration, seed a default entry
        if settings.AI_PROVIDER:
            default_id = "conn_default"
            initial_data["connections"].append({
                "id": default_id,
                "name": f"Default ({settings.AI_PROVIDER.capitalize()})",
                "provider": settings.AI_PROVIDER.lower(),
                "model": settings.AI_MODEL or "gpt-4o-mini",
                "base_url": settings.AI_BASE_URL or "",
                "is_active": True,
                "created_at": datetime.now(timezone.utc).isoformat(),
                "updated_at": datetime.now(timezone.utc).isoformat()
            })
            if settings.AI_API_KEY:
                store_api_key(default_id, settings.AI_API_KEY)

        _save_data(initial_data)
        return initial_data

    try:
        with open(file_path, "r", encoding="utf-8") as f:
            data = json.load(f)
            if "settings" not in data:
                data["settings"] = DEFAULT_SETTINGS.copy()
            if "connections" not in data:
                data["connections"] = []
            return data
    except Exception as e:
        logger.error(f"Error reading connections file: {e}")
        return {"settings": DEFAULT_SETTINGS.copy(), "connections": []}

def _save_data(data: Dict[str, Any]) -> None:
    file_path = _get_storage_path()
    file_path.parent.mkdir(parents=True, exist_ok=True)
    temp_path = file_path.with_suffix(".tmp")
    with open(temp_path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
    temp_path.replace(file_path)

def list_connections() -> List[Dict[str, Any]]:
    data = _load_data()
    connections = data.get("connections", [])
    result = []
    for c in connections:
        conn_id = c["id"]
        key = get_api_key(conn_id)
        has_key = bool(key and key.strip())
        result.append({
            "id": conn_id,
            "name": c.get("name", "Unnamed Connection"),
            "provider": c.get("provider", "openai"),
            "model": c.get("model", "gpt-4o-mini"),
            "fallback_model": c.get("fallback_model"),
            "base_url": c.get("base_url") or "",
            "is_active": c.get("is_active", False),
            "has_api_key": has_key,
            "masked_key": mask_api_key(key),
            "created_at": c.get("created_at"),
            "updated_at": c.get("updated_at")
        })
    return result

def get_connection(conn_id: str) -> Optional[Dict[str, Any]]:
    data = _load_data()
    for c in data.get("connections", []):
        if c["id"] == conn_id:
            key = get_api_key(conn_id)
            return {
                "id": conn_id,
                "name": c.get("name"),
                "provider": c.get("provider"),
                "model": c.get("model"),
                "fallback_model": c.get("fallback_model"),
                "base_url": c.get("base_url") or "",
                "is_active": c.get("is_active", False),
                "has_api_key": bool(key and key.strip()),
                "masked_key": mask_api_key(key),
                "created_at": c.get("created_at"),
                "updated_at": c.get("updated_at")
            }
    return None

def get_active_connection() -> Optional[Dict[str, Any]]:
    """
    Returns the currently active connection along with its decrypted API key.
    If no connection is marked active, returns the first available or None.
    """
    data = _load_data()
    connections = data.get("connections", [])
    active_conn = next((c for c in connections if c.get("is_active")), None)
    if not active_conn and connections:
        active_conn = connections[0]

    if not active_conn:
        return None

    conn_id = active_conn["id"]
    api_key = get_api_key(conn_id)
    return {
        "id": conn_id,
        "name": active_conn.get("name"),
        "provider": active_conn.get("provider"),
        "model": active_conn.get("model"),
        "fallback_model": active_conn.get("fallback_model"),
        "base_url": active_conn.get("base_url") or "",
        "api_key": api_key or "",
        "is_active": True
    }

def create_connection(
    name: str,
    provider: str,
    model: str,
    fallback_model: Optional[str] = None,
    base_url: Optional[str] = None,
    api_key: Optional[str] = None,
    is_active: bool = False
) -> Dict[str, Any]:
    data = _load_data()
    conn_id = f"conn_{uuid.uuid4().hex[:8]}"
    now = datetime.now(timezone.utc).isoformat()

    # If first connection or requested active, make it active
    connections = data.get("connections", [])
    if is_active or len(connections) == 0:
        for c in connections:
            c["is_active"] = False
        is_active = True

    new_conn = {
        "id": conn_id,
        "name": name.strip(),
        "provider": provider.lower().strip(),
        "model": model.strip(),
        "fallback_model": fallback_model.strip() if fallback_model else None,
        "base_url": (base_url or "").strip(),
        "is_active": is_active,
        "created_at": now,
        "updated_at": now
    }
    connections.append(new_conn)
    data["connections"] = connections
    _save_data(data)

    if api_key and api_key.strip():
        store_api_key(conn_id, api_key.strip())

    return {
        "id": conn_id,
        "name": new_conn["name"],
        "provider": new_conn["provider"],
        "model": new_conn["model"],
        "fallback_model": new_conn.get("fallback_model"),
        "base_url": new_conn["base_url"],
        "is_active": is_active,
        "has_api_key": bool(api_key and api_key.strip()),
        "masked_key": mask_api_key(api_key),
        "created_at": now,
        "updated_at": now
    }

def update_connection(
    conn_id: str,
    name: Optional[str] = None,
    provider: Optional[str] = None,
    model: Optional[str] = None,
    fallback_model: Optional[str] = None,
    base_url: Optional[str] = None,
    api_key: Optional[str] = None,
    is_active: Optional[bool] = None
) -> Optional[Dict[str, Any]]:
    data = _load_data()
    connections = data.get("connections", [])
    target = next((c for c in connections if c["id"] == conn_id), None)
    if not target:
        return None

    now = datetime.now(timezone.utc).isoformat()
    if name is not None:
        target["name"] = name.strip()
    if provider is not None:
        target["provider"] = provider.lower().strip()
    if model is not None:
        target["model"] = model.strip()
    if fallback_model is not None:
        target["fallback_model"] = fallback_model.strip() if fallback_model.strip() else None
    if base_url is not None:
        target["base_url"] = base_url.strip()

    if is_active is True:
        for c in connections:
            c["is_active"] = False
        target["is_active"] = True
    elif is_active is False and target.get("is_active"):
        target["is_active"] = False

    target["updated_at"] = now
    data["connections"] = connections
    _save_data(data)

    if api_key is not None:
        if api_key.strip():
            store_api_key(conn_id, api_key.strip())
        else:
            delete_api_key(conn_id)

    curr_key = get_api_key(conn_id)
    return {
        "id": conn_id,
        "name": target["name"],
        "provider": target["provider"],
        "model": target["model"],
        "base_url": target["base_url"],
        "is_active": target.get("is_active", False),
        "has_api_key": bool(curr_key and curr_key.strip()),
        "masked_key": mask_api_key(curr_key),
        "created_at": target.get("created_at"),
        "updated_at": target.get("updated_at")
    }

def delete_connection(conn_id: str) -> bool:
    data = _load_data()
    connections = data.get("connections", [])
    target = next((c for c in connections if c["id"] == conn_id), None)
    if not target:
        return False

    was_active = target.get("is_active", False)
    connections = [c for c in connections if c["id"] != conn_id]
    if was_active and connections:
        connections[0]["is_active"] = True

    data["connections"] = connections
    _save_data(data)
    delete_api_key(conn_id)
    return True

def activate_connection(conn_id: str) -> Optional[Dict[str, Any]]:
    data = _load_data()
    connections = data.get("connections", [])
    found = False
    for c in connections:
        if c["id"] == conn_id:
            c["is_active"] = True
            found = True
        else:
            c["is_active"] = False

    if not found:
        return None

    _save_data(data)
    return get_connection(conn_id)

def get_global_settings() -> Dict[str, Any]:
    data = _load_data()
    return data.get("settings", DEFAULT_SETTINGS.copy())

def update_global_settings(ai_enabled: bool) -> Dict[str, Any]:
    data = _load_data()
    if "settings" not in data:
        data["settings"] = DEFAULT_SETTINGS.copy()
    data["settings"]["ai_enabled"] = ai_enabled
    _save_data(data)
    return data["settings"]
