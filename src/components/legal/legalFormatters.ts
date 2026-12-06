const MONTH_SHORT = [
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

export function formatBrl(value: number, fractionDigits = 0): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(safe);
}

export function formatBrlCompact(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const abs = Math.abs(safe);
  const sign = safe < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}R$ ${(abs / 1_000_000_000).toFixed(2).replace('.', ',')}B`;
  }
  if (abs >= 1_000_000) {
    return `${sign}R$ ${(abs / 1_000_000).toFixed(2).replace('.', ',')}M`;
  }
  if (abs >= 1_000) {
    return `${sign}R$ ${(abs / 1_000).toFixed(1).replace('.', ',')}K`;
  }
  return formatBrl(safe, 0);
}

export function formatInt(value: number): string {
  const safe = Number.isFinite(value) ? Math.trunc(value) : 0;
  return new Intl.NumberFormat('pt-BR').format(safe);
}

export function formatAnomesLabel(anomes: string): string {
  if (!anomes) return '-';
  const parts = anomes.trim().split('/');
  if (parts.length !== 2) return anomes;
  const year = parts[0].slice(-2);
  const monthIdx = Number(parts[1]) - 1;
  if (monthIdx < 0 || monthIdx > 11) return anomes;
  return `${MONTH_SHORT[monthIdx]}/${year}`;
}

export function parseAnomesValues(anomes: string): string[] {
  if (!anomes || anomes === 'ALL') return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of String(anomes).split(',')) {
    const clean = part.trim();
    if (!clean || clean === 'ALL' || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

export function formatAnomesSelectionLabel(anomes: string): string {
  const list = parseAnomesValues(anomes);
  if (list.length === 0) return 'Ano Completo (Jan–Dez)';
  if (list.length === 1) return formatAnomesLabel(list[0]);

  const monthNums = Array.from(
    new Set(
      list
        .map((m) => Number(m.split('/')[1]))
        .filter((n) => Number.isFinite(n) && n >= 1 && n <= 12)
        .map((n) => Math.trunc(n))
    )
  ).sort((a, b) => a - b);

  if (monthNums.length === 0) return list.map(formatAnomesLabel).join(', ');
  if (monthNums.length === 12) return 'Ano Completo (Jan–Dez)';

  const minM = monthNums[0];
  const maxM = monthNums[monthNums.length - 1];
  const expectedSpan = maxM - minM + 1;
  const yearSuffix = (list[0].split('/')[0] || '2026').slice(-2);

  if (monthNums.length === expectedSpan) {
    return `${MONTH_SHORT[minM - 1]}–${MONTH_SHORT[maxM - 1]}/${yearSuffix} (${monthNums.length} meses)`;
  }

  const missing: string[] = [];
  const numSet = new Set(monthNums);
  for (let m = minM; m <= maxM; m += 1) {
    if (!numSet.has(m)) missing.push(MONTH_SHORT[m - 1]);
  }
  if (missing.length <= 2 && expectedSpan >= 4) {
    return `${MONTH_SHORT[minM - 1]}–${MONTH_SHORT[maxM - 1]}/${yearSuffix} (sem ${missing.join(', ')})`;
  }

  if (monthNums.length <= 4) {
    return `${monthNums.map((m) => MONTH_SHORT[m - 1]).join(', ')}/${yearSuffix}`;
  }
  return `${monthNums.length} meses selecionados`;
}

export function calcConsumptionPct(actTotal: number, referenceVal: number): number | null {
  if (!Number.isFinite(referenceVal) || Math.abs(referenceVal) < 0.01) return null;
  // Em Legal, OPEX (FCST e Realizado) é exibido com sinal positivo (-1 * DRE):
  if (referenceVal > 0) {
    return (actTotal / referenceVal) * 100;
  }
  return null;
}

export function getDisponivelTone(
  disponivel: number,
  referenceVal: number
): { label: string; textClass: string; barFill: string } {
  if (Math.abs(referenceVal) < 0.01 && Math.abs(disponivel) < 0.01) {
    return {
      label: 'Sem FCST',
      textClass: 'text-[#68756E]',
      barFill: '#94A39D',
    };
  }
  if (disponivel >= 0) {
    const pct = calcConsumptionPct(referenceVal - disponivel, referenceVal);
    if (pct !== null && pct >= 85) {
      return {
        label: 'Atenção FCST',
        textClass: 'text-amber-700',
        barFill: '#D97706',
      };
    }
    return {
      label: 'Dentro do FCST',
      textClass: 'text-emerald-700',
      barFill: '#4F927F',
    };
  }
  return {
    label: 'Acima do FCST',
    textClass: 'text-rose-700',
    barFill: '#E11D48',
  };
}
