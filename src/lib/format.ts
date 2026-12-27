export function formatNumber(value: number | null | undefined, decimals = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toLocaleString('es-ES', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatSigned(value: number | null | undefined, decimals = 2, suffix = ''): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const sign = value > 0 ? '+' : '';
  return `${sign}${formatNumber(value, decimals)}${suffix}`;
}

export function formatBillions(value: number | null | undefined, showSign = false): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  const sign = value > 0 ? (showSign ? '+' : '') : value < 0 ? '-' : '';
  if (abs >= 1000) {
    return `${sign}$${formatNumber(abs / 1000, 2)}T`;
  }
  return `${sign}$${formatNumber(abs, 1)}B`;
}

export function formatCompactUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}$${formatNumber(abs / 1_000_000_000, 2)}B`;
  if (abs >= 1_000_000) return `${sign}$${formatNumber(abs / 1_000_000, 2)}M`;
  if (abs >= 1_000) return `${sign}$${formatNumber(abs / 1_000, 1)}K`;
  return `${sign}$${formatNumber(abs, 0)}`;
}

export function formatRelativeTime(timestampMs: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 60) return `hace ${diffSec}s`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `hace ${diffMin} min`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `hace ${diffH} h`;
  const diffD = Math.floor(diffH / 24);
  return `hace ${diffD} d`;
}

export function formatShortDate(isoDate: string): string {
  if (!isoDate) return '—';
  const d = new Date(isoDate.length === 10 ? `${isoDate}T12:00:00Z` : isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });
}

export function formatCountdown(targetIso: string): string {
  const ms = Date.parse(targetIso) - Date.now();
  if (!Number.isFinite(ms)) return '—';
  if (ms <= 0) return 'Publicado';
  const totalMin = Math.floor(ms / 60_000);
  const days = Math.floor(totalMin / (60 * 24));
  const hours = Math.floor((totalMin % (60 * 24)) / 60);
  const mins = totalMin % 60;
  if (days > 0) return `en ${days}d ${hours}h`;
  if (hours > 0) return `en ${hours}h ${mins}m`;
  return `en ${mins}m`;
}
