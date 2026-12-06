import { BigQuery } from '@google-cloud/bigquery';
import { parseAnomesList } from './anomesUtils';
import { buildFastXlsxBuffer, queryBigQueryFast } from './excelExport';
import { fixMojibake } from './energyAnalytics';

const VW_IFRS16_TABLE = '`vtal-fpea-prd.419556.VW_IFRS16`';

export interface Ifrs16FilterParams {
  contaRazao?: string;
  tipoLancamento?: string;
  contaContrapartida?: string;
  anomes?: string;
  search?: string;
}

interface Ifrs16ColumnMap {
  contaRazao: string;
  descContaRazao: string | null;
  tipoLancamento: string;
  descTipoLancamento: string | null;
  contaContrapartida: string;
  descContrapartida: string | null;
  anomes: string;
  valor: string;
}

interface GroupedCell {
  contaRazao: string;
  descContaRazao: string;
  tipoLancamento: string;
  descTipoLancamento: string;
  contaContrapartida: string;
  descContrapartida: string;
  anomes: string;
  valor: number;
  rowCount: number;
}

const SCHEMA_TTL_MS = 15 * 60 * 1000;
const BASE_CACHE_TTL_MS = 5 * 60 * 1000;

let schemaCache: { expiresAt: number; columns: Ifrs16ColumnMap } | null = null;
let groupedBaseCache: { expiresAt: number; cells: GroupedCell[] } | null = null;

function safeSqlCol(name: string): string {
  if (!/^[A-Za-z0-9_]+$/.test(name)) {
    throw new Error(`Nome de coluna inválido: ${name}`);
  }
  return `\`${name}\``;
}

function numVal(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function intVal(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

export function anomesSortKey(anomes: string): number {
  const clean = String(anomes || '').trim();
  const slashMatch = clean.match(/^(\d{4})[\/\-](\d{1,2})$/);
  if (slashMatch) {
    return Number(slashMatch[1]) * 100 + Number(slashMatch[2]);
  }
  const compactMatch = clean.match(/^(\d{4})(\d{2})$/);
  if (compactMatch) {
    return Number(compactMatch[1]) * 100 + Number(compactMatch[2]);
  }
  return 0;
}

async function runBqQuery(
  bigquery: BigQuery,
  query: string,
  params: Record<string, unknown> = {}
): Promise<Record<string, unknown>[]> {
  const options: { query: string; params?: Record<string, unknown>; location?: string } = {
    query,
    location: 'southamerica-east1',
  };
  if (Object.keys(params).length > 0) {
    options.params = params;
  }
  try {
    const [rows] = await bigquery.query(options);
    return rows as Record<string, unknown>[];
  } catch {
    delete options.location;
    const [rows] = await bigquery.query(options);
    return rows as Record<string, unknown>[];
  }
}

async function resolveIfrs16Columns(
  bigquery: BigQuery,
  forceRefresh = false
): Promise<Ifrs16ColumnMap> {
  const now = Date.now();
  if (!forceRefresh && schemaCache && schemaCache.expiresAt > now) {
    return schemaCache.columns;
  }

  let rawFieldNames: string[] = [];
  try {
    const [metadata] = await bigquery.dataset('419556').table('VW_IFRS16').getMetadata();
    rawFieldNames = ((metadata?.schema?.fields || []) as Array<{ name?: string }>)
      .map((f) => String(f.name || '').trim())
      .filter(Boolean);
  } catch {
    // Fallback inspecionando 1 linha caso getMetadata não retorne schema na view
  }

  if (rawFieldNames.length === 0) {
    const sampleRows = await runBqQuery(
      bigquery,
      `SELECT * FROM ${VW_IFRS16_TABLE} LIMIT 1`
    );
    if (sampleRows.length > 0) {
      rawFieldNames = Object.keys(sampleRows[0]);
    }
  }

  const findCol = (candidates: string[], exclude: Set<string> = new Set()): string | null => {
    const byLower = new Map(rawFieldNames.map((n) => [n.toLowerCase(), n]));
    for (const c of candidates) {
      const hit = byLower.get(c.toLowerCase());
      if (hit && !exclude.has(hit)) return hit;
    }
    return null;
  };

  if (rawFieldNames.length === 0) {
    const fallback: Ifrs16ColumnMap = {
      contaRazao: 'conta_do_razao',
      descContaRazao: 'DESCRICAO_CONTA_RAZAO',
      tipoLancamento: 'TIPO_LANCAMENTO',
      descTipoLancamento: 'DESCRICAO_TIPO_LANCAMENTO',
      contaContrapartida: 'conta_contrapartida',
      descContrapartida: 'DESCRICAO_CONTA_CONTRAPARTIDA',
      anomes: 'anomes',
      valor: 'valor',
    };
    schemaCache = { expiresAt: now + SCHEMA_TTL_MS, columns: fallback };
    return fallback;
  }

  const used = new Set<string>();
  const pick = (candidates: string[], defaultCol: string | null): string | null => {
    const found = findCol(candidates, used);
    if (found) {
      used.add(found);
      return found;
    }
    return defaultCol;
  };

  const contaRazao = pick(['conta_do_razao', 'conta_razao', 'conta'], 'conta_do_razao')!;
  const descContaRazao = pick(
    ['DESCRICAO_CONTA_RAZAO', 'DESC_CONTA_RAZAO', 'CONTA_CONTABIL_DESCRICAO', 'DESCRICAO_CONTA'],
    null
  );
  const tipoLancamento = pick(['TIPO_LANCAMENTO', 'tipo'], 'TIPO_LANCAMENTO')!;
  const descTipoLancamento = pick(
    ['DESCRICAO_TIPO_LANCAMENTO', 'DESC_TIPO_LANCAMENTO'],
    null
  );
  const contaContrapartida = pick(
    ['conta_contrapartida', 'contrapartida'],
    'conta_contrapartida'
  )!;

  let descContrapartida = pick(
    [
      'DESCRICAO_CONTA_CONTRAPARTIDA',
      'DESCRICAO_CONTRAPARTIDA',
      'DESC_CONTA_CONTRAPARTIDA',
      'DESC_CONTRAPARTIDA',
    ],
    null
  );
  if (!descContrapartida) {
    const remainingDesc = rawFieldNames.find(
      (n) => !used.has(n) && /^(descricao|desc)_/i.test(n)
    );
    if (remainingDesc) {
      used.add(remainingDesc);
      descContrapartida = remainingDesc;
    }
  }

  const anomes = pick(['anomes', 'ano_mes', 'competencia', 'periodo'], 'anomes')!;
  const valor = pick(['valor', 'montante', 'saldo', 'vlr'], 'valor')!;

  const columns: Ifrs16ColumnMap = {
    contaRazao,
    descContaRazao,
    tipoLancamento,
    descTipoLancamento,
    contaContrapartida,
    descContrapartida,
    anomes,
    valor,
  };

  schemaCache = { expiresAt: now + SCHEMA_TTL_MS, columns };
  return columns;
}

async function fetchGroupedBase(
  bigquery: BigQuery,
  forceRefresh = false
): Promise<GroupedCell[]> {
  const now = Date.now();
  if (!forceRefresh && groupedBaseCache && groupedBaseCache.expiresAt > now) {
    return groupedBaseCache.cells;
  }

  const cols = await resolveIfrs16Columns(bigquery, forceRefresh);

  const contaExpr = `COALESCE(NULLIF(TRIM(CAST(${safeSqlCol(cols.contaRazao)} AS STRING)), ''), 'Sem Conta')`;
  const descContaExpr = cols.descContaRazao
    ? `COALESCE(NULLIF(TRIM(CAST(${safeSqlCol(cols.descContaRazao)} AS STRING)), ''), 'Sem Descrição')`
    : `'Sem Descrição'`;
  const tipoExpr = `COALESCE(NULLIF(TRIM(CAST(${safeSqlCol(cols.tipoLancamento)} AS STRING)), ''), 'N/I')`;
  const descTipoExpr = cols.descTipoLancamento
    ? `COALESCE(NULLIF(TRIM(CAST(${safeSqlCol(cols.descTipoLancamento)} AS STRING)), ''), ${tipoExpr})`
    : tipoExpr;
  const contraExpr = `COALESCE(NULLIF(TRIM(CAST(${safeSqlCol(cols.contaContrapartida)} AS STRING)), ''), 'Sem Contrapartida')`;
  const descContraExpr = cols.descContrapartida
    ? `COALESCE(NULLIF(TRIM(CAST(${safeSqlCol(cols.descContrapartida)} AS STRING)), ''), '—')`
    : `'—'`;
  const anomesExpr = `COALESCE(NULLIF(TRIM(CAST(${safeSqlCol(cols.anomes)} AS STRING)), ''), 'N/I')`;
  const valorExpr = `COALESCE(SAFE_CAST(${safeSqlCol(cols.valor)} AS FLOAT64), 0)`;

  const sql = `
    SELECT
      ${contaExpr} AS conta_razao,
      ${descContaExpr} AS desc_conta_razao,
      ${tipoExpr} AS tipo_lancamento,
      ${descTipoExpr} AS desc_tipo_lancamento,
      ${contraExpr} AS conta_contrapartida,
      ${descContraExpr} AS desc_contrapartida,
      ${anomesExpr} AS anomes,
      ROUND(SUM(${valorExpr}), 2) AS total_valor,
      COUNT(*) AS row_count
    FROM ${VW_IFRS16_TABLE}
    GROUP BY 1, 2, 3, 4, 5, 6, 7
  `;

  const rows = await runBqQuery(bigquery, sql);
  const cells: GroupedCell[] = rows.map((r) => ({
    contaRazao: fixMojibake(r.conta_razao) || 'Sem Conta',
    descContaRazao: fixMojibake(r.desc_conta_razao) || 'Sem Descrição',
    tipoLancamento: fixMojibake(r.tipo_lancamento) || 'N/I',
    descTipoLancamento: fixMojibake(r.desc_tipo_lancamento) || 'N/I',
    contaContrapartida: fixMojibake(r.conta_contrapartida) || 'Sem Contrapartida',
    descContrapartida: fixMojibake(r.desc_contrapartida) || '—',
    anomes: fixMojibake(r.anomes) || 'N/I',
    valor: numVal(r.total_valor),
    rowCount: intVal(r.row_count),
  }));

  groupedBaseCache = { expiresAt: now + BASE_CACHE_TTL_MS, cells };
  return cells;
}

function buildOptionsFromCells(cells: GroupedCell[]) {
  const contasMap = new Map<string, { value: string; label: string; total: number }>();
  const tiposMap = new Map<string, { value: string; label: string; total: number }>();
  const contraMap = new Map<string, { value: string; label: string; total: number }>();
  const monthsSet = new Set<string>();

  for (const c of cells) {
    const existingConta = contasMap.get(c.contaRazao);
    if (existingConta) {
      existingConta.total += c.valor;
    } else {
      contasMap.set(c.contaRazao, {
        value: c.contaRazao,
        label:
          c.descContaRazao && c.descContaRazao !== 'Sem Descrição'
            ? `${c.contaRazao} · ${c.descContaRazao}`
            : c.contaRazao,
        total: c.valor,
      });
    }

    const existingTipo = tiposMap.get(c.tipoLancamento);
    if (existingTipo) {
      existingTipo.total += c.valor;
    } else {
      tiposMap.set(c.tipoLancamento, {
        value: c.tipoLancamento,
        label:
          c.descTipoLancamento && c.descTipoLancamento !== c.tipoLancamento
            ? `${c.tipoLancamento} · ${c.descTipoLancamento}`
            : c.tipoLancamento,
        total: c.valor,
      });
    }

    const existingContra = contraMap.get(c.contaContrapartida);
    if (existingContra) {
      existingContra.total += c.valor;
    } else {
      contraMap.set(c.contaContrapartida, {
        value: c.contaContrapartida,
        label:
          c.descContrapartida && c.descContrapartida !== '—'
            ? `${c.contaContrapartida} · ${c.descContrapartida}`
            : c.contaContrapartida,
        total: c.valor,
      });
    }

    if (c.anomes && c.anomes !== 'N/I') {
      monthsSet.add(c.anomes);
    }
  }

  return {
    contasRazao: Array.from(contasMap.values()).sort((a, b) =>
      a.value.localeCompare(b.value, 'pt-BR', { numeric: true })
    ),
    tiposLancamento: Array.from(tiposMap.values()).sort(
      (a, b) => Math.abs(b.total) - Math.abs(a.total)
    ),
    contasContrapartida: Array.from(contraMap.values()).sort((a, b) =>
      a.value.localeCompare(b.value, 'pt-BR', { numeric: true })
    ),
    months: Array.from(monthsSet).sort((a, b) => anomesSortKey(a) - anomesSortKey(b)),
  };
}

export async function getIfrs16DashboardData(
  bigquery: BigQuery,
  filters: Ifrs16FilterParams,
  forceRefresh = false
) {
  const allCells = await fetchGroupedBase(bigquery, forceRefresh);
  const filterOptions = buildOptionsFromCells(allCells);

  const searchTerm = (filters.search || '').trim().toLowerCase();

  const anomesList = parseAnomesList(filters.anomes);
  const anomesSet = new Set(anomesList);

  const filteredCells = allCells.filter((cell) => {
    if (filters.contaRazao && filters.contaRazao !== 'ALL' && cell.contaRazao !== filters.contaRazao) {
      return false;
    }
    if (
      filters.tipoLancamento &&
      filters.tipoLancamento !== 'ALL' &&
      cell.tipoLancamento !== filters.tipoLancamento
    ) {
      return false;
    }
    if (
      filters.contaContrapartida &&
      filters.contaContrapartida !== 'ALL' &&
      cell.contaContrapartida !== filters.contaContrapartida
    ) {
      return false;
    }
    if (anomesSet.size > 0 && !anomesSet.has(cell.anomes)) {
      return false;
    }
    if (searchTerm) {
      const haystack = [
        cell.contaRazao,
        cell.descContaRazao,
        cell.tipoLancamento,
        cell.descTipoLancamento,
        cell.contaContrapartida,
        cell.descContrapartida,
        cell.anomes,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(searchTerm)) return false;
    }
    return true;
  });

  // Colunas de competência ordenadas cronologicamente
  const monthColumns = Array.from(
    new Set(filteredCells.map((c) => c.anomes).filter((m) => m && m !== 'N/I'))
  ).sort((a, b) => anomesSortKey(a) - anomesSortKey(b));

  // Evolução mensal
  const monthlyMap = new Map<string, { anomes: string; total: number; rowCount: number }>();
  for (const m of monthColumns) {
    monthlyMap.set(m, { anomes: m, total: 0, rowCount: 0 });
  }
  for (const cell of filteredCells) {
    const entry = monthlyMap.get(cell.anomes);
    if (entry) {
      entry.total += cell.valor;
      entry.rowCount += cell.rowCount;
    }
  }
  const monthly = Array.from(monthlyMap.values()).map((m) => ({
    ...m,
    total: Number(m.total.toFixed(2)),
  }));

  // Montar árvore Pivot fiel ao print:
  // conta_do_razao -> TIPO_LANCAMENTO (com DESCRICAO_TIPO_LANCAMENTO) -> conta_contrapartida (+ DESCRICAO)
  interface ContraAccumulator {
    contaContrapartida: string;
    descContrapartida: string;
    byMonth: Record<string, number>;
    total: number;
    rowCount: number;
  }

  interface TipoAccumulator {
    tipoLancamento: string;
    descTipoLancamento: string;
    byMonth: Record<string, number>;
    total: number;
    rowCount: number;
    contrapartidas: Map<string, ContraAccumulator>;
  }

  interface ContaAccumulator {
    contaRazao: string;
    descContaRazao: string;
    byMonth: Record<string, number>;
    total: number;
    rowCount: number;
    tipos: Map<string, TipoAccumulator>;
  }

  const contasTree = new Map<string, ContaAccumulator>();
  const totalsByMonth: Record<string, number> = {};
  for (const m of monthColumns) totalsByMonth[m] = 0;

  let grandTotal = 0;
  let totalRows = 0;

  const tipoSummaryMap = new Map<
    string,
    { tipoLancamento: string; descTipoLancamento: string; total: number; rowCount: number }
  >();
  const contraSummaryMap = new Map<
    string,
    { contaContrapartida: string; descContrapartida: string; total: number; rowCount: number }
  >();

  for (const cell of filteredCells) {
    grandTotal += cell.valor;
    totalRows += cell.rowCount;
    if (cell.anomes in totalsByMonth) {
      totalsByMonth[cell.anomes] += cell.valor;
    }

    // Resumos rápidos para KPIs
    const tKey = cell.tipoLancamento;
    const tSum = tipoSummaryMap.get(tKey);
    if (tSum) {
      tSum.total += cell.valor;
      tSum.rowCount += cell.rowCount;
    } else {
      tipoSummaryMap.set(tKey, {
        tipoLancamento: cell.tipoLancamento,
        descTipoLancamento: cell.descTipoLancamento,
        total: cell.valor,
        rowCount: cell.rowCount,
      });
    }

    const cKey = cell.contaContrapartida;
    const cSum = contraSummaryMap.get(cKey);
    if (cSum) {
      cSum.total += cell.valor;
      cSum.rowCount += cell.rowCount;
    } else {
      contraSummaryMap.set(cKey, {
        contaContrapartida: cell.contaContrapartida,
        descContrapartida: cell.descContrapartida,
        total: cell.valor,
        rowCount: cell.rowCount,
      });
    }

    // Árvore Pivot
    let contaNode = contasTree.get(cell.contaRazao);
    if (!contaNode) {
      contaNode = {
        contaRazao: cell.contaRazao,
        descContaRazao: cell.descContaRazao,
        byMonth: {},
        total: 0,
        rowCount: 0,
        tipos: new Map(),
      };
      contasTree.set(cell.contaRazao, contaNode);
    }
    contaNode.total += cell.valor;
    contaNode.rowCount += cell.rowCount;
    contaNode.byMonth[cell.anomes] = (contaNode.byMonth[cell.anomes] || 0) + cell.valor;

    const tipoKey = `${cell.tipoLancamento}||${cell.descTipoLancamento}`;
    let tipoNode = contaNode.tipos.get(tipoKey);
    if (!tipoNode) {
      tipoNode = {
        tipoLancamento: cell.tipoLancamento,
        descTipoLancamento: cell.descTipoLancamento,
        byMonth: {},
        total: 0,
        rowCount: 0,
        contrapartidas: new Map(),
      };
      contaNode.tipos.set(tipoKey, tipoNode);
    }
    tipoNode.total += cell.valor;
    tipoNode.rowCount += cell.rowCount;
    tipoNode.byMonth[cell.anomes] = (tipoNode.byMonth[cell.anomes] || 0) + cell.valor;

    const contraKey = `${cell.contaContrapartida}||${cell.descContrapartida}`;
    let contraNode = tipoNode.contrapartidas.get(contraKey);
    if (!contraNode) {
      contraNode = {
        contaContrapartida: cell.contaContrapartida,
        descContrapartida: cell.descContrapartida,
        byMonth: {},
        total: 0,
        rowCount: 0,
      };
      tipoNode.contrapartidas.set(contraKey, contraNode);
    }
    contraNode.total += cell.valor;
    contraNode.rowCount += cell.rowCount;
    contraNode.byMonth[cell.anomes] = (contraNode.byMonth[cell.anomes] || 0) + cell.valor;
  }

  const roundMonthMap = (map: Record<string, number>) => {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(map)) {
      out[k] = Number(v.toFixed(2));
    }
    return out;
  };

  const pivotAccounts = Array.from(contasTree.values())
    .sort((a, b) => a.contaRazao.localeCompare(b.contaRazao, 'pt-BR', { numeric: true }))
    .map((conta) => ({
      contaRazao: conta.contaRazao,
      descContaRazao: conta.descContaRazao,
      byMonth: roundMonthMap(conta.byMonth),
      total: Number(conta.total.toFixed(2)),
      rowCount: conta.rowCount,
      tipos: Array.from(conta.tipos.values())
        .sort((a, b) => Math.abs(b.total) - Math.abs(a.total))
        .map((t) => ({
          tipoLancamento: t.tipoLancamento,
          descTipoLancamento: t.descTipoLancamento,
          byMonth: roundMonthMap(t.byMonth),
          total: Number(t.total.toFixed(2)),
          rowCount: t.rowCount,
          contrapartidas: Array.from(t.contrapartidas.values())
            .sort((a, b) =>
              a.contaContrapartida.localeCompare(b.contaContrapartida, 'pt-BR', { numeric: true })
            )
            .map((cp) => ({
              contaContrapartida: cp.contaContrapartida,
              descContrapartida: cp.descContrapartida,
              byMonth: roundMonthMap(cp.byMonth),
              total: Number(cp.total.toFixed(2)),
              rowCount: cp.rowCount,
            })),
        })),
    }));

  const byTipoLancamento = Array.from(tipoSummaryMap.values())
    .sort((a, b) => Math.abs(b.total) - Math.abs(a.total))
    .map((item) => ({
      ...item,
      total: Number(item.total.toFixed(2)),
      sharePct:
        Math.abs(grandTotal) > 0.01
          ? Number(((Math.abs(item.total) / Math.abs(grandTotal)) * 100).toFixed(1))
          : 0,
    }));

  const byContrapartida = Array.from(contraSummaryMap.values())
    .sort((a, b) => Math.abs(b.total) - Math.abs(a.total))
    .map((item) => ({
      ...item,
      total: Number(item.total.toFixed(2)),
      sharePct:
        Math.abs(grandTotal) > 0.01
          ? Number(((Math.abs(item.total) / Math.abs(grandTotal)) * 100).toFixed(1))
          : 0,
    }));

  const latestPoint = monthly.length > 0 ? monthly[monthly.length - 1] : null;
  const previousPoint = monthly.length > 1 ? monthly[monthly.length - 2] : null;
  const momDelta =
    latestPoint && previousPoint
      ? Number((latestPoint.total - previousPoint.total).toFixed(2))
      : null;

  return {
    filterOptions,
    summary: {
      totalGeral: Number(grandTotal.toFixed(2)),
      totalRows,
      distinctMonths: monthColumns.length,
      distinctAccounts: pivotAccounts.length,
      distinctTipos: byTipoLancamento.length,
      latestAnomes: latestPoint?.anomes || null,
      latestTotal: latestPoint?.total ?? 0,
      previousAnomes: previousPoint?.anomes || null,
      previousTotal: previousPoint?.total ?? null,
      momDelta,
    },
    monthColumns,
    totalsByMonth: roundMonthMap(totalsByMonth),
    monthly,
    pivotAccounts,
    byTipoLancamento,
    byContrapartida,
  };
}

export async function exportIfrs16ExcelBuffer(
  bigquery: BigQuery,
  filters: Ifrs16FilterParams
): Promise<{ buffer: Buffer; rowCount: number }> {
  const cols = await resolveIfrs16Columns(bigquery);
  const conditions: string[] = [];
  const params: Record<string, unknown> = {};

  if (filters.contaRazao && filters.contaRazao !== 'ALL') {
    conditions.push(`TRIM(CAST(${safeSqlCol(cols.contaRazao)} AS STRING)) = @contaRazao`);
    params.contaRazao = filters.contaRazao.trim();
  }
  if (filters.tipoLancamento && filters.tipoLancamento !== 'ALL') {
    conditions.push(`TRIM(CAST(${safeSqlCol(cols.tipoLancamento)} AS STRING)) = @tipoLancamento`);
    params.tipoLancamento = filters.tipoLancamento.trim();
  }
  if (filters.contaContrapartida && filters.contaContrapartida !== 'ALL') {
    conditions.push(
      `TRIM(CAST(${safeSqlCol(cols.contaContrapartida)} AS STRING)) = @contaContrapartida`
    );
    params.contaContrapartida = filters.contaContrapartida.trim();
  }
  const ledgerAnomesList = parseAnomesList(filters.anomes);
  if (ledgerAnomesList.length === 1) {
    conditions.push(`TRIM(CAST(${safeSqlCol(cols.anomes)} AS STRING)) = @anomes`);
    params.anomes = ledgerAnomesList[0];
  } else if (ledgerAnomesList.length > 1) {
    conditions.push(`TRIM(CAST(${safeSqlCol(cols.anomes)} AS STRING)) IN UNNEST(@anomesList)`);
    params.anomesList = ledgerAnomesList;
  }
  if (filters.search && filters.search.trim()) {
    const searchFields = [
      cols.contaRazao,
      cols.descContaRazao,
      cols.tipoLancamento,
      cols.descTipoLancamento,
      cols.contaContrapartida,
      cols.descContrapartida,
      cols.anomes,
    ].filter((f): f is string => Boolean(f));
    const orParts = searchFields.map(
      (f) => `LOWER(COALESCE(CAST(${safeSqlCol(f)} AS STRING), '')) LIKE @search`
    );
    if (orParts.length > 0) {
      conditions.push(`(${orParts.join(' OR ')})`);
      params.search = `%${filters.search.trim().toLowerCase()}%`;
    }
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const sql = `
    SELECT *
    FROM ${VW_IFRS16_TABLE}
    ${whereClause}
  `;

  const rawRows = await queryBigQueryFast(bigquery, sql, params);
  const cleanedRows = rawRows.map((row) => {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(row)) {
      out[key] = typeof val === 'string' ? fixMojibake(val) : val;
    }
    return out;
  });

  const rowsForSheet =
    cleanedRows.length > 0
      ? cleanedRows
      : [{ Mensagem: 'Nenhum registro encontrado em VW_IFRS16 para os filtros selecionados.' }];

  const buffer = await buildFastXlsxBuffer(rowsForSheet, 'VW_IFRS16');
  return { buffer, rowCount: cleanedRows.length };
}
