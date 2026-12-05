import { request } from './client';
import type { InstrumentCatalogItem, StrategyCatalogItem, SetupFactorCatalogItem } from '../types/trade';

export async function listInstruments(params?: { favorites_only?: boolean; active_only?: boolean }): Promise<InstrumentCatalogItem[]> {
  const query = new URLSearchParams();
  if (params?.favorites_only) query.set('favorites_only', 'true');
  if (params?.active_only !== undefined) query.set('active_only', String(params.active_only));
  const qs = query.toString();
  return request<InstrumentCatalogItem[]>(`/api/v1/catalogs/instruments${qs ? `?${qs}` : ''}`);
}

export async function createInstrument(data: {
  symbol: string;
  category?: string;
  display_name?: string;
  is_favorite?: boolean;
  is_active?: boolean;
  description?: string;
}): Promise<InstrumentCatalogItem> {
  return request<InstrumentCatalogItem>('/api/v1/catalogs/instruments', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateInstrument(
  id: number,
  data: Partial<InstrumentCatalogItem>
): Promise<InstrumentCatalogItem> {
  return request<InstrumentCatalogItem>(`/api/v1/catalogs/instruments/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function checkInstrumentUsage(id: number): Promise<{
  instrument_id: number;
  symbol: string;
  usage_count: number;
  can_delete: boolean;
}> {
  return request<{
    instrument_id: number;
    symbol: string;
    usage_count: number;
    can_delete: boolean;
  }>(`/api/v1/catalogs/instruments/${id}/usage`);
}

export async function deleteInstrument(id: number): Promise<{ status: string; message: string }> {
  return request<{ status: string; message: string }>(`/api/v1/catalogs/instruments/${id}`, {
    method: 'DELETE',
  });
}

export async function listStrategies(params?: { active_only?: boolean }): Promise<StrategyCatalogItem[]> {
  const query = new URLSearchParams();
  if (params?.active_only !== undefined) query.set('active_only', String(params.active_only));
  const qs = query.toString();
  return request<StrategyCatalogItem[]>(`/api/v1/catalogs/strategies${qs ? `?${qs}` : ''}`);
}

export async function createStrategy(data: {
  name: string;
  description?: string;
  target_markets?: string;
  target_sessions?: string;
  timeframes?: string;
  rules_notes?: string;
  is_active?: boolean;
}): Promise<StrategyCatalogItem> {
  return request<StrategyCatalogItem>('/api/v1/catalogs/strategies', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateStrategy(
  id: number,
  data: Partial<StrategyCatalogItem>
): Promise<StrategyCatalogItem> {
  return request<StrategyCatalogItem>(`/api/v1/catalogs/strategies/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function listSetupFactors(params?: { active_only?: boolean }): Promise<SetupFactorCatalogItem[]> {
  const query = new URLSearchParams();
  if (params?.active_only !== undefined) query.set('active_only', String(params.active_only));
  const qs = query.toString();
  return request<SetupFactorCatalogItem[]>(`/api/v1/catalogs/factors${qs ? `?${qs}` : ''}`);
}

export async function createSetupFactor(data: {
  name: string;
  category?: string;
  is_active?: boolean;
}): Promise<SetupFactorCatalogItem> {
  return request<SetupFactorCatalogItem>('/api/v1/catalogs/factors', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateSetupFactor(
  id: number,
  data: Partial<SetupFactorCatalogItem>
): Promise<SetupFactorCatalogItem> {
  return request<SetupFactorCatalogItem>(`/api/v1/catalogs/factors/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}
