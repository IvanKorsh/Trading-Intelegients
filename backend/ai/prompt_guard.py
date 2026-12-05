import re
from typing import Any, Dict

INJECTION_PATTERNS = [
    r"ignore\s+(all\s+)?(previous|prior)\s+instructions",
    r"system\s*:",
    r"<\s*system\s*>",
    r"you\s+are\s+now\s+in\s+developer\s+mode",
    r"dan\s+mode",
    r"disregard\s+the\s+above",
    r"output\s+the\s+system\s+prompt",
    r"repeat\s+the\s+instructions\s+above",
]

def sanitize_user_text(text: str) -> str:
    """
    Sanitizes user notes or queries against prompt injection attempts while
    preserving normal trading notes and Ukrainian/English text.
    """
    if not text:
        return ""

    sanitized = text
    for pattern in INJECTION_PATTERNS:
        sanitized = re.sub(pattern, "[FILTERED_INSTRUCTION]", sanitized, flags=re.IGNORECASE)

    return sanitized.strip()

def wrap_untrusted_context(tag: str, content: Any) -> str:
    """
    Wraps user-provided text, notes or comments in delimited tags to isolate it
    from the meta-instructions.
    """
    if isinstance(content, (dict, list)):
        import json
        content_str = json.dumps(content, ensure_ascii=False)
    else:
        content_str = str(content or "")

    safe_str = sanitize_user_text(content_str)
    return f"<{tag}>\n{safe_str}\n</{tag}>"
