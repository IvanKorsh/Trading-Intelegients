from fastapi import APIRouter, HTTPException, Query, Body
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any

from backend.config import settings
from backend.services.backup_service import (
    create_comprehensive_backup,
    list_all_backups,
    preview_restore,
    execute_restore,
    get_backup_policy,
    update_backup_policy,
)

router = APIRouter(prefix="/backups", tags=["Backups"])


class BackupCreateRequest(BaseModel):
    include_attachments: bool = True
    note: Optional[str] = Field(None, max_length=200)


class BackupPolicyUpdateRequest(BaseModel):
    max_backups: int = Field(10, ge=1, le=100)
    auto_rotation_enabled: bool = False


class RestoreExecuteRequest(BaseModel):
    backup_filename: str
    confirm_production: bool = False


@router.post("/create")
def create_backup_endpoint(req: BackupCreateRequest = Body(default_factory=BackupCreateRequest)):
    try:
        res = create_comprehensive_backup(
            include_attachments=req.include_attachments,
            note=req.note
        )
        return res
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("")
def list_backups_endpoint():
    try:
        return list_all_backups()
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/policy")
def get_policy_endpoint():
    try:
        return get_backup_policy()
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/policy")
def update_policy_endpoint(req: BackupPolicyUpdateRequest):
    try:
        return update_backup_policy(
            max_backups=req.max_backups,
            auto_rotation_enabled=req.auto_rotation_enabled
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/preview/{backup_filename}")
def preview_restore_endpoint(backup_filename: str):
    try:
        return preview_restore(backup_filename)
    except FileNotFoundError as fnf:
        raise HTTPException(status_code=404, detail=str(fnf))
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/restore")
def execute_restore_endpoint(req: RestoreExecuteRequest):
    try:
        res = execute_restore(
            backup_filename=req.backup_filename,
            allow_production_override=req.confirm_production
        )
        return res
    except PermissionError as pe:
        raise HTTPException(status_code=403, detail=str(pe))
    except FileNotFoundError as fnf:
        raise HTTPException(status_code=404, detail=str(fnf))
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
