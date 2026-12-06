const MONTH_NAMES = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

export function formatBrl(value: number, decimals = 2): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
}

export function formatBrlCompact(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const abs = Math.abs(safe);
  const sign = safe < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}R$ ${(abs / 1_000_000_000).toFixed(2).replace('.', ',')} B`;
  }
  if (abs >= 1_000_000) {
    return `${sign}R$ ${(abs / 1_000_000).toFixed(2).replace('.', ',')} M`;
  }
  if (abs >= 1_000) {
    return `${sign}R$ ${(abs / 1_000).toFixed(1).replace('.', ',')} k`;
  }
  return formatBrl(safe, 0);
}

export function formatInt(value: number): string {
  const safe = Number.isFinite(value) ? Math.trunc(value) : 0;
  return new Intl.NumberFormat('pt-BR').format(safe);
}

export function formatAnomesLabel(anomes: string): string {
  const clean = String(anomes || '').trim().toUpperCase();
  if (clean === '2026/S1') return 'Jan–Jun/26';
  const parts = String(anomes || '').split('/');
  if (parts.length !== 2) return anomes || '—';
  const year = parts[0].slice(-2);
  const monthIdx = Number(parts[1]) - 1;
  const mName = MONTH_NAMES[monthIdx];
  if (!mName) return anomes;
  return `${mName}/${year}`;
}

export function calcConsumptionPct(real: number, bgt: number): number | null {
  if (!Number.isFinite(bgt) || Math.abs(bgt) < 0.01) return null;
  return (real / Math.abs(bgt)) * 100;
}

export function formatPctDelta(delta: number, base: number): string {
  if (!Number.isFinite(base) || Math.abs(base) < 0.01) return '—';
  const pct = (delta / Math.abs(base)) * 100;
  return `${pct > 0 ? '+' : ''}${pct.toFixed(1).replace('.', ',')}%`;
}
