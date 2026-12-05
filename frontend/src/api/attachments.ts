import { request } from './client';
import type { UploadAttachmentResponse } from '../types/trade';

export async function uploadAttachment(file: File, draftId?: string): Promise<UploadAttachmentResponse> {
  const formData = new FormData();
  formData.append('file', file);
  if (draftId) {
    formData.append('draft_id', draftId);
  }

  return request<UploadAttachmentResponse>('/api/v1/attachments/upload', {
    method: 'POST',
    body: formData,
  });
}
