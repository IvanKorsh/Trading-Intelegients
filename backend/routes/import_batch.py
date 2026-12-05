import logging
from typing import List, Optional
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models.import_batch import ImportBatch, ImportRecord
from backend.schemas.import_batch import (
    UploadedFileResponse,
    MappingSuggestionRequest,
    MappingSuggestionResponse,
    DryRunRequest,
    DryRunResponse,
    CommitImportRequest,
    CommitImportResponse,
    ImportBatchSummary,
    ImportBatchDetail,
    ImportRecordSummary,
    RollbackResponse,
)
from backend.services.import_parser import parse_uploaded_file, ImportParsingError, get_staging_dir
from backend.services.import_service import (
    suggest_schema_mapping,
    run_dry_run_validation,
    commit_import_batch,
    rollback_import_batch,
)

logger = logging.getLogger("historical_import_route")
router = APIRouter(prefix="/import", tags=["Historical Import"])


@router.post("/upload", response_model=UploadedFileResponse)
async def upload_import_file(file: UploadFile = File(...)):
    """
    Accepts CSV, XLSX, JSON, ZIP (with images), or PDF.
    Extracts tabular data, performs security validation, stages files.
    """
    try:
        file_bytes = await file.read()
        file_token, detected_format, columns, records, img_cnt, warnings = parse_uploaded_file(
            file_bytes, file.filename
        )
        return UploadedFileResponse(
            file_token=file_token,
            detected_format=detected_format,
            original_filename=file.filename,
            total_rows=len(records),
            columns=columns,
            preview_rows=records[:10],
            extracted_images_count=img_cnt,
            warnings=warnings,
        )
    except ImportParsingError as pe:
        raise HTTPException(status_code=400, detail=str(pe))
    except Exception as e:
        logger.exception(f"File upload parsing error: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to process file: {str(e)}")


@router.get("/staging/{file_token}/image")
def get_staging_image(file_token: str, path: str):
    """
    Serves extracted images from staging directory for pre-import visual verification.
    Guarded with strict path traversal checks.
    """
    try:
        staging_dir = get_staging_dir(file_token)
        images_dir = staging_dir / "images"
        if not images_dir.exists():
            raise HTTPException(status_code=404, detail="No staging images found for this session")

        clean_rel = path.replace("\\", "/").strip("/")
        # Path traversal prevention
        target_path = (images_dir / clean_rel).resolve()
        images_dir_resolved = images_dir.resolve()
        if not str(target_path).startswith(str(images_dir_resolved)):
            raise HTTPException(status_code=403, detail="Access denied: path outside staging boundary")

        if not target_path.exists() or not target_path.is_file():
            raise HTTPException(status_code=404, detail=f"Image not found: {clean_rel}")

        ext = target_path.suffix.lower()
        mime_map = {
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".webp": "image/webp",
            ".gif": "image/gif",
        }
        media_type = mime_map.get(ext, "image/png")
        return FileResponse(target_path, media_type=media_type)
    except HTTPException:
        raise
    except Exception as e:
        logger.exception(f"Error serving staging image: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/suggest-mapping", response_model=MappingSuggestionResponse)
def suggest_mapping(req: MappingSuggestionRequest):
    """
    Generates deterministic heuristic mapping recommendations,
    refined by AI Intelligence if configured.
    """
    try:
        return suggest_schema_mapping(
            columns=req.columns,
            sample_rows=req.sample_rows,
            use_ai=req.use_ai,
        )
    except Exception as e:
        logger.exception(f"Mapping suggestion error: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to suggest mapping: {str(e)}")


@router.post("/dry-run", response_model=DryRunResponse)
def dry_run_import(req: DryRunRequest, db: Session = Depends(get_db)):
    """
    Performs deterministic dry-run financial validation, duplicate checks,
    anomaly detection (Zero R vs BE), and previews import results without committing.
    """
    try:
        return run_dry_run_validation(
            db=db,
            file_token=req.file_token,
            mapping=req.mapping,
            default_account_id=req.default_account_id,
            default_strategy_id=req.default_strategy_id,
            default_instrument_id=req.default_instrument_id,
            conflict_resolution=req.conflict_resolution,
            account_mapping=req.account_mapping,
        )
    except ImportParsingError as pe:
        raise HTTPException(status_code=400, detail=str(pe))
    except Exception as e:
        logger.exception(f"Dry-run error: {e}")
        raise HTTPException(status_code=500, detail=f"Dry run failed: {str(e)}")


@router.post("/commit", response_model=CommitImportResponse)
def commit_import(req: CommitImportRequest, db: Session = Depends(get_db)):
    """
    Executes automated pre-import backup, atomic database writes,
    links attachments, and records source metadata.
    """
    try:
        return commit_import_batch(
            db=db,
            file_token=req.file_token,
            mapping=req.mapping,
            batch_name=req.batch_name,
            default_account_id=req.default_account_id,
            default_strategy_id=req.default_strategy_id,
            default_instrument_id=req.default_instrument_id,
            conflict_resolution=req.conflict_resolution,
            attachment_decisions=req.attachment_decisions,
            account_mapping=req.account_mapping,
        )
    except ImportParsingError as pe:
        raise HTTPException(status_code=400, detail=str(pe))
    except Exception as e:
        logger.exception(f"Commit import error: {e}")
        raise HTTPException(status_code=500, detail=f"Import commit failed: {str(e)}")


@router.get("/batches", response_model=List[ImportBatchSummary])
def get_import_batches(db: Session = Depends(get_db)):
    """
    Returns list of all historical import batches with their status and backup paths.
    """
    batches = db.query(ImportBatch).order_by(ImportBatch.created_at.desc()).all()
    res = []
    for b in batches:
        res.append(
            ImportBatchSummary(
                id=b.id,
                batch_name=b.filename,
                source_filename=b.filename,
                file_format=b.file_format,
                total_rows=b.total_rows,
                imported_count=b.imported_executions_count,
                skipped_count=b.skipped_count,
                error_count=0,
                status=b.status,
                pre_backup_path=b.pre_backup_path,
                created_at=b.created_at,
                rolled_back_at=b.updated_at if b.status == "rolled_back" else None,
            )
        )
    return res


@router.get("/batches/{batch_id}", response_model=ImportBatchDetail)
def get_import_batch_detail(batch_id: int, db: Session = Depends(get_db)):
    """
    Returns detailed batch summary along with individual import records.
    """
    batch = db.query(ImportBatch).filter(ImportBatch.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail=f"Import batch #{batch_id} not found.")

    records = db.query(ImportRecord).filter(ImportRecord.batch_id == batch_id).order_by(ImportRecord.row_index.asc()).all()

    record_summaries = []
    for r in records:
        raw_dict = {}
        if r.raw_data:
            try:
                import json
                raw_dict = json.loads(r.raw_data)
            except Exception:
                raw_dict = {"raw": r.raw_data}
        record_summaries.append(
            ImportRecordSummary(
                id=r.id,
                row_index=r.row_index,
                status=r.status,
                error_message=r.warning_messages,
                created_idea_id=r.created_idea_id,
                created_execution_id=r.created_execution_id,
                raw_data=raw_dict,
            )
        )

    return ImportBatchDetail(
        id=batch.id,
        batch_name=batch.filename,
        source_filename=batch.filename,
        file_format=batch.file_format,
        total_rows=batch.total_rows,
        imported_count=batch.imported_executions_count,
        skipped_count=batch.skipped_count,
        error_count=0,
        status=batch.status,
        pre_backup_path=batch.pre_backup_path,
        created_at=batch.created_at,
        rolled_back_at=batch.updated_at if batch.status == "rolled_back" else None,
        records=record_summaries,
    )


@router.post("/batches/{batch_id}/rollback", response_model=RollbackResponse)
def rollback_batch(batch_id: int, db: Session = Depends(get_db)):
    """
    Safely rolls back an import batch while preserving user-modified records.
    """
    try:
        return rollback_import_batch(db, batch_id)
    except ImportParsingError as pe:
        raise HTTPException(status_code=400, detail=str(pe))
    except Exception as e:
        logger.exception(f"Rollback error for batch #{batch_id}: {e}")
        raise HTTPException(status_code=500, detail=f"Rollback failed: {str(e)}")
