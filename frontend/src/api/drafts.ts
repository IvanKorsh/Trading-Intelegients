import { request } from './client';

export interface DraftData {
  draft_id: string;
  payload: any;
  attachment_ids: number[];
  created_at: string;
  updated_at: string;
}

export async function saveDraftToServer(draftId: string, payload: any, attachmentIds: number[]): Promise<DraftData> {
  return request<DraftData>('/api/v1/journal/drafts', {
    method: 'POST',
    body: JSON.stringify({
      draft_id: draftId,
      payload,
      attachment_ids: attachmentIds,
    }),
  });
}

export async function fetchDraftFromServer(draftId: string): Promise<DraftData | null> {
  try {
    return await request<DraftData>(`/api/v1/journal/drafts/${draftId}`);
  } catch (err: any) {
    if (err.status === 404) {
      return null;
    }
    throw err;
  }
}

export async function deleteDraftFromServer(draftId: string): Promise<void> {
  try {
    await request<void>(`/api/v1/journal/drafts/${draftId}`, {
      method: 'DELETE',
    });
  } catch {
    // Ignore if already deleted
  }
}
