import { request } from './client';

export interface BackupItem {
  filename: string;
  path: string;
  size_bytes: number;
  created_at: string;
  type: 'comprehensive_zip' | 'legacy_db';
  is_valid: boolean;
  alembic_revision: string | null;
  integrity_check: string;
  attachments_count: number;
  database_stats: Record<string, number>;
  error?: string | null;
}

export interface BackupPolicy {
  max_backups: number;
  auto_rotation_enabled: boolean;
}

export interface RestorePreview {
  backup_filename: string;
  backup_type: 'comprehensive_zip' | 'legacy_db';
  is_valid: boolean;
  backup_revision: string | null;
  current_revision: string | null;
  schema_compatible: boolean;
  backup_stats: Record<string, number>;
  current_stats: Record<string, number>;
  attachments_in_backup: number;
  created_at: string;
  note?: string | null;
}

export interface RestoreResult {
  status: string;
  message: string;
  target_database: string;
  safety_backup_created: string | null;
  restored_alembic_revision: string | null;
  restored_stats: Record<string, number>;
  restored_attachments_count: number;
  requires_restart: boolean;
}

export const backupsApi = {
  listBackups: async (): Promise<BackupItem[]> => {
    return request<BackupItem[]>('/api/v1/backups');
  },

  createBackup: async (note?: string, includeAttachments: boolean = true): Promise<any> => {
    return request('/api/v1/backups/create', {
      method: 'POST',
      body: JSON.stringify({
        note: note || undefined,
        include_attachments: includeAttachments,
      }),
    });
  },

  getPolicy: async (): Promise<BackupPolicy> => {
    return request<BackupPolicy>('/api/v1/backups/policy');
  },

  updatePolicy: async (policy: BackupPolicy): Promise<BackupPolicy> => {
    return request<BackupPolicy>('/api/v1/backups/policy', {
      method: 'POST',
      body: JSON.stringify(policy),
    });
  },

  previewRestore: async (filename: string): Promise<RestorePreview> => {
    return request<RestorePreview>(`/api/v1/backups/preview/${encodeURIComponent(filename)}`);
  },

  executeRestore: async (filename: string, confirmProduction: boolean = false): Promise<RestoreResult> => {
    return request<RestoreResult>('/api/v1/backups/restore', {
      method: 'POST',
      body: JSON.stringify({
        backup_filename: filename,
        confirm_production: confirmProduction,
      }),
    });
  },
};
