const MONTH_SHORT_PT = [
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

export const MONTH_FULL_NAMES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export function parseAnomesValues(anomes: string | undefined): string[] {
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

export function parseAnomesMonthNums(anomes: string | undefined): number[] {
  const list = parseAnomesValues(anomes);
  if (list.length === 0) return [];
  return Array.from(
    new Set(
      list
        .map((v) => Number(v.split('/')[1]))
        .filter((n) => Number.isFinite(n) && n >= 1 && n <= 12)
        .map((n) => Math.trunc(n))
    )
  ).sort((a, b) => a - b);
}

export function formatMonthKey(monthNum: number, year = 2026, zeroPad = false): string {
  const m = Math.max(1, Math.min(12, Math.trunc(monthNum)));
  const mStr = zeroPad ? String(m).padStart(2, '0') : String(m);
  return `${year}/${mStr}`;
}

export function buildRangeAnomesValue(
  startNum: number,
  endNum: number,
  year = 2026,
  zeroPad = false
): string {
  const s = Math.min(startNum, endNum);
  const e = Math.max(startNum, endNum);
  if (s <= 1 && e >= 12) return 'ALL';
  const vals: string[] = [];
  for (let m = s; m <= e; m += 1) {
    vals.push(formatMonthKey(m, year, zeroPad));
  }
  return vals.join(',');
}

export function formatSingleAnomes(anomes: string): string {
  if (!anomes) return '-';
  const parts = anomes.trim().split('/');
  if (parts.length !== 2) return anomes;
  const year = parts[0].slice(-2);
  const monthIdx = Number(parts[1]) - 1;
  if (monthIdx < 0 || monthIdx > 11) return anomes;
  return `${MONTH_SHORT_PT[monthIdx]}/${year}`;
}

export function formatAnomesSelectionLabel(anomes: string | undefined): string {
  const list = parseAnomesValues(anomes);
  if (list.length === 0) return 'Ano Completo (Jan–Dez)';
  if (list.length === 1) return formatSingleAnomes(list[0]);

  const monthNums = parseAnomesMonthNums(anomes);
  if (monthNums.length === 0) return list.map(formatSingleAnomes).join(', ');
  if (monthNums.length === 12) return 'Ano Completo (Jan–Dez)';

  const minM = monthNums[0];
  const maxM = monthNums[monthNums.length - 1];
  const expectedSpan = maxM - minM + 1;
  const yearSuffix = (list[0].split('/')[0] || '2026').slice(-2);

  if (monthNums.length === expectedSpan) {
    return `${MONTH_SHORT_PT[minM - 1]}–${MONTH_SHORT_PT[maxM - 1]}/${yearSuffix} (${monthNums.length} meses)`;
  }

  const missing: string[] = [];
  const numSet = new Set(monthNums);
  for (let m = minM; m <= maxM; m += 1) {
    if (!numSet.has(m)) missing.push(MONTH_SHORT_PT[m - 1]);
  }
  if (missing.length <= 2 && expectedSpan >= 4) {
    return `${MONTH_SHORT_PT[minM - 1]}–${MONTH_SHORT_PT[maxM - 1]}/${yearSuffix} (sem ${missing.join(', ')})`;
  }

  if (monthNums.length <= 4) {
    return `${monthNums.map((m) => MONTH_SHORT_PT[m - 1]).join(', ')}/${yearSuffix}`;
  }
  return `${monthNums.length} meses selecionados`;
}

export function formatMonthFilterSummary(anomes: string | undefined): string {
  const monthNums = parseAnomesMonthNums(anomes);
  if (monthNums.length === 0 || monthNums.length === 12) {
    return 'Janeiro a Dezembro';
  }
  if (monthNums.length === 1) {
    return MONTH_FULL_NAMES_PT[monthNums[0] - 1] || 'Janeiro a Dezembro';
  }

  const runs: Array<{ start: number; end: number }> = [];
  let start = monthNums[0];
  let end = monthNums[0];
  for (let i = 1; i < monthNums.length; i += 1) {
    const cur = monthNums[i];
    if (cur === end + 1) {
      end = cur;
    } else {
      runs.push({ start, end });
      start = cur;
      end = cur;
    }
  }
  runs.push({ start, end });

  return runs
    .map((r) =>
      r.start === r.end
        ? MONTH_FULL_NAMES_PT[r.start - 1]
        : `${MONTH_FULL_NAMES_PT[r.start - 1]} a ${MONTH_FULL_NAMES_PT[r.end - 1]}`
    )
    .join(', ');
}
