from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field, ConfigDict


class UploadedFileResponse(BaseModel):
    file_token: str
    detected_format: str
    original_filename: str
    total_rows: int
    columns: List[str]
    preview_rows: List[Dict[str, Any]]
    extracted_images_count: int = 0
    warnings: List[str] = Field(default_factory=list)


class MappingSuggestionRequest(BaseModel):
    columns: List[str]
    sample_rows: List[Dict[str, Any]] = Field(default_factory=list)
    use_ai: bool = True


class MappingSuggestionResponse(BaseModel):
    mapping: Dict[str, str] = Field(
        default_factory=dict,
        description="Target field name -> Source column name",
    )
    confidence: Dict[str, float] = Field(
        default_factory=dict,
        description="Confidence score for each mapped field (0.0 - 1.0)",
    )
    field_descriptions: Dict[str, str] = Field(default_factory=dict)
    unmapped_columns: List[str] = Field(default_factory=list)
    detected_dialect: Optional[str] = None
    ai_reasoning: Optional[str] = None


class AttachmentPreviewItem(BaseModel):
    relative_path: str
    original_filename: str
    category: str = "shared_analysis"  # "shared_analysis", "execution_exit", "unclassified"
    link_status: str = "matched"  # "matched", "needs_manual_review", "unmatched"
    file_size: int = 0
    preview_url: Optional[str] = None
    sha256: Optional[str] = None
    error_message: Optional[str] = None


class DryRunRecordPreview(BaseModel):
    row_index: int
    status: str  # "valid", "warning", "error", "duplicate"
    messages: List[str] = Field(default_factory=list)
    symbol: Optional[str] = None
    direction: Optional[str] = None
    entry_date: Optional[str] = None
    exit_date: Optional[str] = None
    entry_price: Optional[float] = None
    exit_price: Optional[float] = None
    quantity: Optional[float] = None
    pnl: Optional[float] = None
    realized_r: Optional[float] = None
    result: Optional[str] = None
    strategy_name: Optional[str] = None
    account_name: Optional[str] = None
    matched_image_count: int = 0
    source_record_id: Optional[str] = None
    notion_page_id: Optional[str] = None
    attachments: List[AttachmentPreviewItem] = Field(default_factory=list)
    raw_data: Dict[str, Any] = Field(default_factory=dict)


class DryRunRequest(BaseModel):
    file_token: str
    mapping: Dict[str, str]
    default_account_id: Optional[int] = None
    default_strategy_id: Optional[int] = None
    default_instrument_id: Optional[int] = None
    conflict_resolution: str = "skip"  # "skip" or "import_as_new"
    account_mapping: Optional[Dict[str, Optional[int]]] = None


class DryRunSummary(BaseModel):
    total_rows: int
    valid_rows: int
    warning_rows: int
    error_rows: int
    duplicate_rows: int
    total_pnl: float = 0.0
    avg_r: Optional[float] = None
    win_count: int = 0
    lose_count: int = 0
    be_count: int = 0
    zero_r_anomalies: int = 0
    can_commit: bool = False
    total_attachments_found: int = 0
    total_attachments_mapped: int = 0
    attachments_need_review: int = 0
    attachments_unimportable: int = 0
    account_breakdown: Optional[Dict[str, Any]] = None


class DryRunResponse(BaseModel):
    summary: DryRunSummary
    preview_records: List[DryRunRecordPreview]
    warnings: List[str] = Field(default_factory=list)


class AttachmentCommitDecision(BaseModel):
    relative_path: str
    category: str = "shared_analysis"  # shared_analysis, execution_exit, unclassified
    include: bool = True


class CommitImportRequest(BaseModel):
    file_token: str
    mapping: Dict[str, str]
    batch_name: Optional[str] = None
    default_account_id: Optional[int] = None
    default_strategy_id: Optional[int] = None
    default_instrument_id: Optional[int] = None
    conflict_resolution: str = "skip"
    attachment_decisions: Optional[Dict[str, List[AttachmentCommitDecision]]] = None
    account_mapping: Optional[Dict[str, Optional[int]]] = None


class CommitImportResponse(BaseModel):
    batch_id: int
    batch_name: str
    backup_file: Optional[str] = None
    total_rows: int
    imported_ideas: int
    imported_executions: int
    imported_attachments: int
    skipped_rows: int
    error_rows: int
    status: str
    message: str


class ImportBatchSummary(BaseModel):
    id: int
    batch_name: str
    source_filename: str
    file_format: str
    total_rows: int
    imported_count: int
    skipped_count: int
    error_count: int
    status: str
    pre_backup_path: Optional[str] = None
    created_at: datetime
    rolled_back_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class ImportRecordSummary(BaseModel):
    id: int
    row_index: int
    status: str
    error_message: Optional[str] = None
    created_idea_id: Optional[int] = None
    created_execution_id: Optional[int] = None
    raw_data: Optional[Dict[str, Any]] = None

    model_config = ConfigDict(from_attributes=True)


class ImportBatchDetail(ImportBatchSummary):
    records: List[ImportRecordSummary] = Field(default_factory=list)


class RollbackResponse(BaseModel):
    batch_id: int
    rolled_back_ideas: int
    rolled_back_executions: int
    rolled_back_attachments: int
    skipped_modified_executions: int
    status: str
    message: str
