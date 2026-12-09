import { parseMonthNums } from './anomesUtils';
import { fixMojibake } from './energyAnalytics';

export interface StoredJustificationImpact {
  id?: string;
  name?: string;
  value?: number;
  justification?: string;
}

export interface StoredPeriodJustificationsLike {
  momImpacts?: StoredJustificationImpact[];
  vsOrcadoImpacts?: StoredJustificationImpact[];
  ytdImpacts?: StoredJustificationImpact[];
  suppressHistorical?: boolean;
}

export interface PlanFinJustificationItem {
  id: string;
  pacote: string;
  subPacote: string;
  classificacao: string;
  name: string;
  /** Valor na convenção OPEX (-1 * valor DRE: negativo = favorável/saving, positivo = acima do orçado) */
  opexValue: number;
  justification: string;
  period: string;
}

export interface PlanFinJustificationBucket {
  monthItems: PlanFinJustificationItem[];
  ytdItems: PlanFinJustificationItem[];
}

export interface PlanFinJustificationsPayload {
  period: string;
  monthPeriods: string[];
  ytdPeriod: string;
  byPacote: Record<string, PlanFinJustificationBucket>;
  bySubPacote: Record<string, PlanFinJustificationBucket>;
  byClassif: Record<string, PlanFinJustificationBucket>;
}

const NON_OPEX_PACKAGES = new Set([
  'ftth',
  'wholesale',
  'other revenue (swaps, iru)',
  'connection fee',
  'copper',
  'ipv4',
  'real estate',
]);

export function normalizePlanFinKey(value: unknown): string {
  return fixMojibake(value).trim().toLowerCase();
}

function sortItemsByAbsImpact(items: PlanFinJustificationItem[]): PlanFinJustificationItem[] {
  return [...items].sort((a, b) => {
    const absDiff = Math.abs(b.opexValue) - Math.abs(a.opexValue);
    if (Math.abs(absDiff) > 0.01) return absDiff;
    const aHasText = a.justification.length > 0 ? 1 : 0;
    const bHasText = b.justification.length > 0 ? 1 : 0;
    if (bHasText !== aHasText) return bHasText - aHasText;
    return a.name.localeCompare(b.name, 'pt-BR');
  });
}

function getOrCreateBucket(
  map: Record<string, PlanFinJustificationBucket>,
  key: string
): PlanFinJustificationBucket {
  if (!map[key]) {
    map[key] = { monthItems: [], ytdItems: [] };
  }
  return map[key];
}

function normalizePeriodKey(raw: unknown): string | null {
  const text = String(raw || '').trim();
  const match = text.match(/^(\d{4})[\/-](\d{1,2})$/);
  if (!match) return null;
  const month = Number(match[2]);
  return month >= 1 && month <= 12 ? `${match[1]}/${month}` : null;
}

function getExactPeriodData(
  entry: Record<string, unknown>,
  periodKey: string
): StoredPeriodJustificationsLike | null {
  const rawPeriods =
    entry.periods && typeof entry.periods === 'object'
      ? (entry.periods as Record<string, unknown>)
      : {};

  for (const [k, v] of Object.entries(rawPeriods)) {
    if (v && typeof v === 'object' && normalizePeriodKey(k) === periodKey) {
      return v as StoredPeriodJustificationsLike;
    }
  }
  if (
    entry.justifications &&
    typeof entry.justifications === 'object' &&
    normalizePeriodKey(entry.period) === periodKey
  ) {
    return entry.justifications as StoredPeriodJustificationsLike;
  }
  return null;
}

function extractNormalizedImpacts(params: {
  impacts: unknown;
  pacote: string;
  subPacote: string;
  classificacao: string;
  period: string;
  kind: 'month' | 'ytd';
}): PlanFinJustificationItem[] {
  if (!Array.isArray(params.impacts)) return [];
  const items: PlanFinJustificationItem[] = [];

  params.impacts.forEach((raw, idx) => {
    const item = raw as StoredJustificationImpact;
    const name = fixMojibake(item?.name || '').trim();
    const rawJust = fixMojibake(item?.justification || '').trim();
    const justification = rawJust === '0' ? '' : rawJust;
    const rawVal = Number(item?.value);
    const dreValue = Number.isFinite(rawVal) ? rawVal : 0;
    const opexValue = dreValue === 0 ? 0 : -dreValue;

    if (!justification && (!name || Math.abs(opexValue) < 1)) {
      return;
    }

    items.push({
      id: String(item?.id || `${params.kind}-${params.period}-${params.classificacao}-${idx}`),
      pacote: params.pacote,
      subPacote: params.subPacote,
      classificacao: params.classificacao,
      name: name || 'Justificativa',
      opexValue,
      justification,
      period: params.period,
    });
  });

  return items;
}

export function buildPlanFinJustifications(params: {
  entries: Array<Record<string, unknown>>;
  anomes?: string;
  maxClosedMonth?: number;
  resolveEntryForPeriod: (
    entry: Record<string, unknown>,
    requestedPeriod: string
  ) => StoredPeriodJustificationsLike | null;
}): PlanFinJustificationsPayload {
  const maxClosed = Math.min(12, Math.max(1, Math.trunc(params.maxClosedMonth || 11)));
  const selectedMonthNums = parseMonthNums(params.anomes);
  const effectiveMonthNums =
    selectedMonthNums.length > 0
      ? selectedMonthNums
      : Array.from({ length: maxClosed }, (_, i) => i + 1);

  const refMonth = effectiveMonthNums[effectiveMonthNums.length - 1] || maxClosed;
  const monthPeriods = effectiveMonthNums.map((m) => `2026/${m}`);
  const ytdPeriod = `2026/${refMonth}`;
  const isSingleMonth = monthPeriods.length === 1;

  const byPacote: Record<string, PlanFinJustificationBucket> = {};
  const bySubPacote: Record<string, PlanFinJustificationBucket> = {};
  const byClassif: Record<string, PlanFinJustificationBucket> = {};

  for (const entry of params.entries) {
    const rMeta =
      entry?.row && typeof entry.row === 'object'
        ? (entry.row as Record<string, unknown>)
        : null;
    if (!rMeta) continue;

    const nivel2 = fixMojibake(rMeta.nivel2 || '').trim();
    if (nivel2 !== 'V.tal') continue;

    const pacote = fixMojibake(rMeta.nivel3 || '').trim() || 'Sem Pacote';
    const subPacote = fixMojibake(rMeta.nivel4 || '').trim() || 'Sem Sub Pacote';
    const classificacao =
      fixMojibake(rMeta.n3 || entry.classification || '').trim() || 'Sem Classificação';

    const pkgNorm = normalizePlanFinKey(pacote);
    if (NON_OPEX_PACKAGES.has(pkgNorm)) continue;

    const subNorm = normalizePlanFinKey(subPacote);
    const clsNorm = normalizePlanFinKey(classificacao);
    const subKey = `${pkgNorm}::${subNorm}`;
    const clsKey = `${pkgNorm}::${subNorm}::${clsNorm}`;

    const monthItemsForEntry: PlanFinJustificationItem[] = [];
    if (isSingleMonth) {
      const resolved = params.resolveEntryForPeriod(entry, monthPeriods[0]);
      monthItemsForEntry.push(
        ...extractNormalizedImpacts({
          impacts: resolved?.vsOrcadoImpacts,
          pacote,
          subPacote,
          classificacao,
          period: monthPeriods[0],
          kind: 'month',
        })
      );
    } else {
      // Em intervalos multi-mês, lê exatamente o registro de cada mês selecionado (mais recente primeiro)
      for (let i = monthPeriods.length - 1; i >= 0; i -= 1) {
        const pKey = monthPeriods[i];
        const exact = getExactPeriodData(entry, pKey);
        if (!exact) continue;
        monthItemsForEntry.push(
          ...extractNormalizedImpacts({
            impacts: exact.vsOrcadoImpacts,
            pacote,
            subPacote,
            classificacao,
            period: pKey,
            kind: 'month',
          })
        );
      }
    }

    const resolvedYtd = params.resolveEntryForPeriod(entry, ytdPeriod);
    const ytdItemsForEntry = extractNormalizedImpacts({
      impacts: resolvedYtd?.ytdImpacts,
      pacote,
      subPacote,
      classificacao,
      period: ytdPeriod,
      kind: 'ytd',
    });

    if (monthItemsForEntry.length === 0 && ytdItemsForEntry.length === 0) {
      continue;
    }

    const pkgBucket = getOrCreateBucket(byPacote, pkgNorm);
    const subBucket = getOrCreateBucket(bySubPacote, subKey);
    const clsBucket = getOrCreateBucket(byClassif, clsKey);

    if (monthItemsForEntry.length > 0) {
      pkgBucket.monthItems.push(...monthItemsForEntry);
      subBucket.monthItems.push(...monthItemsForEntry);
      clsBucket.monthItems.push(...monthItemsForEntry);
    }

    if (ytdItemsForEntry.length > 0) {
      pkgBucket.ytdItems.push(...ytdItemsForEntry);
      subBucket.ytdItems.push(...ytdItemsForEntry);
      clsBucket.ytdItems.push(...ytdItemsForEntry);
    }
  }

  for (const bucketMap of [byPacote, bySubPacote, byClassif]) {
    for (const bucket of Object.values(bucketMap)) {
      bucket.monthItems = sortItemsByAbsImpact(bucket.monthItems);
      bucket.ytdItems = sortItemsByAbsImpact(bucket.ytdItems);
    }
  }

  return {
    period: ytdPeriod,
    monthPeriods,
    ytdPeriod,
    byPacote,
    bySubPacote,
    byClassif,
  };
}
