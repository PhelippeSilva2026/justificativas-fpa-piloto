import { BigQuery } from '@google-cloud/bigquery';
import { buildFastXlsxBuffer, queryBigQueryFast } from './excelExport';
import { fixMojibake } from './energyAnalytics';
import { parseAnomesList, parseMonthNums } from './anomesUtils';

const DRE_FINAL_TABLE = '`vtal-fpea-prd.419556.DRE_FINAL`';
const DRE_EXEC_TABLE = '`vtal-fpea-prd.419556.DRE_FINAL_EXECUTIVA`';
const MONTH_EXPR = "SAFE_CAST(SPLIT(TRIM(anomes), '/')[SAFE_OFFSET(1)] AS INT64)";

export type B2bHrMode = 'all' | 'exclude_hr' | 'only_hr';

export interface B2bCostCenterMeta {
  cc: string;
  team: 'Ronald' | 'Daniel' | 'Carlos';
  teamDirector: string;
  executiveHead: 'Rui';
  manager: string;
  role: string;
  status: 'Ativo' | 'Inativo' | 'MKT (c/ Thiago)';
  isActive: boolean;
  note?: string;
}

export const B2B_CC_DIRECTORY: B2bCostCenterMeta[] = [
  // Ronald
  {
    cc: 'BR01936601',
    team: 'Ronald',
    teamDirector: 'Ronald Coleman Pinto Junior',
    executiveHead: 'Rui',
    manager: 'Ronald Coleman Pinto Junior',
    role: 'Diretor de Business Development',
    status: 'Ativo',
    isActive: true,
  },
  {
    cc: 'BR01936602',
    team: 'Ronald',
    teamDirector: 'Ronald Coleman Pinto Junior',
    executiveHead: 'Rui',
    manager: 'Carlito Borges Junior',
    role: 'Gerente de Ferramentas Comerciais',
    status: 'Ativo',
    isActive: true,
  },
  {
    cc: 'BR01936603',
    team: 'Ronald',
    teamDirector: 'Ronald Coleman Pinto Junior',
    executiveHead: 'Rui',
    manager: 'Thiago Bruno Fernandes',
    role: 'Gerente de Planejamento Comercial',
    status: 'Ativo',
    isActive: true,
  },
  {
    cc: 'BR01936604',
    team: 'Ronald',
    teamDirector: 'Ronald Coleman Pinto Junior',
    executiveHead: 'Rui',
    manager: 'Carolina Pivato Susin Lupatin',
    role: 'Gerente de Produtos',
    status: 'Ativo',
    isActive: true,
  },
  {
    cc: 'BR01936605',
    team: 'Ronald',
    teamDirector: 'Ronald Coleman Pinto Junior',
    executiveHead: 'Rui',
    manager: 'Alessandra Oliveira Junqueira',
    role: 'Gerente de Go to Mkt',
    status: 'Ativo',
    isActive: true,
    note: 'Concentra o Budget de RH (B2B - RH) na DRE 2026',
  },
  // Daniel (Baixa Latência sob Rui)
  {
    cc: 'BR01932107',
    team: 'Daniel',
    teamDirector: 'Daniel Rondon Borin',
    executiveHead: 'Rui',
    manager: 'Daniel Rondon Borin',
    role: 'Gerente de Baixa Latência',
    status: 'Ativo',
    isActive: true,
  },
  // Carlos
  {
    cc: 'BR01936101',
    team: 'Carlos',
    teamDirector: 'Carlos Henrique Rodrigues Fernandes',
    executiveHead: 'Rui',
    manager: 'Carlos Henrique Rodrigues Fernandes',
    role: 'Diretor de Corporate',
    status: 'Ativo',
    isActive: true,
    note: 'Concentra os lançamentos reais de RH (B2B - RH) na DRE 2026',
  },
  {
    cc: 'BR01936102',
    team: 'Carlos',
    teamDirector: 'Carlos Henrique Rodrigues Fernandes',
    executiveHead: 'Rui',
    manager: 'Antonio Fernando Zaccaria',
    role: 'Gerente de Vendas',
    status: 'Ativo',
    isActive: true,
  },
  {
    cc: 'BR01936103',
    team: 'Carlos',
    teamDirector: 'Carlos Henrique Rodrigues Fernandes',
    executiveHead: 'Rui',
    manager: 'Claudio Olimpio De Souza Filho',
    role: 'Gerente de Vendas',
    status: 'Ativo',
    isActive: true,
  },
  {
    cc: 'BR01936104',
    team: 'Carlos',
    teamDirector: 'Carlos Henrique Rodrigues Fernandes',
    executiveHead: 'Rui',
    manager: 'Nelson Luiz da Silva',
    role: 'Gerente de Vendas',
    status: 'Ativo',
    isActive: true,
  },
  {
    cc: 'BR01936105',
    team: 'Carlos',
    teamDirector: 'Carlos Henrique Rodrigues Fernandes',
    executiveHead: 'Rui',
    manager: 'Leonardo Teles Campos',
    role: 'Gerente de Vendas',
    status: 'Inativo',
    isActive: false,
    note: 'Desligado — CC em desuso conforme regra B2B',
  },
  {
    cc: 'BR01936106',
    team: 'Carlos',
    teamDirector: 'Carlos Henrique Rodrigues Fernandes',
    executiveHead: 'Rui',
    manager: 'Thiago Bruno Fernandes',
    role: 'Gerente de MKT (ex-Aline Ranieri)',
    status: 'MKT (c/ Thiago)',
    isActive: true,
    note: 'Aline desligada; CC ativo utilizado por MKT sob gestão de Thiago Bruno',
  },
  {
    cc: 'BR01936107',
    team: 'Carlos',
    teamDirector: 'Carlos Henrique Rodrigues Fernandes',
    executiveHead: 'Rui',
    manager: 'Alexander Dos Santos Argollo',
    role: 'Gerente de Pré-Vendas',
    status: 'Ativo',
    isActive: true,
  },
];

const CC_META_MAP = new Map<string, B2bCostCenterMeta>(
  B2B_CC_DIRECTORY.map((item) => [item.cc, item])
);

const ALL_B2B_CCS = B2B_CC_DIRECTORY.map((item) => item.cc);

export interface B2bFilterParams {
  team?: string;
  manager?: string;
  centroCusto?: string;
  hrMode?: B2bHrMode;
  includeInactiveCc?: boolean;
  classificacao?: string;
  areaDre?: string;
  fornecedor?: string;
  contaRazao?: string;
  pedidoCompra?: string;
  anomes?: string;
  search?: string;
  ledgerTipo?: string;
}

const PO_OR_CONTRACT_EXPR = `
  COALESCE(
    NULLIF(TRIM(documento_de_compras), ''),
    NULLIF(TRIM(CONTRATO_RE), ''),
    'Sem Pedido/Contrato'
  )
`;

function numVal(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function intVal(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

function unwrapDate(v: unknown): string {
  if (!v) return '';
  if (typeof v === 'object' && 'value' in (v as Record<string, unknown>)) {
    return String((v as { value: unknown }).value || '');
  }
  return String(v);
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

function resolveAllowedCcs(filters: B2bFilterParams): string[] {
  const includeInactive = filters.includeInactiveCc !== false;
  return B2B_CC_DIRECTORY.filter((meta) => {
    if (!includeInactive && !meta.isActive) return false;
    if (filters.team && filters.team !== 'ALL' && meta.team !== filters.team) return false;
    if (filters.manager && filters.manager !== 'ALL' && meta.manager !== filters.manager) {
      return false;
    }
    if (
      filters.centroCusto &&
      filters.centroCusto !== 'ALL' &&
      meta.cc !== filters.centroCusto.trim().toUpperCase()
    ) {
      return false;
    }
    return true;
  }).map((m) => m.cc);
}

function buildSqlCcCase(col: 'team' | 'manager' | 'role' | 'status'): string {
  const cases = B2B_CC_DIRECTORY.map((m) => {
    const val = (col === 'team' ? m.team : col === 'manager' ? m.manager : col === 'role' ? m.role : m.status).replace(/'/g, "\\'");
    return `WHEN UPPER(TRIM(centro_custo)) = '${m.cc}' THEN '${val}'`;
  }).join(' ');
  return `CASE ${cases} ELSE 'Outros' END`;
}

function buildB2bWhereClause(
  filters: B2bFilterParams,
  options: { includeScenarioFilter?: boolean; skipAnomes?: boolean } = {}
): {
  canMatch: boolean;
  allowedCcs: string[];
  whereSql: string;
  params: Record<string, unknown>;
} {
  const allowedCcs = resolveAllowedCcs(filters);
  if (allowedCcs.length === 0) {
    return { canMatch: false, allowedCcs: [], whereSql: '1 = 0', params: {} };
  }

  const conditions: string[] = ['UPPER(TRIM(centro_custo)) IN UNNEST(@allowedCcs)'];
  const params: Record<string, unknown> = { allowedCcs };

  if (options.includeScenarioFilter && filters.ledgerTipo && filters.ledgerTipo !== 'ALL') {
    conditions.push('UPPER(TRIM(TIPO)) = UPPER(@ledgerTipo)');
    params.ledgerTipo = filters.ledgerTipo.trim();
  } else {
    conditions.push(
      "UPPER(TRIM(TIPO)) IN ('BUDGET 2026', 'ACTUAL 2026', 'FCST 8+4', 'FCST 4+8')"
    );
  }

  if (filters.hrMode === 'exclude_hr') {
    conditions.push("UPPER(TRIM(COALESCE(AREA, ''))) != 'HR'");
  } else if (filters.hrMode === 'only_hr') {
    conditions.push("UPPER(TRIM(COALESCE(AREA, ''))) = 'HR'");
  }

  if (!options.skipAnomes) {
    const anomesList = parseAnomesList(filters.anomes);
    if (anomesList.length === 1) {
      conditions.push('TRIM(anomes) = @anomes');
      params.anomes = anomesList[0];
    } else if (anomesList.length > 1) {
      conditions.push('TRIM(anomes) IN UNNEST(@anomesList)');
      params.anomesList = anomesList;
    }
  }

  if (filters.classificacao && filters.classificacao !== 'ALL') {
    if (filters.classificacao === '__EMPTY__') {
      conditions.push("NULLIF(TRIM(CLASSIFICACAO_FPA), '') IS NULL");
    } else {
      conditions.push('TRIM(CLASSIFICACAO_FPA) = @classificacao');
      params.classificacao = filters.classificacao.trim();
    }
  }

  if (filters.areaDre && filters.areaDre !== 'ALL') {
    if (filters.areaDre === '__EMPTY__') {
      conditions.push("NULLIF(TRIM(AREA), '') IS NULL");
    } else {
      conditions.push('TRIM(AREA) = @areaDre');
      params.areaDre = filters.areaDre.trim();
    }
  }

  if (filters.fornecedor && filters.fornecedor !== 'ALL') {
    if (filters.fornecedor === '__EMPTY__') {
      conditions.push("NULLIF(TRIM(nome_fornecedor), '') IS NULL");
    } else {
      conditions.push('TRIM(nome_fornecedor) = @fornecedor');
      params.fornecedor = filters.fornecedor.trim();
    }
  }

  if (filters.contaRazao && filters.contaRazao !== 'ALL') {
    conditions.push(
      "COALESCE(NULLIF(TRIM(conta_do_razao), ''), COALESCE(NULLIF(TRIM(CONTA), ''), 'Sem Conta')) = @contaRazao"
    );
    params.contaRazao = filters.contaRazao.trim();
  }

  if (filters.pedidoCompra && filters.pedidoCompra !== 'ALL') {
    conditions.push(`(${PO_OR_CONTRACT_EXPR}) = @pedidoCompra`);
    params.pedidoCompra = filters.pedidoCompra.trim();
  }

  if (filters.search && filters.search.trim()) {
    conditions.push(`(
      LOWER(COALESCE(centro_custo, '')) LIKE @searchLike
      OR LOWER(COALESCE(DENOMINACAO_CENTRO_DE_CUSTO, '')) LIKE @searchLike
      OR LOWER(COALESCE(nome_fornecedor, '')) LIKE @searchLike
      OR LOWER(COALESCE(conta_do_razao, '')) LIKE @searchLike
      OR LOWER(COALESCE(CONTA_CONTABIL_DESCRICAO, '')) LIKE @searchLike
      OR LOWER(COALESCE(CLASSIFICACAO_FPA, '')) LIKE @searchLike
      OR LOWER(COALESCE(AREA, '')) LIKE @searchLike
      OR LOWER(COALESCE(documento_de_compras, '')) LIKE @searchLike
      OR LOWER(COALESCE(CONTRATO_RE, '')) LIKE @searchLike
      OR LOWER(COALESCE(atribuicao, '')) LIKE @searchLike
      OR LOWER(COALESCE(texto, '')) LIKE @searchLike
      OR LOWER(COALESCE(n_documento, '')) LIKE @searchLike
    )`);
    params.searchLike = `%${filters.search.trim().toLowerCase()}%`;
  }

  return {
    canMatch: true,
    allowedCcs,
    whereSql: conditions.join(' AND '),
    params,
  };
}

function buildB2bExecWhereClause(
  filters: B2bFilterParams,
  options: { skipAnomes?: boolean } = {}
): {
  canMatch: boolean;
  whereSql: string;
  params: Record<string, unknown>;
} {
  // Filtros exclusivos do razão detalhado não existem na tabela executiva
  const hasDreFinalOnlyFilter =
    (filters.fornecedor && filters.fornecedor !== 'ALL') ||
    (filters.pedidoCompra && filters.pedidoCompra !== 'ALL');

  if (hasDreFinalOnlyFilter) {
    return { canMatch: false, whereSql: '1 = 0', params: {} };
  }

  const allowedCcs = resolveAllowedCcs(filters);
  if (allowedCcs.length === 0) {
    return { canMatch: false, whereSql: '1 = 0', params: {} };
  }

  const conditions: string[] = [
    'UPPER(TRIM(centro_custo)) IN UNNEST(@allowedCcs)',
    "UPPER(TRIM(TIPO)) = 'FCST 10+2 BANCO'",
  ];
  const params: Record<string, unknown> = { allowedCcs };

  if (filters.hrMode === 'exclude_hr') {
    conditions.push("UPPER(TRIM(COALESCE(AREA, ''))) != 'HR'");
  } else if (filters.hrMode === 'only_hr') {
    conditions.push("UPPER(TRIM(COALESCE(AREA, ''))) = 'HR'");
  }

  if (!options.skipAnomes) {
    const anomesList = parseAnomesList(filters.anomes);
    if (anomesList.length === 1) {
      conditions.push('TRIM(anomes) = @anomes');
      params.anomes = anomesList[0];
    } else if (anomesList.length > 1) {
      conditions.push('TRIM(anomes) IN UNNEST(@anomesList)');
      params.anomesList = anomesList;
    }
  }

  if (filters.classificacao && filters.classificacao !== 'ALL') {
    if (filters.classificacao === '__EMPTY__') {
      conditions.push("NULLIF(TRIM(CLASSIFICACAO_FPA), '') IS NULL");
    } else {
      conditions.push('TRIM(CLASSIFICACAO_FPA) = @classificacao');
      params.classificacao = filters.classificacao.trim();
    }
  }

  if (filters.areaDre && filters.areaDre !== 'ALL') {
    if (filters.areaDre === '__EMPTY__') {
      conditions.push("NULLIF(TRIM(AREA), '') IS NULL");
    } else {
      conditions.push('TRIM(AREA) = @areaDre');
      params.areaDre = filters.areaDre.trim();
    }
  }

  if (filters.contaRazao && filters.contaRazao !== 'ALL') {
    conditions.push(
      "COALESCE(NULLIF(TRIM(conta_do_razao), ''), COALESCE(NULLIF(TRIM(CONTA), ''), 'Sem Conta')) = @contaRazao"
    );
    params.contaRazao = filters.contaRazao.trim();
  }

  if (filters.search && filters.search.trim()) {
    conditions.push(`(
      LOWER(COALESCE(centro_custo, '')) LIKE @searchLike
      OR LOWER(COALESCE(DESCRICAO_CENTRO_DE_CUSTO, '')) LIKE @searchLike
      OR LOWER(COALESCE(CLASSIFICACAO_FPA, '')) LIKE @searchLike
      OR LOWER(COALESCE(AREA, '')) LIKE @searchLike
      OR LOWER(COALESCE(conta_do_razao, '')) LIKE @searchLike
      OR LOWER(COALESCE(DESCRICAO_CONTA_CONTABIL, '')) LIKE @searchLike
    )`);
    params.searchLike = `%${filters.search.trim().toLowerCase()}%`;
  }

  return {
    canMatch: true,
    whereSql: conditions.join(' AND '),
    params,
  };
}

let filtersCache: { expiresAt: number; data: unknown } | null = null;
const dashboardCache = new Map<string, { expiresAt: number; data: unknown }>();
const CACHE_MAX = 30;

export async function getB2bFilterOptions(bigquery: BigQuery) {
  const now = Date.now();
  if (filtersCache && filtersCache.expiresAt > now) {
    return filtersCache.data;
  }

  const baseWhere = `UPPER(TRIM(centro_custo)) IN UNNEST(@allCcs) AND UPPER(TRIM(TIPO)) IN ('BUDGET 2026', 'ACTUAL 2026', 'FCST 4+8', 'FCST 8+4')`;
  const baseParams = { allCcs: ALL_B2B_CCS };

  const [ccActRows, classifRows, areaRows, supplierRows, accountRows, poRows, monthRows] =
    await Promise.all([
      runBqQuery(
        bigquery,
        `SELECT UPPER(TRIM(centro_custo)) AS cc,
                COUNT(*) AS rows_count,
                SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'ACTUAL 2026' THEN (-COALESCE(valor, 0)) ELSE 0 END) AS act_total,
                SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'BUDGET 2026' THEN (-COALESCE(valor, 0)) ELSE 0 END) AS bgt_total
         FROM ${DRE_FINAL_TABLE}
         WHERE ${baseWhere}
         GROUP BY 1`,
        baseParams
      ),
      runBqQuery(
        bigquery,
        `SELECT COALESCE(NULLIF(TRIM(CLASSIFICACAO_FPA), ''), '__EMPTY__') AS value,
                COALESCE(NULLIF(TRIM(CLASSIFICACAO_FPA), ''), 'Sem Classificação') AS label,
                COUNT(*) AS rows_count,
                SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'ACTUAL 2026' THEN (-COALESCE(valor, 0)) ELSE 0 END) AS act_total
         FROM ${DRE_FINAL_TABLE}
         WHERE ${baseWhere}
         GROUP BY 1, 2
         ORDER BY ABS(SUM(valor)) DESC`,
        baseParams
      ),
      runBqQuery(
        bigquery,
        `SELECT COALESCE(NULLIF(TRIM(AREA), ''), '__EMPTY__') AS value,
                COALESCE(NULLIF(TRIM(AREA), ''), 'Sem Área DRE') AS label,
                COUNT(*) AS rows_count,
                SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'ACTUAL 2026' THEN (-COALESCE(valor, 0)) ELSE 0 END) AS act_total
         FROM ${DRE_FINAL_TABLE}
         WHERE ${baseWhere}
         GROUP BY 1, 2
         ORDER BY ABS(SUM(valor)) DESC`,
        baseParams
      ),
      runBqQuery(
        bigquery,
        `SELECT COALESCE(NULLIF(TRIM(nome_fornecedor), ''), '__EMPTY__') AS value,
                COALESCE(NULLIF(TRIM(nome_fornecedor), ''), 'Sem Fornecedor') AS label,
                COUNT(*) AS rows_count,
                SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'ACTUAL 2026' THEN (-COALESCE(valor, 0)) ELSE 0 END) AS act_total
         FROM ${DRE_FINAL_TABLE}
         WHERE ${baseWhere}
         GROUP BY 1, 2
         ORDER BY ABS(SUM(valor)) DESC
         LIMIT 250`,
        baseParams
      ),
      runBqQuery(
        bigquery,
        `SELECT COALESCE(NULLIF(TRIM(conta_do_razao), ''), COALESCE(NULLIF(TRIM(CONTA), ''), 'Sem Conta')) AS value,
                ANY_VALUE(COALESCE(NULLIF(TRIM(CONTA_CONTABIL_DESCRICAO), ''), NULLIF(TRIM(DESCRICAO_CONTA_CONTABIL), ''))) AS desc_conta,
                COUNT(*) AS rows_count,
                SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'ACTUAL 2026' THEN (-COALESCE(valor, 0)) ELSE 0 END) AS act_total
         FROM ${DRE_FINAL_TABLE}
         WHERE ${baseWhere}
         GROUP BY 1
         ORDER BY ABS(SUM(valor)) DESC`,
        baseParams
      ),
      runBqQuery(
        bigquery,
        `SELECT (${PO_OR_CONTRACT_EXPR}) AS value,
                COUNT(*) AS rows_count,
                SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'ACTUAL 2026' THEN (-COALESCE(valor, 0)) ELSE 0 END) AS act_total
         FROM ${DRE_FINAL_TABLE}
         WHERE ${baseWhere}
           AND (NULLIF(TRIM(documento_de_compras), '') IS NOT NULL OR NULLIF(TRIM(CONTRATO_RE), '') IS NOT NULL)
         GROUP BY 1
         ORDER BY ABS(SUM(valor)) DESC
         LIMIT 200`,
        baseParams
      ),
      runBqQuery(
        bigquery,
        `SELECT TRIM(anomes) AS value, COUNT(*) AS rows_count
         FROM ${DRE_FINAL_TABLE}
         WHERE ${baseWhere} AND NULLIF(TRIM(anomes), '') IS NOT NULL
         GROUP BY 1
         ORDER BY CAST(SPLIT(value, '/')[OFFSET(0)] AS INT64), CAST(SPLIT(value, '/')[OFFSET(1)] AS INT64)`,
        baseParams
      ),
    ]);

  const ccStats = new Map<string, { rows: number; actTotal: number; bgtTotal: number }>();
  for (const r of ccActRows) {
    ccStats.set(String(r.cc || '').toUpperCase(), {
      rows: intVal(r.rows_count),
      actTotal: numVal(r.act_total),
      bgtTotal: numVal(r.bgt_total),
    });
  }

  // Agrupamento por executivo (Ronald, Carlos, Daniel) sob o Rui
  const teamOrder: Array<B2bCostCenterMeta['team']> = ['Ronald', 'Carlos', 'Daniel'];
  const teams = teamOrder.map((team) => {
    const members = B2B_CC_DIRECTORY.filter((m) => m.team === team);
    const actTotal = members.reduce((sum, m) => sum + (ccStats.get(m.cc)?.actTotal || 0), 0);
    return {
      value: team,
      label: team,
      ccCount: members.length,
      actTotal,
    };
  });

  const managerMap = new Map<
    string,
    { manager: string; team: string; role: string; ccs: string[]; actTotal: number }
  >();
  for (const m of B2B_CC_DIRECTORY) {
    const existing = managerMap.get(m.manager);
    const act = ccStats.get(m.cc)?.actTotal || 0;
    if (!existing) {
      managerMap.set(m.manager, {
        manager: m.manager,
        team: m.team,
        role: m.role,
        ccs: [m.cc],
        actTotal: act,
      });
    } else {
      existing.ccs.push(m.cc);
      existing.actTotal += act;
      if (m.cc === 'BR01936106') {
        existing.role = `${existing.role} + MKT`;
      }
    }
  }

  const managers = Array.from(managerMap.values()).map((g) => ({
    value: g.manager,
    label: `${g.manager} (${g.ccs.length > 1 ? g.ccs.join(' / ') : g.ccs[0]})`,
    team: g.team,
    role: g.role,
    actTotal: g.actTotal,
  }));

  const costCenters = B2B_CC_DIRECTORY.map((m) => {
    const st = ccStats.get(m.cc);
    const statusTag = m.status === 'Ativo' ? '' : ` · ${m.status}`;
    return {
      value: m.cc,
      label: `${m.cc} · ${m.manager}${statusTag}`,
      team: m.team,
      manager: m.manager,
      role: m.role,
      status: m.status,
      isActive: m.isActive,
      rows: st?.rows || 0,
      actTotal: st?.actTotal || 0,
    };
  });

  const mapSimpleOpt = (rows: Record<string, unknown>[]) =>
    rows.map((r) => ({
      value: String(r.value),
      label: fixMojibake(r.label),
      rows: intVal(r.rows_count),
      actTotal: numVal(r.act_total),
    }));

  const data = {
    teams,
    managers,
    costCenters,
    classifications: mapSimpleOpt(classifRows),
    areasDre: mapSimpleOpt(areaRows),
    suppliers: mapSimpleOpt(supplierRows),
    accounts: accountRows.map((r) => {
      const code = String(r.value);
      const desc = fixMojibake(r.desc_conta);
      return {
        value: code,
        label: desc ? `${code} · ${desc}` : code,
        rows: intVal(r.rows_count),
        actTotal: numVal(r.act_total),
      };
    }),
    purchaseOrders: poRows.map((r) => ({
      value: fixMojibake(r.value),
      label: fixMojibake(r.value),
      rows: intVal(r.rows_count),
      actTotal: numVal(r.act_total),
    })),
    months: monthRows.map((r) => String(r.value)),
  };

  filtersCache = { expiresAt: now + 10 * 60 * 1000, data };
  return data;
}

export async function getB2bDashboardData(bigquery: BigQuery, filters: B2bFilterParams) {
  const cacheKey = JSON.stringify(filters);
  const now = Date.now();
  const cached = dashboardCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.data;
  }

  const { canMatch, allowedCcs, whereSql, params } = buildB2bWhereClause(filters);
  const { whereSql: whereNoMonthSql, params: paramsNoMonth } = buildB2bWhereClause(filters, {
    skipAnomes: true,
  });
  const execFilter = buildB2bExecWhereClause(filters);
  const execNoMonthFilter = buildB2bExecWhereClause(filters, { skipAnomes: true });

  if (!canMatch) {
    return {
      maxActMonth: 11,
      refMonth: 11,
      selectedMonthsCount: 0,
      hasFct102: false,
      summary: {
        totalRows: 0,
        actRows: 0,
        bgtFy: 0,
        bgtYtd: 0,
        bgtMonth: 0,
        actTotal: 0,
        actYtd: 0,
        actMonth: 0,
        variacaoYtd: 0,
        variacaoFy: 0,
        fct48Total: 0,
        fct84Total: 0,
        fct84Ytd: 0,
        fct102Total: 0,
        fct102Ytd: 0,
        hrBgtTotal: 0,
        hrActTotal: 0,
        nonHrBgtTotal: 0,
        nonHrActTotal: 0,
        distinctCcs: 0,
        activeCcsCount: 0,
        distinctSuppliers: 0,
        distinctAccounts: 0,
      },
      byTeam: [],
      byCostCenter: [],
      monthly: [],
      byClassification: [],
      byAreaDre: [],
      bySupplier: [],
      byAccount: [],
      byPurchaseOrder: [],
    };
  }

  const [maxActRow] = await runBqQuery(
    bigquery,
    `SELECT COALESCE(MAX(${MONTH_EXPR}), 11) AS max_act_month
     FROM ${DRE_FINAL_TABLE}
     WHERE UPPER(TRIM(centro_custo)) IN UNNEST(@allCcs) AND UPPER(TRIM(TIPO)) = 'ACTUAL 2026'`,
    { allCcs: ALL_B2B_CCS }
  );
  const maxActMonth = Math.min(12, Math.max(1, intVal(maxActRow?.max_act_month || 11)));

  const selectedMonthNums = parseMonthNums(filters.anomes);
  const refMonth =
    selectedMonthNums.length > 0
      ? selectedMonthNums[selectedMonthNums.length - 1]
      : maxActMonth;

  const periodExpr =
    selectedMonthNums.length > 0
      ? `${MONTH_EXPR} IN UNNEST(@selectedMonthNums)`
      : `${MONTH_EXPR} = ${refMonth}`;
  const periodExtraParams = selectedMonthNums.length > 0 ? { selectedMonthNums } : {};
  const paramsWithPeriod = { ...params, ...periodExtraParams };
  const paramsNoMonthWithPeriod = { ...paramsNoMonth, ...periodExtraParams };

  // OPEX B2B com sinal positivo (-1 * valor DRE) para leitura gerencial direta de custos
  const scenarioCols = `
    COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'BUDGET 2026' THEN (-COALESCE(valor, 0)) ELSE 0 END), 0) AS bgt_fy,
    COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'ACTUAL 2026' THEN (-COALESCE(valor, 0)) ELSE 0 END), 0) AS act_total,
    COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'FCST 4+8' THEN (-COALESCE(valor, 0)) ELSE 0 END), 0) AS fct48_total,
    COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'FCST 8+4' THEN (-COALESCE(valor, 0)) ELSE 0 END), 0) AS fct84_total
  `;

  const scenarioColsWithYtd = `
    ${scenarioCols},
    COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'BUDGET 2026' AND ${periodExpr} THEN (-COALESCE(valor, 0)) ELSE 0 END), 0) AS bgt_month,
    COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'ACTUAL 2026' AND ${periodExpr} THEN (-COALESCE(valor, 0)) ELSE 0 END), 0) AS act_month,
    COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'BUDGET 2026' AND ${MONTH_EXPR} <= ${refMonth} THEN (-COALESCE(valor, 0)) ELSE 0 END), 0) AS bgt_ytd,
    COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'ACTUAL 2026' AND ${MONTH_EXPR} <= ${refMonth} THEN (-COALESCE(valor, 0)) ELSE 0 END), 0) AS act_ytd,
    COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'FCST 8+4' AND ${MONTH_EXPR} <= ${refMonth} THEN (-COALESCE(valor, 0)) ELSE 0 END), 0) AS fct84_ytd
  `;

  const [
    summaryRows,
    ccRows,
    monthlyRows,
    classifRows,
    areaRows,
    supplierRows,
    accountRows,
    poRows,
    execSummaryRows,
    execCcRows,
    execMonthlyRows,
    execClassifRows,
  ] = await Promise.all([
    runBqQuery(
      bigquery,
      `SELECT
         COUNT(*) AS total_rows,
         COUNTIF(UPPER(TRIM(TIPO)) = 'ACTUAL 2026') AS act_rows,
         ${scenarioColsWithYtd},
         COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'BUDGET 2026' AND UPPER(TRIM(COALESCE(AREA, ''))) = 'HR' THEN (-COALESCE(valor, 0)) ELSE 0 END), 0) AS hr_bgt_total,
         COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'ACTUAL 2026' AND UPPER(TRIM(COALESCE(AREA, ''))) = 'HR' THEN (-COALESCE(valor, 0)) ELSE 0 END), 0) AS hr_act_total,
         COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'BUDGET 2026' AND UPPER(TRIM(COALESCE(AREA, ''))) != 'HR' THEN (-COALESCE(valor, 0)) ELSE 0 END), 0) AS non_hr_bgt_total,
         COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'ACTUAL 2026' AND UPPER(TRIM(COALESCE(AREA, ''))) != 'HR' THEN (-COALESCE(valor, 0)) ELSE 0 END), 0) AS non_hr_act_total,
         COUNT(DISTINCT NULLIF(UPPER(TRIM(centro_custo)), '')) AS distinct_ccs,
         COUNT(DISTINCT NULLIF(TRIM(nome_fornecedor), '')) AS distinct_suppliers,
         COUNT(DISTINCT NULLIF(COALESCE(NULLIF(TRIM(conta_do_razao), ''), NULLIF(TRIM(CONTA), '')), '')) AS distinct_accounts
       FROM ${DRE_FINAL_TABLE}
       WHERE ${whereSql}`,
      paramsWithPeriod
    ),
    runBqQuery(
      bigquery,
      `SELECT
         UPPER(TRIM(centro_custo)) AS cc,
         ANY_VALUE(NULLIF(TRIM(DENOMINACAO_CENTRO_DE_CUSTO), '')) AS desc_s4h,
         COUNTIF(UPPER(TRIM(TIPO)) = 'ACTUAL 2026') AS act_rows,
         ${scenarioColsWithYtd}
       FROM ${DRE_FINAL_TABLE}
       WHERE ${whereNoMonthSql}
       GROUP BY 1`,
      paramsNoMonthWithPeriod
    ),
    runBqQuery(
      bigquery,
      `SELECT
         TRIM(anomes) AS anomes,
         COUNTIF(UPPER(TRIM(TIPO)) = 'ACTUAL 2026') AS act_rows,
         COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'BUDGET 2026' THEN (-COALESCE(valor, 0)) ELSE 0 END), 0) AS bgt,
         COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'ACTUAL 2026' THEN (-COALESCE(valor, 0)) ELSE 0 END), 0) AS act,
         COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'FCST 4+8' THEN (-COALESCE(valor, 0)) ELSE 0 END), 0) AS fct48,
         COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'FCST 8+4' THEN (-COALESCE(valor, 0)) ELSE 0 END), 0) AS fct84
       FROM ${DRE_FINAL_TABLE}
       WHERE ${whereNoMonthSql} AND NULLIF(TRIM(anomes), '') IS NOT NULL
       GROUP BY 1
       ORDER BY CAST(SPLIT(anomes, '/')[OFFSET(0)] AS INT64), CAST(SPLIT(anomes, '/')[OFFSET(1)] AS INT64)`,
      paramsNoMonth
    ),
    runBqQuery(
      bigquery,
      `SELECT
         COALESCE(NULLIF(TRIM(CLASSIFICACAO_FPA), ''), 'Sem Classificação') AS classificacao,
         COUNTIF(UPPER(TRIM(TIPO)) = 'ACTUAL 2026') AS act_rows,
         ${scenarioColsWithYtd}
       FROM ${DRE_FINAL_TABLE}
       WHERE ${whereSql}
       GROUP BY 1
       ORDER BY ABS(bgt_ytd) + ABS(act_total) DESC`,
      paramsWithPeriod
    ),
    runBqQuery(
      bigquery,
      `SELECT
         COALESCE(NULLIF(TRIM(AREA), ''), 'Sem Área DRE') AS area_dre,
         COUNTIF(UPPER(TRIM(TIPO)) = 'ACTUAL 2026') AS act_rows,
         ${scenarioColsWithYtd}
       FROM ${DRE_FINAL_TABLE}
       WHERE ${whereSql}
       GROUP BY 1
       ORDER BY ABS(bgt_fy) + ABS(act_total) DESC`,
      paramsWithPeriod
    ),
    runBqQuery(
      bigquery,
      `SELECT
         COALESCE(NULLIF(TRIM(nome_fornecedor), ''), 'Sem Fornecedor') AS fornecedor,
         ANY_VALUE(UPPER(TRIM(centro_custo))) AS main_cc,
         COUNT(DISTINCT NULLIF(TRIM(documento_de_compras), '')) AS pos_count,
         COUNT(DISTINCT NULLIF(TRIM(CONTRATO_RE), '')) AS contracts_count,
         COUNT(DISTINCT NULLIF(TRIM(conta_do_razao), '')) AS accounts_count,
         COUNTIF(UPPER(TRIM(TIPO)) = 'ACTUAL 2026') AS act_rows,
         COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'ACTUAL 2026' THEN (-COALESCE(valor, 0)) ELSE 0 END), 0) AS act_total,
         COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'FCST 8+4' THEN (-COALESCE(valor, 0)) ELSE 0 END), 0) AS fct84_total,
         COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'FCST 4+8' THEN (-COALESCE(valor, 0)) ELSE 0 END), 0) AS fct48_total
       FROM ${DRE_FINAL_TABLE}
       WHERE ${whereSql}
       GROUP BY 1
       ORDER BY ABS(act_total) + ABS(fct48_total) DESC
       LIMIT 60`,
      params
    ),
    runBqQuery(
      bigquery,
      `SELECT
         COALESCE(NULLIF(TRIM(conta_do_razao), ''), COALESCE(NULLIF(TRIM(CONTA), ''), 'Sem Conta')) AS conta,
         ANY_VALUE(COALESCE(NULLIF(TRIM(CONTA_CONTABIL_DESCRICAO), ''), NULLIF(TRIM(DESCRICAO_CONTA_CONTABIL), ''))) AS conta_desc,
         COUNTIF(UPPER(TRIM(TIPO)) = 'ACTUAL 2026') AS act_rows,
         ${scenarioCols}
       FROM ${DRE_FINAL_TABLE}
       WHERE ${whereSql}
       GROUP BY 1
       ORDER BY ABS(bgt_fy) + ABS(act_total) DESC`,
      params
    ),
    runBqQuery(
      bigquery,
      `SELECT
         (${PO_OR_CONTRACT_EXPR}) AS po_or_contract,
         CASE
           WHEN NULLIF(TRIM(documento_de_compras), '') IS NOT NULL THEN 'Pedido de Compra'
           ELSE 'Contrato RE'
         END AS doc_kind,
         ANY_VALUE(NULLIF(TRIM(nome_fornecedor), '')) AS fornecedor,
         ANY_VALUE(UPPER(TRIM(centro_custo))) AS cc,
         ANY_VALUE(NULLIF(TRIM(atribuicao), '')) AS atribuicao,
         ANY_VALUE(NULLIF(TRIM(texto), '')) AS texto,
         COUNT(*) AS rows_count,
         COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'ACTUAL 2026' THEN (-COALESCE(valor, 0)) ELSE 0 END), 0) AS act_total,
         COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'FCST 8+4' THEN (-COALESCE(valor, 0)) ELSE 0 END), 0) AS fct84_total
       FROM ${DRE_FINAL_TABLE}
       WHERE ${whereSql}
         AND (NULLIF(TRIM(documento_de_compras), '') IS NOT NULL OR NULLIF(TRIM(CONTRATO_RE), '') IS NOT NULL)
       GROUP BY 1, 2
       ORDER BY ABS(act_total) + ABS(fct84_total) DESC
       LIMIT 80`,
      params
    ),
    execFilter.canMatch
      ? runBqQuery(
          bigquery,
          `SELECT
             COALESCE(SUM(-COALESCE(valor, 0)), 0) AS fct102_total,
             COALESCE(SUM(CASE WHEN ${MONTH_EXPR} <= ${refMonth} THEN (-COALESCE(valor, 0)) ELSE 0 END), 0) AS fct102_ytd
           FROM ${DRE_EXEC_TABLE}
           WHERE ${execFilter.whereSql}`,
          execFilter.params
        )
      : Promise.resolve([]),
    execNoMonthFilter.canMatch
      ? runBqQuery(
          bigquery,
          `SELECT
             UPPER(TRIM(centro_custo)) AS cc,
             COALESCE(SUM(-COALESCE(valor, 0)), 0) AS fct102_total
           FROM ${DRE_EXEC_TABLE}
           WHERE ${execNoMonthFilter.whereSql}
           GROUP BY 1`,
          execNoMonthFilter.params
        )
      : Promise.resolve([]),
    execNoMonthFilter.canMatch
      ? runBqQuery(
          bigquery,
          `SELECT
             TRIM(anomes) AS anomes,
             COALESCE(SUM(-COALESCE(valor, 0)), 0) AS fct102
           FROM ${DRE_EXEC_TABLE}
           WHERE ${execNoMonthFilter.whereSql} AND NULLIF(TRIM(anomes), '') IS NOT NULL
           GROUP BY 1`,
          execNoMonthFilter.params
        )
      : Promise.resolve([]),
    execFilter.canMatch
      ? runBqQuery(
          bigquery,
          `SELECT
             COALESCE(NULLIF(TRIM(CLASSIFICACAO_FPA), ''), 'Sem Classificação') AS classificacao,
             COALESCE(SUM(-COALESCE(valor, 0)), 0) AS fct102_total
           FROM ${DRE_EXEC_TABLE}
           WHERE ${execFilter.whereSql}
           GROUP BY 1`,
          execFilter.params
        )
      : Promise.resolve([]),
  ]);

  const execCcMap = new Map<string, number>();
  for (const r of execCcRows) {
    execCcMap.set(String(r.cc || '').toUpperCase(), numVal(r.fct102_total));
  }

  const execClassifMap = new Map<string, number>();
  for (const r of execClassifRows) {
    execClassifMap.set(fixMojibake(r.classificacao) || 'Sem Classificação', numVal(r.fct102_total));
  }

  const execMonthMap = new Map<string, number>();
  for (const r of execMonthlyRows) {
    execMonthMap.set(String(r.anomes || '').trim(), numVal(r.fct102));
  }

  const ccRawMap = new Map<string, Record<string, unknown>>();
  for (const r of ccRows) {
    ccRawMap.set(String(r.cc || '').toUpperCase(), r);
  }

  const allowedSet = new Set(allowedCcs);
  const byCostCenter = B2B_CC_DIRECTORY.filter((meta) => allowedSet.has(meta.cc)).map((meta) => {
    const r = ccRawMap.get(meta.cc);
    const bgtFy = numVal(r?.bgt_fy);
    const bgtYtd = numVal(r?.bgt_ytd);
    const bgtMonth = numVal(r?.bgt_month);
    const actTotal = numVal(r?.act_total);
    const actYtd = numVal(r?.act_ytd);
    const actMonth = numVal(r?.act_month);
    const fct48Total = numVal(r?.fct48_total);
    const fct84Total = numVal(r?.fct84_total);
    const fct84Ytd = numVal(r?.fct84_ytd);
    const fct102Total = execCcMap.get(meta.cc) || 0;

    return {
      cc: meta.cc,
      team: meta.team,
      teamDirector: meta.teamDirector,
      executiveHead: meta.executiveHead,
      manager: meta.manager,
      role: meta.role,
      status: meta.status,
      isActive: meta.isActive,
      note: meta.note || '',
      descS4h: fixMojibake(r?.desc_s4h) || '—',
      actRows: intVal(r?.act_rows),
      bgtMonth,
      actMonth,
      disponivelMonth: bgtMonth - actMonth,
      bgtFy,
      bgtYtd,
      actTotal,
      actYtd,
      disponivelYtd: bgtYtd - actYtd,
      disponivelFy: bgtFy - actTotal,
      fct48Total,
      fct84Total,
      fct84Ytd,
      fct102Total,
    };
  });

  // Agrupamento por executivo (Ronald, Carlos, Daniel) sob o Rui
  const teamOrder: Array<B2bCostCenterMeta['team']> = ['Ronald', 'Carlos', 'Daniel'];
  const byTeam = teamOrder
    .map((teamName) => {
      const children = byCostCenter.filter((c) => c.team === teamName);
      if (children.length === 0) return null;
      const totals = children.reduce(
        (acc, c) => ({
          actRows: acc.actRows + c.actRows,
          bgtMonth: acc.bgtMonth + c.bgtMonth,
          actMonth: acc.actMonth + c.actMonth,
          disponivelMonth: acc.disponivelMonth + c.disponivelMonth,
          bgtFy: acc.bgtFy + c.bgtFy,
          bgtYtd: acc.bgtYtd + c.bgtYtd,
          actTotal: acc.actTotal + c.actTotal,
          actYtd: acc.actYtd + c.actYtd,
          disponivelYtd: acc.disponivelYtd + c.disponivelYtd,
          disponivelFy: acc.disponivelFy + c.disponivelFy,
          fct48Total: acc.fct48Total + c.fct48Total,
          fct84Total: acc.fct84Total + c.fct84Total,
          fct84Ytd: acc.fct84Ytd + c.fct84Ytd,
          fct102Total: acc.fct102Total + c.fct102Total,
        }),
        {
          actRows: 0,
          bgtMonth: 0,
          actMonth: 0,
          disponivelMonth: 0,
          bgtFy: 0,
          bgtYtd: 0,
          actTotal: 0,
          actYtd: 0,
          disponivelYtd: 0,
          disponivelFy: 0,
          fct48Total: 0,
          fct84Total: 0,
          fct84Ytd: 0,
          fct102Total: 0,
        }
      );

      return {
        team: teamName,
        teamDirector: children[0].teamDirector,
        executiveHead: 'Rui' as const,
        ccCount: children.length,
        activeCcCount: children.filter((c) => c.isActive).length,
        ...totals,
        children,
      };
    })
    .filter((t): t is NonNullable<typeof t> => t !== null);

  // Evolução mensal Jan-Dez 2026 (garantindo todos os 12 meses ordenados)
  const monthlyByAnomes = new Map<
    string,
    { anomes: string; actRows: number; bgt: number; act: number; fct48: number; fct84: number; fct102: number }
  >();
  for (let m = 1; m <= 12; m += 1) {
    const key = `2026/${m}`;
    monthlyByAnomes.set(key, {
      anomes: key,
      actRows: 0,
      bgt: 0,
      act: 0,
      fct48: 0,
      fct84: 0,
      fct102: execMonthMap.get(key) || 0,
    });
  }
  for (const r of monthlyRows) {
    const key = String(r.anomes || '').trim();
    if (!key) continue;
    const prev = monthlyByAnomes.get(key) || {
      anomes: key,
      actRows: 0,
      bgt: 0,
      act: 0,
      fct48: 0,
      fct84: 0,
      fct102: execMonthMap.get(key) || 0,
    };
    prev.actRows = intVal(r.act_rows);
    prev.bgt = numVal(r.bgt);
    prev.act = numVal(r.act);
    prev.fct48 = numVal(r.fct48);
    prev.fct84 = numVal(r.fct84);
    monthlyByAnomes.set(key, prev);
  }
  const monthly = Array.from(monthlyByAnomes.values()).sort((a, b) => {
    const ma = Number(a.anomes.split('/')[1] || 0);
    const mb = Number(b.anomes.split('/')[1] || 0);
    return ma - mb;
  });

  const s = summaryRows[0] || {};
  const execSum = execSummaryRows[0] || {};
  const bgtFy = numVal(s.bgt_fy);
  const bgtYtd = numVal(s.bgt_ytd);
  const actTotal = numVal(s.act_total);
  const actYtd = numVal(s.act_ytd);
  const fct102Total = numVal(execSum.fct102_total);
  const fct102Ytd = numVal(execSum.fct102_ytd);

  const data = {
    maxActMonth,
    refMonth,
    selectedMonthsCount: selectedMonthNums.length,
    hasFct102: execFilter.canMatch,
    summary: {
      totalRows: intVal(s.total_rows),
      actRows: intVal(s.act_rows),
      bgtFy,
      bgtYtd,
      bgtMonth: numVal(s.bgt_month),
      actTotal,
      actYtd,
      actMonth: numVal(s.act_month),
      variacaoYtd: bgtYtd - actYtd,
      variacaoFy: bgtFy - actTotal,
      fct48Total: numVal(s.fct48_total),
      fct84Total: numVal(s.fct84_total),
      fct84Ytd: numVal(s.fct84_ytd),
      fct102Total,
      fct102Ytd,
      hrBgtTotal: numVal(s.hr_bgt_total),
      hrActTotal: numVal(s.hr_act_total),
      nonHrBgtTotal: numVal(s.non_hr_bgt_total),
      nonHrActTotal: numVal(s.non_hr_act_total),
      distinctCcs: allowedCcs.length,
      activeCcsCount: B2B_CC_DIRECTORY.filter((m) => allowedSet.has(m.cc) && m.isActive).length,
      distinctSuppliers: intVal(s.distinct_suppliers),
      distinctAccounts: intVal(s.distinct_accounts),
    },
    byTeam,
    byCostCenter,
    monthly,
    byClassification: classifRows.map((r) => {
      const classificacao = fixMojibake(r.classificacao) || 'Sem Classificação';
      const bFy = numVal(r.bgt_fy);
      const bYtd = numVal(r.bgt_ytd);
      const aTotal = numVal(r.act_total);
      const aYtd = numVal(r.act_ytd);
      return {
        classificacao,
        actRows: intVal(r.act_rows),
        bgtFy: bFy,
        bgtYtd: bYtd,
        actTotal: aTotal,
        actYtd: aYtd,
        disponivelYtd: bYtd - aYtd,
        disponivelFy: bFy - aTotal,
        fct48Total: numVal(r.fct48_total),
        fct84Total: numVal(r.fct84_total),
        fct102Total: execClassifMap.get(classificacao) || 0,
      };
    }),
    byAreaDre: areaRows.map((r) => {
      const bFy = numVal(r.bgt_fy);
      const bYtd = numVal(r.bgt_ytd);
      const aTotal = numVal(r.act_total);
      const aYtd = numVal(r.act_ytd);
      return {
        areaDre: fixMojibake(r.area_dre) || 'Sem Área DRE',
        actRows: intVal(r.act_rows),
        bgtFy: bFy,
        bgtYtd: bYtd,
        actTotal: aTotal,
        disponivelYtd: bYtd - aYtd,
        disponivelFy: bFy - aTotal,
        fct48Total: numVal(r.fct48_total),
        fct84Total: numVal(r.fct84_total),
      };
    }),
    bySupplier: supplierRows.map((r) => {
      const mainCc = String(r.main_cc || '').toUpperCase();
      const meta = CC_META_MAP.get(mainCc);
      return {
        fornecedor: fixMojibake(r.fornecedor) || 'Sem Fornecedor',
        mainCc,
        mainManager: meta?.manager || '—',
        mainTeam: meta?.team || '—',
        posCount: intVal(r.pos_count),
        contractsCount: intVal(r.contracts_count),
        accountsCount: intVal(r.accounts_count),
        actRows: intVal(r.act_rows),
        actTotal: numVal(r.act_total),
        fct84Total: numVal(r.fct84_total),
        fct48Total: numVal(r.fct48_total),
      };
    }),
    byAccount: accountRows.map((r) => {
      const bFy = numVal(r.bgt_fy);
      const aTotal = numVal(r.act_total);
      return {
        conta: fixMojibake(r.conta) || 'Sem Conta',
        contaDesc: fixMojibake(r.conta_desc) || '—',
        actRows: intVal(r.act_rows),
        bgtFy: bFy,
        actTotal: aTotal,
        variacaoFy: bFy - aTotal,
        fct48Total: numVal(r.fct48_total),
        fct84Total: numVal(r.fct84_total),
      };
    }),
    byPurchaseOrder: poRows.map((r) => {
      const cc = String(r.cc || '').toUpperCase();
      const meta = CC_META_MAP.get(cc);
      return {
        poOrContract: fixMojibake(r.po_or_contract),
        docKind: String(r.doc_kind || 'Pedido de Compra'),
        fornecedor: fixMojibake(r.fornecedor) || '—',
        cc,
        manager: meta?.manager || '—',
        team: meta?.team || '—',
        atribuicao: fixMojibake(r.atribuicao),
        texto: fixMojibake(r.texto),
        rows: intVal(r.rows_count),
        actTotal: numVal(r.act_total),
        fct84Total: numVal(r.fct84_total),
      };
    }),
  };

  if (dashboardCache.size >= CACHE_MAX) {
    const firstKey = dashboardCache.keys().next().value;
    if (firstKey) dashboardCache.delete(firstKey);
  }
  dashboardCache.set(cacheKey, { expiresAt: now + 5 * 60 * 1000, data });
  return data;
}

export async function getB2bLedgerPage(
  bigquery: BigQuery,
  filters: B2bFilterParams,
  options: { page?: number; pageSize?: number; sortBy?: string }
) {
  const page = Math.max(1, options.page || 1);
  const pageSize = Math.min(100, Math.max(10, options.pageSize || 50));
  const offset = (page - 1) * pageSize;

  const { canMatch, whereSql, params } = buildB2bWhereClause(filters, {
    includeScenarioFilter: true,
  });

  if (!canMatch) {
    return {
      page,
      pageSize,
      totalCount: 0,
      totalPages: 1,
      rows: [],
    };
  }

  let orderBySql = 'ABS(valor) DESC, anomes DESC';
  if (options.sortBy === 'valor_asc') orderBySql = 'valor DESC, anomes DESC';
  else if (options.sortBy === 'valor_desc') orderBySql = 'valor ASC, anomes DESC';
  else if (options.sortBy === 'recent') {
    orderBySql =
      "CAST(SPLIT(anomes, '/')[OFFSET(0)] AS INT64) DESC, CAST(SPLIT(anomes, '/')[OFFSET(1)] AS INT64) DESC, ABS(valor) DESC";
  }

  const [countRows, rows] = await Promise.all([
    runBqQuery(
      bigquery,
      `SELECT COUNT(*) AS total_count FROM ${DRE_FINAL_TABLE} WHERE ${whereSql}`,
      params
    ),
    runBqQuery(
      bigquery,
      `SELECT
         TRIM(TIPO) AS tipo,
         TRIM(anomes) AS anomes,
         data_de_lancamento,
         n_documento,
         UPPER(TRIM(centro_custo)) AS cc,
         NULLIF(TRIM(DENOMINACAO_CENTRO_DE_CUSTO), '') AS cc_desc,
         COALESCE(NULLIF(TRIM(AREA), ''), 'Sem Área DRE') AS area_dre,
         COALESCE(NULLIF(TRIM(CLASSIFICACAO_FPA), ''), 'Sem Classificação') AS classificacao,
         COALESCE(NULLIF(TRIM(conta_do_razao), ''), NULLIF(TRIM(CONTA), '')) AS conta_razao,
         COALESCE(NULLIF(TRIM(CONTA_CONTABIL_DESCRICAO), ''), NULLIF(TRIM(DESCRICAO_CONTA_CONTABIL), '')) AS conta_desc,
         nome_fornecedor,
         documento_de_compras,
         documento_de_compras_item,
         CONTRATO_RE,
         atribuicao,
         texto,
         (-COALESCE(valor, 0)) AS valor
       FROM ${DRE_FINAL_TABLE}
       WHERE ${whereSql}
       ORDER BY ${orderBySql}
       LIMIT @limit OFFSET @offset`,
      { ...params, limit: pageSize, offset }
    ),
  ]);

  const totalCount = intVal(countRows[0]?.total_count);

  return {
    page,
    pageSize,
    totalCount,
    totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    rows: rows.map((r) => {
      const cc = String(r.cc || '').toUpperCase();
      const meta = CC_META_MAP.get(cc);
      return {
        tipo: String(r.tipo || ''),
        anomes: String(r.anomes || ''),
        dataLancamento: unwrapDate(r.data_de_lancamento),
        documento: fixMojibake(r.n_documento),
        cc,
        ccDesc: fixMojibake(r.cc_desc) || '—',
        team: meta?.team || '—',
        manager: meta?.manager || '—',
        role: meta?.role || '—',
        statusCc: meta?.status || 'Ativo',
        areaDre: fixMojibake(r.area_dre),
        classificacao: fixMojibake(r.classificacao),
        contaRazao: fixMojibake(r.conta_razao),
        contaDesc: fixMojibake(r.conta_desc),
        fornecedor: fixMojibake(r.nome_fornecedor),
        pedidoCompra: fixMojibake(r.documento_de_compras),
        pedidoItem: fixMojibake(r.documento_de_compras_item),
        contratoRe: fixMojibake(r.CONTRATO_RE),
        atribuicao: fixMojibake(r.atribuicao),
        texto: fixMojibake(r.texto),
        valor: numVal(r.valor),
      };
    }),
  };
}

export async function exportB2bExcelBuffer(
  bigquery: BigQuery,
  filters: B2bFilterParams
): Promise<{ buffer: Buffer; rowCount: number }> {
  const { canMatch, whereSql, params } = buildB2bWhereClause(filters, {
    includeScenarioFilter: true,
  });

  if (!canMatch) {
    const buffer = await buildFastXlsxBuffer(
      [{ Mensagem: 'Nenhum lançamento encontrado para os filtros selecionados em B2B.' }],
      'B2B_Razao_2026'
    );
    return { buffer, rowCount: 0 };
  }

  const teamCase = buildSqlCcCase('team');
  const managerCase = buildSqlCcCase('manager');
  const roleCase = buildSqlCcCase('role');
  const statusCase = buildSqlCcCase('status');

  const sql = `
    SELECT
      TRIM(TIPO) AS CENARIO_TIPO,
      TRIM(anomes) AS ANOMES,
      'Rui' AS EXECUTIVO_HEAD,
      (${teamCase}) AS TIME_DIRETORIA,
      UPPER(TRIM(centro_custo)) AS CENTRO_CUSTO,
      (${managerCase}) AS RESPONSAVEL_B2B,
      (${roleCase}) AS CARGO_B2B,
      (${statusCase}) AS STATUS_CC,
      COALESCE(NULLIF(TRIM(AREA), ''), 'Sem Área DRE') AS AREA_DRE,
      COALESCE(NULLIF(TRIM(CLASSIFICACAO_FPA), ''), 'Sem Classificação') AS CLASSIFICACAO_FPA,
      COALESCE(NULLIF(TRIM(conta_do_razao), ''), NULLIF(TRIM(CONTA), '')) AS CONTA_RAZAO,
      COALESCE(NULLIF(TRIM(CONTA_CONTABIL_DESCRICAO), ''), NULLIF(TRIM(DESCRICAO_CONTA_CONTABIL), '')) AS DESC_CONTA_RAZAO,
      nome_fornecedor AS FORNECEDOR,
      documento_de_compras AS PEDIDO_DE_COMPRA,
      documento_de_compras_item AS ITEM_PEDIDO,
      CONTRATO_RE AS CONTRATO,
      atribuicao AS ATRIBUICAO,
      texto AS TEXTO,
      n_documento AS N_DOCUMENTO,
      data_de_lancamento AS DATA_LANCAMENTO,
      (-COALESCE(valor, 0)) AS VALOR_OPEX
    FROM ${DRE_FINAL_TABLE}
    WHERE ${whereSql}
    ORDER BY CENARIO_TIPO, ANOMES, TIME_DIRETORIA, CENTRO_CUSTO, ABS(VALOR_OPEX) DESC
  `;

  const rawRows = await queryBigQueryFast(bigquery, sql, params);
  const cleanedRows = rawRows.map((row) => ({
    ...row,
    AREA_DRE: fixMojibake(row.AREA_DRE),
    CLASSIFICACAO_FPA: fixMojibake(row.CLASSIFICACAO_FPA),
    DESC_CONTA_RAZAO: fixMojibake(row.DESC_CONTA_RAZAO),
    FORNECEDOR: fixMojibake(row.FORNECEDOR),
    ATRIBUICAO: fixMojibake(row.ATRIBUICAO),
    TEXTO: fixMojibake(row.TEXTO),
  }));

  const rowsForSheet =
    cleanedRows.length > 0
      ? cleanedRows
      : [{ Mensagem: 'Nenhum lançamento encontrado para os filtros selecionados em B2B.' }];

  const buffer = await buildFastXlsxBuffer(rowsForSheet, 'B2B_Razao_2026');
  return { buffer, rowCount: cleanedRows.length };
}
