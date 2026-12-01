import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { BigQuery } from '@google-cloud/bigquery';
import { buildFastXlsxBuffer, queryBigQueryFast } from './excelExport';
import { fixMojibake } from './energyAnalytics';

const VW_CAPEX_TABLE = '`vtal-fpea-prd.capex.VW_CAPEX_CLASSIFICADO`';
const DRE_EXEC_TABLE = '`vtal-fpea-prd.419556.DRE_FINAL_EXECUTIVA`';
const FCFF_CAPEX_TABLE = '`vtal-fpea-prd.419556.FCFF_CAPEX_MANUAL`';
const DIM_CLASS_TABLE = '`vtal-fpea-prd.419556.DIM_CLASSIFICACAO_FPA`';

export const CAPEX_REPORT_LABELS: Record<string, string> = {
  FBL3N_3_CONTAS: 'FBL3N (3 Contas)',
  CJI3_BR10_BR30: 'CJ / CJI3 (Projetos BR10/BR30)',
  KOB1_BR20: 'KOB1 (Ordens BR20)',
};

export interface CapexColumnDef {
  key: string;
  label: string;
  group: 'identificacao' | 'projeto' | 'fpa' | 'contabil' | 'valores';
  sqlExpr: string;
  isNumeric?: boolean;
  defaultSelected?: boolean;
}

export const CAPEX_EXPORT_COLUMNS: CapexColumnDef[] = [
  // Identificação & Relatório
  { key: 'origem_extracao', label: 'Relatório SAP', group: 'identificacao', sqlExpr: 'origem_extracao', defaultSelected: true },
  { key: 'anomes', label: 'Competência', group: 'identificacao', sqlExpr: 'anomes', defaultSelected: true },
  { key: 'empresa', label: 'Empresa', group: 'identificacao', sqlExpr: 'empresa', defaultSelected: true },
  { key: 'data_lancamento', label: 'Data Lançamento', group: 'identificacao', sqlExpr: 'CAST(data_lancamento AS STRING)', defaultSelected: true },
  { key: 'data_documento', label: 'Data Documento', group: 'identificacao', sqlExpr: 'CAST(data_documento AS STRING)' },
  { key: 'n_documento', label: 'Nº Documento', group: 'identificacao', sqlExpr: 'n_documento', defaultSelected: true },
  { key: 'item_documento', label: 'Item Doc.', group: 'identificacao', sqlExpr: 'item_documento' },
  { key: 'tipo_de_documento', label: 'Tipo Doc.', group: 'identificacao', sqlExpr: 'tipo_de_documento', defaultSelected: true },
  { key: 'tipo_lancamento', label: 'Tipo Lanç. (S/H)', group: 'identificacao', sqlExpr: 'tipo_lancamento', defaultSelected: true },
  { key: 'operacao', label: 'Operação', group: 'identificacao', sqlExpr: 'operacao' },
  { key: 'operacao_ref', label: 'Operação Ref.', group: 'identificacao', sqlExpr: 'operacao_ref' },
  { key: 'usuario', label: 'Usuário SAP', group: 'identificacao', sqlExpr: 'usuario' },
  { key: 'ledger', label: 'Ledger', group: 'identificacao', sqlExpr: 'ledger' },

  // Projeto / PEP / Ordem
  { key: 'tipo_objeto', label: 'Tipo Objeto (PEP/TDR)', group: 'projeto', sqlExpr: 'tipo_objeto', defaultSelected: true },
  { key: 'origem_chave_capex', label: 'Origem Chave CAPEX', group: 'projeto', sqlExpr: 'origem_chave_capex' },
  { key: 'codigo_projeto_pep', label: 'Código Projeto PEP', group: 'projeto', sqlExpr: 'codigo_projeto_pep', defaultSelected: true },
  { key: 'descricao_projeto_regra', label: 'Descrição Projeto', group: 'projeto', sqlExpr: 'descricao_projeto_regra', defaultSelected: true },
  { key: 'pep_derivado', label: 'PEP Derivado', group: 'projeto', sqlExpr: 'pep_derivado', defaultSelected: true },
  { key: 'elemento_pep', label: 'Elemento PEP', group: 'projeto', sqlExpr: 'elemento_pep' },
  { key: 'definicao_projeto', label: 'Definição Projeto', group: 'projeto', sqlExpr: 'definicao_projeto' },
  { key: 'project', label: 'Project (SAP)', group: 'projeto', sqlExpr: 'project' },
  { key: 'ordem_derivada', label: 'Ordem Derivada', group: 'projeto', sqlExpr: 'ordem_derivada', defaultSelected: true },
  { key: 'ordem', label: 'Ordem Original', group: 'projeto', sqlExpr: 'ordem' },
  { key: 'network', label: 'Network', group: 'projeto', sqlExpr: 'network' },
  { key: 'atividade_network', label: 'Atividade Network', group: 'projeto', sqlExpr: 'atividade_network' },
  { key: 'origem_regra_capex', label: 'Origem Regra', group: 'projeto', sqlExpr: 'origem_regra_capex' },

  // Classificação FP&A
  { key: 'area_norm', label: 'Área', group: 'fpa', sqlExpr: "COALESCE(NULLIF(NULLIF(TRIM(AREA), '0'), '-'), 'Sem Área')", defaultSelected: true },
  { key: 'NIVEL_1', label: 'Nível 1', group: 'fpa', sqlExpr: 'NIVEL_1' },
  { key: 'NIVEL_2', label: 'Nível 2 (Empresa FP&A)', group: 'fpa', sqlExpr: 'NIVEL_2', defaultSelected: true },
  { key: 'NIVEL_3', label: 'Nível 3 (Categoria)', group: 'fpa', sqlExpr: 'NIVEL_3', defaultSelected: true },
  { key: 'NIVEL_4', label: 'Nível 4 (Subcategoria)', group: 'fpa', sqlExpr: 'NIVEL_4' },
  { key: 'CLASSIFICACAO_FPA', label: 'Classificação FP&A', group: 'fpa', sqlExpr: 'CLASSIFICACAO_FPA', defaultSelected: true },
  { key: 'PAIS', label: 'País', group: 'fpa', sqlExpr: 'PAIS' },
  { key: 'ROIC', label: 'ROIC', group: 'fpa', sqlExpr: 'ROIC' },

  // Contábil, Compras & Fornecedor
  { key: 'conta', label: 'Conta Contábil', group: 'contabil', sqlExpr: 'conta', defaultSelected: true },
  { key: 'conta_nome', label: 'Nome da Conta', group: 'contabil', sqlExpr: 'conta_nome' },
  { key: 'conta_contrapartida', label: 'Conta Contrapartida', group: 'contabil', sqlExpr: 'conta_contrapartida' },
  { key: 'centro_custo', label: 'Centro de Custo', group: 'contabil', sqlExpr: 'centro_custo' },
  { key: 'centro_lucro', label: 'Centro de Lucro', group: 'contabil', sqlExpr: 'centro_lucro' },
  { key: 'centro', label: 'Centro', group: 'contabil', sqlExpr: 'centro' },
  { key: 'codigo_fornecedor', label: 'Cód. Fornecedor', group: 'contabil', sqlExpr: 'codigo_fornecedor' },
  { key: 'fornecedor', label: 'Fornecedor', group: 'contabil', sqlExpr: 'fornecedor', defaultSelected: true },
  { key: 'pedido', label: 'Pedido', group: 'contabil', sqlExpr: 'pedido' },
  { key: 'item_pedido', label: 'Item Pedido', group: 'contabil', sqlExpr: 'item_pedido' },
  { key: 'documento_de_compras', label: 'Doc. Compras', group: 'contabil', sqlExpr: 'documento_de_compras' },
  { key: 'contrato', label: 'Contrato', group: 'contabil', sqlExpr: 'contrato' },
  { key: 'material', label: 'Material', group: 'contabil', sqlExpr: 'material' },
  { key: 'texto_breve_material', label: 'Texto Material', group: 'contabil', sqlExpr: 'COALESCE(NULLIF(TRIM(texto_breve_material), \'\'), NULLIF(TRIM(material_description), \'\'), NULLIF(TRIM(short_text), \'\'))' },
  { key: 'texto', label: 'Texto Lançamento', group: 'contabil', sqlExpr: 'texto', defaultSelected: true },
  { key: 'atribuicao', label: 'Atribuição', group: 'contabil', sqlExpr: 'atribuicao' },
  { key: 'referencia', label: 'Referência', group: 'contabil', sqlExpr: 'referencia' },

  // Valores
  { key: 'montante_em_mi', label: 'Montante MI (BRL)', group: 'valores', sqlExpr: 'COALESCE(montante_em_mi, 0)', isNumeric: true, defaultSelected: true },
  { key: 'valor_moeda_objeto', label: 'Valor Moeda Objeto', group: 'valores', sqlExpr: 'COALESCE(valor_moeda_objeto, 0)', isNumeric: true, defaultSelected: true },
  { key: 'valor_brl', label: 'Valor BRL (CJI3)', group: 'valores', sqlExpr: 'valor_brl', isNumeric: true },
  { key: 'valor_usd', label: 'Valor USD', group: 'valores', sqlExpr: 'valor_usd', isNumeric: true },
  { key: 'debito_mi', label: 'Débito MI', group: 'valores', sqlExpr: 'debito_mi', isNumeric: true },
  { key: 'credito_mi', label: 'Crédito MI', group: 'valores', sqlExpr: 'credito_mi', isNumeric: true },
  { key: 'moeda_empresa', label: 'Moeda Empresa', group: 'valores', sqlExpr: 'moeda_empresa' },
  { key: 'moeda_transacao', label: 'Moeda Transação', group: 'valores', sqlExpr: 'moeda_transacao' },
  { key: 'quantidade_entrada', label: 'Quantidade', group: 'valores', sqlExpr: 'quantidade_entrada', isNumeric: true },
];

const COLUMN_MAP = new Map<string, CapexColumnDef>(
  CAPEX_EXPORT_COLUMNS.map((c) => [c.key, c])
);

export interface CapexCustomQueryParams {
  reports?: string[];
  months?: string[];
  areas?: string[];
  empresas?: string[];
  pepTypes?: string[];
  entryTypes?: string[];
  docTypes?: string[];
  projectPrefix?: string;
  selectedProjects?: string[];
  textSearch?: string;
  columns?: string[];
  limit?: number;
}

const VALID_REPORTS = new Set(['FBL3N_3_CONTAS', 'CJI3_BR10_BR30', 'KOB1_BR20']);
const VALID_PEP_TYPES = new Set(['PEP', 'TDR', 'ORDEM', 'SEM_CHAVE']);
const VALID_ENTRY_TYPES = new Set(['S', 'H', 'SEM_TIPO']);

const AREA_NORM_EXPR = `
  CASE
    WHEN NULLIF(NULLIF(TRIM(AREA), '0'), '-') IS NULL THEN 'Sem Área'
    WHEN LOWER(TRIM(AREA)) = 'data center' THEN 'Data Center'
    ELSE TRIM(AREA)
  END
`;

const PEP_TYPE_NORM_EXPR = `
  CASE
    WHEN UPPER(TRIM(COALESCE(tipo_objeto, ''))) = 'PEP' THEN 'PEP'
    WHEN UPPER(TRIM(COALESCE(tipo_objeto, ''))) = 'TDR' THEN 'TDR'
    WHEN NULLIF(TRIM(COALESCE(ordem_derivada, ordem, '')), '') IS NOT NULL
         AND NULLIF(TRIM(COALESCE(pep_derivado, elemento_pep, '')), '') IS NULL THEN 'ORDEM'
    ELSE 'SEM_CHAVE'
  END
`;

const MONTH_NUM_EXPR = `SAFE_CAST(SPLIT(TRIM(anomes), '/')[SAFE_OFFSET(1)] AS INT64)`;

function numVal(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function intVal(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

function strClean(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object' && 'value' in (v as Record<string, unknown>)) {
    return fixMojibake(String((v as { value: unknown }).value ?? '').trim());
  }
  return fixMojibake(String(v).trim());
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

function formatAnomesLabel(anomes: string): string {
  const parts = anomes.split('/');
  const m = Number(parts[1]);
  const y = (parts[0] || '').slice(-2);
  const names = ['', 'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  if (!m || m < 1 || m > 12) return anomes;
  return `${names[m]}/${y}`;
}

function sanitizeStringArray(input: unknown, maxItems = 300): string[] {
  if (!Array.isArray(input)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of input) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function buildCapexWhere(filters: CapexCustomQueryParams): {
  whereSql: string;
  params: Record<string, unknown>;
} {
  const conditions: string[] = ['1 = 1'];
  const params: Record<string, unknown> = {};

  const reports = sanitizeStringArray(filters.reports).filter((r) => VALID_REPORTS.has(r));
  if (reports.length > 0 && reports.length < VALID_REPORTS.size) {
    conditions.push('origem_extracao IN UNNEST(@reports)');
    params.reports = reports;
  }

  const months = sanitizeStringArray(filters.months).filter((m) => /^\d{4}\/\d{1,2}$/.test(m));
  if (months.length > 0) {
    conditions.push('TRIM(anomes) IN UNNEST(@months)');
    params.months = months;
  }

  const areas = sanitizeStringArray(filters.areas);
  if (areas.length > 0) {
    conditions.push(`${AREA_NORM_EXPR} IN UNNEST(@areas)`);
    params.areas = areas;
  }

  const empresas = sanitizeStringArray(filters.empresas);
  if (empresas.length > 0) {
    conditions.push('TRIM(empresa) IN UNNEST(@empresas)');
    params.empresas = empresas;
  }

  const pepTypes = sanitizeStringArray(filters.pepTypes).filter((t) => VALID_PEP_TYPES.has(t));
  if (pepTypes.length > 0 && pepTypes.length < VALID_PEP_TYPES.size) {
    conditions.push(`${PEP_TYPE_NORM_EXPR} IN UNNEST(@pepTypes)`);
    params.pepTypes = pepTypes;
  }

  const entryTypes = sanitizeStringArray(filters.entryTypes).filter((e) => VALID_ENTRY_TYPES.has(e));
  if (entryTypes.length > 0 && entryTypes.length < VALID_ENTRY_TYPES.size) {
    conditions.push(
      `COALESCE(NULLIF(UPPER(TRIM(tipo_lancamento)), ''), 'SEM_TIPO') IN UNNEST(@entryTypes)`
    );
    params.entryTypes = entryTypes;
  }

  const docTypes = sanitizeStringArray(filters.docTypes);
  if (docTypes.length > 0) {
    conditions.push('UPPER(TRIM(COALESCE(tipo_de_documento, \'\'))) IN UNNEST(@docTypes)');
    params.docTypes = docTypes.map((d) => d.toUpperCase());
  }

  const selectedProjects = sanitizeStringArray(filters.selectedProjects, 300);
  const prefix = typeof filters.projectPrefix === 'string' ? filters.projectPrefix.trim() : '';

  if (selectedProjects.length > 0) {
    conditions.push('TRIM(COALESCE(codigo_projeto_pep, \'\')) IN UNNEST(@selectedProjects)');
    params.selectedProjects = selectedProjects;
  } else if (prefix) {
    conditions.push(
      `(
        UPPER(COALESCE(codigo_projeto_pep, '')) LIKE @projPrefix
        OR REPLACE(UPPER(COALESCE(codigo_projeto_pep, '')), '.', '/') LIKE @projPrefix
        OR UPPER(COALESCE(pep_derivado, '')) LIKE @projPrefix
        OR REPLACE(UPPER(COALESCE(pep_derivado, '')), '.', '/') LIKE @projPrefix
        OR UPPER(COALESCE(elemento_pep, '')) LIKE @projPrefix
        OR UPPER(COALESCE(descricao_projeto_regra, '')) LIKE @projContains
      )`
    );
    params.projPrefix = `${prefix.toUpperCase()}%`;
    params.projContains = `%${prefix.toUpperCase()}%`;
  }

  const textSearch = typeof filters.textSearch === 'string' ? filters.textSearch.trim() : '';
  if (textSearch) {
    conditions.push(
      `(
        UPPER(COALESCE(texto, '')) LIKE @textSearch
        OR UPPER(COALESCE(fornecedor, '')) LIKE @textSearch
        OR UPPER(COALESCE(n_documento, '')) LIKE @textSearch
        OR UPPER(COALESCE(conta, '')) LIKE @textSearch
        OR UPPER(COALESCE(ordem_derivada, ordem, '')) LIKE @textSearch
        OR UPPER(COALESCE(pep_derivado, elemento_pep, '')) LIKE @textSearch
      )`
    );
    params.textSearch = `%${textSearch.toUpperCase()}%`;
  }

  return {
    whereSql: conditions.join(' AND '),
    params,
  };
}

export function resolveSelectedColumns(requestedKeys?: string[]): CapexColumnDef[] {
  if (Array.isArray(requestedKeys) && requestedKeys.length > 0) {
    const valid = requestedKeys
      .map((k) => COLUMN_MAP.get(k))
      .filter((col): col is CapexColumnDef => Boolean(col));
    if (valid.length > 0) return valid;
  }
  return CAPEX_EXPORT_COLUMNS.filter((c) => c.defaultSelected);
}

const TTL_MS = 5 * 60 * 1000;
let executiveCache: { expiresAt: number; data: unknown } | null = null;
let builderOptionsCache: { expiresAt: number; data: unknown } | null = null;

export async function getCapexExecutiveData(bigquery: BigQuery, forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && executiveCache && executiveCache.expiresAt > now) {
    return executiveCache.data;
  }

  const [
    budgetSummaryRows,
    budgetByCatRows,
    budgetByAreaRows,
    budgetMonthlyRows,
    fcffSummaryRows,
    fcffByCatRows,
    fcffByEntityRows,
    fcffMonthlyRows,
    sapAreaRows,
    sapMonthlyRows,
  ] = await Promise.all([
    // 1. Budget / Forecast from DRE_FINAL_EXECUTIVA (NIVEL_0 = 'CAPEX')
    runBqQuery(
      bigquery,
      `SELECT UPPER(TRIM(TIPO)) AS tipo,
              COUNT(*) AS rows_count,
              ROUND(-SUM(COALESCE(valor, 0)), 2) AS total_brl
       FROM ${DRE_EXEC_TABLE}
       WHERE UPPER(TRIM(COALESCE(NIVEL_0, ''))) = 'CAPEX'
       GROUP BY 1`
    ),
    // 2. Budget by category (NIVEL_3 + AREA)
    runBqQuery(
      bigquery,
      `SELECT COALESCE(NULLIF(TRIM(NIVEL_3), ''), 'Outros') AS categoria,
              COALESCE(NULLIF(NULLIF(TRIM(AREA), '0'), '-'), 'Geral / Não alocada') AS area,
              ROUND(-SUM(COALESCE(valor, 0)), 2) AS budget_brl
       FROM ${DRE_EXEC_TABLE}
       WHERE UPPER(TRIM(COALESCE(NIVEL_0, ''))) = 'CAPEX'
         AND UPPER(TRIM(TIPO)) = 'BUDGET 2026'
       GROUP BY 1, 2
       ORDER BY budget_brl DESC`
    ),
    // 2b. Budget 2026 mapped to SAP Areas via DIM_CLASSIFICACAO_FPA
    runBqQuery(
      bigquery,
      `SELECT CASE
                WHEN UPPER(TRIM(COALESCE(d.AREA, ''))) = 'O&M'
                  OR e.CLASSIFICACAO_FPA = 'CAPEX-Oi B2B ToP - Rede de Acesso' THEN 'Operações'
                WHEN UPPER(TRIM(COALESCE(d.AREA, ''))) = 'ENGENHARIA'
                  OR e.CLASSIFICACAO_FPA = 'CAPEX-Backbone fixed' THEN 'Engenharia'
                WHEN UPPER(TRIM(COALESCE(e.AREA, ''))) = 'TECTO'
                  OR UPPER(TRIM(COALESCE(d.AREA, ''))) = 'TECTO'
                  OR e.CLASSIFICACAO_FPA LIKE 'CAPEX-Data Center Capex%' THEN 'Data Center'
                WHEN UPPER(TRIM(COALESCE(e.AREA, ''))) = 'NIO' THEN 'NIO'
                WHEN e.CLASSIFICACAO_FPA = 'CAPEX-IT CAPEX' THEN 'Tecnologia'
                WHEN UPPER(TRIM(COALESCE(d.AREA, ''))) IN ('PASSIVE INFRA', 'ENERGIA') THEN 'Real estate'
                WHEN UPPER(TRIM(COALESCE(d.AREA, ''))) = 'HR' THEN 'RH'
                ELSE COALESCE(NULLIF(NULLIF(TRIM(e.AREA), '0'), '-'), 'Sem Área')
              END AS area,
              ROUND(-SUM(COALESCE(e.valor, 0)), 2) AS budget_brl
       FROM ${DRE_EXEC_TABLE} e
       LEFT JOIN ${DIM_CLASS_TABLE} d
         ON REPLACE(UPPER(TRIM(COALESCE(e.CLASSIFICACAO_FPA, ''))), 'CAPEX-', '') = UPPER(TRIM(COALESCE(d.CLASSIFICACAO_FPA, '')))
       WHERE UPPER(TRIM(COALESCE(e.NIVEL_0, ''))) = 'CAPEX'
         AND UPPER(TRIM(COALESCE(e.TIPO, ''))) = 'BUDGET 2026'
       GROUP BY 1`
    ),
    // 3. Budget by month
    runBqQuery(
      bigquery,
      `SELECT TRIM(anomes) AS anomes,
              ${MONTH_NUM_EXPR} AS month_num,
              ROUND(-SUM(COALESCE(valor, 0)), 2) AS budget_brl
       FROM ${DRE_EXEC_TABLE}
       WHERE UPPER(TRIM(COALESCE(NIVEL_0, ''))) = 'CAPEX'
         AND UPPER(TRIM(TIPO)) = 'BUDGET 2026'
         AND NULLIF(TRIM(anomes), '') IS NOT NULL
       GROUP BY 1, 2
       ORDER BY month_num`
    ),
    // 4. FCFF_CAPEX_MANUAL totals
    runBqQuery(
      bigquery,
      `SELECT COUNT(*) AS rows_count,
              MIN(TRIM(anomes)) AS min_anomes,
              MAX(TRIM(anomes)) AS max_anomes,
              ROUND(SUM(SAFE_CAST(valor AS FLOAT64)), 2) AS actual_brl
       FROM ${FCFF_CAPEX_TABLE}`
    ),
    // 5. FCFF_CAPEX_MANUAL by FCFF_NIVEL_4
    runBqQuery(
      bigquery,
      `SELECT COALESCE(NULLIF(TRIM(FCFF_NIVEL_4), ''), 'Outros') AS categoria,
              ROUND(SUM(SAFE_CAST(valor AS FLOAT64)), 2) AS actual_brl,
              COUNT(*) AS rows_count
       FROM ${FCFF_CAPEX_TABLE}
       GROUP BY 1
       ORDER BY actual_brl DESC`
    ),
    // 6. FCFF_CAPEX_MANUAL by NIVEL_0_ORIGEM (V.tal, Nio, Tecto, account adjustment)
    runBqQuery(
      bigquery,
      `SELECT COALESCE(NULLIF(TRIM(NIVEL_0_ORIGEM), ''), 'Outros') AS entidade,
              ROUND(SUM(SAFE_CAST(valor AS FLOAT64)), 2) AS actual_brl,
              COUNT(*) AS rows_count
       FROM ${FCFF_CAPEX_TABLE}
       GROUP BY 1
       ORDER BY actual_brl DESC`
    ),
    // 7. FCFF_CAPEX_MANUAL by month
    runBqQuery(
      bigquery,
      `SELECT TRIM(anomes) AS anomes,
              ${MONTH_NUM_EXPR} AS month_num,
              ROUND(SUM(SAFE_CAST(valor AS FLOAT64)), 2) AS actual_brl
       FROM ${FCFF_CAPEX_TABLE}
       GROUP BY 1, 2
       ORDER BY month_num`
    ),
    // 8. SAP CAPEX by Area (CJI3 TDR, FBL3N, KOB1)
    runBqQuery(
      bigquery,
      `SELECT ${AREA_NORM_EXPR} AS area,
              ROUND(SUM(CASE WHEN origem_extracao = 'CJI3_BR10_BR30' AND ${PEP_TYPE_NORM_EXPR} = 'TDR' THEN COALESCE(montante_em_mi, 0) ELSE 0 END), 2) AS cji3_tdr_brl,
              COUNTIF(origem_extracao = 'CJI3_BR10_BR30') AS cji3_rows,
              ROUND(SUM(CASE WHEN origem_extracao = 'FBL3N_3_CONTAS' THEN COALESCE(montante_em_mi, 0) ELSE 0 END), 2) AS fbl3n_brl,
              COUNTIF(origem_extracao = 'FBL3N_3_CONTAS') AS fbl3n_rows,
              ROUND(SUM(CASE WHEN origem_extracao = 'KOB1_BR20' THEN COALESCE(montante_em_mi, 0) ELSE 0 END), 2) AS kob1_brl,
              COUNTIF(origem_extracao = 'KOB1_BR20') AS kob1_rows,
              COUNT(DISTINCT NULLIF(TRIM(codigo_projeto_pep), '')) AS distinct_projects
       FROM ${VW_CAPEX_TABLE}
       GROUP BY 1
       ORDER BY (ABS(cji3_tdr_brl) + ABS(fbl3n_brl) + ABS(kob1_brl)) DESC`
    ),
    // 9. SAP CAPEX monthly summary
    runBqQuery(
      bigquery,
      `SELECT TRIM(anomes) AS anomes,
              ${MONTH_NUM_EXPR} AS month_num,
              ROUND(SUM(CASE WHEN origem_extracao = 'CJI3_BR10_BR30' AND ${PEP_TYPE_NORM_EXPR} = 'TDR' THEN COALESCE(montante_em_mi, 0) ELSE 0 END), 2) AS cji3_tdr_brl,
              ROUND(SUM(CASE WHEN origem_extracao = 'FBL3N_3_CONTAS' THEN COALESCE(montante_em_mi, 0) ELSE 0 END), 2) AS fbl3n_brl,
              ROUND(SUM(CASE WHEN origem_extracao = 'KOB1_BR20' THEN COALESCE(montante_em_mi, 0) ELSE 0 END), 2) AS kob1_brl,
              COUNT(*) AS total_rows
       FROM ${VW_CAPEX_TABLE}
       WHERE NULLIF(TRIM(anomes), '') IS NOT NULL
       GROUP BY 1, 2
       ORDER BY month_num`
    ),
  ]);

  let budgetFy = 0;
  let forecastFy: number | null = null;
  let forecastLabel: string | null = null;
  for (const r of budgetSummaryRows) {
    const tipo = strClean(r.tipo).toUpperCase();
    const val = numVal(r.total_brl);
    if (tipo === 'BUDGET 2026') {
      budgetFy = val;
    } else if (tipo.includes('FCST')) {
      forecastFy = (forecastFy ?? 0) + val;
      forecastLabel = strClean(r.tipo);
    }
  }

  const fcffRow = fcffSummaryRows[0] || {};
  const actualFcffYtd = numVal(fcffRow.actual_brl);

  let sapCji3TdrTotal = 0;
  let sapCji3Rows = 0;
  let sapFbl3nTotal = 0;
  let sapFbl3nRows = 0;
  let sapKob1Total = 0;
  let sapKob1Rows = 0;

  type AreaItem = {
    area: string;
    budgetBrl: number;
    cji3TdrBrl: number;
    cji3Rows: number;
    fbl3nBrl: number;
    fbl3nRows: number;
    kob1Brl: number;
    kob1Rows: number;
    totalRows: number;
    distinctProjects: number;
  };

  const areaMap = new Map<string, AreaItem>();

  for (const r of sapAreaRows) {
    const areaName = strClean(r.area) || 'Sem Área';
    const cji3TdrBrl = numVal(r.cji3_tdr_brl);
    const cji3Rows = intVal(r.cji3_rows);
    const fbl3nBrl = numVal(r.fbl3n_brl);
    const fbl3nRows = intVal(r.fbl3n_rows);
    const kob1Brl = numVal(r.kob1_brl);
    const kob1Rows = intVal(r.kob1_rows);

    sapCji3TdrTotal += cji3TdrBrl;
    sapCji3Rows += cji3Rows;
    sapFbl3nTotal += fbl3nBrl;
    sapFbl3nRows += fbl3nRows;
    sapKob1Total += kob1Brl;
    sapKob1Rows += kob1Rows;

    areaMap.set(areaName.toLowerCase(), {
      area: areaName,
      budgetBrl: 0,
      cji3TdrBrl,
      cji3Rows,
      fbl3nBrl,
      fbl3nRows,
      kob1Brl,
      kob1Rows,
      totalRows: cji3Rows + fbl3nRows + kob1Rows,
      distinctProjects: intVal(r.distinct_projects),
    });
  }

  for (const b of budgetByAreaRows) {
    const areaName = strClean(b.area) || 'Sem Área';
    const budgetBrl = numVal(b.budget_brl);
    const key = areaName.toLowerCase();
    const existing = areaMap.get(key);
    if (existing) {
      existing.budgetBrl = Math.round((existing.budgetBrl + budgetBrl) * 100) / 100;
    } else {
      areaMap.set(key, {
        area: areaName,
        budgetBrl,
        cji3TdrBrl: 0,
        cji3Rows: 0,
        fbl3nBrl: 0,
        fbl3nRows: 0,
        kob1Brl: 0,
        kob1Rows: 0,
        totalRows: 0,
        distinctProjects: 0,
      });
    }
  }

  const areaBreakdown = Array.from(areaMap.values()).sort(
    (a, b) =>
      Math.abs(b.budgetBrl) +
      Math.abs(b.cji3TdrBrl) -
      (Math.abs(a.budgetBrl) + Math.abs(a.cji3TdrBrl))
  );

  // Merge monthly series
  const monthMap = new Map<
    string,
    {
      anomes: string;
      monthNum: number;
      label: string;
      budgetBrl: number;
      actualFcffBrl: number;
      cji3TdrBrl: number;
      fbl3nBrl: number;
      kob1Brl: number;
      sapRows: number;
    }
  >();

  const ensureMonth = (anomes: string, monthNum: number) => {
    const existing = monthMap.get(anomes);
    if (existing) return existing;
    const created = {
      anomes,
      monthNum,
      label: formatAnomesLabel(anomes),
      budgetBrl: 0,
      actualFcffBrl: 0,
      cji3TdrBrl: 0,
      fbl3nBrl: 0,
      kob1Brl: 0,
      sapRows: 0,
    };
    monthMap.set(anomes, created);
    return created;
  };

  for (const r of budgetMonthlyRows) {
    const anomes = strClean(r.anomes);
    if (!anomes) continue;
    ensureMonth(anomes, intVal(r.month_num)).budgetBrl = numVal(r.budget_brl);
  }
  for (const r of fcffMonthlyRows) {
    const anomes = strClean(r.anomes);
    if (!anomes) continue;
    ensureMonth(anomes, intVal(r.month_num)).actualFcffBrl = numVal(r.actual_brl);
  }
  for (const r of sapMonthlyRows) {
    const anomes = strClean(r.anomes);
    if (!anomes) continue;
    const item = ensureMonth(anomes, intVal(r.month_num));
    item.cji3TdrBrl = numVal(r.cji3_tdr_brl);
    item.fbl3nBrl = numVal(r.fbl3n_brl);
    item.kob1Brl = numVal(r.kob1_brl);
    item.sapRows = intVal(r.total_rows);
  }

  const monthlyComparison = Array.from(monthMap.values()).sort((a, b) => a.monthNum - b.monthNum);

  const disponivelBrl = Math.round((budgetFy - sapCji3TdrTotal) * 100) / 100;
  const disponivelPct = budgetFy > 0 ? (disponivelBrl / budgetFy) * 100 : 0;
  const sapVsBudgetPct = budgetFy > 0 ? (sapCji3TdrTotal / budgetFy) * 100 : 0;

  const data = {
    kpis: {
      budgetFy,
      actualFcffYtd,
      actualFcffPeriodLabel:
        fcffRow.min_anomes && fcffRow.max_anomes
          ? `${formatAnomesLabel(strClean(fcffRow.min_anomes))}–${formatAnomesLabel(strClean(fcffRow.max_anomes))}`
          : 'Jan–Set/26',
      actualVsBudgetPct: budgetFy > 0 ? (actualFcffYtd / budgetFy) * 100 : 0,
      sapVsBudgetPct,
      disponivelBrl,
      disponivelPct,
      forecastFy,
      forecastLabel,
      sapCji3TdrTotal,
      sapCji3Rows,
      sapFbl3nTotal,
      sapFbl3nRows,
      sapKob1Total,
      sapKob1Rows,
      totalSapRows: sapCji3Rows + sapFbl3nRows + sapKob1Rows,
    },
    budgetByCategory: budgetByCatRows.map((r) => ({
      categoria: strClean(r.categoria),
      area: strClean(r.area),
      budgetBrl: numVal(r.budget_brl),
    })),
    fcffByCategory: fcffByCatRows.map((r) => ({
      categoria: strClean(r.categoria),
      actualBrl: numVal(r.actual_brl),
      rows: intVal(r.rows_count),
    })),
    fcffByEntity: fcffByEntityRows.map((r) => ({
      entidade: strClean(r.entidade),
      actualBrl: numVal(r.actual_brl),
      rows: intVal(r.rows_count),
    })),
    areaBreakdown,
    monthlyComparison,
  };

  executiveCache = { expiresAt: now + TTL_MS, data };
  return data;
}

export async function getCapexBuilderOptions(bigquery: BigQuery, forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && builderOptionsCache && builderOptionsCache.expiresAt > now) {
    return builderOptionsCache.data;
  }

  const [reportRows, monthRows, areaRows, empresaRows, pepTypeRows, entryTypeRows, docTypeRows, projectRows] =
    await Promise.all([
      runBqQuery(
        bigquery,
        `SELECT origem_extracao AS value, COUNT(*) AS rows_count
         FROM ${VW_CAPEX_TABLE}
         GROUP BY 1
         ORDER BY rows_count DESC`
      ),
      runBqQuery(
        bigquery,
        `SELECT TRIM(anomes) AS value,
                ${MONTH_NUM_EXPR} AS month_num,
                COUNT(*) AS rows_count,
                COUNTIF(origem_extracao = 'FBL3N_3_CONTAS') AS fbl3n_rows,
                COUNTIF(origem_extracao = 'CJI3_BR10_BR30') AS cji3_rows,
                COUNTIF(origem_extracao = 'KOB1_BR20') AS kob1_rows
         FROM ${VW_CAPEX_TABLE}
         WHERE NULLIF(TRIM(anomes), '') IS NOT NULL
         GROUP BY 1, 2
         ORDER BY month_num`
      ),
      runBqQuery(
        bigquery,
        `SELECT ${AREA_NORM_EXPR} AS value, COUNT(*) AS rows_count
         FROM ${VW_CAPEX_TABLE}
         GROUP BY 1
         ORDER BY rows_count DESC`
      ),
      runBqQuery(
        bigquery,
        `SELECT TRIM(empresa) AS value, COUNT(*) AS rows_count
         FROM ${VW_CAPEX_TABLE}
         WHERE NULLIF(TRIM(empresa), '') IS NOT NULL
         GROUP BY 1
         ORDER BY rows_count DESC`
      ),
      runBqQuery(
        bigquery,
        `SELECT ${PEP_TYPE_NORM_EXPR} AS value, COUNT(*) AS rows_count
         FROM ${VW_CAPEX_TABLE}
         GROUP BY 1
         ORDER BY rows_count DESC`
      ),
      runBqQuery(
        bigquery,
        `SELECT COALESCE(NULLIF(UPPER(TRIM(tipo_lancamento)), ''), 'SEM_TIPO') AS value,
                COUNT(*) AS rows_count
         FROM ${VW_CAPEX_TABLE}
         GROUP BY 1
         ORDER BY rows_count DESC`
      ),
      runBqQuery(
        bigquery,
        `SELECT UPPER(TRIM(tipo_de_documento)) AS value, COUNT(*) AS rows_count
         FROM ${VW_CAPEX_TABLE}
         WHERE NULLIF(TRIM(tipo_de_documento), '') IS NOT NULL
         GROUP BY 1
         ORDER BY rows_count DESC
         LIMIT 25`
      ),
      runBqQuery(
        bigquery,
        `SELECT TRIM(codigo_projeto_pep) AS code,
                ANY_VALUE(NULLIF(TRIM(descricao_projeto_regra), '')) AS description,
                ANY_VALUE(${AREA_NORM_EXPR}) AS area,
                ANY_VALUE(NULLIF(TRIM(NIVEL_3), '')) AS nivel3,
                STRING_AGG(DISTINCT origem_extracao, ',') AS reports,
                COUNT(*) AS rows_count,
                ROUND(SUM(COALESCE(montante_em_mi, 0)), 2) AS total_mi
         FROM ${VW_CAPEX_TABLE}
         WHERE NULLIF(TRIM(codigo_projeto_pep), '') IS NOT NULL
         GROUP BY 1
         ORDER BY rows_count DESC`
      ),
    ]);

  const pepTypeLabels: Record<string, string> = {
    PEP: 'PEP (WBS Direto)',
    TDR: 'TDR (Network / Projeto)',
    ORDEM: 'Ordem Interna',
    SEM_CHAVE: 'Sem Chave PEP/Ordem',
  };

  const entryTypeLabels: Record<string, string> = {
    S: 'S · Débito (CJI3)',
    H: 'H · Crédito (CJI3)',
    SEM_TIPO: 'Sem Indicador S/H (FBL3N / KOB1)',
  };

  const prefixSet = new Map<string, number>();
  for (const r of projectRows) {
    const code = strClean(r.code);
    const parts = code.split('.');
    if (parts.length >= 2) {
      const twoPart = parts[0] === 'BRI' && parts[1].length >= 1 ? `${parts[0]}.${parts[1].slice(0, 1)}` : parts[0];
      prefixSet.set(twoPart, (prefixSet.get(twoPart) || 0) + 1);
    } else if (code) {
      prefixSet.set(code.slice(0, 3), (prefixSet.get(code.slice(0, 3)) || 0) + 1);
    }
  }

  const quickPrefixes = Array.from(prefixSet.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([prefix, count]) => ({ prefix, projectCount: count }));

  const data = {
    reports: reportRows.map((r) => {
      const value = strClean(r.value);
      return {
        value,
        label: CAPEX_REPORT_LABELS[value] || value,
        rows: intVal(r.rows_count),
      };
    }),
    months: monthRows.map((r) => {
      const value = strClean(r.value);
      return {
        value,
        monthNum: intVal(r.month_num),
        label: formatAnomesLabel(value),
        rows: intVal(r.rows_count),
        fbl3nRows: intVal(r.fbl3n_rows),
        cji3Rows: intVal(r.cji3_rows),
        kob1Rows: intVal(r.kob1_rows),
      };
    }),
    areas: areaRows.map((r) => ({
      value: strClean(r.value) || 'Sem Área',
      label: strClean(r.value) || 'Sem Área',
      rows: intVal(r.rows_count),
    })),
    empresas: empresaRows.map((r) => ({
      value: strClean(r.value),
      label: strClean(r.value),
      rows: intVal(r.rows_count),
    })),
    pepTypes: pepTypeRows.map((r) => {
      const value = strClean(r.value);
      return {
        value,
        label: pepTypeLabels[value] || value,
        rows: intVal(r.rows_count),
      };
    }),
    entryTypes: entryTypeRows.map((r) => {
      const value = strClean(r.value);
      return {
        value,
        label: entryTypeLabels[value] || value,
        rows: intVal(r.rows_count),
      };
    }),
    docTypes: docTypeRows.map((r) => ({
      value: strClean(r.value),
      label: strClean(r.value),
      rows: intVal(r.rows_count),
    })),
    quickPrefixes,
    projects: projectRows.map((r) => ({
      code: strClean(r.code),
      description: strClean(r.description) || 'Sem descrição cadastrada',
      area: strClean(r.area) || 'Sem Área',
      nivel3: strClean(r.nivel3) || '-',
      reports: strClean(r.reports).split(',').filter(Boolean),
      rows: intVal(r.rows_count),
      totalMi: numVal(r.total_mi),
    })),
    availableColumns: CAPEX_EXPORT_COLUMNS.map((c) => ({
      key: c.key,
      label: c.label,
      group: c.group,
      isNumeric: Boolean(c.isNumeric),
      defaultSelected: Boolean(c.defaultSelected),
    })),
  };

  builderOptionsCache = { expiresAt: now + TTL_MS, data };
  return data;
}

export async function previewCapexCustomReport(
  bigquery: BigQuery,
  filters: CapexCustomQueryParams
) {
  const { whereSql, params } = buildCapexWhere(filters);
  const selectedCols = resolveSelectedColumns(filters.columns);
  const skipRows = filters.limit === 0;
  const limit = skipRows ? 0 : Math.min(Math.max(intVal(filters.limit) || 50, 10), 100);

  const selectColsSql = selectedCols
    .map((c) => `${c.sqlExpr} AS \`${c.key}\``)
    .join(',\n          ');

  const aggPromise = runBqQuery(
    bigquery,
    `SELECT COUNT(*) AS total_rows,
            ROUND(SUM(COALESCE(montante_em_mi, 0)), 2) AS total_mi,
            ROUND(SUM(COALESCE(valor_moeda_objeto, 0)), 2) AS total_vmo
     FROM ${VW_CAPEX_TABLE}
     WHERE ${whereSql}`,
    params
  );

  const samplePromise = skipRows
    ? Promise.resolve([])
    : runBqQuery(
        bigquery,
        `SELECT ${selectColsSql}
         FROM ${VW_CAPEX_TABLE}
         WHERE ${whereSql}
         ORDER BY data_lancamento DESC, ABS(COALESCE(montante_em_mi, 0)) DESC
         LIMIT @rowLimit`,
        { ...params, rowLimit: limit }
      );

  const [aggRows, sampleRows] = await Promise.all([aggPromise, samplePromise]);

  const agg = aggRows[0] || {};
  const cleanedRows = sampleRows.map((raw) => {
    const out: Record<string, string | number | null> = {};
    for (const col of selectedCols) {
      const val = raw[col.key];
      if (col.isNumeric) {
        out[col.key] = val === null || val === undefined ? null : numVal(val);
      } else {
        out[col.key] = val === null || val === undefined ? '' : strClean(val);
      }
    }
    return out;
  });

  return {
    totalRows: intVal(agg.total_rows),
    totalMontanteMi: numVal(agg.total_mi),
    totalValorMoedaObjeto: numVal(agg.total_vmo),
    columns: selectedCols.map((c) => ({
      key: c.key,
      label: c.label,
      isNumeric: Boolean(c.isNumeric),
    })),
    rows: cleanedRows,
  };
}

export const MAX_CAPEX_XLSX_ROWS = 150000;

export async function countCapexFilteredRows(
  bigquery: BigQuery,
  filters: CapexCustomQueryParams
): Promise<number> {
  const { whereSql, params } = buildCapexWhere(filters);
  const rows = await runBqQuery(
    bigquery,
    `SELECT COUNT(*) AS total_rows FROM ${VW_CAPEX_TABLE} WHERE ${whereSql}`,
    params
  );
  return intVal(rows[0]?.total_rows);
}

export async function exportCapexXlsxBuffer(
  bigquery: BigQuery,
  filters: CapexCustomQueryParams
): Promise<{ buffer: Buffer; rowCount: number }> {
  const { whereSql, params } = buildCapexWhere(filters);
  const selectedCols = resolveSelectedColumns(filters.columns);

  const totalRows = await countCapexFilteredRows(bigquery, filters);
  if (totalRows > MAX_CAPEX_XLSX_ROWS) {
    throw new Error(
      `A seleção retornou ${totalRows.toLocaleString('pt-BR')} linhas (limite para Excel .xlsx: ${MAX_CAPEX_XLSX_ROWS.toLocaleString('pt-BR')}). Refine os filtros ou selecione o formato CSV.`
    );
  }

  const selectColsSql = selectedCols
    .map((c) => `${c.sqlExpr} AS \`${c.key}\``)
    .join(',\n    ');

  const query = `
    SELECT ${selectColsSql}
    FROM ${VW_CAPEX_TABLE}
    WHERE ${whereSql}
    ORDER BY anomes, data_lancamento DESC, n_documento
  `;

  const rows = await queryBigQueryFast(bigquery, query, params);
  const cleanedRows = rows.map((row) => {
    const out: Record<string, unknown> = {};
    for (const col of selectedCols) {
      const val = row[col.key];
      if (col.isNumeric) {
        out[col.label] = val === null || val === undefined ? null : numVal(val);
      } else {
        out[col.label] = val === null || val === undefined ? '' : strClean(val);
      }
    }
    return out;
  });

  const safeRows =
    cleanedRows.length > 0
      ? cleanedRows
      : [{ Mensagem: 'Nenhum registro CAPEX encontrado para os filtros aplicados.' }];

  const buffer = await buildFastXlsxBuffer(safeRows, 'CAPEX_SAP');
  return { buffer, rowCount: cleanedRows.length };
}

function escapeCsvCell(val: unknown, isNumeric?: boolean): string {
  if (val === null || val === undefined) return '';
  if (isNumeric) {
    const n = Number(val);
    if (!Number.isFinite(n)) return '';
    return String(n).replace('.', ',');
  }
  const s = strClean(val).replace(/[\r\n]+/g, ' ');
  if (s.includes(';') || s.includes('"')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function createCapexCsvStream(
  bigquery: BigQuery,
  filters: CapexCustomQueryParams
) {
  const { whereSql, params } = buildCapexWhere(filters);
  const selectedCols = resolveSelectedColumns(filters.columns);

  const selectColsSql = selectedCols
    .map((c) => `${c.sqlExpr} AS \`${c.key}\``)
    .join(',\n    ');

  const query = `
    SELECT ${selectColsSql}
    FROM ${VW_CAPEX_TABLE}
    WHERE ${whereSql}
    ORDER BY anomes, data_lancamento DESC, n_documento
  `;

  const headerLine = selectedCols.map((c) => escapeCsvCell(c.label)).join(';') + '\r\n';
  const stream = bigquery.createQueryStream({
    query,
    params: Object.keys(params).length > 0 ? params : undefined,
    location: 'southamerica-east1',
  });

  return {
    headerLine,
    selectedCols,
    stream,
    formatRow: (row: Record<string, unknown>) =>
      selectedCols.map((col) => escapeCsvCell(row[col.key], col.isNumeric)).join(';') + '\r\n',
  };
}

// Limite por parte CSV em 95 MB para ficar sempre abaixo do teto de 100 MB
export const MAX_CAPEX_CSV_PART_BYTES = 95 * 1024 * 1024;
const CAPEX_EXPORT_BASE_DIR = '/tmp/capex-exports';
const EXPORT_JOB_TTL_MS = 20 * 60 * 1000;

export interface CapexExportPartInfo {
  index: number;
  fileName: string;
  tempPath: string;
  sizeBytes: number;
  rowCount: number;
}

export type CapexExportJobStatus =
  | 'counting'
  | 'generating'
  | 'ready'
  | 'error'
  | 'cancelled';

export interface CapexExportJobState {
  jobId: string;
  status: CapexExportJobStatus;
  phaseLabel: string;
  totalRows: number;
  processedRows: number;
  totalBytesWritten: number;
  partsCount: number;
  percent: number;
  parts: CapexExportPartInfo[];
  errorMessage?: string;
  createdAt: number;
  expiresAt: number;
  cancelled: boolean;
}

const capexExportJobs = new Map<string, CapexExportJobState>();

function cleanupExpiredCapexExportJobs() {
  const now = Date.now();
  for (const [id, job] of capexExportJobs.entries()) {
    if (job.expiresAt <= now) {
      capexExportJobs.delete(id);
      const dir = path.join(CAPEX_EXPORT_BASE_DIR, id);
      fs.rm(dir, { recursive: true, force: true }, () => {});
    }
  }
}

export function getCapexExportJob(jobId: string): CapexExportJobState | null {
  if (!/^[a-f0-9-]+$/i.test(jobId)) return null;
  const job = capexExportJobs.get(jobId);
  if (!job) return null;
  return job;
}

export function cancelCapexExportJob(jobId: string): boolean {
  const job = getCapexExportJob(jobId);
  if (!job) return false;
  job.cancelled = true;
  if (job.status === 'counting' || job.status === 'generating') {
    job.status = 'cancelled';
    job.phaseLabel = 'Exportação cancelada pelo usuário.';
  }
  return true;
}

async function openCsvPartStream(
  filePath: string,
  headerBuffer: Buffer
): Promise<{ ws: fs.WriteStream; initialBytes: number }> {
  const ws = fs.createWriteStream(filePath);
  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', reject);
  });
  await writeChunkToStream(ws, headerBuffer);
  return { ws, initialBytes: headerBuffer.byteLength };
}

function writeChunkToStream(ws: fs.WriteStream, chunk: Buffer | string): Promise<void> {
  return new Promise((resolve, reject) => {
    const ok = ws.write(chunk, (err) => {
      if (err) reject(err);
    });
    if (ok) {
      resolve();
    } else {
      ws.once('drain', resolve);
      ws.once('error', reject);
    }
  });
}

function closeWriteStream(ws: fs.WriteStream): Promise<void> {
  return new Promise((resolve, reject) => {
    ws.end(() => resolve());
    ws.once('error', reject);
  });
}

async function runCapexCsvExportJob(
  bigquery: BigQuery,
  filters: CapexCustomQueryParams,
  job: CapexExportJobState
) {
  const jobDir = path.join(CAPEX_EXPORT_BASE_DIR, job.jobId);
  fs.mkdirSync(jobDir, { recursive: true });

  let activeWs: fs.WriteStream | null = null;

  try {
    const { whereSql, params } = buildCapexWhere(filters);
    const selectedCols = resolveSelectedColumns(filters.columns);

    job.status = 'counting';
    job.phaseLabel = 'Contando registros selecionados no BigQuery...';
    const totalRows = await countCapexFilteredRows(bigquery, filters);
    if (job.cancelled) return;

    job.totalRows = totalRows;
    job.status = 'generating';
    job.phaseLabel =
      totalRows > 0
        ? 'Executando consulta no BigQuery...'
        : 'Gerando arquivo CSV...';

    const selectColsSql = selectedCols
      .map((c) => `${c.sqlExpr} AS \`${c.key}\``)
      .join(',\n    ');

    const orderClause =
      totalRows <= 500_000
        ? 'ORDER BY anomes, data_lancamento DESC, n_documento'
        : '';

    const query = `
      SELECT ${selectColsSql}
      FROM ${VW_CAPEX_TABLE}
      WHERE ${whereSql}
      ${orderClause}
    `;

    const headerLine =
      '\uFEFF' + selectedCols.map((c) => escapeCsvCell(c.label)).join(';') + '\r\n';
    const headerBuffer = Buffer.from(headerLine, 'utf8');

    const formatRow = (row: Record<string, unknown>) =>
      selectedCols.map((col) => escapeCsvCell(row[col.key], col.isNumeric)).join(';') + '\r\n';

    const rawParts: { tempPath: string; sizeBytes: number; rowCount: number }[] = [];
    let partIndex = 1;
    let currentPartPath = path.join(jobDir, `part_${String(partIndex).padStart(3, '0')}.csv`);
    let { ws, initialBytes } = await openCsvPartStream(currentPartPath, headerBuffer);
    activeWs = ws;
    let currentPartBytes = initialBytes;
    let currentPartRows = 0;
    job.partsCount = 1;
    job.totalBytesWritten = initialBytes;

    const flushBatchRows = async (rows: Record<string, unknown>[]) => {
      if (job.cancelled || rows.length === 0) return;

      let pendingChunks: Buffer[] = [];
      let pendingBytes = 0;

      const commitPending = async () => {
        if (pendingChunks.length === 0) return;
        await writeChunkToStream(activeWs!, Buffer.concat(pendingChunks, pendingBytes));
        pendingChunks = [];
        pendingBytes = 0;
      };

      for (const row of rows) {
        if (job.cancelled) return;
        const lineBuf = Buffer.from(formatRow(row), 'utf8');

        // Se adicionar esta linha ultrapassar 95 MB na parte atual (e já houver linhas nela), abre nova parte
        if (
          currentPartRows > 0 &&
          currentPartBytes + pendingBytes + lineBuf.byteLength > MAX_CAPEX_CSV_PART_BYTES
        ) {
          await commitPending();
          await closeWriteStream(activeWs!);
          rawParts.push({
            tempPath: currentPartPath,
            sizeBytes: currentPartBytes,
            rowCount: currentPartRows,
          });

          partIndex += 1;
          currentPartPath = path.join(jobDir, `part_${String(partIndex).padStart(3, '0')}.csv`);
          const opened = await openCsvPartStream(currentPartPath, headerBuffer);
          activeWs = opened.ws;
          currentPartBytes = opened.initialBytes;
          currentPartRows = 0;
          job.partsCount = partIndex;
          job.totalBytesWritten += opened.initialBytes;
        }

        pendingChunks.push(lineBuf);
        pendingBytes += lineBuf.byteLength;
        currentPartBytes += lineBuf.byteLength;
        currentPartRows += 1;
        job.totalBytesWritten += lineBuf.byteLength;
        job.processedRows += 1;

        if (pendingBytes >= 512 * 1024) {
          await commitPending();
        }
      }

      await commitPending();
      job.percent =
        job.totalRows > 0
          ? Math.min(99, Math.round((job.processedRows / job.totalRows) * 100))
          : 99;
      job.phaseLabel =
        job.partsCount > 1
          ? `Gerando CSV · Parte ${job.partsCount} (${job.processedRows.toLocaleString('pt-BR')} de ${job.totalRows.toLocaleString('pt-BR')} linhas)`
          : `Gerando CSV (${job.processedRows.toLocaleString('pt-BR')} de ${job.totalRows.toLocaleString('pt-BR')} linhas)`;
    };

    if (totalRows > 0) {
      const bqOptions: { query: string; params?: Record<string, unknown>; location?: string } = {
        query,
        location: 'southamerica-east1',
      };
      if (Object.keys(params).length > 0) {
        bqOptions.params = params;
      }

      let bqJob;
      try {
        [bqJob] = await bigquery.createQueryJob(bqOptions);
      } catch {
        delete bqOptions.location;
        [bqJob] = await bigquery.createQueryJob(bqOptions);
      }

      if (job.cancelled) {
        await closeWriteStream(activeWs);
        return;
      }

      job.phaseLabel = `Lendo dados do BigQuery (${totalRows.toLocaleString('pt-BR')} linhas)...`;

      const CHUNK_SIZE = 10000;
      const [firstPage, , firstResp] = await bqJob.getQueryResults({
        maxResults: CHUNK_SIZE,
        autoPaginate: false,
      });

      const actualTotal = Number(
        (firstResp as { totalRows?: string | number })?.totalRows || totalRows
      );
      if (actualTotal > 0) {
        job.totalRows = actualTotal;
      }

      await flushBatchRows(firstPage as Record<string, unknown>[]);

      const dest = bqJob.metadata?.configuration?.query?.destinationTable as
        | { projectId: string; datasetId: string; tableId: string }
        | undefined;

      if (!job.cancelled && job.processedRows < job.totalRows) {
        if (dest && dest.datasetId && dest.tableId) {
          const destTable = bigquery
            .dataset(dest.datasetId, { projectId: dest.projectId })
            .table(dest.tableId);

          const starts: number[] = [];
          for (let start = firstPage.length; start < job.totalRows; start += CHUNK_SIZE) {
            starts.push(start);
          }

          // Ondas de 4 leituras paralelas mantêm uso de memória baixo e velocidade alta
          const WAVE_SIZE = 4;
          for (let w = 0; w < starts.length; w += WAVE_SIZE) {
            if (job.cancelled) break;
            const waveStarts = starts.slice(w, w + WAVE_SIZE);
            const waveResults = await Promise.all(
              waveStarts.map(async (startOffset) => {
                const expected = Math.min(CHUNK_SIZE, job.totalRows - startOffset);
                const collected: Record<string, unknown>[] = [];
                while (collected.length < expected) {
                  if (job.cancelled) break;
                  const remaining = expected - collected.length;
                  const [chunkRows] = await destTable.getRows({
                    startIndex: String(startOffset + collected.length),
                    maxResults: remaining,
                    autoPaginate: false,
                  });
                  if (!chunkRows || chunkRows.length === 0) break;
                  for (const r of chunkRows) {
                    collected.push(r as Record<string, unknown>);
                  }
                }
                return collected;
              })
            );

            for (const batch of waveResults) {
              if (job.cancelled) break;
              await flushBatchRows(batch);
            }
          }
        } else {
          const [allRows] = await bqJob.getQueryResults({ autoPaginate: true });
          const remainingRows = (allRows as Record<string, unknown>[]).slice(firstPage.length);
          await flushBatchRows(remainingRows);
        }
      }
    }

    if (job.cancelled) {
      await closeWriteStream(activeWs);
      activeWs = null;
      fs.rm(jobDir, { recursive: true, force: true }, () => {});
      return;
    }

    await closeWriteStream(activeWs);
    activeWs = null;
    rawParts.push({
      tempPath: currentPartPath,
      sizeBytes: currentPartBytes,
      rowCount: currentPartRows,
    });

    const totalParts = rawParts.length;
    job.parts = rawParts.map((p, idx) => ({
      index: idx,
      fileName:
        totalParts === 1
          ? 'CAPEX_SAP_Personalizado.csv'
          : `CAPEX_SAP_Personalizado_parte_${idx + 1}_de_${totalParts}.csv`,
      tempPath: p.tempPath,
      sizeBytes: p.sizeBytes,
      rowCount: p.rowCount,
    }));
    job.partsCount = totalParts;
    job.percent = 100;
    job.status = 'ready';
    job.phaseLabel =
      totalParts === 1
        ? 'Arquivo CSV pronto para download.'
        : `${totalParts} partes CSV prontas para download.`;
    job.expiresAt = Date.now() + EXPORT_JOB_TTL_MS;
  } catch (err: unknown) {
    if (activeWs) {
      try {
        activeWs.destroy();
      } catch {}
    }
    if (!job.cancelled) {
      job.status = 'error';
      job.errorMessage =
        err instanceof Error ? err.message : 'Falha ao gerar arquivo CSV do CAPEX.';
      job.phaseLabel = 'Erro na exportação CSV.';
    }
    fs.rm(jobDir, { recursive: true, force: true }, () => {});
  }
}

export function startCapexCsvExportJob(
  bigquery: BigQuery,
  filters: CapexCustomQueryParams
): CapexExportJobState {
  cleanupExpiredCapexExportJobs();

  const jobId = randomUUID();
  const now = Date.now();
  const job: CapexExportJobState = {
    jobId,
    status: 'counting',
    phaseLabel: 'Iniciando preparação do CSV...',
    totalRows: 0,
    processedRows: 0,
    totalBytesWritten: 0,
    partsCount: 1,
    percent: 0,
    parts: [],
    createdAt: now,
    expiresAt: now + EXPORT_JOB_TTL_MS,
    cancelled: false,
  };

  capexExportJobs.set(jobId, job);

  // Executa de forma assíncrona em background para responder imediatamente com o jobId
  void runCapexCsvExportJob(bigquery, filters, job);

  return job;
}
