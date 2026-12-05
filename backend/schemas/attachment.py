from pydantic import BaseModel, ConfigDict
from datetime import datetime

class AttachmentResponse(BaseModel):
    id: int
    file_hash: str
    original_filename: str
    relative_path: str
    mime_type: str
    file_size: int
    created_at: datetime
    url: str

    model_config = ConfigDict(from_attributes=True)

class UploadResponse(BaseModel):
    id: int
    url: str
    file_hash: str
    original_filename: str
    mime_type: str
    file_size: int
    is_new: bool
