import { request } from './client';

export interface DailyNoteDayStats {
  net_r: number;
  trades_count: number;
  wins: number;
  losses: number;
  be: number;
  scope: string;
}

export interface DailyNote {
  id: number;
  note_date: string; // YYYY-MM-DD
  content: string;
  created_at: string;
  updated_at: string;
  day_stats?: DailyNoteDayStats;
}

export interface DailyNoteListResponse {
  items: DailyNote[];
  total: number;
}

export interface DailyNotesFilterParams {
  month?: string; // YYYY-MM
  from?: string; // YYYY-MM-DD
  to?: string; // YYYY-MM-DD
  search?: string;
  limit?: number;
  offset?: number;
}

export async function fetchDailyNotes(params: DailyNotesFilterParams = {}): Promise<DailyNoteListResponse> {
  const query = new URLSearchParams();
  if (params.month) query.set('month', params.month);
  if (params.from) query.set('from', params.from);
  if (params.to) query.set('to', params.to);
  if (params.search) query.set('search', params.search);
  if (params.limit !== undefined) query.set('limit', String(params.limit));
  if (params.offset !== undefined) query.set('offset', String(params.offset));

  const qs = query.toString();
  return request<DailyNoteListResponse>(`/api/v1/daily-notes${qs ? `?${qs}` : ''}`);
}

export async function fetchDailyNoteByDate(dateStr: string): Promise<DailyNote | null> {
  try {
    return await request<DailyNote>(`/api/v1/daily-notes/${encodeURIComponent(dateStr)}`);
  } catch (err: any) {
    if (err.status === 404) {
      return null;
    }
    throw err;
  }
}

export async function saveDailyNote(dateStr: string, content: string): Promise<DailyNote> {
  return request<DailyNote>(`/api/v1/daily-notes/${encodeURIComponent(dateStr)}`, {
    method: 'PUT',
    body: JSON.stringify({ content }),
  });
}

export async function deleteDailyNote(dateStr: string): Promise<void> {
  await request<{ status: string; note_date: string }>(`/api/v1/daily-notes/${encodeURIComponent(dateStr)}`, {
    method: 'DELETE',
  });
}
