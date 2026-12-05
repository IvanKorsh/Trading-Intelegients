export function categorizeInstrumentClient(instrument: string): string {
  const cleaned = instrument.toUpperCase().replace(/[\/\-_]/g, '').trim();
  if (['XAUUSD', 'GOLD', 'XAGUSD', 'SILVER', 'USOIL', 'WTI', 'BRENT'].includes(cleaned) || /^(XAU|XAG|OIL)/.test(cleaned)) {
    return 'Commodities';
  }
  if (['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT'].includes(cleaned) || /(USDT|BTC|ETH|SOL)/.test(cleaned)) {
    return 'Crypto';
  }
  if (['NQ', 'ES', 'US30', 'DAX', 'GER40', 'SPX', 'NAS100'].includes(cleaned) || /(US30|NAS|SPX|DAX)/.test(cleaned)) {
    return 'Indices';
  }
  const FOREX_CURRENCIES = ['USD', 'EUR', 'JPY', 'GBP', 'CHF', 'AUD', 'CAD', 'NZD'];
  if (
    cleaned.length === 6 &&
    FOREX_CURRENCIES.some((c) => cleaned.startsWith(c)) &&
    FOREX_CURRENCIES.some((c) => cleaned.endsWith(c))
  ) {
    return 'Forex';
  }
  return 'Other';
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function generateUUID(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'uuid-' + Math.random().toString(36).substring(2, 9) + '-' + Date.now();
}

export function formatAccountDisplayName(
  acc: { id: number; name: string; is_active?: boolean },
  allAccounts?: Array<{ id: number; name: string }>
): string {
  if (!acc) return '';
  const hasDuplicateName =
    allAccounts && allAccounts.length > 0
      ? allAccounts.filter((a) => a.name.trim().toLowerCase() === acc.name.trim().toLowerCase()).length > 1
      : false;

  const base = hasDuplicateName ? `${acc.name} · #${acc.id}` : acc.name;
  if (acc.is_active === false) {
    return `${base} (архів)`;
  }
  return base;
}
