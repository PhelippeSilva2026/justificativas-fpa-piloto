import { BigQuery } from '@google-cloud/bigquery';
import * as XLSX from 'xlsx';
import { buildFastXlsxBuffer, queryBigQueryFast } from './excelExport';
import { fixMojibake } from './energyAnalytics';
import { parseAnomesList, parseMonthNums } from './anomesUtils';

const DRE_FINAL_TABLE = '`vtal-fpea-prd.419556.DRE_FINAL`';
const DRE_EXEC_TABLE = '`vtal-fpea-prd.419556.DRE_FINAL_EXECUTIVA`';

const PL_LEAF_EXEC_EXPR = `
  CASE
    WHEN UPPER(TRIM(CLASSIFICACAO_FPA)) IN ('REAL ESTATE - VENDA DE PRÉDIOS', 'REAL ESTATE - VENDA DE PREDIOS')
      THEN 'rev_venda_predios'
    WHEN UPPER(TRIM(CLASSIFICACAO_FPA)) = 'REAL ESTATE REVENUE'
      OR (UPPER(TRIM(NIVEL_1)) LIKE '%NET REVENUE%' AND UPPER(TRIM(AREA)) = 'REAL ESTATE')
      THEN CASE
        WHEN LOWER(COALESCE(DESCRICAO_CONTA_CONTABIL, '')) LIKE '%equity%'
          THEN 'rev_outras'
        ELSE 'rev_locacoes'
      END
    WHEN UPPER(TRIM(CLASSIFICACAO_FPA)) = 'PDD V.TAL' OR UPPER(TRIM(CLASSIFICACAO_FPA)) LIKE '%PDD%'
      THEN 'pdd_projetada'
    WHEN UPPER(TRIM(CLASSIFICACAO_FPA)) = 'FINANÇAS - CONSULTORIAS' THEN 'ovh_consultoria'
    WHEN UPPER(TRIM(CLASSIFICACAO_FPA)) = 'BPO' THEN 'ovh_bpo'
    WHEN UPPER(TRIM(CLASSIFICACAO_FPA)) = 'FINANÇAS - VIAGENS' THEN 'ovh_viagens'
    WHEN UPPER(TRIM(CLASSIFICACAO_FPA)) IN ('FINANÇAS - SEGUROS', 'FINANÇAS - OTHER', 'TAX - OTHER TAX EXPENSES')
      THEN 'ovh_others'
    WHEN UPPER(TRIM(CLASSIFICACAO_FPA)) = 'INTERNATIONAL CONNECTIVITY - REAL ESTATE'
      OR (
        UPPER(TRIM(AREA)) = 'REAL ESTATE'
        AND UPPER(TRIM(COALESCE(Pais, 'Brasil'))) NOT IN ('BRASIL', 'BR', '')
      )
      THEN 'ex_brasil'
    WHEN UPPER(TRIM(CLASSIFICACAO_FPA)) LIKE '%SERV. PÚB%'
      OR UPPER(TRIM(CLASSIFICACAO_FPA)) LIKE '%LOGÍSTICA%'
      THEN 'util_agua'
    WHEN UPPER(TRIM(CLASSIFICACAO_FPA)) IN ('RE OPEX - MAINTENANCE', 'FACILITIES OPEX')
      THEN 'fac_manutencao'
    WHEN UPPER(TRIM(CLASSIFICACAO_FPA)) = 'RE OPEX - CLEANING'
      THEN 'fac_limpeza'
    WHEN UPPER(TRIM(CLASSIFICACAO_FPA)) = 'RE OPEX - IFRS16'
      OR UPPER(COALESCE(DESCRICAO_CONTA_CONTABIL, '')) LIKE '%IFRS%'
      THEN 'rentals_ifrs16'
    WHEN UPPER(COALESCE(DESCRICAO_CONTA_CONTABIL, '')) LIKE '%IPTU%'
      OR UPPER(TRIM(CLASSIFICACAO_FPA)) IN ('TAX - OTHER TAX REAL ESTATE', 'RE OPEX - RENTALS - IPTU')
      OR UPPER(COALESCE(DESCRICAO_CONTA_CONTABIL, '')) LIKE '%TAXAS%'
      OR (
        TRIM(COALESCE(conta_do_razao, '')) = '4110010108'
        AND TRIM(COALESCE(centro_custo, '')) = 'BR01932625'
      )
      THEN 'rentals_iptu'
    WHEN UPPER(TRIM(CLASSIFICACAO_FPA)) = 'MOBILE SOLUTIONS - REAL ESTATE'
      OR (
        UPPER(TRIM(AREA)) = 'REAL ESTATE'
        AND TRIM(COALESCE(centro_custo, '')) IN ('BR01935615', 'BR01935616')
      )
      THEN 'rentals_demais'
    ELSE 'rentals_tec'
  END
`;

const PL_LEAF_DRE_FINAL_EXPR = `
  CASE
    WHEN UPPER(TRIM(CLASSIFICACAO_FPA)) IN ('REAL ESTATE - VENDA DE PRÉDIOS', 'REAL ESTATE - VENDA DE PREDIOS')
      THEN 'rev_venda_predios'
    WHEN UPPER(TRIM(CLASSIFICACAO_FPA)) = 'REAL ESTATE REVENUE'
      OR (UPPER(TRIM(NIVEL_1)) LIKE '%NET REVENUE%' AND UPPER(TRIM(AREA)) = 'REAL ESTATE')
      THEN CASE
        WHEN LOWER(COALESCE(texto, '')) LIKE '%equity%'
          OR LOWER(COALESCE(DESCRICAO_CONTA_CONTABIL, '')) LIKE '%equity%'
          OR (
            UPPER(TRIM(TIPO)) = 'BUDGET 2026'
            AND TRIM(anomes) = '2026/12'
            AND TRIM(COALESCE(centro_custo, '')) = 'BR01932625'
            AND LOWER(COALESCE(texto, '')) LIKE '%stefan%'
            AND ABS(valor - 33475000) < 1
          )
          THEN 'rev_outras'
        ELSE 'rev_locacoes'
      END
    WHEN UPPER(TRIM(CLASSIFICACAO_FPA)) = 'PDD V.TAL' OR UPPER(TRIM(CLASSIFICACAO_FPA)) LIKE '%PDD%'
      THEN 'pdd_projetada'
    WHEN UPPER(TRIM(CLASSIFICACAO_FPA)) = 'FINANÇAS - CONSULTORIAS' THEN 'ovh_consultoria'
    WHEN UPPER(TRIM(CLASSIFICACAO_FPA)) = 'BPO' THEN 'ovh_bpo'
    WHEN UPPER(TRIM(CLASSIFICACAO_FPA)) = 'FINANÇAS - VIAGENS' THEN 'ovh_viagens'
    WHEN UPPER(TRIM(CLASSIFICACAO_FPA)) IN ('FINANÇAS - SEGUROS', 'FINANÇAS - OTHER', 'TAX - OTHER TAX EXPENSES')
      THEN 'ovh_others'
    WHEN UPPER(TRIM(CLASSIFICACAO_FPA)) = 'INTERNATIONAL CONNECTIVITY - REAL ESTATE'
      OR (
        UPPER(TRIM(AREA)) = 'REAL ESTATE'
        AND UPPER(TRIM(COALESCE(Pais, 'Brasil'))) NOT IN ('BRASIL', 'BR', '')
      )
      THEN 'ex_brasil'
    WHEN UPPER(TRIM(CLASSIFICACAO_FPA)) LIKE '%SERV. PÚB%'
      OR UPPER(TRIM(CLASSIFICACAO_FPA)) LIKE '%LOGÍSTICA%'
      OR UPPER(TRIM(TIPO_RE)) LIKE '%ÁGUA%'
      OR UPPER(TRIM(TIPO_RE)) LIKE '%AGUA%'
      THEN CASE WHEN UPPER(TRIM(TIPO_RE)) LIKE '%COMODATO%' THEN 'util_comodato' ELSE 'util_agua' END
    WHEN UPPER(TRIM(CLASSIFICACAO_FPA)) IN ('RE OPEX - MAINTENANCE', 'FACILITIES OPEX')
      THEN CASE WHEN UPPER(TRIM(TIPO_RE)) LIKE '%COMODATO%' THEN 'fac_comodato' ELSE 'fac_manutencao' END
    WHEN UPPER(TRIM(CLASSIFICACAO_FPA)) = 'RE OPEX - CLEANING'
      THEN CASE WHEN UPPER(TRIM(TIPO_RE)) LIKE '%COMODATO%' THEN 'fac_comodato' ELSE 'fac_limpeza' END
    WHEN UPPER(TRIM(CLASSIFICACAO_FPA)) = 'RE OPEX - IFRS16'
      OR UPPER(COALESCE(DESCRICAO_CONTA_CONTABIL, CONTA_CONTABIL_DESCRICAO, '')) LIKE '%IFRS%'
      OR (
        UPPER(TRIM(COALESCE(tipo_de_documento, ''))) = 'LI'
        AND LOWER(COALESCE(texto, '')) LIKE '%compensa%leas%'
      )
      THEN 'rentals_ifrs16'
    WHEN UPPER(TRIM(TIPO_RE)) LIKE '%COMODATO%' THEN 'rentals_comodato'
    WHEN UPPER(COALESCE(DESCRICAO_CONTA_CONTABIL, CONTA_CONTABIL_DESCRICAO, '')) LIKE '%IPTU%'
      OR UPPER(TRIM(CLASSIFICACAO_FPA)) IN ('TAX - OTHER TAX REAL ESTATE', 'RE OPEX - RENTALS - IPTU')
      OR UPPER(COALESCE(DESCRICAO_CONTA_CONTABIL, CONTA_CONTABIL_DESCRICAO, '')) LIKE '%TAXAS%'
      OR (
        TRIM(COALESCE(conta_do_razao, CONTA, '')) = '4110010108'
        AND TRIM(COALESCE(centro_custo, '')) = 'BR01932625'
      )
      THEN 'rentals_iptu'
    WHEN UPPER(TRIM(COALESCE(ESTACAO_TIPO_OPERACAO, ''))) = 'PREDIO ADM' THEN 'rentals_adm'
    WHEN UPPER(TRIM(COALESCE(ESTACAO_TIPO_OPERACAO, ''))) IN ('ANTENA', 'FTTH', 'COLOCATION', 'CORE', 'ILA', 'CONDOMINIO', 'ESTACAO', 'SITE')
      THEN 'rentals_tec'
    WHEN UPPER(TRIM(CLASSIFICACAO_FPA)) = 'MOBILE SOLUTIONS - REAL ESTATE'
      OR (
        UPPER(TRIM(AREA)) = 'REAL ESTATE'
        AND TRIM(COALESCE(centro_custo, '')) IN ('BR01935615', 'BR01935616')
      )
      OR UPPER(TRIM(TIPO_RE)) LIKE '%DEMAIS%'
      THEN 'rentals_demais'
    ELSE 'rentals_tec'
  END
`;

const VALID_UFS = [
  'AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO',
  'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR',
  'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO',
];

const UF_CONSOLIDATED_EXPR = `
  CASE
    WHEN NULLIF(TRIM(ESTACAO_UF), '') IS NOT NULL THEN UPPER(TRIM(ESTACAO_UF))
    WHEN REGEXP_CONTAINS(UPPER(TRIM(SIGLA_ESTACAO)), r'^(${VALID_UFS.join('|')})-')
      THEN UPPER(SUBSTR(TRIM(SIGLA_ESTACAO), 1, 2))
    ELSE 'Sem UF'
  END
`;

const UF_REGISTERED_EXPR = `COALESCE(NULLIF(UPPER(TRIM(ESTACAO_UF)), ''), 'Sem UF')`;

const COUNTRY_NORM_EXPR = `
  CASE
    WHEN UPPER(TRIM(COALESCE(Pais, ''))) IN ('BR', 'BRASIL', '') THEN 'Brasil'
    WHEN UPPER(TRIM(COALESCE(Pais, ''))) IN ('EUA', 'ESTADOS UNIDOS', 'USA') THEN 'EUA'
    ELSE TRIM(Pais)
  END
`;

export interface RealEstateFilterParams {
  tipo?: string;
  anomes?: string;
  contrato?: string;
  uf?: string;
  ufMode?: 'consolidated' | 'registered';
  centroCusto?: string;
  estacao?: string;
  fornecedor?: string;
  pais?: string;
  tipoOperacao?: string;
  tipoRe?: string;
  classificacao?: string;
  search?: string;
}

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

function buildRealEstateDimensionConditions(
  filters: RealEstateFilterParams,
  ufExpr: string
): {
  conditions: string[];
  params: Record<string, unknown>;
} {
  const conditions: string[] = [];
  const params: Record<string, unknown> = {};

  if (filters.contrato && filters.contrato !== 'ALL') {
    if (filters.contrato === '__EMPTY__') {
      conditions.push("NULLIF(TRIM(CONTRATO_RE), '') IS NULL");
    } else {
      conditions.push('TRIM(CONTRATO_RE) = @contrato');
      params.contrato = filters.contrato.trim();
    }
  }

  if (filters.uf && filters.uf !== 'ALL') {
    conditions.push(`(${ufExpr}) = @uf`);
    params.uf = filters.uf.trim().toUpperCase() === 'SEM UF' ? 'Sem UF' : filters.uf.trim().toUpperCase();
  }

  if (filters.centroCusto && filters.centroCusto !== 'ALL') {
    if (filters.centroCusto === '__EMPTY__') {
      conditions.push("NULLIF(TRIM(centro_custo), '') IS NULL");
    } else {
      conditions.push('TRIM(centro_custo) = @centroCusto');
      params.centroCusto = filters.centroCusto.trim();
    }
  }

  if (filters.estacao && filters.estacao !== 'ALL') {
    if (filters.estacao === '__EMPTY__') {
      conditions.push("NULLIF(TRIM(SIGLA_ESTACAO), '') IS NULL");
    } else {
      conditions.push('UPPER(TRIM(SIGLA_ESTACAO)) = @estacao');
      params.estacao = filters.estacao.trim().toUpperCase();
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

  if (filters.pais && filters.pais !== 'ALL') {
    conditions.push(`(${COUNTRY_NORM_EXPR}) = @pais`);
    params.pais = filters.pais.trim();
  }

  if (filters.tipoOperacao && filters.tipoOperacao !== 'ALL') {
    if (filters.tipoOperacao === '__EMPTY__') {
      conditions.push("NULLIF(TRIM(ESTACAO_TIPO_OPERACAO), '') IS NULL");
    } else {
      conditions.push('TRIM(ESTACAO_TIPO_OPERACAO) = @tipoOperacao');
      params.tipoOperacao = filters.tipoOperacao.trim();
    }
  }

  if (filters.tipoRe && filters.tipoRe !== 'ALL') {
    if (filters.tipoRe === '__EMPTY__') {
      conditions.push("NULLIF(TRIM(TIPO_RE), '') IS NULL");
    } else {
      conditions.push('TRIM(TIPO_RE) = @tipoRe');
      params.tipoRe = filters.tipoRe.trim();
    }
  }

  if (filters.classificacao && filters.classificacao !== 'ALL') {
    conditions.push('UPPER(TRIM(CLASSIFICACAO_FPA)) = UPPER(@classificacao)');
    params.classificacao = filters.classificacao.trim();
  }

  if (filters.search && filters.search.trim()) {
    conditions.push(`(
      LOWER(COALESCE(CONTRATO_RE, '')) LIKE @searchLike
      OR LOWER(COALESCE(SIGLA_ESTACAO, '')) LIKE @searchLike
      OR LOWER(COALESCE(centro_custo, '')) LIKE @searchLike
      OR LOWER(COALESCE(DENOMINACAO_CENTRO_DE_CUSTO, '')) LIKE @searchLike
      OR LOWER(COALESCE(nome_fornecedor, '')) LIKE @searchLike
      OR LOWER(COALESCE(ESTACAO_CIDADE, '')) LIKE @searchLike
      OR LOWER(COALESCE(ESTACAO_UF, '')) LIKE @searchLike
      OR LOWER(COALESCE(ESTACAO_TIPO_CONTRATO, '')) LIKE @searchLike
      OR LOWER(COALESCE(ESTACAO_TIPO_OPERACAO, '')) LIKE @searchLike
      OR LOWER(COALESCE(ESTACAO_GESTOR_CTTO, '')) LIKE @searchLike
      OR LOWER(COALESCE(ESTACAO_LOCADOR_RESPONSAVEL, '')) LIKE @searchLike
      OR LOWER(COALESCE(Pais, '')) LIKE @searchLike
      OR LOWER(COALESCE(CLASSIFICACAO_FPA, '')) LIKE @searchLike
      OR LOWER(COALESCE(TIPO_RE, '')) LIKE @searchLike
      OR LOWER(COALESCE(conta_do_razao, '')) LIKE @searchLike
      OR LOWER(COALESCE(CONTA, '')) LIKE @searchLike
      OR LOWER(COALESCE(DESCRICAO_CONTA_CONTABIL, '')) LIKE @searchLike
      OR LOWER(COALESCE(CONTA_CONTABIL_DESCRICAO, '')) LIKE @searchLike
      OR LOWER(COALESCE(atribuicao, '')) LIKE @searchLike
      OR LOWER(COALESCE(n_documento, '')) LIKE @searchLike
      OR LOWER(COALESCE(texto, '')) LIKE @searchLike
    )`);
    params.searchLike = `%${filters.search.trim().toLowerCase()}%`;
  }

  return { conditions, params };
}

function buildRealEstateWhereClause(
  filters: RealEstateFilterParams,
  options: { skipTipo?: boolean } = {}
): {
  whereSql: string;
  params: Record<string, unknown>;
  ufExpr: string;
} {
  const ufExpr = filters.ufMode === 'registered' ? UF_REGISTERED_EXPR : UF_CONSOLIDATED_EXPR;
  const targetTipo = (filters.tipo && filters.tipo.trim()) || 'ACTUAL 2026';

  const conditions: string[] = ["UPPER(TRIM(AREA)) = 'REAL ESTATE'"];
  const params: Record<string, unknown> = {};
  if (!options.skipTipo) {
    conditions.push('UPPER(TRIM(TIPO)) = UPPER(@tipo)');
    params.tipo = targetTipo;
  } else {
    conditions.push(
      "UPPER(TRIM(TIPO)) IN ('BUDGET 2026', 'ACTUAL 2026', 'FCST 8+4', 'FCST 4+8')"
    );
  }

  const anomesList = parseAnomesList(filters.anomes);
  if (anomesList.length === 1) {
    conditions.push('TRIM(anomes) = @anomes');
    params.anomes = anomesList[0];
  } else if (anomesList.length > 1) {
    conditions.push('TRIM(anomes) IN UNNEST(@anomesList)');
    params.anomesList = anomesList;
  }

  const dim = buildRealEstateDimensionConditions(filters, ufExpr);
  conditions.push(...dim.conditions);
  Object.assign(params, dim.params);

  return {
    whereSql: conditions.join(' AND '),
    params,
    ufExpr,
  };
}

function buildRealEstateExecDimensionConditions(filters: RealEstateFilterParams): {
  canMatch: boolean;
  conditions: string[];
  params: Record<string, unknown>;
} {
  const hasDreFinalOnlyFilter =
    (filters.contrato && filters.contrato !== 'ALL') ||
    (filters.uf && filters.uf !== 'ALL') ||
    (filters.estacao && filters.estacao !== 'ALL') ||
    (filters.fornecedor && filters.fornecedor !== 'ALL') ||
    (filters.tipoOperacao && filters.tipoOperacao !== 'ALL') ||
    (filters.tipoRe && filters.tipoRe !== 'ALL');

  if (hasDreFinalOnlyFilter) {
    return { canMatch: false, conditions: ['1 = 0'], params: {} };
  }

  const conditions: string[] = [];
  const params: Record<string, unknown> = {};

  if (filters.centroCusto && filters.centroCusto !== 'ALL') {
    if (filters.centroCusto === '__EMPTY__') {
      conditions.push("NULLIF(TRIM(centro_custo), '') IS NULL");
    } else {
      conditions.push('TRIM(centro_custo) = @centroCusto');
      params.centroCusto = filters.centroCusto.trim();
    }
  }

  if (filters.pais && filters.pais !== 'ALL') {
    conditions.push(`(${COUNTRY_NORM_EXPR}) = @pais`);
    params.pais = filters.pais.trim();
  }

  if (filters.classificacao && filters.classificacao !== 'ALL') {
    conditions.push('UPPER(TRIM(CLASSIFICACAO_FPA)) = UPPER(@classificacao)');
    params.classificacao = filters.classificacao.trim();
  }

  if (filters.search && filters.search.trim()) {
    conditions.push(`(
      LOWER(COALESCE(centro_custo, '')) LIKE @searchLike
      OR LOWER(COALESCE(DESCRICAO_CENTRO_DE_CUSTO, '')) LIKE @searchLike
      OR LOWER(COALESCE(CLASSIFICACAO_FPA, '')) LIKE @searchLike
      OR LOWER(COALESCE(DESCRICAO_CONTA_CONTABIL, '')) LIKE @searchLike
      OR LOWER(COALESCE(conta_do_razao, '')) LIKE @searchLike
      OR LOWER(COALESCE(Pais, '')) LIKE @searchLike
    )`);
    params.searchLike = `%${filters.search.trim().toLowerCase()}%`;
  }

  return { canMatch: true, conditions, params };
}

function buildRealEstateExecWhereClause(filters: RealEstateFilterParams): {
  canMatch: boolean;
  whereSql: string;
  params: Record<string, unknown>;
} {
  const execDim = buildRealEstateExecDimensionConditions(filters);
  if (!execDim.canMatch) {
    return { canMatch: false, whereSql: '1 = 0', params: {} };
  }

  const conditions: string[] = [
    "UPPER(TRIM(AREA)) = 'REAL ESTATE'",
    "UPPER(TRIM(TIPO)) = 'FCST 10+2 BANCO'",
  ];
  const params: Record<string, unknown> = { ...execDim.params };

  const execAnomesList = parseAnomesList(filters.anomes);
  if (execAnomesList.length === 1) {
    conditions.push('TRIM(anomes) = @anomes');
    params.anomes = execAnomesList[0];
  } else if (execAnomesList.length > 1) {
    conditions.push('TRIM(anomes) IN UNNEST(@anomesList)');
    params.anomesList = execAnomesList;
  }

  conditions.push(...execDim.conditions);

  return {
    canMatch: true,
    whereSql: conditions.join(' AND '),
    params,
  };
}

const filtersCache = new Map<string, { expiresAt: number; data: unknown }>();
const dashboardCache = new Map<string, { expiresAt: number; data: unknown }>();
const excelModelCache = new Map<
  string,
  { expiresAt: number; data: RealEstateExcelModelResponse }
>();
const CACHE_MAX = 30;

export async function getRealEstateFilterOptions(bigquery: BigQuery, tipo = 'ACTUAL 2026') {
  const normalizedTipo = tipo.trim() || 'ACTUAL 2026';
  const now = Date.now();
  const cached = filtersCache.get(normalizedTipo);
  if (cached && cached.expiresAt > now) {
    return cached.data;
  }

  const baseWhere = "UPPER(TRIM(AREA)) = 'REAL ESTATE' AND UPPER(TRIM(TIPO)) = UPPER(@tipo)";
  const params = { tipo: normalizedTipo };

  const [
    tiposRows,
    monthsRows,
    contractsRows,
    ufsRows,
    ccRows,
    stationsRows,
    suppliersRows,
    countriesRows,
    opTypesRows,
    tipoReRows,
    classifRows,
  ] = await Promise.all([
    runBqQuery(
      bigquery,
      `SELECT TRIM(TIPO) AS value, COUNT(*) AS rows_count
       FROM ${DRE_FINAL_TABLE}
       WHERE UPPER(TRIM(AREA)) = 'REAL ESTATE' AND NULLIF(TRIM(TIPO), '') IS NOT NULL
       GROUP BY 1
       ORDER BY rows_count DESC`
    ),
    runBqQuery(
      bigquery,
      `SELECT TRIM(anomes) AS value, COUNT(*) AS rows_count
       FROM ${DRE_FINAL_TABLE}
       WHERE ${baseWhere} AND NULLIF(TRIM(anomes), '') IS NOT NULL
       GROUP BY 1
       ORDER BY CAST(SPLIT(value, '/')[OFFSET(0)] AS INT64), CAST(SPLIT(value, '/')[OFFSET(1)] AS INT64)`,
      params
    ),
    runBqQuery(
      bigquery,
      `SELECT COALESCE(NULLIF(TRIM(CONTRATO_RE), ''), '__EMPTY__') AS value,
              COALESCE(NULLIF(TRIM(CONTRATO_RE), ''), 'Sem Contrato') AS label,
              COUNT(*) AS rows_count,
              SUM(valor) AS net_total
       FROM ${DRE_FINAL_TABLE}
       WHERE ${baseWhere}
       GROUP BY 1, 2
       ORDER BY ABS(SUM(valor)) DESC`,
      params
    ),
    runBqQuery(
      bigquery,
      `SELECT (${UF_CONSOLIDATED_EXPR}) AS value,
              COUNT(*) AS rows_count,
              SUM(valor) AS net_total
       FROM ${DRE_FINAL_TABLE}
       WHERE ${baseWhere}
       GROUP BY 1
       ORDER BY CASE WHEN value = 'Sem UF' THEN 1 ELSE 0 END, ABS(SUM(valor)) DESC`,
      params
    ),
    runBqQuery(
      bigquery,
      `SELECT COALESCE(NULLIF(TRIM(centro_custo), ''), '__EMPTY__') AS value,
              COALESCE(NULLIF(TRIM(centro_custo), ''), 'Sem Centro de Custo') AS code,
              ANY_VALUE(NULLIF(TRIM(DENOMINACAO_CENTRO_DE_CUSTO), '')) AS desc_cc,
              COUNT(*) AS rows_count,
              SUM(valor) AS net_total
       FROM ${DRE_FINAL_TABLE}
       WHERE ${baseWhere}
       GROUP BY 1, 2
       ORDER BY ABS(SUM(valor)) DESC`,
      params
    ),
    runBqQuery(
      bigquery,
      `SELECT COALESCE(NULLIF(UPPER(TRIM(SIGLA_ESTACAO)), ''), '__EMPTY__') AS value,
              COALESCE(NULLIF(UPPER(TRIM(SIGLA_ESTACAO)), ''), 'Sem Estação') AS label,
              ANY_VALUE(NULLIF(TRIM(ESTACAO_UF), '')) AS uf,
              COUNT(*) AS rows_count,
              SUM(valor) AS net_total
       FROM ${DRE_FINAL_TABLE}
       WHERE ${baseWhere}
       GROUP BY 1, 2
       ORDER BY CASE WHEN value = '__EMPTY__' THEN 1 ELSE 0 END, ABS(SUM(valor)) DESC
       LIMIT 350`,
      params
    ),
    runBqQuery(
      bigquery,
      `SELECT COALESCE(NULLIF(TRIM(nome_fornecedor), ''), '__EMPTY__') AS value,
              COALESCE(NULLIF(TRIM(nome_fornecedor), ''), 'Sem Fornecedor') AS label,
              COUNT(*) AS rows_count,
              SUM(valor) AS net_total
       FROM ${DRE_FINAL_TABLE}
       WHERE ${baseWhere}
       GROUP BY 1, 2
       ORDER BY ABS(SUM(valor)) DESC
       LIMIT 300`,
      params
    ),
    runBqQuery(
      bigquery,
      `SELECT (${COUNTRY_NORM_EXPR}) AS value,
              COUNT(*) AS rows_count,
              SUM(valor) AS net_total
       FROM ${DRE_FINAL_TABLE}
       WHERE ${baseWhere}
       GROUP BY 1
       ORDER BY CASE WHEN value = 'Brasil' THEN 0 ELSE 1 END, ABS(SUM(valor)) DESC`,
      params
    ),
    runBqQuery(
      bigquery,
      `SELECT COALESCE(NULLIF(TRIM(ESTACAO_TIPO_OPERACAO), ''), '__EMPTY__') AS value,
              COALESCE(NULLIF(TRIM(ESTACAO_TIPO_OPERACAO), ''), 'Não Classificado') AS label,
              COUNT(*) AS rows_count
       FROM ${DRE_FINAL_TABLE}
       WHERE ${baseWhere}
       GROUP BY 1, 2
       ORDER BY rows_count DESC`,
      params
    ),
    runBqQuery(
      bigquery,
      `SELECT COALESCE(NULLIF(TRIM(TIPO_RE), ''), '__EMPTY__') AS value,
              COALESCE(NULLIF(TRIM(TIPO_RE), ''), 'Sem TIPO_RE') AS label,
              COUNT(*) AS rows_count
       FROM ${DRE_FINAL_TABLE}
       WHERE ${baseWhere}
       GROUP BY 1, 2
       ORDER BY rows_count DESC`,
      params
    ),
    runBqQuery(
      bigquery,
      `SELECT TRIM(CLASSIFICACAO_FPA) AS value,
              COUNT(*) AS rows_count,
              SUM(valor) AS net_total
       FROM ${DRE_FINAL_TABLE}
       WHERE UPPER(TRIM(TIPO)) = UPPER(@tipo)
         AND (
           UPPER(TRIM(AREA)) = 'REAL ESTATE'
           OR (
             TRIM(centro_custo) = 'BR01932625'
             AND UPPER(TRIM(CLASSIFICACAO_FPA)) IN (
               'FINANÇAS - CONSULTORIAS',
               'BPO',
               'FINANÇAS - VIAGENS',
               'FINANÇAS - SEGUROS',
               'FINANÇAS - OTHER',
               'TAX - OTHER TAX EXPENSES',
               'PDD V.TAL'
             )
           )
         )
         AND NULLIF(TRIM(CLASSIFICACAO_FPA), '') IS NOT NULL
       GROUP BY 1
       ORDER BY ABS(SUM(valor)) DESC`,
      params
    ),
  ]);

  const data = {
    tipos: tiposRows.map((r) => String(r.value)),
    months: monthsRows.map((r) => String(r.value)),
    contracts: contractsRows.map((r) => ({
      value: String(r.value),
      label: fixMojibake(r.label),
      rows: intVal(r.rows_count),
      netTotal: numVal(r.net_total),
    })),
    ufs: ufsRows.map((r) => ({
      value: String(r.value),
      rows: intVal(r.rows_count),
      netTotal: numVal(r.net_total),
    })),
    costCenters: ccRows.map((r) => {
      const code = fixMojibake(r.code);
      const desc = fixMojibake(r.desc_cc);
      return {
        value: String(r.value),
        label: desc && code !== 'Sem Centro de Custo' ? `${code} · ${desc}` : code,
        rows: intVal(r.rows_count),
        netTotal: numVal(r.net_total),
      };
    }),
    stations: stationsRows.map((r) => ({
      value: String(r.value),
      label: fixMojibake(r.label),
      uf: r.uf ? String(r.uf) : null,
      rows: intVal(r.rows_count),
      netTotal: numVal(r.net_total),
    })),
    suppliers: suppliersRows.map((r) => ({
      value: String(r.value),
      label: fixMojibake(r.label),
      rows: intVal(r.rows_count),
      netTotal: numVal(r.net_total),
    })),
    countries: countriesRows.map((r) => ({
      value: fixMojibake(r.value),
      rows: intVal(r.rows_count),
      netTotal: numVal(r.net_total),
    })),
    operationTypes: opTypesRows.map((r) => ({
      value: String(r.value),
      label: fixMojibake(r.label),
      rows: intVal(r.rows_count),
    })),
    tipoReOptions: tipoReRows.map((r) => ({
      value: String(r.value),
      label: fixMojibake(r.label),
      rows: intVal(r.rows_count),
    })),
    classifications: classifRows.map((r) => ({
      value: fixMojibake(r.value),
      label: fixMojibake(r.value),
      rows: intVal(r.rows_count),
      netTotal: numVal(r.net_total),
    })),
  };

  filtersCache.set(normalizedTipo, { expiresAt: now + 10 * 60 * 1000, data });
  return data;
}

export async function getRealEstateDashboardData(
  bigquery: BigQuery,
  filters: RealEstateFilterParams
) {
  const cacheKey = JSON.stringify(filters);
  const now = Date.now();
  const cached = dashboardCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.data;
  }

  const { whereSql, params, ufExpr } = buildRealEstateWhereClause(filters);
  const { whereSql: whereNoTipo, params: paramsNoTipo } = buildRealEstateWhereClause(filters, {
    skipTipo: true,
  });

  const plLeafExpr = PL_LEAF_DRE_FINAL_EXPR;

  const execFct102Filter = buildRealEstateExecWhereClause(filters);

  const [
    summaryRows,
    monthlyRows,
    plOpeningRows,
    plFct102Rows,
    buildingSaleRows,
    ufRows,
    countryRows,
    ccRows,
    classifRows,
    accountRows,
    supplierRows,
    contractRows,
    stationRows,
  ] = await Promise.all([
    runBqQuery(
      bigquery,
      `SELECT
         COUNT(*) AS total_rows,
         COALESCE(SUM(valor), 0) AS net_total,
         COALESCE(SUM(CASE WHEN valor < 0 THEN valor ELSE 0 END), 0) AS gross_cost,
         COALESCE(SUM(CASE WHEN valor > 0 THEN valor ELSE 0 END), 0) AS gross_credit,
         COUNT(DISTINCT NULLIF(TRIM(CONTRATO_RE), '')) AS distinct_contracts,
         COUNT(DISTINCT NULLIF(TRIM(SIGLA_ESTACAO), '')) AS distinct_stations,
         COUNT(DISTINCT CASE WHEN (${ufExpr}) != 'Sem UF' THEN (${ufExpr}) END) AS distinct_ufs,
         COUNT(DISTINCT (${COUNTRY_NORM_EXPR})) AS distinct_countries,
         COUNT(DISTINCT NULLIF(TRIM(centro_custo), '')) AS distinct_ccs,
         COUNT(DISTINCT NULLIF(TRIM(nome_fornecedor), '')) AS distinct_suppliers,
         COUNTIF(NULLIF(TRIM(CONTRATO_RE), '') IS NOT NULL) AS rows_with_contract,
         COUNTIF(NULLIF(TRIM(SIGLA_ESTACAO), '') IS NOT NULL) AS rows_with_station,
         COUNTIF(NULLIF(TRIM(ESTACAO_UF), '') IS NOT NULL) AS rows_with_registered_uf,
         COALESCE(SUM(CASE WHEN NULLIF(TRIM(CONTRATO_RE), '') IS NOT NULL THEN valor ELSE 0 END), 0) AS value_with_contract
       FROM ${DRE_FINAL_TABLE}
       WHERE ${whereSql}`,
      params
    ),
    runBqQuery(
      bigquery,
      `SELECT
         TRIM(anomes) AS anomes,
         COUNT(*) AS rows_count,
         COALESCE(SUM(valor), 0) AS net_total,
         COALESCE(SUM(CASE WHEN valor < 0 THEN valor ELSE 0 END), 0) AS gross_cost,
         COALESCE(SUM(CASE WHEN valor > 0 THEN valor ELSE 0 END), 0) AS gross_credit
       FROM ${DRE_FINAL_TABLE}
       WHERE ${whereSql} AND NULLIF(TRIM(anomes), '') IS NOT NULL
       GROUP BY 1
       ORDER BY CAST(SPLIT(anomes, '/')[OFFSET(0)] AS INT64), CAST(SPLIT(anomes, '/')[OFFSET(1)] AS INT64)`,
      params
    ),
    runBqQuery(
      bigquery,
      `SELECT
         (${plLeafExpr}) AS leaf_key,
         COUNT(*) AS rows_count,
         COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'BUDGET 2026' THEN valor ELSE 0 END), 0) AS bgt26,
         COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'ACTUAL 2026' THEN valor ELSE 0 END), 0) AS act26,
         COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'FCST 8+4' THEN valor ELSE 0 END), 0) AS fct84,
         COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'FCST 4+8' THEN valor ELSE 0 END), 0) AS fct48
       FROM ${DRE_FINAL_TABLE}
       WHERE ${whereNoTipo}
       GROUP BY 1`,
      paramsNoTipo
    ),
    execFct102Filter.canMatch
      ? runBqQuery(
          bigquery,
          `SELECT
             (${PL_LEAF_EXEC_EXPR}) AS leaf_key,
             COUNT(*) AS rows_count,
             COALESCE(SUM(valor), 0) AS fct102
           FROM ${DRE_EXEC_TABLE}
           WHERE ${execFct102Filter.whereSql}
           GROUP BY 1`,
          execFct102Filter.params
        )
      : Promise.resolve([]),
    runBqQuery(
      bigquery,
      `SELECT
         COALESCE(
           NULLIF(REGEXP_EXTRACT(UPPER(COALESCE(texto, '')), r'([A-Z]{2}-[A-Z0-9]{2,5}-[A-Z0-9]{2,5})'), ''),
           NULLIF(TRIM(SIGLA_ESTACAO), ''),
           CASE
             WHEN LOWER(COALESCE(texto, '')) LIKE '%ganhos imob%' THEN 'GANHOS IMOB. / AJUSTE'
             WHEN UPPER(TRIM(TIPO)) = 'FCST 8+4' THEN 'Projeção Venda (FCST 8+4)'
             WHEN UPPER(TRIM(TIPO)) = 'FCST 4+8' THEN 'Projeção Venda (FCST 4+8)'
             WHEN UPPER(TRIM(TIPO)) = 'BUDGET 2026' THEN 'Planejado Venda (BGT 26)'
             ELSE 'Outros Imóveis / Ajustes'
           END
         ) AS imovel,
         COALESCE(NULLIF(TRIM(CONTRATO_RE), ''), '—') AS contrato,
         COALESCE(NULLIF(TRIM(anomes), ''), '—') AS anomes,
         COALESCE(NULLIF(TRIM(texto), ''), NULLIF(TRIM(atribuicao), ''), 'Venda de Prédios V.tal') AS texto,
         COALESCE(NULLIF(TRIM(nome_fornecedor), ''), '—') AS fornecedor,
         COUNT(*) AS rows_count,
         COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'ACTUAL 2026' THEN valor ELSE 0 END), 0) AS act_total,
         COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'BUDGET 2026' THEN valor ELSE 0 END), 0) AS bgt_total,
         COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'FCST 8+4' THEN valor ELSE 0 END), 0) AS fct84_total,
         COALESCE(SUM(CASE WHEN UPPER(TRIM(TIPO)) = 'FCST 4+8' THEN valor ELSE 0 END), 0) AS fct48_total
       FROM ${DRE_FINAL_TABLE}
       WHERE ${whereNoTipo}
         AND (
           UPPER(TRIM(CLASSIFICACAO_FPA)) IN ('REAL ESTATE - VENDA DE PRÉDIOS', 'REAL ESTATE - VENDA DE PREDIOS')
           OR LOWER(COALESCE(texto, '')) LIKE '%venda imovel%'
           OR LOWER(COALESCE(texto, '')) LIKE '%venda de predio%'
           OR LOWER(COALESCE(texto, '')) LIKE '%venda de prédio%'
           OR LOWER(COALESCE(atribuicao, '')) LIKE '%venda de pr%'
         )
       GROUP BY 1, 2, 3, 4, 5
       HAVING ABS(act_total) + ABS(bgt_total) + ABS(fct84_total) + ABS(fct48_total) > 0.01
       ORDER BY ABS(act_total) DESC, ABS(fct84_total) DESC, anomes ASC
       LIMIT 60`,
      paramsNoTipo
    ),
    runBqQuery(
      bigquery,
      `SELECT
         (${ufExpr}) AS uf,
         COUNT(*) AS rows_count,
         COUNT(DISTINCT NULLIF(TRIM(SIGLA_ESTACAO), '')) AS stations,
         COUNT(DISTINCT NULLIF(TRIM(CONTRATO_RE), '')) AS contracts,
         COUNTIF(NULLIF(TRIM(ESTACAO_UF), '') IS NOT NULL) AS registered_rows,
         COALESCE(SUM(valor), 0) AS net_total,
         COALESCE(SUM(CASE WHEN valor < 0 THEN valor ELSE 0 END), 0) AS gross_cost,
         COALESCE(SUM(CASE WHEN valor > 0 THEN valor ELSE 0 END), 0) AS gross_credit
       FROM ${DRE_FINAL_TABLE}
       WHERE ${whereSql}
       GROUP BY 1
       ORDER BY CASE WHEN uf = 'Sem UF' THEN 1 ELSE 0 END, ABS(SUM(valor)) DESC`,
      params
    ),
    runBqQuery(
      bigquery,
      `SELECT
         (${COUNTRY_NORM_EXPR}) AS pais,
         COUNT(*) AS rows_count,
         COALESCE(SUM(valor), 0) AS net_total,
         COALESCE(SUM(CASE WHEN valor < 0 THEN valor ELSE 0 END), 0) AS gross_cost,
         COALESCE(SUM(CASE WHEN valor > 0 THEN valor ELSE 0 END), 0) AS gross_credit
       FROM ${DRE_FINAL_TABLE}
       WHERE ${whereSql}
       GROUP BY 1
       ORDER BY ABS(SUM(valor)) DESC`,
      params
    ),
    runBqQuery(
      bigquery,
      `SELECT
         COALESCE(NULLIF(TRIM(centro_custo), ''), 'Sem CC') AS cc,
         ANY_VALUE(NULLIF(TRIM(DENOMINACAO_CENTRO_DE_CUSTO), '')) AS cc_desc,
         COUNT(*) AS rows_count,
         COUNT(DISTINCT NULLIF(TRIM(SIGLA_ESTACAO), '')) AS stations,
         COUNT(DISTINCT NULLIF(TRIM(CONTRATO_RE), '')) AS contracts,
         COALESCE(SUM(valor), 0) AS net_total,
         COALESCE(SUM(CASE WHEN valor < 0 THEN valor ELSE 0 END), 0) AS gross_cost,
         COALESCE(SUM(CASE WHEN valor > 0 THEN valor ELSE 0 END), 0) AS gross_credit
       FROM ${DRE_FINAL_TABLE}
       WHERE ${whereSql}
       GROUP BY 1
       ORDER BY ABS(SUM(valor)) DESC`,
      params
    ),
    runBqQuery(
      bigquery,
      `SELECT
         COALESCE(NULLIF(TRIM(CLASSIFICACAO_FPA), ''), 'Sem Classificação') AS classificacao,
         COALESCE(NULLIF(TRIM(TIPO_RE), ''), 'Não Informado') AS tipo_re,
         COUNT(*) AS rows_count,
         COALESCE(SUM(valor), 0) AS net_total,
         COALESCE(SUM(CASE WHEN valor < 0 THEN valor ELSE 0 END), 0) AS gross_cost,
         COALESCE(SUM(CASE WHEN valor > 0 THEN valor ELSE 0 END), 0) AS gross_credit
       FROM ${DRE_FINAL_TABLE}
       WHERE ${whereSql}
       GROUP BY 1, 2
       ORDER BY ABS(SUM(valor)) DESC`,
      params
    ),
    runBqQuery(
      bigquery,
      `SELECT
         COALESCE(NULLIF(TRIM(conta_do_razao), ''), COALESCE(NULLIF(TRIM(CONTA), ''), 'Sem Conta')) AS conta,
         ANY_VALUE(COALESCE(NULLIF(TRIM(CONTA_CONTABIL_DESCRICAO), ''), NULLIF(TRIM(DESCRICAO_CONTA_CONTABIL), ''))) AS conta_desc,
         COUNT(*) AS rows_count,
         COALESCE(SUM(valor), 0) AS net_total,
         COALESCE(SUM(CASE WHEN valor < 0 THEN valor ELSE 0 END), 0) AS gross_cost,
         COALESCE(SUM(CASE WHEN valor > 0 THEN valor ELSE 0 END), 0) AS gross_credit
       FROM ${DRE_FINAL_TABLE}
       WHERE ${whereSql}
       GROUP BY 1
       ORDER BY ABS(SUM(valor)) DESC`,
      params
    ),
    runBqQuery(
      bigquery,
      `SELECT
         COALESCE(NULLIF(TRIM(nome_fornecedor), ''), 'Sem Fornecedor') AS fornecedor,
         COUNT(*) AS rows_count,
         COUNT(DISTINCT NULLIF(TRIM(CONTRATO_RE), '')) AS contracts,
         COUNT(DISTINCT NULLIF(TRIM(SIGLA_ESTACAO), '')) AS stations,
         COALESCE(SUM(valor), 0) AS net_total,
         COALESCE(SUM(CASE WHEN valor < 0 THEN valor ELSE 0 END), 0) AS gross_cost,
         COALESCE(SUM(CASE WHEN valor > 0 THEN valor ELSE 0 END), 0) AS gross_credit
       FROM ${DRE_FINAL_TABLE}
       WHERE ${whereSql}
       GROUP BY 1
       ORDER BY ABS(SUM(valor)) DESC
       LIMIT 35`,
      params
    ),
    runBqQuery(
      bigquery,
      `SELECT
         TRIM(CONTRATO_RE) AS contrato,
         ANY_VALUE(NULLIF(TRIM(ESTACAO_TIPO_CONTRATO), '')) AS tipo_contrato,
         ANY_VALUE(NULLIF(TRIM(ESTACAO_GESTOR_CTTO), '')) AS gestor,
         ANY_VALUE(NULLIF(TRIM(nome_fornecedor), '')) AS fornecedor_principal,
         ANY_VALUE(NULLIF(TRIM(TIPO_RE), '')) AS tipo_re,
         COUNT(DISTINCT NULLIF(TRIM(SIGLA_ESTACAO), '')) AS stations,
         COUNT(DISTINCT CASE WHEN (${ufExpr}) != 'Sem UF' THEN (${ufExpr}) END) AS ufs,
         COUNT(*) AS rows_count,
         COALESCE(SUM(valor), 0) AS net_total,
         COALESCE(SUM(CASE WHEN valor < 0 THEN valor ELSE 0 END), 0) AS gross_cost,
         COALESCE(SUM(CASE WHEN valor > 0 THEN valor ELSE 0 END), 0) AS gross_credit
       FROM ${DRE_FINAL_TABLE}
       WHERE ${whereSql} AND NULLIF(TRIM(CONTRATO_RE), '') IS NOT NULL
       GROUP BY 1
       ORDER BY ABS(SUM(valor)) DESC
       LIMIT 80`,
      params
    ),
    runBqQuery(
      bigquery,
      `SELECT
         UPPER(TRIM(SIGLA_ESTACAO)) AS estacao,
         ANY_VALUE((${ufExpr})) AS uf,
         ANY_VALUE(NULLIF(TRIM(ESTACAO_UF), '')) AS uf_cadastro,
         ANY_VALUE(NULLIF(TRIM(ESTACAO_CIDADE), '')) AS cidade,
         ANY_VALUE(NULLIF(TRIM(ESTACAO_TIPO_CONTRATO), '')) AS tipo_contrato,
         ANY_VALUE(NULLIF(TRIM(ESTACAO_TIPO_OPERACAO), '')) AS tipo_operacao,
         ANY_VALUE(NULLIF(TRIM(ESTACAO_STATUS_FINANC), '')) AS status_fin,
         ANY_VALUE(NULLIF(TRIM(ESTACAO_GESTOR_CTTO), '')) AS gestor,
         ANY_VALUE(NULLIF(TRIM(ESTACAO_LOCADOR_RESPONSAVEL), '')) AS locador,
         ANY_VALUE(NULLIF(TRIM(CONTRATO_RE), '')) AS contrato_principal,
         COUNT(*) AS rows_count,
         COALESCE(SUM(valor), 0) AS net_total,
         COALESCE(SUM(CASE WHEN valor < 0 THEN valor ELSE 0 END), 0) AS gross_cost,
         COALESCE(SUM(CASE WHEN valor > 0 THEN valor ELSE 0 END), 0) AS gross_credit
       FROM ${DRE_FINAL_TABLE}
       WHERE ${whereSql} AND NULLIF(TRIM(SIGLA_ESTACAO), '') IS NOT NULL
       GROUP BY 1
       ORDER BY ABS(SUM(valor)) DESC
       LIMIT 120`,
      params
    ),
  ]);

  const s = summaryRows[0] || {};
  const data = {
    summary: {
      totalRows: intVal(s.total_rows),
      netTotal: numVal(s.net_total),
      grossCost: numVal(s.gross_cost),
      grossCredit: numVal(s.gross_credit),
      distinctContracts: intVal(s.distinct_contracts),
      distinctStations: intVal(s.distinct_stations),
      distinctUfs: intVal(s.distinct_ufs),
      distinctCountries: intVal(s.distinct_countries),
      distinctCostCenters: intVal(s.distinct_ccs),
      distinctSuppliers: intVal(s.distinct_suppliers),
      rowsWithContract: intVal(s.rows_with_contract),
      rowsWithStation: intVal(s.rows_with_station),
      rowsWithRegisteredUf: intVal(s.rows_with_registered_uf),
      valueWithContract: numVal(s.value_with_contract),
    },
    monthly: monthlyRows.map((r) => ({
      anomes: String(r.anomes || ''),
      rows: intVal(r.rows_count),
      netTotal: numVal(r.net_total),
      grossCost: numVal(r.gross_cost),
      grossCredit: numVal(r.gross_credit),
    })),
    plOpenings: (() => {
      const meta: Record<string, { label: string; group: string; order: number }> = {
        rev_locacoes: { label: 'Receita c/ Locações', group: 'Net Revenue', order: 1 },
        rev_venda_predios: { label: 'Venda Prédios V.tal', group: 'Net Revenue', order: 2 },
        rev_outras: { label: 'Equity Oi / Outras Receitas', group: 'Net Revenue', order: 3 },
        rentals_adm: { label: 'Rentals — Prédios Administrativos', group: 'Rentals', order: 4 },
        rentals_tec: { label: 'Rentals — Prédios Técnicos', group: 'Rentals', order: 5 },
        rentals_ifrs16: { label: 'Rentals — IFRS16', group: 'Rentals', order: 6 },
        rentals_iptu: { label: 'Rentals — IPTU / Taxas', group: 'Rentals', order: 7 },
        rentals_comodato: { label: 'Rentals — Comodato', group: 'Rentals', order: 8 },
        rentals_demais: { label: 'Rentals — Demais', group: 'Rentals', order: 9 },
        fac_manutencao: { label: 'Facilities — Manutenção Predial', group: 'Facilities', order: 10 },
        fac_limpeza: { label: 'Facilities — Limpeza Predial', group: 'Facilities', order: 11 },
        fac_comodato: { label: 'Facilities — Comodato', group: 'Facilities', order: 12 },
        util_agua: { label: 'Água, Esgoto & Gás', group: 'Utilidades', order: 13 },
        util_comodato: { label: 'Água & Esgoto — Comodato', group: 'Utilidades', order: 14 },
        pdd_projetada: { label: 'PDD Projetada', group: 'Provisões', order: 15 },
        ex_brasil: { label: 'Ex-Brasil (Latam)', group: 'Internacional', order: 16 },
        ovh_consultoria: { label: 'Overhead — Consultoria', group: 'Overhead', order: 17 },
        ovh_bpo: { label: 'Overhead — BPO', group: 'Overhead', order: 18 },
        ovh_viagens: { label: 'Overhead — Viagens', group: 'Overhead', order: 19 },
        ovh_others: { label: 'Overhead — Demais', group: 'Overhead', order: 20 },
      };
      const fct102Map = new Map<string, { val: number; rows: number }>();
      for (const r of plFct102Rows) {
        const leafKey = String(r.leaf_key || 'rentals_tec');
        const prev = fct102Map.get(leafKey) || { val: 0, rows: 0 };
        prev.val += numVal(r.fct102);
        prev.rows += intVal(r.rows_count);
        fct102Map.set(leafKey, prev);
      }

      const mergedMap = new Map<
        string,
        {
          leafKey: string;
          label: string;
          group: string;
          order: number;
          bgt26: number;
          act26: number;
          fct84: number;
          fct48: number;
          fct102: number;
          rows: number;
        }
      >();

      for (const r of plOpeningRows) {
        const leafKey = String(r.leaf_key || 'rentals_tec');
        const m = meta[leafKey] || { label: leafKey, group: 'Real Estate', order: 99 };
        const f102 = fct102Map.get(leafKey);
        mergedMap.set(leafKey, {
          leafKey,
          label: m.label,
          group: m.group,
          order: m.order,
          bgt26: numVal(r.bgt26),
          act26: numVal(r.act26),
          fct84: numVal(r.fct84),
          fct48: numVal(r.fct48),
          fct102: f102 ? f102.val : 0,
          rows: intVal(r.rows_count),
        });
      }

      for (const [leafKey, f102] of fct102Map.entries()) {
        if (!mergedMap.has(leafKey)) {
          const m = meta[leafKey] || { label: leafKey, group: 'Real Estate', order: 99 };
          mergedMap.set(leafKey, {
            leafKey,
            label: m.label,
            group: m.group,
            order: m.order,
            bgt26: 0,
            act26: 0,
            fct84: 0,
            fct48: 0,
            fct102: f102.val,
            rows: f102.rows,
          });
        }
      }

      const sortedOpenings = Array.from(mergedMap.values())
        .sort((a, b) => a.order - b.order)
        .map(({ order: _order, ...rest }) => rest);
      return sortedOpenings;
    })(),
    scenarioSummary: (() => {
      let bgt26 = 0;
      let act26 = 0;
      let fct48 = 0;
      let fct84 = 0;
      let fct102 = 0;
      for (const r of plOpeningRows) {
        bgt26 += numVal(r.bgt26);
        act26 += numVal(r.act26);
        fct48 += numVal(r.fct48);
        fct84 += numVal(r.fct84);
      }
      for (const r of plFct102Rows) {
        fct102 += numVal(r.fct102);
      }
      return {
        bgt26,
        act26,
        fct48,
        fct84,
        fct102,
        hasFct102: execFct102Filter.canMatch,
      };
    })(),
    buildingSales: buildingSaleRows.map((r) => ({
      imovel: fixMojibake(r.imovel) || 'Imóvel V.tal',
      contrato: fixMojibake(r.contrato) || '—',
      anomes: String(r.anomes || '—'),
      texto: fixMojibake(r.texto) || 'Venda de Prédios V.tal',
      fornecedor: fixMojibake(r.fornecedor) || '—',
      actTotal: numVal(r.act_total),
      bgtTotal: numVal(r.bgt_total),
      fct84Total: numVal(r.fct84_total),
      fct48Total: numVal(r.fct48_total),
      rows: intVal(r.rows_count),
    })),
    byUf: ufRows.map((r) => ({
      uf: String(r.uf || 'Sem UF'),
      rows: intVal(r.rows_count),
      stations: intVal(r.stations),
      contracts: intVal(r.contracts),
      registeredRows: intVal(r.registered_rows),
      netTotal: numVal(r.net_total),
      grossCost: numVal(r.gross_cost),
      grossCredit: numVal(r.gross_credit),
    })),
    byCountry: countryRows.map((r) => ({
      pais: fixMojibake(r.pais) || 'Brasil',
      rows: intVal(r.rows_count),
      netTotal: numVal(r.net_total),
      grossCost: numVal(r.gross_cost),
      grossCredit: numVal(r.gross_credit),
    })),
    byCostCenter: ccRows.map((r) => ({
      cc: fixMojibake(r.cc) || 'Sem CC',
      ccDesc: fixMojibake(r.cc_desc),
      rows: intVal(r.rows_count),
      stations: intVal(r.stations),
      contracts: intVal(r.contracts),
      netTotal: numVal(r.net_total),
      grossCost: numVal(r.gross_cost),
      grossCredit: numVal(r.gross_credit),
    })),
    byClassification: classifRows.map((r) => ({
      classificacao: fixMojibake(r.classificacao),
      tipoRe: fixMojibake(r.tipo_re),
      rows: intVal(r.rows_count),
      netTotal: numVal(r.net_total),
      grossCost: numVal(r.gross_cost),
      grossCredit: numVal(r.gross_credit),
    })),
    byAccount: accountRows.map((r) => ({
      conta: fixMojibake(r.conta),
      contaDesc: fixMojibake(r.conta_desc),
      rows: intVal(r.rows_count),
      netTotal: numVal(r.net_total),
      grossCost: numVal(r.gross_cost),
      grossCredit: numVal(r.gross_credit),
    })),
    bySupplier: supplierRows.map((r) => ({
      fornecedor: fixMojibake(r.fornecedor) || 'Sem Fornecedor',
      rows: intVal(r.rows_count),
      contracts: intVal(r.contracts),
      stations: intVal(r.stations),
      netTotal: numVal(r.net_total),
      grossCost: numVal(r.gross_cost),
      grossCredit: numVal(r.gross_credit),
    })),
    byContract: contractRows.map((r) => ({
      contrato: fixMojibake(r.contrato),
      tipoContrato: fixMojibake(r.tipo_contrato),
      gestor: fixMojibake(r.gestor),
      fornecedorPrincipal: fixMojibake(r.fornecedor_principal) || '—',
      tipoRe: fixMojibake(r.tipo_re) || '—',
      stations: intVal(r.stations),
      ufs: intVal(r.ufs),
      rows: intVal(r.rows_count),
      netTotal: numVal(r.net_total),
      grossCost: numVal(r.gross_cost),
      grossCredit: numVal(r.gross_credit),
    })),
    byStation: stationRows.map((r) => ({
      estacao: fixMojibake(r.estacao),
      uf: String(r.uf || 'Sem UF'),
      ufCadastro: r.uf_cadastro ? String(r.uf_cadastro) : null,
      cidade: fixMojibake(r.cidade),
      tipoContrato: fixMojibake(r.tipo_contrato),
      tipoOperacao: fixMojibake(r.tipo_operacao),
      statusFin: fixMojibake(r.status_fin),
      gestor: fixMojibake(r.gestor),
      locador: fixMojibake(r.locador),
      contratoPrincipal: r.contrato_principal ? fixMojibake(r.contrato_principal) : null,
      rows: intVal(r.rows_count),
      netTotal: numVal(r.net_total),
      grossCost: numVal(r.gross_cost),
      grossCredit: numVal(r.gross_credit),
    })),
  };

  if (dashboardCache.size >= CACHE_MAX) {
    const firstKey = dashboardCache.keys().next().value;
    if (firstKey) dashboardCache.delete(firstKey);
  }
  dashboardCache.set(cacheKey, { expiresAt: now + 5 * 60 * 1000, data });
  return data;
}

export async function getRealEstateUfDrilldown(
  bigquery: BigQuery,
  ufTarget: string,
  filters: RealEstateFilterParams
) {
  const drillFilters: RealEstateFilterParams = {
    ...filters,
    uf: ufTarget,
  };
  const { whereSql, params, ufExpr } = buildRealEstateWhereClause(drillFilters);

  const [summaryRows, monthlyRows, stationsRows, contractsRows, ccRows] = await Promise.all([
    runBqQuery(
      bigquery,
      `SELECT
         COUNT(*) AS total_rows,
         COALESCE(SUM(valor), 0) AS net_total,
         COALESCE(SUM(CASE WHEN valor < 0 THEN valor ELSE 0 END), 0) AS gross_cost,
         COALESCE(SUM(CASE WHEN valor > 0 THEN valor ELSE 0 END), 0) AS gross_credit,
         COUNT(DISTINCT NULLIF(TRIM(SIGLA_ESTACAO), '')) AS distinct_stations,
         COUNT(DISTINCT NULLIF(TRIM(CONTRATO_RE), '')) AS distinct_contracts,
         COUNT(DISTINCT NULLIF(TRIM(centro_custo), '')) AS distinct_ccs,
         COUNTIF(NULLIF(TRIM(ESTACAO_UF), '') IS NOT NULL) AS registered_rows
       FROM ${DRE_FINAL_TABLE}
       WHERE ${whereSql}`,
      params
    ),
    runBqQuery(
      bigquery,
      `SELECT
         TRIM(anomes) AS anomes,
         COUNT(*) AS rows_count,
         COALESCE(SUM(valor), 0) AS net_total,
         COALESCE(SUM(CASE WHEN valor < 0 THEN valor ELSE 0 END), 0) AS gross_cost,
         COALESCE(SUM(CASE WHEN valor > 0 THEN valor ELSE 0 END), 0) AS gross_credit
       FROM ${DRE_FINAL_TABLE}
       WHERE ${whereSql} AND NULLIF(TRIM(anomes), '') IS NOT NULL
       GROUP BY 1
       ORDER BY CAST(SPLIT(anomes, '/')[OFFSET(0)] AS INT64), CAST(SPLIT(anomes, '/')[OFFSET(1)] AS INT64)`,
      params
    ),
    runBqQuery(
      bigquery,
      `SELECT
         UPPER(TRIM(SIGLA_ESTACAO)) AS estacao,
         ANY_VALUE((${ufExpr})) AS uf,
         ANY_VALUE(NULLIF(TRIM(ESTACAO_UF), '')) AS uf_cadastro,
         ANY_VALUE(NULLIF(TRIM(ESTACAO_CIDADE), '')) AS cidade,
         ANY_VALUE(NULLIF(TRIM(ESTACAO_TIPO_CONTRATO), '')) AS tipo_contrato,
         ANY_VALUE(NULLIF(TRIM(ESTACAO_TIPO_OPERACAO), '')) AS tipo_operacao,
         ANY_VALUE(NULLIF(TRIM(ESTACAO_STATUS_FINANC), '')) AS status_fin,
         ANY_VALUE(NULLIF(TRIM(CONTRATO_RE), '')) AS contrato_principal,
         COUNT(*) AS rows_count,
         COALESCE(SUM(valor), 0) AS net_total,
         COALESCE(SUM(CASE WHEN valor < 0 THEN valor ELSE 0 END), 0) AS gross_cost,
         COALESCE(SUM(CASE WHEN valor > 0 THEN valor ELSE 0 END), 0) AS gross_credit
       FROM ${DRE_FINAL_TABLE}
       WHERE ${whereSql} AND NULLIF(TRIM(SIGLA_ESTACAO), '') IS NOT NULL
       GROUP BY 1
       ORDER BY ABS(SUM(valor)) DESC
       LIMIT 150`,
      params
    ),
    runBqQuery(
      bigquery,
      `SELECT
         TRIM(CONTRATO_RE) AS contrato,
         ANY_VALUE(NULLIF(TRIM(ESTACAO_TIPO_CONTRATO), '')) AS tipo_contrato,
         ANY_VALUE(NULLIF(TRIM(nome_fornecedor), '')) AS fornecedor_principal,
         COUNT(DISTINCT NULLIF(TRIM(SIGLA_ESTACAO), '')) AS stations,
         COUNT(*) AS rows_count,
         COALESCE(SUM(valor), 0) AS net_total
       FROM ${DRE_FINAL_TABLE}
       WHERE ${whereSql} AND NULLIF(TRIM(CONTRATO_RE), '') IS NOT NULL
       GROUP BY 1
       ORDER BY ABS(SUM(valor)) DESC
       LIMIT 100`,
      params
    ),
    runBqQuery(
      bigquery,
      `SELECT
         COALESCE(NULLIF(TRIM(centro_custo), ''), 'Sem CC') AS cc,
         ANY_VALUE(NULLIF(TRIM(DENOMINACAO_CENTRO_DE_CUSTO), '')) AS cc_desc,
         COUNT(*) AS rows_count,
         COALESCE(SUM(valor), 0) AS net_total
       FROM ${DRE_FINAL_TABLE}
       WHERE ${whereSql}
       GROUP BY 1
       ORDER BY ABS(SUM(valor)) DESC`,
      params
    ),
  ]);

  const s = summaryRows[0] || {};
  return {
    uf: ufTarget,
    summary: {
      totalRows: intVal(s.total_rows),
      netTotal: numVal(s.net_total),
      grossCost: numVal(s.gross_cost),
      grossCredit: numVal(s.gross_credit),
      distinctStations: intVal(s.distinct_stations),
      distinctContracts: intVal(s.distinct_contracts),
      distinctCostCenters: intVal(s.distinct_ccs),
      registeredRows: intVal(s.registered_rows),
    },
    monthly: monthlyRows.map((r) => ({
      anomes: String(r.anomes || ''),
      rows: intVal(r.rows_count),
      netTotal: numVal(r.net_total),
      grossCost: numVal(r.gross_cost),
      grossCredit: numVal(r.gross_credit),
    })),
    stations: stationsRows.map((r) => ({
      estacao: fixMojibake(r.estacao),
      uf: String(r.uf || ufTarget),
      ufCadastro: r.uf_cadastro ? String(r.uf_cadastro) : null,
      cidade: fixMojibake(r.cidade),
      tipoContrato: fixMojibake(r.tipo_contrato),
      tipoOperacao: fixMojibake(r.tipo_operacao),
      statusFin: fixMojibake(r.status_fin),
      gestor: '',
      contratoPrincipal: r.contrato_principal ? fixMojibake(r.contrato_principal) : null,
      rows: intVal(r.rows_count),
      netTotal: numVal(r.net_total),
      grossCost: numVal(r.gross_cost),
      grossCredit: numVal(r.gross_credit),
    })),
    contracts: contractsRows.map((r) => ({
      contrato: fixMojibake(r.contrato),
      tipoContrato: fixMojibake(r.tipo_contrato),
      fornecedorPrincipal: fixMojibake(r.fornecedor_principal) || '—',
      stations: intVal(r.stations),
      rows: intVal(r.rows_count),
      netTotal: numVal(r.net_total),
    })),
    costCenters: ccRows.map((r) => ({
      cc: fixMojibake(r.cc),
      ccDesc: fixMojibake(r.cc_desc),
      rows: intVal(r.rows_count),
      netTotal: numVal(r.net_total),
    })),
  };
}

export async function getRealEstateLedgerPage(
  bigquery: BigQuery,
  filters: RealEstateFilterParams,
  options: { page?: number; pageSize?: number; sortBy?: string }
) {
  const page = Math.max(1, options.page || 1);
  const pageSize = Math.min(100, Math.max(10, options.pageSize || 50));
  const offset = (page - 1) * pageSize;

  let orderBySql = 'ABS(valor) DESC, anomes DESC';
  if (options.sortBy === 'valor_asc') orderBySql = 'valor ASC, anomes DESC';
  else if (options.sortBy === 'valor_desc') orderBySql = 'valor DESC, anomes DESC';
  else if (options.sortBy === 'recent') {
    orderBySql = "CAST(SPLIT(anomes, '/')[OFFSET(0)] AS INT64) DESC, CAST(SPLIT(anomes, '/')[OFFSET(1)] AS INT64) DESC, ABS(valor) DESC";
  }

  const { whereSql, params, ufExpr } = buildRealEstateWhereClause(filters);

  const [countRows, rows] = await Promise.all([
    runBqQuery(
      bigquery,
      `SELECT COUNT(*) AS total_count FROM ${DRE_FINAL_TABLE} WHERE ${whereSql}`,
      params
    ),
    runBqQuery(
      bigquery,
      `SELECT
         TRIM(anomes) AS anomes,
         data_de_lancamento,
         n_documento,
         NIVEL_2,
         (${COUNTRY_NORM_EXPR}) AS pais,
         centro_custo,
         DENOMINACAO_CENTRO_DE_CUSTO,
         COALESCE(NULLIF(TRIM(conta_do_razao), ''), NULLIF(TRIM(CONTA), '')) AS conta,
         COALESCE(NULLIF(TRIM(CONTA_CONTABIL_DESCRICAO), ''), NULLIF(TRIM(DESCRICAO_CONTA_CONTABIL), '')) AS conta_desc,
         CLASSIFICACAO_FPA,
         TIPO_RE,
         nome_fornecedor,
         CONTRATO_RE,
         SIGLA_ESTACAO,
         (${ufExpr}) AS uf_efetiva,
         ESTACAO_UF,
         ESTACAO_CIDADE,
         ESTACAO_TIPO_CONTRATO,
         ESTACAO_TIPO_OPERACAO,
         ESTACAO_GESTOR_CTTO,
         texto,
         valor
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
    rows: rows.map((r) => ({
      anomes: String(r.anomes || ''),
      dataLancamento: unwrapDate(r.data_de_lancamento),
      documento: fixMojibake(r.n_documento),
      empresa: fixMojibake(r.NIVEL_2),
      pais: fixMojibake(r.pais) || 'Brasil',
      cc: fixMojibake(r.centro_custo),
      ccDesc: fixMojibake(r.DENOMINACAO_CENTRO_DE_CUSTO),
      conta: fixMojibake(r.conta),
      contaDesc: fixMojibake(r.conta_desc),
      classificacao: fixMojibake(r.CLASSIFICACAO_FPA),
      tipoRe: fixMojibake(r.TIPO_RE),
      fornecedor: fixMojibake(r.nome_fornecedor),
      contrato: fixMojibake(r.CONTRATO_RE),
      estacao: fixMojibake(r.SIGLA_ESTACAO),
      uf: String(r.uf_efetiva || 'Sem UF'),
      ufCadastro: r.ESTACAO_UF ? String(r.ESTACAO_UF) : null,
      cidade: fixMojibake(r.ESTACAO_CIDADE),
      tipoContrato: fixMojibake(r.ESTACAO_TIPO_CONTRATO),
      tipoOperacao: fixMojibake(r.ESTACAO_TIPO_OPERACAO),
      gestor: fixMojibake(r.ESTACAO_GESTOR_CTTO),
      texto: fixMojibake(r.texto),
      valor: numVal(r.valor),
    })),
  };
}

export async function exportRealEstateExcelBuffer(
  bigquery: BigQuery,
  filters: RealEstateFilterParams
): Promise<{ buffer: Buffer; rowCount: number }> {
  const { whereSql, params, ufExpr } = buildRealEstateWhereClause(filters);

  const sql = `
    SELECT
      TRIM(anomes) AS ANOMES,
      TIPO,
      NIVEL_2 AS EMPRESA,
      (${COUNTRY_NORM_EXPR}) AS PAIS,
      AREA,
      CLASSIFICACAO_FPA,
      TIPO_RE,
      centro_custo AS CENTRO_CUSTO,
      DENOMINACAO_CENTRO_DE_CUSTO AS DESC_CENTRO_CUSTO,
      COALESCE(NULLIF(TRIM(conta_do_razao), ''), NULLIF(TRIM(CONTA), '')) AS CONTA_RAZAO,
      COALESCE(NULLIF(TRIM(CONTA_CONTABIL_DESCRICAO), ''), NULLIF(TRIM(DESCRICAO_CONTA_CONTABIL), '')) AS DESC_CONTA,
      CONTRATO_RE,
      SIGLA_ESTACAO,
      (${ufExpr}) AS UF_CONSOLIDADA,
      ESTACAO_UF AS UF_CADASTRO_RE,
      ESTACAO_CIDADE AS CIDADE,
      ESTACAO_TIPO_CONTRATO AS TIPO_CONTRATO,
      ESTACAO_TIPO_OPERACAO AS TIPO_OPERACAO,
      ESTACAO_STATUS_FINANC AS STATUS_FINANCEIRO,
      ESTACAO_GESTOR_CTTO AS GESTOR_CONTRATO,
      nome_fornecedor AS FORNECEDOR,
      n_documento AS N_DOCUMENTO,
      data_de_lancamento AS DATA_LANCAMENTO,
      texto AS TEXTO,
      valor AS VALOR
    FROM ${DRE_FINAL_TABLE}
    WHERE ${whereSql}
    ORDER BY ANOMES, ABS(VALOR) DESC
  `;

  const rawRows = await queryBigQueryFast(bigquery, sql, params);
  const cleanedRows = rawRows.map((row) => ({
    ...row,
    PAIS: fixMojibake(row.PAIS),
    CLASSIFICACAO_FPA: fixMojibake(row.CLASSIFICACAO_FPA),
    TIPO_RE: fixMojibake(row.TIPO_RE),
    DESC_CENTRO_CUSTO: fixMojibake(row.DESC_CENTRO_CUSTO),
    DESC_CONTA: fixMojibake(row.DESC_CONTA),
    CIDADE: fixMojibake(row.CIDADE),
    FORNECEDOR: fixMojibake(row.FORNECEDOR),
    TEXTO: fixMojibake(row.TEXTO),
  }));

  const rowsForSheet =
    cleanedRows.length > 0
      ? cleanedRows
      : [{ Mensagem: 'Nenhum lançamento encontrado para os filtros selecionados em Real Estate.' }];

  const buffer = await buildFastXlsxBuffer(rowsForSheet, 'Real_Estate_Detalhado');
  return { buffer, rowCount: cleanedRows.length };
}

// =========================================================================
// VISÃO EXCEL (MODELO ANÁLISE + BASE P&L) — DIRETAMENTE DO BIGQUERY DRE_FINAL
// =========================================================================

export type PlLeafKey =
  | 'rev_locacoes'
  | 'rev_venda_predios'
  | 'rev_outras'
  | 'rentals_adm'
  | 'rentals_tec'
  | 'rentals_ifrs16'
  | 'rentals_iptu'
  | 'rentals_comodato'
  | 'rentals_demais'
  | 'fac_manutencao'
  | 'fac_limpeza'
  | 'fac_comodato'
  | 'util_agua'
  | 'util_comodato'
  | 'pdd_projetada'
  | 'ex_brasil'
  | 'ovh_consultoria'
  | 'ovh_bpo'
  | 'ovh_viagens'
  | 'ovh_others';

export interface PlRowComputed {
  id: string;
  label: string;
  level: 0 | 1 | 2;
  isTotal?: boolean;
  isSectionHeader?: boolean;
  isComodato?: boolean;
  isVendaPredio?: boolean;
  isTechnicalStation?: boolean;
  bgt: number[]; // 12 months (index 0..11)
  bgtFy: number;
  fct: number[]; // 12 months (FCT 8+4)
  fctFy: number;
  fct102: number[]; // 12 months (FCST 10+2 BANCO)
  fct102Fy: number;
  actFct: number[]; // 1..cutoff from ACTUAL 2026, cutoff+1..12 from Fcst 8+4
  actFctFy: number;
  act25: number[]; // 12 months Actual 2025
  act25Fy: number;
  ytd: {
    act26VsAct25: number;
    act26VsBgt26: number;
    act26VsFct26: number;
  };
  fy: {
    act26VsAct25: number;
    act26VsBgt26: number;
    act26VsFct26: number;
  };
}

interface AnaliseSummaryRow {
  id: string;
  label: string;
  level: 0 | 1 | 2;
  bgt26: number;
  actFct26: number;
  delta: number;
}

export interface RealEstateExcelModelResponse {
  actCutoffMonth: number;
  includeOverheadCc: boolean;
  months: string[];
  analise: {
    visaoPl: AnaliseSummaryRow[];
    visaoGerencial: AnaliseSummaryRow[];
    chartSummaryPl: {
      bgtActPeriod: number;
      bgtFctPeriod: number;
      bgtTotal: number;
      realActPeriod: number;
      realFctPeriod: number;
      realTotal: number;
      pctVsBgt: number;
    };
    chartSummaryGerencial: {
      bgtActPeriod: number;
      bgtFctPeriod: number;
      bgtTotal: number;
      realActPeriod: number;
      realFctPeriod: number;
      realTotal: number;
      pctVsBgt: number;
    };
  };
  basePl: PlRowComputed[];
}

const PL_ROW_DEFS: Array<{
  id: string;
  label: string;
  level: 0 | 1 | 2;
  childrenIds?: string[];
  leafKey?: PlLeafKey;
  isTotal?: boolean;
  isSectionHeader?: boolean;
  isComodato?: boolean;
  isVendaPredio?: boolean;
  isTechnicalStation?: boolean;
}> = [
  {
    id: 'total_re',
    label: 'Resultado total Real Estate',
    level: 0,
    isTotal: true,
    childrenIds: ['net_revenue', 'opex_re'],
  },
  {
    id: 'net_revenue',
    label: 'Net Revenue',
    level: 1,
    isSectionHeader: true,
    childrenIds: ['rev_locacoes', 'rev_venda_predios', 'rev_outras'],
  },
  { id: 'rev_locacoes', label: 'Receita c/ Locações', level: 2, leafKey: 'rev_locacoes' },
  {
    id: 'rev_venda_predios',
    label: 'Venda Prédios V.tal',
    level: 2,
    leafKey: 'rev_venda_predios',
    isVendaPredio: true,
  },
  { id: 'rev_outras', label: 'Equity Oi / Outras Receitas', level: 2, leafKey: 'rev_outras' },
  {
    id: 'opex_re',
    label: 'Opex Real Estate',
    level: 1,
    isTotal: true,
    childrenIds: ['rentals', 'facilities', 'utilities', 'pdd_projetada', 'ex_brasil', 'overhead'],
  },
  {
    id: 'rentals',
    label: 'Rentals',
    level: 1,
    isSectionHeader: true,
    childrenIds: [
      'rentals_adm',
      'rentals_tec',
      'rentals_ifrs16',
      'rentals_iptu',
      'rentals_comodato',
      'rentals_demais',
    ],
  },
  { id: 'rentals_adm', label: 'Prédios Administrativos', level: 2, leafKey: 'rentals_adm' },
  {
    id: 'rentals_tec',
    label: 'Prédios Técnicos',
    level: 2,
    leafKey: 'rentals_tec',
    isTechnicalStation: true,
  },
  { id: 'rentals_ifrs16', label: 'IFRS16', level: 2, leafKey: 'rentals_ifrs16' },
  { id: 'rentals_iptu', label: 'IPTU / Taxas', level: 2, leafKey: 'rentals_iptu' },
  {
    id: 'rentals_comodato',
    label: 'Comodato (Rentals)',
    level: 2,
    leafKey: 'rentals_comodato',
    isComodato: true,
  },
  { id: 'rentals_demais', label: 'Demais Locações / Mobile', level: 2, leafKey: 'rentals_demais' },
  {
    id: 'facilities',
    label: 'Facilities',
    level: 1,
    isSectionHeader: true,
    childrenIds: ['fac_manutencao', 'fac_limpeza', 'fac_comodato'],
  },
  { id: 'fac_manutencao', label: 'Manutenção Predial', level: 2, leafKey: 'fac_manutencao' },
  { id: 'fac_limpeza', label: 'Limpeza Predial', level: 2, leafKey: 'fac_limpeza' },
  {
    id: 'fac_comodato',
    label: 'Comodato (Facilities)',
    level: 2,
    leafKey: 'fac_comodato',
    isComodato: true,
  },
  {
    id: 'utilities',
    label: 'Água, Esgoto e Gás',
    level: 1,
    isSectionHeader: true,
    childrenIds: ['util_agua', 'util_comodato'],
  },
  { id: 'util_agua', label: 'Custo mensal', level: 2, leafKey: 'util_agua' },
  {
    id: 'util_comodato',
    label: 'Comodato (Água/Util.)',
    level: 2,
    leafKey: 'util_comodato',
    isComodato: true,
  },
  {
    id: 'pdd_projetada',
    label: 'PDD projetada',
    level: 1,
    isSectionHeader: true,
    leafKey: 'pdd_projetada',
  },
  {
    id: 'ex_brasil',
    label: 'Ex Brasil (Latam)',
    level: 1,
    isSectionHeader: true,
    leafKey: 'ex_brasil',
  },
  {
    id: 'overhead',
    label: 'Overhead',
    level: 1,
    isSectionHeader: true,
    childrenIds: ['ovh_consultoria', 'ovh_bpo', 'ovh_viagens', 'ovh_others'],
  },
  { id: 'ovh_consultoria', label: 'Consultoria', level: 2, leafKey: 'ovh_consultoria' },
  { id: 'ovh_bpo', label: 'BPO', level: 2, leafKey: 'ovh_bpo' },
  { id: 'ovh_viagens', label: 'Viagens', level: 2, leafKey: 'ovh_viagens' },
  { id: 'ovh_others', label: 'Others (Seguros e Outros)', level: 2, leafKey: 'ovh_others' },
];

export async function getRealEstateExcelModelData(
  bigquery: BigQuery,
  options: {
    actCutoffMonth?: number;
    includeOverheadCc?: boolean;
    filters?: RealEstateFilterParams;
  } = {}
): Promise<RealEstateExcelModelResponse> {
  const cutoff = Math.min(11, Math.max(1, Math.trunc(options.actCutoffMonth || 10)));
  const includeOverheadCc = options.includeOverheadCc !== false;
  const activeFilters = options.filters || {};
  const ufExpr = activeFilters.ufMode === 'registered' ? UF_REGISTERED_EXPR : UF_CONSOLIDATED_EXPR;
  const dim = buildRealEstateDimensionConditions(activeFilters, ufExpr);
  const execDim = buildRealEstateExecDimensionConditions(activeFilters);
  const selectedMonths = parseMonthNums(activeFilters.anomes);

  const cacheKey = JSON.stringify({
    cutoff,
    includeOverheadCc,
    selectedMonths,
    filters: {
      anomes: activeFilters.anomes || 'ALL',
      contrato: activeFilters.contrato || 'ALL',
      uf: activeFilters.uf || 'ALL',
      ufMode: activeFilters.ufMode || 'consolidated',
      centroCusto: activeFilters.centroCusto || 'ALL',
      estacao: activeFilters.estacao || 'ALL',
      fornecedor: activeFilters.fornecedor || 'ALL',
      pais: activeFilters.pais || 'ALL',
      tipoOperacao: activeFilters.tipoOperacao || 'ALL',
      tipoRe: activeFilters.tipoRe || 'ALL',
      classificacao: activeFilters.classificacao || 'ALL',
      search: activeFilters.search?.trim() || '',
    },
  });
  const now = Date.now();
  const cached = excelModelCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.data;
  }

  const scopeWhere = includeOverheadCc
    ? `(
         UPPER(TRIM(AREA)) = 'REAL ESTATE'
         OR (
           TRIM(centro_custo) = 'BR01932625'
           AND UPPER(TRIM(CLASSIFICACAO_FPA)) IN (
             'FINANÇAS - CONSULTORIAS',
             'BPO',
             'FINANÇAS - VIAGENS',
             'FINANÇAS - SEGUROS',
             'FINANÇAS - OTHER',
             'TAX - OTHER TAX EXPENSES',
             'PDD V.TAL'
           )
         )
       )`
    : `UPPER(TRIM(AREA)) = 'REAL ESTATE'`;

  const leafSqlExpr = PL_LEAF_DRE_FINAL_EXPR;

  const dreParams: Record<string, unknown> = { ...dim.params };
  const dreWhereConditions = [
    scopeWhere,
    "UPPER(TRIM(TIPO)) IN ('BUDGET 2026', 'FCST 8+4', 'ACTUAL 2026', 'ACTUAL 2025')",
    "NULLIF(TRIM(anomes), '') IS NOT NULL",
    ...dim.conditions,
  ];
  if (selectedMonths.length > 0 && selectedMonths.length < 12) {
    dreWhereConditions.push(
      "SAFE_CAST(SPLIT(TRIM(anomes), '/')[SAFE_OFFSET(1)] AS INT64) IN UNNEST(@selectedMonths)"
    );
    dreParams.selectedMonths = selectedMonths;
  }

  const sql = `
    SELECT
      CASE
        WHEN UPPER(TRIM(TIPO)) = 'BUDGET 2026' THEN 'BGT26'
        WHEN UPPER(TRIM(TIPO)) = 'FCST 8+4' THEN 'FCT84'
        WHEN UPPER(TRIM(TIPO)) = 'ACTUAL 2026' THEN 'ACT26'
        WHEN UPPER(TRIM(TIPO)) = 'ACTUAL 2025' THEN 'ACT25'
      END AS tipo_grupo,
      SAFE_CAST(SPLIT(TRIM(anomes), '/')[SAFE_OFFSET(1)] AS INT64) AS month_num,
      (${leafSqlExpr}) AS leaf_key,
      COALESCE(SUM(valor), 0) AS total_valor
    FROM ${DRE_FINAL_TABLE}
    WHERE ${dreWhereConditions.join(' AND ')}
    GROUP BY 1, 2, 3
  `;

  const execParams: Record<string, unknown> = { ...execDim.params };
  const execWhereConditions = [
    scopeWhere,
    "UPPER(TRIM(TIPO)) = 'FCST 10+2 BANCO'",
    "NULLIF(TRIM(anomes), '') IS NOT NULL",
    ...execDim.conditions,
  ];
  if (selectedMonths.length > 0 && selectedMonths.length < 12) {
    execWhereConditions.push(
      "SAFE_CAST(SPLIT(TRIM(anomes), '/')[SAFE_OFFSET(1)] AS INT64) IN UNNEST(@selectedMonths)"
    );
    execParams.selectedMonths = selectedMonths;
  }

  const execFct102Sql = `
    SELECT
      SAFE_CAST(SPLIT(TRIM(anomes), '/')[SAFE_OFFSET(1)] AS INT64) AS month_num,
      (${PL_LEAF_EXEC_EXPR}) AS leaf_key,
      COALESCE(SUM(valor), 0) AS total_valor
    FROM ${DRE_EXEC_TABLE}
    WHERE ${execWhereConditions.join(' AND ')}
    GROUP BY 1, 2
  `;

  const [rawRows, execFct102Rows] = await Promise.all([
    runBqQuery(bigquery, sql, dreParams),
    execDim.canMatch ? runBqQuery(bigquery, execFct102Sql, execParams) : Promise.resolve([]),
  ]);

  // Acumuladores por leaf_key -> [12 meses]
  const empty12 = () => new Array<number>(12).fill(0);
  const buckets: Record<
    string,
    { bgt: number[]; fct: number[]; fct102: number[]; act26: number[]; act25: number[] }
  > = {};

  for (const def of PL_ROW_DEFS) {
    if (def.leafKey) {
      buckets[def.leafKey] = {
        bgt: empty12(),
        fct: empty12(),
        fct102: empty12(),
        act26: empty12(),
        act25: empty12(),
      };
    }
  }

  for (const r of rawRows) {
    const tipoGrupo = String(r.tipo_grupo || '');
    const m = intVal(r.month_num);
    const leaf = String(r.leaf_key || '') as PlLeafKey;
    const val = numVal(r.total_valor);
    if (m < 1 || m > 12 || !buckets[leaf]) continue;
    const idx = m - 1;
    if (tipoGrupo === 'BGT26') buckets[leaf].bgt[idx] += val;
    else if (tipoGrupo === 'FCT84') buckets[leaf].fct[idx] += val;
    else if (tipoGrupo === 'ACT26') buckets[leaf].act26[idx] += val;
    else if (tipoGrupo === 'ACT25') buckets[leaf].act25[idx] += val;
  }

  for (const r of execFct102Rows) {
    const m = intVal(r.month_num);
    const leaf = String(r.leaf_key || '') as PlLeafKey;
    const val = numVal(r.total_valor);
    if (m < 1 || m > 12 || !buckets[leaf]) continue;
    buckets[leaf].fct102[m - 1] += val;
  }

  const rowMap = new Map<string, PlRowComputed>();
  const sumArr = (arr: number[], start = 0, end = 12) => {
    let s = 0;
    for (let i = start; i < end; i++) s += arr[i] || 0;
    return s;
  };

  // Passo 1: Folhas
  for (const def of PL_ROW_DEFS) {
    if (!def.leafKey) continue;
    const b = buckets[def.leafKey];
    const actFct = empty12();
    for (let i = 0; i < 12; i++) {
      // M+2: até o mês de corte (cutoff) usa ACTUAL 2026; após cutoff usa Fcst 8+4
      actFct[i] = i < cutoff ? b.act26[i] : b.fct[i];
    }

    const bgtFy = sumArr(b.bgt);
    const fctFy = sumArr(b.fct);
    const fct102Fy = sumArr(b.fct102);
    const actFctFy = sumArr(actFct);
    const act25Fy = sumArr(b.act25);

    const act26Ytd = sumArr(actFct, 0, cutoff);
    const act25Ytd = sumArr(b.act25, 0, cutoff);
    const bgtYtd = sumArr(b.bgt, 0, cutoff);
    const fctYtd = sumArr(b.fct, 0, cutoff);

    rowMap.set(def.id, {
      id: def.id,
      label: def.label,
      level: def.level,
      isTotal: def.isTotal,
      isSectionHeader: def.isSectionHeader,
      isComodato: def.isComodato,
      isVendaPredio: def.isVendaPredio,
      isTechnicalStation: def.isTechnicalStation,
      bgt: b.bgt,
      bgtFy,
      fct: b.fct,
      fctFy,
      fct102: b.fct102,
      fct102Fy,
      actFct,
      actFctFy,
      act25: b.act25,
      act25Fy,
      ytd: {
        act26VsAct25: act26Ytd - act25Ytd,
        act26VsBgt26: act26Ytd - bgtYtd,
        act26VsFct26: act26Ytd - fctYtd,
      },
      fy: {
        act26VsAct25: actFctFy - act25Fy,
        act26VsBgt26: actFctFy - bgtFy,
        act26VsFct26: actFctFy - fctFy,
      },
    });
  }

  // Passo 2: Pais (Bottom-up na ordem reversa para garantir totalizações aninhadas)
  for (let idx = PL_ROW_DEFS.length - 1; idx >= 0; idx--) {
    const def = PL_ROW_DEFS[idx];
    if (!def.childrenIds || def.childrenIds.length === 0) continue;

    const bgt = empty12();
    const fct = empty12();
    const fct102 = empty12();
    const actFct = empty12();
    const act25 = empty12();

    for (const childId of def.childrenIds) {
      const child = rowMap.get(childId);
      if (!child) continue;
      for (let i = 0; i < 12; i++) {
        bgt[i] += child.bgt[i];
        fct[i] += child.fct[i];
        fct102[i] += child.fct102[i];
        actFct[i] += child.actFct[i];
        act25[i] += child.act25[i];
      }
    }

    const bgtFy = sumArr(bgt);
    const fctFy = sumArr(fct);
    const fct102Fy = sumArr(fct102);
    const actFctFy = sumArr(actFct);
    const act25Fy = sumArr(act25);

    const act26Ytd = sumArr(actFct, 0, cutoff);
    const act25Ytd = sumArr(act25, 0, cutoff);
    const bgtYtd = sumArr(bgt, 0, cutoff);
    const fctYtd = sumArr(fct, 0, cutoff);

    rowMap.set(def.id, {
      id: def.id,
      label: def.label,
      level: def.level,
      isTotal: def.isTotal,
      isSectionHeader: def.isSectionHeader,
      bgt,
      bgtFy,
      fct,
      fctFy,
      fct102,
      fct102Fy,
      actFct,
      actFctFy,
      act25,
      act25Fy,
      ytd: {
        act26VsAct25: act26Ytd - act25Ytd,
        act26VsBgt26: act26Ytd - bgtYtd,
        act26VsFct26: act26Ytd - fctYtd,
      },
      fy: {
        act26VsAct25: actFctFy - act25Fy,
        act26VsBgt26: actFctFy - bgtFy,
        act26VsFct26: actFctFy - fctFy,
      },
    });
  }

  const basePlRows: PlRowComputed[] = PL_ROW_DEFS.map((d) => rowMap.get(d.id)!);

  // Passo 3: Monta as duas tabelas da aba "Análise"
  const getVal = (id: string, col: 'bgtFy' | 'actFctFy') => rowMap.get(id)?.[col] ?? 0;

  const buildAnaliseTable = (excludeTechnicalStations: boolean): AnaliseSummaryRow[] => {
    const revLocBgt = getVal('rev_locacoes', 'bgtFy') + getVal('rev_outras', 'bgtFy');
    const revLocAct = getVal('rev_locacoes', 'actFctFy') + getVal('rev_outras', 'actFctFy');

    const aluguelBgt =
      getVal('rentals_adm', 'bgtFy') +
      getVal('rentals_demais', 'bgtFy') +
      (excludeTechnicalStations ? 0 : getVal('rentals_tec', 'bgtFy'));
    const aluguelAct =
      getVal('rentals_adm', 'actFctFy') +
      getVal('rentals_demais', 'actFctFy') +
      (excludeTechnicalStations ? 0 : getVal('rentals_tec', 'actFctFy'));

    const ifrsBgt = getVal('rentals_ifrs16', 'bgtFy');
    const ifrsAct = getVal('rentals_ifrs16', 'actFctFy');
    const iptuBgt = getVal('rentals_iptu', 'bgtFy');
    const iptuAct = getVal('rentals_iptu', 'actFctFy');
    const rentalsBgt = aluguelBgt + ifrsBgt + iptuBgt;
    const rentalsAct = aluguelAct + ifrsAct + iptuAct;

    const facBgt = getVal('fac_manutencao', 'bgtFy') + getVal('fac_limpeza', 'bgtFy');
    const facAct = getVal('fac_manutencao', 'actFctFy') + getVal('fac_limpeza', 'actFctFy');

    const utilBgt = getVal('util_agua', 'bgtFy');
    const utilAct = getVal('util_agua', 'actFctFy');

    const pddBgt = excludeTechnicalStations ? 0 : getVal('pdd_projetada', 'bgtFy');
    const pddAct = excludeTechnicalStations ? 0 : getVal('pdd_projetada', 'actFctFy');

    const exBrBgt = getVal('ex_brasil', 'bgtFy');
    const exBrAct = getVal('ex_brasil', 'actFctFy');

    const ovhBgt = getVal('overhead', 'bgtFy');
    const ovhAct = getVal('overhead', 'actFctFy');

    const totalBgt = revLocBgt + rentalsBgt + facBgt + utilBgt + pddBgt + exBrBgt + ovhBgt;
    const totalAct = revLocAct + rentalsAct + facAct + utilAct + pddAct + exBrAct + ovhAct;

    const mk = (id: string, label: string, level: 0 | 1 | 2, bgt26: number, actFct26: number): AnaliseSummaryRow => ({
      id,
      label,
      level,
      bgt26,
      actFct26,
      delta: actFct26 - bgt26,
    });

    return [
      mk('total', 'Total', 0, totalBgt, totalAct),
      mk('net_rev', 'Net Revenue (sem Venda Prédio)', 1, revLocBgt, revLocAct),
      mk('rev_loc', 'Receita c/ Locações', 2, revLocBgt, revLocAct),
      mk('rentals', 'Rentals (sem Comodato)', 1, rentalsBgt, rentalsAct),
      mk('aluguel', excludeTechnicalStations ? 'Aluguel (Sem Est. Técnica)' : 'Aluguel (Adm + Téc + Demais)', 2, aluguelBgt, aluguelAct),
      mk('ifrs16', 'IFRS16', 2, ifrsBgt, ifrsAct),
      mk('iptu', 'IPTU / Taxas', 2, iptuBgt, iptuAct),
      mk('facilities', 'Facilities (sem Comodato)', 1, facBgt, facAct),
      mk('fac_opex', 'Manutenção & Limpeza Opex', 2, facBgt, facAct),
      mk('utilities', 'Água, Esgoto e Gás (sem Comodato)', 1, utilBgt, utilAct),
      mk('util_opex', 'Custo Mensal Opex', 2, utilBgt, utilAct),
      mk('pdd', 'PDD projetada', 1, pddBgt, pddAct),
      mk('ex_br', 'Ex Brasil (Latam)', 1, exBrBgt, exBrAct),
      mk('overhead', 'Overhead (Consultoria + BPO + Viagens + Outros)', 1, ovhBgt, ovhAct),
    ];
  };

  const plAnaliseTable = buildAnaliseTable(false);
  const gerencialAnaliseTable = buildAnaliseTable(true);

  // Passo 4: Quadro comparativo RE Bgt vs RE Act + Fct (igual canto direito da aba Analise)
  const calcPeriodSplit = (excludeTech: boolean) => {
    const ids = [
      'rev_locacoes',
      'rev_outras',
      'rentals_adm',
      'rentals_demais',
      ...(excludeTech ? [] : ['rentals_tec', 'pdd_projetada']),
      'rentals_ifrs16',
      'rentals_iptu',
      'fac_manutencao',
      'fac_limpeza',
      'util_agua',
      'ex_brasil',
      'ovh_consultoria',
      'ovh_bpo',
      'ovh_viagens',
      'ovh_others',
    ];

    let bgtActPeriod = 0;
    let bgtFctPeriod = 0;
    let realActPeriod = 0;
    let realFctPeriod = 0;

    for (const id of ids) {
      const r = rowMap.get(id);
      if (!r) continue;
      for (let i = 0; i < 12; i++) {
        if (i < cutoff) {
          bgtActPeriod += r.bgt[i];
          realActPeriod += r.actFct[i];
        } else {
          bgtFctPeriod += r.bgt[i];
          realFctPeriod += r.actFct[i];
        }
      }
    }

    const bgtTotal = bgtActPeriod + bgtFctPeriod;
    const realTotal = realActPeriod + realFctPeriod;
    const pctVsBgt = bgtTotal !== 0 ? ((realTotal - bgtTotal) / Math.abs(bgtTotal)) * 100 : 0;

    return {
      bgtActPeriod,
      bgtFctPeriod,
      bgtTotal,
      realActPeriod,
      realFctPeriod,
      realTotal,
      pctVsBgt,
    };
  };

  const data = {
    actCutoffMonth: cutoff,
    includeOverheadCc,
    months: Array.from({ length: 12 }, (_, idx) => `2026/${String(idx + 1).padStart(2, '0')}`),
    analise: {
      visaoPl: plAnaliseTable,
      visaoGerencial: gerencialAnaliseTable,
      chartSummaryPl: calcPeriodSplit(false),
      chartSummaryGerencial: calcPeriodSplit(true),
    },
    basePl: basePlRows,
  };

  if (excelModelCache.size >= CACHE_MAX) {
    const firstKey = excelModelCache.keys().next().value;
    if (firstKey) excelModelCache.delete(firstKey);
  }
  excelModelCache.set(cacheKey, { expiresAt: now + 5 * 60 * 1000, data });
  return data;
}

export async function exportRealEstateExcelModelBuffer(
  bigquery: BigQuery,
  options: {
    actCutoffMonth?: number;
    includeOverheadCc?: boolean;
    excelSign?: boolean;
    filters?: RealEstateFilterParams;
  } = {}
): Promise<{ buffer: Buffer }> {
  const model = await getRealEstateExcelModelData(bigquery, options);
  const signMult = options.excelSign === false ? 1 : -1;

  const round2 = (v: number) => Math.round((v * signMult) * 100) / 100;

  const selectedMonths = parseMonthNums(options.filters?.anomes);
  const monthIndices =
    selectedMonths.length > 0 && selectedMonths.length < 12
      ? selectedMonths.map((m) => m - 1)
      : model.months.map((_, i) => i);

  const flatRows = model.basePl.map((row) => {
    const obj: Record<string, unknown> = {
      LINHA_PL: `${'  '.repeat(row.level)}${row.label}`,
      NIVEL: row.level,
    };
    monthIndices.forEach((i) => {
      const m = model.months[i];
      obj[`BGT_${m}`] = round2(row.bgt[i]);
    });
    obj.BGT_FY2026 = round2(row.bgtFy);
    monthIndices.forEach((i) => {
      const m = model.months[i];
      obj[`FCT84_${m}`] = round2(row.fct[i]);
    });
    obj.FCT84_FY2026 = round2(row.fctFy);
    monthIndices.forEach((i) => {
      const m = model.months[i];
      obj[`FCT102_${m}`] = round2(row.fct102[i]);
    });
    obj.FCT102_FY2026 = round2(row.fct102Fy);
    monthIndices.forEach((i) => {
      const m = model.months[i];
      const prefix = i < model.actCutoffMonth ? 'ACT' : 'FCT';
      obj[`${prefix}_${m}`] = round2(row.actFct[i]);
    });
    obj.ACT_FCT_FY2026 = round2(row.actFctFy);
    obj.YTD_ACT26_vs_ACT25 = round2(row.ytd.act26VsAct25);
    obj.YTD_ACT26_vs_BGT26 = round2(row.ytd.act26VsBgt26);
    obj.YTD_ACT26_vs_FCT26 = round2(row.ytd.act26VsFct26);
    obj.FY_ACT26_vs_ACT25 = round2(row.fy.act26VsAct25);
    obj.FY_ACT26_vs_BGT26 = round2(row.fy.act26VsBgt26);
    obj.FY_ACT26_vs_FCT26 = round2(row.fy.act26VsFct26);
    return obj;
  });

  const buffer = await buildFastXlsxBuffer(flatRows, 'Real_Estate_Base_PL');
  return { buffer };
}

export function exportRealEstateDeparaRulesBuffer(): Buffer {
  const rulesRows = [
    {
      Ordem_Prioridade: 1,
      Grupo_PL: 'Net Revenue',
      Linha_Visao_Executiva: 'Venda Prédios V.tal',
      Linha_Visao_Excel_PL: 'Venda Prédios V.tal',
      Chave_Tecnica: 'rev_venda_predios',
      Colunas_Avaliadas: 'CLASSIFICACAO_FPA (e texto/atribuicao no quadro de vendas)',
      Regra_DRE_FINAL:
        "CLASSIFICACAO_FPA IN ('REAL ESTATE - VENDA DE PRÉDIOS', 'REAL ESTATE - VENDA DE PREDIOS')",
      Regra_DRE_FINAL_EXECUTIVA:
        "CLASSIFICACAO_FPA IN ('REAL ESTATE - VENDA DE PRÉDIOS', 'REAL ESTATE - VENDA DE PREDIOS')",
      Observacoes:
        'Excluída da tabela gerencial "Net Revenue (sem Venda Prédio)". No card detalhado de vendas também busca texto/atribuicao com "venda imovel" ou "venda de predio".',
    },
    {
      Ordem_Prioridade: 2,
      Grupo_PL: 'Net Revenue',
      Linha_Visao_Executiva: 'Equity Oi / Outras Receitas',
      Linha_Visao_Excel_PL: 'Equity Oi / Outras Receitas',
      Chave_Tecnica: 'rev_outras',
      Colunas_Avaliadas: 'CLASSIFICACAO_FPA, NIVEL_1, AREA, TIPO, anomes, centro_custo, texto, valor, DESCRICAO_CONTA_CONTABIL',
      Regra_DRE_FINAL:
        "(CLASSIFICACAO_FPA = 'REAL ESTATE REVENUE' OU (NIVEL_1 LIKE '%NET REVENUE%' AND AREA = 'REAL ESTATE')) E (texto/DESCRICAO_CONTA_CONTABIL LIKE '%equity%' OU lançamento BGT 2026 2026/12 CC BR01932625 R$ 33,475Mn texto '%stefan%')",
      Regra_DRE_FINAL_EXECUTIVA:
        "(CLASSIFICACAO_FPA = 'REAL ESTATE REVENUE' OU (NIVEL_1 LIKE '%NET REVENUE%' AND AREA = 'REAL ESTATE')) E DESCRICAO_CONTA_CONTABIL LIKE '%equity%'",
      Observacoes:
        'Não possui realização; o BGT 2026 de R$ 33,475Mn foi segregado de Receita c/ Locações para esta linha de Equity Oi / Outras Receitas.',
    },
    {
      Ordem_Prioridade: 3,
      Grupo_PL: 'Net Revenue',
      Linha_Visao_Executiva: 'Receita c/ Locações',
      Linha_Visao_Excel_PL: 'Receita c/ Locações',
      Chave_Tecnica: 'rev_locacoes',
      Colunas_Avaliadas: 'CLASSIFICACAO_FPA, NIVEL_1, AREA',
      Regra_DRE_FINAL:
        "Demais linhas com CLASSIFICACAO_FPA = 'REAL ESTATE REVENUE' OU (NIVEL_1 LIKE '%NET REVENUE%' AND AREA = 'REAL ESTATE')",
      Regra_DRE_FINAL_EXECUTIVA:
        "Demais linhas com CLASSIFICACAO_FPA = 'REAL ESTATE REVENUE' OU (NIVEL_1 LIKE '%NET REVENUE%' AND AREA = 'REAL ESTATE')",
      Observacoes: 'Receita líquida operacional de Real Estate (exceto Equity, BGT 33,475Mn Equity Oi e Venda de Prédios).',
    },
    {
      Ordem_Prioridade: 4,
      Grupo_PL: 'Provisões',
      Linha_Visao_Executiva: 'PDD Projetada',
      Linha_Visao_Excel_PL: 'PDD projetada',
      Chave_Tecnica: 'pdd_projetada',
      Colunas_Avaliadas: 'CLASSIFICACAO_FPA',
      Regra_DRE_FINAL: "CLASSIFICACAO_FPA = 'PDD V.TAL' OU CLASSIFICACAO_FPA LIKE '%PDD%'",
      Regra_DRE_FINAL_EXECUTIVA: "CLASSIFICACAO_FPA = 'PDD V.TAL' OU CLASSIFICACAO_FPA LIKE '%PDD%'",
      Observacoes:
        'Na Visão Excel, quando o CC BR01932625 está incluído, também entra PDD V.TAL desse CC. Excluída da Visão Gerencial (sem estação técnica e PDD).',
    },
    {
      Ordem_Prioridade: 5,
      Grupo_PL: 'Overhead',
      Linha_Visao_Executiva: 'Overhead — Consultoria',
      Linha_Visao_Excel_PL: 'Consultoria',
      Chave_Tecnica: 'ovh_consultoria',
      Colunas_Avaliadas: 'CLASSIFICACAO_FPA (e centro_custo BR01932625 na Visão Excel)',
      Regra_DRE_FINAL: "CLASSIFICACAO_FPA = 'FINANÇAS - CONSULTORIAS'",
      Regra_DRE_FINAL_EXECUTIVA: "CLASSIFICACAO_FPA = 'FINANÇAS - CONSULTORIAS'",
      Observacoes: 'Na Visão Excel inclui lançamentos do CC BR01932625 com essa classificação.',
    },
    {
      Ordem_Prioridade: 6,
      Grupo_PL: 'Overhead',
      Linha_Visao_Executiva: 'Overhead — BPO',
      Linha_Visao_Excel_PL: 'BPO',
      Chave_Tecnica: 'ovh_bpo',
      Colunas_Avaliadas: 'CLASSIFICACAO_FPA (e centro_custo BR01932625 na Visão Excel)',
      Regra_DRE_FINAL: "CLASSIFICACAO_FPA = 'BPO'",
      Regra_DRE_FINAL_EXECUTIVA: "CLASSIFICACAO_FPA = 'BPO'",
      Observacoes: 'Na Visão Excel inclui lançamentos do CC BR01932625 com essa classificação.',
    },
    {
      Ordem_Prioridade: 7,
      Grupo_PL: 'Overhead',
      Linha_Visao_Executiva: 'Overhead — Viagens',
      Linha_Visao_Excel_PL: 'Viagens',
      Chave_Tecnica: 'ovh_viagens',
      Colunas_Avaliadas: 'CLASSIFICACAO_FPA (e centro_custo BR01932625 na Visão Excel)',
      Regra_DRE_FINAL: "CLASSIFICACAO_FPA = 'FINANÇAS - VIAGENS'",
      Regra_DRE_FINAL_EXECUTIVA: "CLASSIFICACAO_FPA = 'FINANÇAS - VIAGENS'",
      Observacoes: 'Segregação dedicada de viagens (antes agrupada em Overhead — Demais).',
    },
    {
      Ordem_Prioridade: 8,
      Grupo_PL: 'Overhead',
      Linha_Visao_Executiva: 'Overhead — Demais',
      Linha_Visao_Excel_PL: 'Others (Seguros e Outros)',
      Chave_Tecnica: 'ovh_others',
      Colunas_Avaliadas: 'CLASSIFICACAO_FPA (e centro_custo BR01932625 na Visão Excel)',
      Regra_DRE_FINAL:
        "CLASSIFICACAO_FPA IN ('FINANÇAS - SEGUROS', 'FINANÇAS - OTHER', 'TAX - OTHER TAX EXPENSES')",
      Regra_DRE_FINAL_EXECUTIVA:
        "CLASSIFICACAO_FPA IN ('FINANÇAS - SEGUROS', 'FINANÇAS - OTHER', 'TAX - OTHER TAX EXPENSES')",
      Observacoes: 'Na Visão Excel inclui lançamentos do CC BR01932625 com essas classificações.',
    },
    {
      Ordem_Prioridade: 9,
      Grupo_PL: 'Internacional',
      Linha_Visao_Executiva: 'Ex-Brasil (Latam)',
      Linha_Visao_Excel_PL: 'Ex Brasil (Latam)',
      Chave_Tecnica: 'ex_brasil',
      Colunas_Avaliadas: 'CLASSIFICACAO_FPA, AREA, Pais',
      Regra_DRE_FINAL:
        "CLASSIFICACAO_FPA = 'INTERNATIONAL CONNECTIVITY - REAL ESTATE' OU (AREA = 'REAL ESTATE' E COALESCE(Pais, 'Brasil') NOT IN ('BRASIL', 'BR', ''))",
      Regra_DRE_FINAL_EXECUTIVA:
        "CLASSIFICACAO_FPA = 'INTERNATIONAL CONNECTIVITY - REAL ESTATE' OU (AREA = 'REAL ESTATE' E COALESCE(Pais, 'Brasil') NOT IN ('BRASIL', 'BR', ''))",
      Observacoes: 'Aplica-se apenas às rubricas de Real Estate fora do Brasil antes das regras de Rentals/Facilities.',
    },
    {
      Ordem_Prioridade: 10,
      Grupo_PL: 'Utilidades / Água, Esgoto e Gás',
      Linha_Visao_Executiva: 'Água & Esgoto — Comodato',
      Linha_Visao_Excel_PL: 'Comodato (Água/Util.)',
      Chave_Tecnica: 'util_comodato',
      Colunas_Avaliadas: 'CLASSIFICACAO_FPA, TIPO_RE',
      Regra_DRE_FINAL:
        "(CLASSIFICACAO_FPA LIKE '%SERV. PÚB%' OU CLASSIFICACAO_FPA LIKE '%LOGÍSTICA%' OU TIPO_RE LIKE '%ÁGUA%' OU TIPO_RE LIKE '%AGUA%') E TIPO_RE LIKE '%COMODATO%'",
      Regra_DRE_FINAL_EXECUTIVA: 'Não se aplica diretamente (DRE_FINAL_EXECUTIVA não possui TIPO_RE).',
      Observacoes: 'Separa utilidades em regime de comodato antes de alocar o custo mensal padrão.',
    },
    {
      Ordem_Prioridade: 11,
      Grupo_PL: 'Utilidades / Água, Esgoto e Gás',
      Linha_Visao_Executiva: 'Água, Esgoto & Gás',
      Linha_Visao_Excel_PL: 'Custo mensal',
      Chave_Tecnica: 'util_agua',
      Colunas_Avaliadas: 'CLASSIFICACAO_FPA, TIPO_RE',
      Regra_DRE_FINAL:
        "(CLASSIFICACAO_FPA LIKE '%SERV. PÚB%' OU CLASSIFICACAO_FPA LIKE '%LOGÍSTICA%' OU TIPO_RE LIKE '%ÁGUA%' OU TIPO_RE LIKE '%AGUA%') sem 'COMODATO' em TIPO_RE",
      Regra_DRE_FINAL_EXECUTIVA:
        "CLASSIFICACAO_FPA LIKE '%SERV. PÚB%' OU CLASSIFICACAO_FPA LIKE '%LOGÍSTICA%'",
      Observacoes: 'Na Visão Executiva aparece no grupo "Utilidades"; na Visão Excel como "Água, Esgoto e Gás".',
    },
    {
      Ordem_Prioridade: 12,
      Grupo_PL: 'Facilities',
      Linha_Visao_Executiva: 'Facilities — Comodato',
      Linha_Visao_Excel_PL: 'Comodato (Facilities)',
      Chave_Tecnica: 'fac_comodato',
      Colunas_Avaliadas: 'CLASSIFICACAO_FPA, TIPO_RE',
      Regra_DRE_FINAL:
        "CLASSIFICACAO_FPA IN ('RE OPEX - MAINTENANCE', 'FACILITIES OPEX', 'RE OPEX - CLEANING') E TIPO_RE LIKE '%COMODATO%'",
      Regra_DRE_FINAL_EXECUTIVA: 'Não se aplica diretamente (DRE_FINAL_EXECUTIVA não possui TIPO_RE).',
      Observacoes: 'Excluída dos totais sem Comodato na aba Análise.',
    },
    {
      Ordem_Prioridade: 13,
      Grupo_PL: 'Facilities',
      Linha_Visao_Executiva: 'Facilities — Manutenção Predial',
      Linha_Visao_Excel_PL: 'Manutenção Predial',
      Chave_Tecnica: 'fac_manutencao',
      Colunas_Avaliadas: 'CLASSIFICACAO_FPA, TIPO_RE',
      Regra_DRE_FINAL:
        "CLASSIFICACAO_FPA IN ('RE OPEX - MAINTENANCE', 'FACILITIES OPEX') sem 'COMODATO' em TIPO_RE",
      Regra_DRE_FINAL_EXECUTIVA: "CLASSIFICACAO_FPA IN ('RE OPEX - MAINTENANCE', 'FACILITIES OPEX')",
      Observacoes: 'Compõe o total de Facilities.',
    },
    {
      Ordem_Prioridade: 14,
      Grupo_PL: 'Facilities',
      Linha_Visao_Executiva: 'Facilities — Limpeza Predial',
      Linha_Visao_Excel_PL: 'Limpeza Predial',
      Chave_Tecnica: 'fac_limpeza',
      Colunas_Avaliadas: 'CLASSIFICACAO_FPA, TIPO_RE',
      Regra_DRE_FINAL: "CLASSIFICACAO_FPA = 'RE OPEX - CLEANING' sem 'COMODATO' em TIPO_RE",
      Regra_DRE_FINAL_EXECUTIVA: "CLASSIFICACAO_FPA = 'RE OPEX - CLEANING'",
      Observacoes: 'Compõe o total de Facilities.',
    },
    {
      Ordem_Prioridade: 15,
      Grupo_PL: 'Rentals',
      Linha_Visao_Executiva: 'Rentals — IFRS16',
      Linha_Visao_Excel_PL: 'IFRS16',
      Chave_Tecnica: 'rentals_ifrs16',
      Colunas_Avaliadas: 'CLASSIFICACAO_FPA, DESCRICAO_CONTA_CONTABIL, CONTA_CONTABIL_DESCRICAO, tipo_de_documento, texto',
      Regra_DRE_FINAL:
        "CLASSIFICACAO_FPA = 'RE OPEX - IFRS16' OU COALESCE(DESCRICAO_CONTA_CONTABIL, CONTA_CONTABIL_DESCRICAO, '') LIKE '%IFRS%' OU (tipo_de_documento = 'LI' E texto LIKE '%Compensação de leasing%')",
      Regra_DRE_FINAL_EXECUTIVA:
        "CLASSIFICACAO_FPA = 'RE OPEX - IFRS16' OU DESCRICAO_CONTA_CONTABIL LIKE '%IFRS%'",
      Observacoes: 'Avaliada antes de Comodato, IPTU e tipo de estação para preservar o efeito IFRS16.',
    },
    {
      Ordem_Prioridade: 16,
      Grupo_PL: 'Rentals',
      Linha_Visao_Executiva: 'Rentals — Comodato',
      Linha_Visao_Excel_PL: 'Comodato (Rentals)',
      Chave_Tecnica: 'rentals_comodato',
      Colunas_Avaliadas: 'TIPO_RE',
      Regra_DRE_FINAL: "TIPO_RE LIKE '%COMODATO%' (demais itens que não caíram em Utilidades, Facilities ou IFRS16)",
      Regra_DRE_FINAL_EXECUTIVA: 'Não se aplica diretamente (DRE_FINAL_EXECUTIVA não possui TIPO_RE).',
      Observacoes: 'Excluída da visão "Rentals (sem Comodato)" na aba Análise.',
    },
    {
      Ordem_Prioridade: 17,
      Grupo_PL: 'Rentals',
      Linha_Visao_Executiva: 'Rentals — IPTU / Taxas',
      Linha_Visao_Excel_PL: 'IPTU / Taxas',
      Chave_Tecnica: 'rentals_iptu',
      Colunas_Avaliadas: 'CLASSIFICACAO_FPA, DESCRICAO_CONTA_CONTABIL, CONTA_CONTABIL_DESCRICAO, conta_do_razao, centro_custo',
      Regra_DRE_FINAL:
        "CLASSIFICACAO_FPA IN ('TAX - OTHER TAX REAL ESTATE', 'RE OPEX - RENTALS - IPTU') OU COALESCE(DESCRICAO_CONTA_CONTABIL, CONTA_CONTABIL_DESCRICAO, '') LIKE '%IPTU%'/%'%TAXAS%' OU (conta = '4110010108' E centro_custo = 'BR01932625')",
      Regra_DRE_FINAL_EXECUTIVA:
        "CLASSIFICACAO_FPA IN ('TAX - OTHER TAX REAL ESTATE', 'RE OPEX - RENTALS - IPTU') OU DESCRICAO_CONTA_CONTABIL LIKE '%IPTU%'/%'%TAXAS%' OU (conta_do_razao = '4110010108' E centro_custo = 'BR01932625')",
      Observacoes: 'Agrupa impostos prediais e taxas de Real Estate (incluindo BGT/ACT25 na conta 4110010108 CC BR01932625).',
    },
    {
      Ordem_Prioridade: 18,
      Grupo_PL: 'Rentals',
      Linha_Visao_Executiva: 'Rentals — Prédios Administrativos',
      Linha_Visao_Excel_PL: 'Prédios Administrativos',
      Chave_Tecnica: 'rentals_adm',
      Colunas_Avaliadas: 'ESTACAO_TIPO_OPERACAO',
      Regra_DRE_FINAL: "ESTACAO_TIPO_OPERACAO = 'PREDIO ADM'",
      Regra_DRE_FINAL_EXECUTIVA: 'Não disponível (DRE_FINAL_EXECUTIVA não possui ESTACAO_TIPO_OPERACAO).',
      Observacoes:
        'Depende do cadastro da estação (ESTACAO_TIPO_OPERACAO = PREDIO ADM). Se vazio, cai na regra residual de Prédios Técnicos.',
    },
    {
      Ordem_Prioridade: 19,
      Grupo_PL: 'Rentals',
      Linha_Visao_Executiva: 'Rentals — Demais',
      Linha_Visao_Excel_PL: 'Demais Locações / Mobile',
      Chave_Tecnica: 'rentals_demais',
      Colunas_Avaliadas: 'CLASSIFICACAO_FPA, centro_custo, TIPO_RE',
      Regra_DRE_FINAL:
        "CLASSIFICACAO_FPA = 'MOBILE SOLUTIONS - REAL ESTATE' OU (AREA = 'REAL ESTATE' E centro_custo IN ('BR01935615', 'BR01935616')) OU TIPO_RE LIKE '%DEMAIS%' (checado após Prédios Técnicos explícitos)",
      Regra_DRE_FINAL_EXECUTIVA:
        "CLASSIFICACAO_FPA = 'MOBILE SOLUTIONS - REAL ESTATE' OU (AREA = 'REAL ESTATE' E centro_custo IN ('BR01935615', 'BR01935616'))",
      Observacoes:
        'Atenção: se uma linha tiver ESTACAO_TIPO_OPERACAO técnico (ex.: SITE/FTTH) E TIPO_RE = Demais, vence Prédios Técnicos pois é avaliado antes.',
    },
    {
      Ordem_Prioridade: 20,
      Grupo_PL: 'Rentals',
      Linha_Visao_Executiva: 'Rentals — Prédios Técnicos',
      Linha_Visao_Excel_PL: 'Prédios Técnicos',
      Chave_Tecnica: 'rentals_tec',
      Colunas_Avaliadas: 'ESTACAO_TIPO_OPERACAO (e regra residual ELSE)',
      Regra_DRE_FINAL:
        "ESTACAO_TIPO_OPERACAO IN ('ANTENA', 'FTTH', 'COLOCATION', 'CORE', 'ILA', 'CONDOMINIO', 'ESTACAO', 'SITE') OU ELSE (todo lançamento residual não capturado acima)",
      Regra_DRE_FINAL_EXECUTIVA: 'ELSE (todo lançamento residual não capturado nas regras acima)',
      Observacoes:
        'Funciona como regra explícita para estações técnicas e também como fallback/ELSE padrão. Excluída na "Visão Gerencial" da aba Análise.',
    },
  ];

  const sourcesRows = [
    {
      Cenario: 'ACTUAL 2026',
      Tabela_BigQuery: 'vtal-fpea-prd.419556.DRE_FINAL',
      Filtro_Escopo_Padrao: "UPPER(TRIM(AREA)) = 'REAL ESTATE'",
      Filtro_Escopo_Visao_Excel:
        "AREA = 'REAL ESTATE' OU (centro_custo = 'BR01932625' com CLASSIFICACAO_FPA de Consultorias, BPO, Viagens, Seguros, Other, Tax ou PDD)",
      Observacoes: 'Usado na Visão Executiva, Razão Detalhado e meses realizados (1..cutoff) da Visão Excel.',
    },
    {
      Cenario: 'BUDGET 2026',
      Tabela_BigQuery: 'vtal-fpea-prd.419556.DRE_FINAL',
      Filtro_Escopo_Padrao: "UPPER(TRIM(AREA)) = 'REAL ESTATE'",
      Filtro_Escopo_Visao_Excel: 'Mesmo escopo acima (com opção de incluir CC BR01932625)',
      Observacoes: 'Base orçada comparativa em toda a página de Real Estate.',
    },
    {
      Cenario: 'FCST 8+4',
      Tabela_BigQuery: 'vtal-fpea-prd.419556.DRE_FINAL',
      Filtro_Escopo_Padrao: "UPPER(TRIM(AREA)) = 'REAL ESTATE'",
      Filtro_Escopo_Visao_Excel: 'Mesmo escopo acima (com opção de incluir CC BR01932625)',
      Observacoes: 'Também alimenta os meses pós-cutoff (cutoff+1..12) da coluna ACT + FCT na Visão Excel.',
    },
    {
      Cenario: 'FCST 4+8',
      Tabela_BigQuery: 'vtal-fpea-prd.419556.DRE_FINAL',
      Filtro_Escopo_Padrao: "UPPER(TRIM(AREA)) = 'REAL ESTATE'",
      Filtro_Escopo_Visao_Excel: 'Não exibido na Base P&L da Visão Excel (aparece nas aberturas P&L da Visão Executiva)',
      Observacoes: 'Consultado diretamente da DRE_FINAL.',
    },
    {
      Cenario: 'ACTUAL 2025',
      Tabela_BigQuery: 'vtal-fpea-prd.419556.DRE_FINAL',
      Filtro_Escopo_Padrao: "UPPER(TRIM(AREA)) = 'REAL ESTATE'",
      Filtro_Escopo_Visao_Excel: 'Mesmo escopo acima (com opção de incluir CC BR01932625)',
      Observacoes: 'Usado para variações YoY (ACT26 vs ACT25) na Visão Excel.',
    },
    {
      Cenario: 'FCST 10+2 BANCO',
      Tabela_BigQuery: 'vtal-fpea-prd.419556.DRE_FINAL_EXECUTIVA',
      Filtro_Escopo_Padrao: "UPPER(TRIM(AREA)) = 'REAL ESTATE' AND UPPER(TRIM(TIPO)) = 'FCST 10+2 BANCO'",
      Filtro_Escopo_Visao_Excel: 'Mesmo escopo acima (com opção de incluir CC BR01932625)',
      Observacoes:
        'Tabela executiva agregada; não possui filtros de contrato, UF, estação ou fornecedor e não tem colunas TIPO_RE / ESTACAO_TIPO_OPERACAO.',
    },
  ];

  const notesRows = [
    {
      Topico: 'Ordem de avaliação (CASE WHEN)',
      Detalhe:
        'As regras são avaliadas de cima para baixo (Ordem 1 a 20). O primeiro critério verdadeiro define a classificação da linha.',
    },
    {
      Topico: 'Regra residual (ELSE)',
      Detalhe:
        'Qualquer lançamento de Real Estate que não atender às regras 1 a 19 cai automaticamente em "Rentals — Prédios Técnicos" (rentals_tec).',
    },
    {
      Topico: 'Diferença DRE_FINAL vs DRE_FINAL_EXECUTIVA',
      Detalhe:
        'Na tabela DRE_FINAL_EXECUTIVA (usada apenas para FCST 10+2 BANCO) não existem ESTACAO_TIPO_OPERACAO, TIPO_RE, texto nem CONTA_CONTABIL_DESCRICAO; portanto Prédios Administrativos e Comodato não são separados no FCST 10+2.',
    },
    {
      Topico: 'Visão P&L vs Visão Gerencial (Aba Análise)',
      Detalhe:
        'Ambas excluem Venda de Prédios e Comodato. A Visão Gerencial exclui adicionalmente Prédios Técnicos (rentals_tec) e PDD projetada (pdd_projetada).',
    },
    {
      Topico: 'Centro de Custo de Overhead (BR01932625)',
      Detalhe:
        'Na Visão Excel (Análise + Base P&L), quando o botão "Incluir CC Overhead (BR01932625)" está ativo, lançamentos desse CC com classificações de Consultoria, BPO, Viagens, Seguros, Other, Tax e PDD são trazidos para Real Estate mesmo se AREA != REAL ESTATE.',
    },
  ];

  const wb = XLSX.utils.book_new();

  const wsRules = XLSX.utils.json_to_sheet(rulesRows);
  wsRules['!cols'] = [
    { wch: 16 },
    { wch: 28 },
    { wch: 32 },
    { wch: 30 },
    { wch: 20 },
    { wch: 40 },
    { wch: 68 },
    { wch: 56 },
    { wch: 58 },
  ];
  XLSX.utils.book_append_sheet(wb, wsRules, 'Regras_DePara_RE');

  const wsSources = XLSX.utils.json_to_sheet(sourcesRows);
  wsSources['!cols'] = [
    { wch: 20 },
    { wch: 38 },
    { wch: 36 },
    { wch: 58 },
    { wch: 58 },
  ];
  XLSX.utils.book_append_sheet(wb, wsSources, 'Fontes_e_Escopo');

  const wsNotes = XLSX.utils.json_to_sheet(notesRows);
  wsNotes['!cols'] = [{ wch: 36 }, { wch: 105 }];
  XLSX.utils.book_append_sheet(wb, wsNotes, 'Observacoes_Tecnicas');

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}
