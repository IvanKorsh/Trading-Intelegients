import { request } from './client';
import type { Account } from '../types/trade';

export async function fetchAccounts(activeOnly?: boolean): Promise<Account[]> {
  const query = activeOnly ? '?active_only=true' : '';
  return request<Account[]>(`/api/v1/accounts${query}`);
}

export async function createAccount(data: {
  name: string;
  provider: string;
  account_type: string;
  initial_balance?: number;
  currency?: string;
  default_risk_pct?: number;
  is_active?: boolean;
}): Promise<Account> {
  return request<Account>('/api/v1/accounts', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateAccount(
  accountId: number,
  data: {
    name?: string;
    provider?: string;
    account_type?: string;
    initial_balance?: number;
    currency?: string;
    default_risk_pct?: number;
    is_active?: boolean;
  }
): Promise<Account> {
  return request<Account>(`/api/v1/accounts/${accountId}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function deleteAccount(accountId: number): Promise<void> {
  return request<void>(`/api/v1/accounts/${accountId}`, {
    method: 'DELETE',
  });
}
