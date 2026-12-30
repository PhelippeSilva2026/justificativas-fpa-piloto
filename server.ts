import express, { Request, Response } from 'express';
import {
  EDITABLE_JUSTIFICATION_PERIOD,
  requiresExactJustifications,
  exactPeriodJustifications,
  isPeriodEditableForCompany,
  formatEditablePeriodsLabel,
} from './src/utils/reportingPeriod';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { createHash } from 'crypto';
import { EventEmitter } from 'events';
import dotenv from 'dotenv';
import { GoogleAuth } from 'google-auth-library';
import { BigQuery } from '@google-cloud/bigquery';
import { Storage } from '@google-cloud/storage';
import { Pool } from 'pg';
import {
  generateExecutiveWordReport,
  type FinancialReportRow,
  type PhysicalReportRow,
  type ReportCompanyId,
} from './server/wordReport';
import { buildFastXlsxBuffer, queryBigQueryFast } from './server/excelExport';
import { buildGroundedAgentPrompt, normalizeAgentReplyMarkdown } from './server/chatAgentPolicy';
import { buildChatArtifact, extractAttachmentContext, requestedArtifactFormat, type ChatFilePayload } from './server/chatArtifacts';
import { classifyAgentRoute } from './server/aiRouter';
import { callClaudeAgent, isClaudeConfigured } from './server/claudeAgent';
import { stripDeckSpec } from './server/dynamicDeck';
import {
  exportEnergyExcelBuffer,
  getEnergyDashboardData,
  getEnergyFilterOptions,
  getEnergyLedgerPage,
  getEnergyUfDrilldown,
  type EnergyFilterParams,
} from './server/energyAnalytics';
import {
  exportRealEstateDeparaRulesBuffer,
  exportRealEstateExcelBuffer,
  exportRealEstateExcelModelBuffer,
  getRealEstateDashboardData,
  getRealEstateExcelModelData,
  getRealEstateFilterOptions,
  getRealEstateLedgerPage,
  getRealEstateUfDrilldown,
  type RealEstateFilterParams,
} from './server/realEstateAnalytics';
import {
  exportLegalExcelBuffer,
  getLegalDashboardData,
  getLegalFilterOptions,
  getLegalLedgerPage,
  parseAnomesList,
  type LegalFilterParams,
} from './server/legalAnalytics';
import {
  appendLtvUploadChunk,
  deleteLtvFileSlot,
  exportLtvCommissionExcelBuffer,
  finalizeLtvChunkUpload,
  getLtvSheetPreview,
  getLtvState,
  importLtvFileBuffer,
  isValidLtvSlot,
  isValidUploadId,
} from './server/ltvAnalytics';
import {
  exportLtvExecutiveExcelBuffer,
  getLtvExecutiveDashboard,
  syncComissaoResumoCsvToGcs,
} from './server/ltvGcpDashboard';
import {
  exportPlanFinExcelBuffer,
  getPlanFinDashboardData,
  getPlanFinFilterOptions,
  type PlanFinFilterParams,
} from './server/planFinAnalytics';
import { buildPlanFinJustifications } from './server/planFinJustifications';
import {
  exportB2bExcelBuffer,
  getB2bDashboardData,
  getB2bFilterOptions,
  getB2bLedgerPage,
  type B2bFilterParams,
  type B2bHrMode,
} from './server/b2bAnalytics';
import {
  exportIfrs16ExcelBuffer,
  getIfrs16DashboardData,
  type Ifrs16FilterParams,
} from './server/ifrs16Analytics';
import {
  exportRhExcelBuffer,
  getRhDashboardData,
  importRhWorkbookBuffer,
  type RhFilterParams,
} from './server/rhAnalytics';
import {
  cancelCapexExportJob,
  createCapexCsvStream,
  getCapexBuilderOptions,
  getCapexExecutiveData,
  getCapexExportJob,
  previewCapexCustomReport,
  startCapexCsvExportJob,
  type CapexCustomQueryParams,
} from './server/capexAnalytics';
import {
  buildAccessLogsCsv,
  changeAdminPassword,
  checkAndRecordAuthRateLimit,
  clearAuthRateLimit,
  extractClientIp,
  flushAccessAnalyticsNow,
  getAccessAnalyticsSummary,
  getAdminAuthStatus,
  getWhoAmI,
  identifyVisitorByVisitorId,
  initAccessAnalytics,
  issueAdminToken,
  recordAccessEvent,
  setupInitialAdminPassword,
  verifyAdminBearerToken,
  verifyAdminPassword,
} from './server/accessAnalytics';
import {
  buildUpdatedJustificationPayload,
  flattenJustificationSnapshot,
  resolveJustificationAuditContext,
} from './server/justificationAudit';

dotenv.config();
EventEmitter.defaultMaxListeners = 100;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

app.use(express.json({ limit: '50mb' }));

// Carregar credenciais padrão da Service Account salvas no servidor
let defaultCredentials: Record<string, unknown> | null = null;
const keyFilePath = path.join(process.cwd(), 'server', 'service-account.json');

function loadDefaultCredentials(): Record<string, unknown> | null {
  if (defaultCredentials) return defaultCredentials;
  try {
    if (fs.existsSync(keyFilePath)) {
      defaultCredentials = JSON.parse(fs.readFileSync(keyFilePath, 'utf-8'));
      console.log(
        '[Server] Service Account padrão carregada com sucesso de /server/service-account.json:',
        (defaultCredentials as { client_email?: string })?.client_email
      );
      return defaultCredentials;
    }
  } catch (e) {
    console.warn('Erro ao ler /server/service-account.json:', e);
  }

  if (process.env.GCP_SERVICE_ACCOUNT_KEY) {
    try {
      defaultCredentials = JSON.parse(process.env.GCP_SERVICE_ACCOUNT_KEY);
      console.log(
        '[Server] Service Account padrão carregada da variável segura GCP_SERVICE_ACCOUNT_KEY:',
        (defaultCredentials as { client_email?: string })?.client_email
      );
      return defaultCredentials;
    } catch (e) {
      console.warn('Erro ao interpretar GCP_SERVICE_ACCOUNT_KEY:', e);
    }
  }
  return null;
}

function persistDefaultCredentials(rawCreds: unknown) {
  if (!rawCreds) return;
  let parsed: Record<string, unknown> | null = null;
  if (typeof rawCreds === 'string' && rawCreds.trim()) {
    try {
      parsed = JSON.parse(rawCreds);
    } catch {
      return;
    }
  } else if (typeof rawCreds === 'object' && !Array.isArray(rawCreds)) {
    parsed = rawCreds as Record<string, unknown>;
  }
  if (!parsed || !parsed.private_key || !parsed.client_email) return;

  defaultCredentials = parsed;
  try {
    const dir = path.dirname(keyFilePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(keyFilePath, JSON.stringify(parsed, null, 2), 'utf-8');
    console.log(
      '[Server] Service Account salva em /server/service-account.json:',
      String(parsed.client_email)
    );
  } catch (err) {
    console.warn('[Server] Não foi possível salvar /server/service-account.json:', err);
  }
}

loadDefaultCredentials();

// Helper para instanciar cliente BigQuery com credenciais dinâmicas ou de ambiente
function getBigQueryClient(options: { projectId?: string; credentials?: unknown; credentialsJson?: unknown }) {
  let credentialsObj = options.credentials || options.credentialsJson;
  if (typeof credentialsObj === 'string' && credentialsObj.trim()) {
    try {
      credentialsObj = JSON.parse(credentialsObj);
    } catch (e) {
      console.warn('Aviso: credenciais não são JSON válido', e);
    }
  }

  // Se não foi enviado no corpo da requisição, usa a Service Account padrão do servidor
  const activeDefaultCreds = loadDefaultCredentials();
  if (!credentialsObj && activeDefaultCreds) {
    credentialsObj = activeDefaultCreds;
  }

  const clientConfig: Record<string, unknown> = {};

  if (credentialsObj && typeof credentialsObj === 'object') {
    clientConfig.credentials = credentialsObj;
    const credProject = (credentialsObj as Record<string, unknown>).project_id;
    if (credProject) {
      clientConfig.projectId = options.projectId && options.projectId.trim() ? options.projectId.trim() : String(credProject);
    }
  }

  if (!clientConfig.projectId && options.projectId && options.projectId.trim()) {
    clientConfig.projectId = options.projectId.trim();
  }

  if (!clientConfig.credentials && process.env.GCP_SERVICE_ACCOUNT_KEY) {
    try {
      const parsedEnvCred = JSON.parse(process.env.GCP_SERVICE_ACCOUNT_KEY);
      clientConfig.credentials = parsedEnvCred;
      if (!clientConfig.projectId && parsedEnvCred.project_id) {
        clientConfig.projectId = parsedEnvCred.project_id;
      }
    } catch {
      console.warn('Não foi possível fazer parse de GCP_SERVICE_ACCOUNT_KEY');
    }
  }

  if (!clientConfig.projectId && process.env.GCP_PROJECT_ID) {
    clientConfig.projectId = process.env.GCP_PROJECT_ID;
  }

  return new BigQuery(clientConfig);
}

// Helper para formatar erros do BigQuery de forma amigável
function formatBigQueryError(error: unknown, projectId?: string) {
  const err = error as Error;
  const rawMsg = err.message || '';

  if (rawMsg.includes('651648292546') || rawMsg.includes('has not been used in project') || rawMsg.includes('is disabled')) {
    const isHostProject = rawMsg.includes('651648292546');
    return {
      message: isHostProject
        ? 'A conexão tentou autenticar usando a conta padrão do contêiner (651648292546) porque nenhuma Chave de Service Account (JSON) foi informada.'
        : `A BigQuery API está desativada no projeto '${projectId || 'informado'}'.`,
      detail: isHostProject
        ? 'Para acessar seus dados corporativos no GCP (ex: projeto V.tal / NIO Fibra), carregue o arquivo .json da Chave da Conta de Serviço (Service Account) com permissões "BigQuery Data Viewer" e "BigQuery Job User", ou use a aba "Colar Dados do BigQuery (JSON/CSV)".'
        : 'É necessário ativar a BigQuery API no console do Google Cloud.',
      enableApiUrl: `https://console.developers.google.com/apis/api/bigquery.googleapis.com/overview?project=${projectId || '651648292546'}`,
      isMissingCredentials: isHostProject,
    };
  }

  if (rawMsg.includes('Access Denied') || rawMsg.includes('Permission') || rawMsg.includes('403')) {
    return {
      message: 'Permissão negada no BigQuery.',
      detail: 'Verifique se a Service Account possui os papéis: "BigQuery Data Viewer" (roles/bigquery.dataViewer) e "BigQuery Job User" (roles/bigquery.jobUser).',
      enableApiUrl: null,
      isMissingCredentials: false,
    };
  }

  if (rawMsg.includes('Not found: Dataset') || rawMsg.includes('Not found: Table')) {
    return {
      message: 'Tabela ou Dataset não encontrado no BigQuery.',
      detail: 'Confirme se o Project ID, Dataset ID e Table ID digitados existem e se estão na mesma região (US, southamerica-east1, etc).',
      enableApiUrl: null,
      isMissingCredentials: false,
    };
  }

  return {
    message: rawMsg || 'Falha ao comunicar com o Google Cloud BigQuery.',
    detail: 'Verifique os parâmetros informados e se a conta possui acesso.',
    enableApiUrl: null,
    isMissingCredentials: false,
  };
}

// -------------------------------------------------------------
// Rota 1: Testar Conexão BigQuery
// -------------------------------------------------------------
app.post('/api/gcp/bigquery/test', async (req: Request, res: Response) => {
  const { projectId, credentials, credentialsJson, datasetId, tableId, location } = req.body;
  const creds = credentials || credentialsJson;

  try {
    const bigquery = getBigQueryClient({ projectId, credentials: creds });

    // Se informou dataset e tabela, busca metadados
    if (datasetId && tableId) {
      const dataset = bigquery.dataset(datasetId.trim());
      const table = dataset.table(tableId.trim());
      const [metadata] = await table.getMetadata();
      const schemaFields = metadata.schema?.fields || [];
      if (creds) persistDefaultCredentials(creds);

      return res.json({
        success: true,
        message: `Tabela '${tableId}' encontrada com sucesso no GCP BigQuery!`,
        numRows: metadata.numRows,
        numBytes: metadata.numBytes,
        fields: schemaFields.map((f: { name: string; type: string }) => ({
          name: f.name,
          type: f.type,
        })),
      });
    }

    // Caso contrário lista datasets para validar credenciais
    const [datasets] = await bigquery.getDatasets({ maxResults: 10 });
    if (creds) persistDefaultCredentials(creds);
    return res.json({
      success: true,
      message: 'Conexão com Google Cloud Platform BigQuery estabelecida com sucesso!',
      datasets: datasets.map((d) => d.id),
    });
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, projectId);
    console.error('Erro ao conectar BigQuery:', error);
    return res.status(400).json({
      success: false,
      message: formatted.message,
      detail: formatted.detail,
      enableApiUrl: formatted.enableApiUrl,
      isMissingCredentials: formatted.isMissingCredentials,
    });
  }
});

// -------------------------------------------------------------
// Rota 2: Executar Consulta BigQuery e Retornar Linhas
// -------------------------------------------------------------
app.post('/api/gcp/bigquery/query', async (req: Request, res: Response) => {
  const { projectId, credentials, credentialsJson, datasetId, tableId, customQuery, filterMonth, location } = req.body;
  const creds = credentials || credentialsJson;

  try {
    const bigquery = getBigQueryClient({ projectId, credentials: creds });

    let query = (customQuery || '').trim();

    if (!query) {
      if (!datasetId || !tableId) {
        return res.status(400).json({
          success: false,
          message: 'Informe o dataset e a tabela ou uma query SQL personalizada do BigQuery.',
        });
      }

      const pId = projectId || bigquery.projectId;
      const fullTable = pId ? `\`${pId}.${datasetId}.${tableId}\`` : `\`${datasetId}.${tableId}\``;

      let colNames: string[] = [];
      try {
        const dataset = bigquery.dataset(datasetId.trim());
        const table = dataset.table(tableId.trim());
        const [metadata] = await table.getMetadata();
        colNames = (metadata.schema?.fields || []).map((f: { name: string }) => f.name.toLowerCase());
      } catch (e) {
        console.warn('Não foi possível inspecionar colunas da tabela:', e);
      }

      const hasDiretoria = colNames.includes('diretoria_nio');
      const hasArea = colNames.includes('area_nio');
      const hasN3 = colNames.includes('nio_n3');
      const hasAnoMes = colNames.includes('anomes');
      const hasTipo = colNames.includes('tipo');
      const hasValor = colNames.includes('valor');

      // Se a tabela possui as colunas estruturadas do NIO (ex: DRE_FINAL_EXECUTIVA),
      // fazemos GROUP BY para garantir 100% de todas as Diretorias, Áreas e N3 de todos os meses,
      // sem truncamento por limites arbitrários de linhas detalhadas.
      if (hasDiretoria && hasArea && hasN3 && hasAnoMes && hasTipo && hasValor) {
        const hasN1 = colNames.includes('nio_n1');
        const hasN2 = colNames.includes('nio_n2');
        const hasResponsavel = colNames.includes('responsavel_nio');
        const hasBpFinanceiro = colNames.includes('ponto_focal_financeiro_nio');
        // A NIO usa exclusivamente RESPONSAVEL_NIO; não misturar ponto focal ou colunas corporativas.
        const respCol = hasResponsavel
          ? 'TRIM(COALESCE(NULLIF(RESPONSAVEL_NIO, ""), "-")) AS RESPONSAVEL_NIO'
          : '"-" AS RESPONSAVEL_NIO';
        const bpCol = hasBpFinanceiro
          ? 'TRIM(COALESCE(NULLIF(PONTO_FOCAL_FINANCEIRO_NIO, ""), "-")) AS PONTO_FOCAL_FINANCEIRO_NIO'
          : '"-" AS PONTO_FOCAL_FINANCEIRO_NIO';

        const n1Col = hasN1 ? 'COALESCE(NIO_N1, "Custos & Despesas")' : '"Custos & Despesas"';
        const n2Col = hasN2 ? 'COALESCE(NIO_N2, "Operacional")' : '"Operacional"';

        query = `
          SELECT
            TRIM(COALESCE(DIRETORIA_NIO, 'Diretoria Geral')) AS DIRETORIA_NIO,
            TRIM(COALESCE(AREA_NIO, 'Área Geral')) AS AREA_NIO,
            ${respCol},
            ${bpCol},
            TRIM(${n1Col}) AS NIO_N1,
            TRIM(${n2Col}) AS NIO_N2,
            TRIM(COALESCE(NIO_N3, 'Item DRE')) AS NIO_N3,
            TRIM(CAST(anomes AS STRING)) AS anomes,
            TRIM(CAST(TIPO AS STRING)) AS TIPO,
            ROUND(SUM(SAFE_CAST(valor AS FLOAT64)), 2) AS valor
          FROM ${fullTable}
          WHERE DIRETORIA_NIO IS NOT NULL
            AND AREA_NIO IS NOT NULL
            AND NIO_N3 IS NOT NULL
            AND TRIM(UPPER(NIVEL_0)) IN ('BAU', 'NEW BUSINESS', 'SPECIAL PROJECTS')
          GROUP BY 1, 2, 3, 4, 5, 6, 7, 8, 9
          ORDER BY NIO_N1, DIRETORIA_NIO, AREA_NIO, NIO_N3
        `;
      } else {
        let whereClause = '';
        if (filterMonth && filterMonth.trim()) {
          const cleanDigits = filterMonth.trim().replace(/[^0-9]/g, '');
          const monthStr = filterMonth.trim();
          const matchedCol = ['anomes_norm', 'anomes', 'mes_ano', 'mes_referencia', 'mes', 'periodo', 'dt_execucao'].find((c) =>
            colNames.includes(c)
          );
          if (matchedCol) {
            whereClause = ` WHERE CAST(${matchedCol} AS STRING) = '${monthStr}' OR CAST(${matchedCol} AS STRING) = '${cleanDigits}' OR CAST(${matchedCol} AS STRING) LIKE '%${cleanDigits}%'`;
          }
        }
        query = `SELECT * FROM ${fullTable}${whereClause} LIMIT 100000`;
      }
    }

    // Só passa location se o usuário tiver explicitamente definido (ex: southamerica-east1 ou US)
    // Deixar sem location permite ao BigQuery inferir a região correta da tabela
    const jobOptions: { query: string; location?: string } = { query };
    if (location && location.trim()) {
      jobOptions.location = location.trim();
    }

    const [job] = await bigquery.createQueryJob(jobOptions);
    const [rows] = await job.getQueryResults();

    // Desempacotar tipos especiais do BigQuery (BigQueryDate, BigQueryNumeric, BigQueryDatetime etc.)
    const cleanRows = rows.map((row: Record<string, unknown>) => {
      const clean: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(row)) {
        if (v !== null && typeof v === 'object' && 'value' in v) {
          clean[k] = (v as { value: unknown }).value;
        } else if (v instanceof Date) {
          clean[k] = v.toISOString();
        } else {
          clean[k] = v;
        }
      }
      return clean;
    });

    console.log(`[BigQuery] Consulta executada com sucesso. Total de linhas: ${cleanRows.length}`);
    if (cleanRows.length > 0) {
      console.log('[BigQuery] Amostra da primeira linha:', JSON.stringify(cleanRows[0]));
    }

    if (creds) persistDefaultCredentials(creds);

    return res.json({
      success: true,
      queryExecuted: query,
      totalRows: cleanRows.length,
      rows: cleanRows,
    });
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, projectId);
    console.error('Erro na query BigQuery:', error);
    return res.status(400).json({
      success: false,
      message: formatted.message,
      detail: formatted.detail,
      enableApiUrl: formatted.enableApiUrl,
      isMissingCredentials: formatted.isMissingCredentials,
    });
  }
});

// -------------------------------------------------------------
// Rota 2.0: Salvar e Validar Service Account Padrão no Servidor
// -------------------------------------------------------------
app.post('/api/gcp/credentials', async (req: Request, res: Response) => {
  const { credentials, credentialsJson } = req.body || {};
  const rawCreds = credentials || credentialsJson;

  let parsed: Record<string, unknown> | null = null;
  if (typeof rawCreds === 'string' && rawCreds.trim()) {
    try {
      parsed = JSON.parse(rawCreds);
    } catch {
      return res.status(400).json({
        success: false,
        message: 'O conteúdo enviado não é um JSON válido.',
      });
    }
  } else if (rawCreds && typeof rawCreds === 'object' && !Array.isArray(rawCreds)) {
    parsed = rawCreds as Record<string, unknown>;
  }

  if (!parsed || !parsed.private_key || !parsed.client_email) {
    return res.status(400).json({
      success: false,
      message:
        'JSON inválido para Service Account GCP (campos "client_email" e "private_key" são obrigatórios).',
    });
  }

  try {
    const projectId = String(parsed.project_id || 'vtal-fpea-prd');
    const bigquery = getBigQueryClient({ projectId, credentials: parsed });
    await bigquery.getDatasets({ maxResults: 1 });
    persistDefaultCredentials(parsed);
    autoLoadMemoryCache = null;

    return res.json({
      success: true,
      serviceAccountEmail: String(parsed.client_email),
      projectId,
    });
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, String(parsed.project_id || 'vtal-fpea-prd'));
    return res.status(400).json({
      success: false,
      message: formatted.message,
      detail: formatted.detail,
    });
  }
});

// -------------------------------------------------------------
// Rota 2.1: Obter Configuração Padrão Salva no Servidor
// -------------------------------------------------------------
app.get('/api/gcp/default-config', (req: Request, res: Response) => {
  const activeCreds = loadDefaultCredentials();
  return res.json({
    hasDefaultCredentials: !!activeCreds,
    serviceAccountEmail: (activeCreds as { client_email?: string })?.client_email || null,
    projectId: 'vtal-fpea-prd',
    datasetId: '419556',
    tableId: 'DRE_FINAL_EXECUTIVA',
  });
});

// -------------------------------------------------------------
// Rota 2.2: Carregamento Automático Direto da Tabela no Início (com cache rápido)
// -------------------------------------------------------------
let autoLoadMemoryCache: { timestamp: number; payload: Record<string, unknown> } | null = null;
let autoLoadInFlight: Promise<Record<string, unknown>> | null = null;
const AUTO_LOAD_TTL_MS = 5 * 60 * 1000; // 5 minutos

async function fetchBigQueryAutoLoadData(): Promise<Record<string, unknown>> {
  if (autoLoadInFlight) return autoLoadInFlight;

  autoLoadInFlight = (async () => {
    try {
      const projectId = 'vtal-fpea-prd';
      const datasetId = '419556';
      const tableId = 'DRE_FINAL_EXECUTIVA';
      const fullTable = '`vtal-fpea-prd.419556.DRE_FINAL_EXECUTIVA`';

      const bigquery = getBigQueryClient({
        projectId,
        credentials: defaultCredentials,
      });

      let colNames: string[] = [];
      try {
        const dataset = bigquery.dataset(datasetId);
        const table = dataset.table(tableId);
        const [metadata] = await table.getMetadata();
        colNames = (metadata.schema?.fields || []).map((f: { name: string }) => f.name.toLowerCase());
      } catch (e) {
        console.warn('[Auto-Load] Não foi possível inspecionar schema:', e);
      }

      const nioQuery = `
        SELECT
          TRIM(COALESCE(NULLIF(DIRETORIA_NIO, ''), '-')) AS DIRETORIA_NIO,
          TRIM(COALESCE(NULLIF(AREA_NIO, ''), '-')) AS AREA_NIO,
          TRIM(COALESCE(NULLIF(RESPONSAVEL_NIO, ''), '-')) AS RESPONSAVEL_NIO,
          TRIM(COALESCE(NULLIF(PONTO_FOCAL_FINANCEIRO_NIO, ''), '-')) AS PONTO_FOCAL_FINANCEIRO_NIO,
          TRIM(COALESCE(NULLIF(NIO_N1, ''), '-')) AS NIO_N1,
          TRIM(COALESCE(NULLIF(NIO_N2, ''), '-')) AS NIO_N2,
          TRIM(COALESCE(NIO_N3, 'Item DRE')) AS NIO_N3,
          TRIM(CAST(anomes AS STRING)) AS anomes,
          TRIM(CAST(TIPO AS STRING)) AS TIPO,
          ROUND(SUM(SAFE_CAST(valor AS FLOAT64)), 2) AS valor
        FROM ${fullTable}
        WHERE NIO_N3 IS NOT NULL
          AND TRIM(NIO_N3) NOT IN ('', '0', 'SEM_REGRA')
          AND TRIM(UPPER(NIVEL_0)) IN ('BAU', 'NEW BUSINESS', 'SPECIAL PROJECTS')
        GROUP BY 1, 2, 3, 4, 5, 6, 7, 8, 9
        ORDER BY NIO_N1, DIRETORIA_NIO, AREA_NIO, NIO_N3
      `;

      const corporateQuery = `
        SELECT
          '-' AS DIRETORIA_NIO,
          TRIM(COALESCE(AREA, '-')) AS AREA_NIO,
          TRIM(COALESCE(NIVEL_4, '-')) AS RESPONSAVEL_NIO,
          '-' AS PONTO_FOCAL_FINANCEIRO_NIO,
          TRIM(COALESCE(NIVEL_3, '-')) AS NIO_N1,
          TRIM(COALESCE(NIVEL_2, '-')) AS NIO_N2,
          TRIM(COALESCE(CLASSIFICACAO_FPA, 'Item DRE')) AS NIO_N3,
          TRIM(CAST(anomes AS STRING)) AS anomes,
          TRIM(CAST(TIPO AS STRING)) AS TIPO,
          ROUND(SUM(SAFE_CAST(valor AS FLOAT64)), 2) AS valor,
          CASE
            WHEN TRIM(NIVEL_2) = 'Tecto' THEN 'tecto'
            ELSE 'vtal'
          END AS COMPANY_ID
        FROM ${fullTable}
        WHERE TRIM(NIVEL_2) IN ('V.tal', 'V.tal (LTLA)', 'B2B', 'Mobile Solutions', 'UmTelecom', 'Tecto')
          AND AREA IS NOT NULL
          AND CLASSIFICACAO_FPA IS NOT NULL
          AND TRIM(UPPER(NIVEL_0)) IN ('BAU', 'NEW BUSINESS', 'SPECIAL PROJECTS')
        GROUP BY 1, 2, 3, 4, 5, 6, 7, 8, 9, 11
        ORDER BY COMPANY_ID, AREA_NIO, NIO_N3
      `;

      const runQuery = async (query: string) => {
        const [job] = await bigquery.createQueryJob({ query, location: 'southamerica-east1' }).catch(() =>
          bigquery.createQueryJob({ query })
        );
        const [rows] = await job.getQueryResults();
        return rows || [];
      };

      const [nioRows, corporateRows] = await Promise.all([
        runQuery(nioQuery),
        runQuery(corporateQuery),
      ]);

      const cleanResult = (rows: Record<string, unknown>[]) => rows.map((row: Record<string, unknown>) => {
        const clean: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(row)) {
          if (v !== null && typeof v === 'object' && 'value' in v) {
            clean[k] = (v as { value: unknown }).value;
          } else if (v instanceof Date) {
            clean[k] = v.toISOString();
          } else {
            clean[k] = v;
          }
        }
        return clean;
      });

      const cleanNioRows = cleanResult(nioRows as Record<string, unknown>[]);
      const cleanCorporateRows = cleanResult(corporateRows as Record<string, unknown>[]);
      const vtalRows = cleanCorporateRows.filter((row) => row.COMPANY_ID === 'vtal');
      const tectoRows = cleanCorporateRows.filter((row) => row.COMPANY_ID === 'tecto');

      console.log(`[Auto-Load] Sincronização concluída: NIO ${cleanNioRows.length}, V.tal ${vtalRows.length}, Tecto ${tectoRows.length}.`);

      const payload = {
        success: true,
        totalRows: cleanNioRows.length + vtalRows.length + tectoRows.length,
        rows: cleanNioRows,
        companyRows: {
          nio: cleanNioRows,
          vtal: vtalRows,
          tecto: tectoRows,
        },
        projectId,
        datasetId,
        tableId,
        connected: true,
        serviceAccountEmail: (defaultCredentials as { client_email?: string })?.client_email || null,
      };

      autoLoadMemoryCache = { timestamp: Date.now(), payload };
      try {
        const diskFile = path.join(process.cwd(), 'server', 'bucket_cache', 'bigquery_autoload_cache.json');
        fs.mkdirSync(path.dirname(diskFile), { recursive: true });
        fs.writeFileSync(diskFile, JSON.stringify(payload), 'utf-8');
      } catch {}

      return payload;
    } finally {
      autoLoadInFlight = null;
    }
  })();

  return autoLoadInFlight;
}

app.get('/api/gcp/auto-load', async (req: Request, res: Response) => {
  const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';

  if (!forceRefresh && autoLoadMemoryCache) {
    const age = Date.now() - autoLoadMemoryCache.timestamp;
    if (age > AUTO_LOAD_TTL_MS) {
      fetchBigQueryAutoLoadData().catch(() => {});
    }
    return res.json(autoLoadMemoryCache.payload);
  }

  if (!forceRefresh && !autoLoadMemoryCache) {
    try {
      const diskFile = path.join(process.cwd(), 'server', 'bucket_cache', 'bigquery_autoload_cache.json');
      if (fs.existsSync(diskFile)) {
        const cachedPayload = JSON.parse(fs.readFileSync(diskFile, 'utf-8'));
        if (cachedPayload && cachedPayload.success && cachedPayload.companyRows) {
          autoLoadMemoryCache = { timestamp: Date.now() - (AUTO_LOAD_TTL_MS / 2), payload: cachedPayload };
          fetchBigQueryAutoLoadData().catch(() => {});
          return res.json(cachedPayload);
        }
      }
    } catch {}
  }

  try {
    const payload = await fetchBigQueryAutoLoadData();
    return res.json(payload);
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[Auto-Load] Erro ao carregar base inicial:', error);
    return res.status(500).json({
      success: false,
      message: formatted.message,
      detail: formatted.detail,
    });
  }
});

// -------------------------------------------------------------
// Rota 3: Testar e Executar Consulta no GCP Cloud SQL (PostgreSQL)
// -------------------------------------------------------------
app.post('/api/gcp/cloudsql/query', async (req: Request, res: Response) => {
  const { host, port, database, user, password, ssl, query, tableName } = req.body;

  if (!host || !database || !user) {
    return res.status(400).json({
      success: false,
      message: 'Host, banco de dados e usuário são obrigatórios para conexão Cloud SQL.',
    });
  }

  const pool = new Pool({
    host: host.trim(),
    port: port ? parseInt(port, 10) : 5432,
    database: database.trim(),
    user: user.trim(),
    password: password || '',
    ssl: ssl ? { rejectUnauthorized: false } : false,
    connectionTimeoutMillis: 10000,
  });

  try {
    const sqlToRun = query && query.trim()
      ? query.trim()
      : `SELECT * FROM "${tableName || 'dre_consolidado'}" LIMIT 1000`;

    const result = await pool.query(sqlToRun);
    await pool.end();

    return res.json({
      success: true,
      totalRows: result.rows.length,
      rows: result.rows,
      fields: result.fields.map((f: { name: string }) => f.name),
    });
  } catch (error: unknown) {
    const err = error as Error;
    await pool.end().catch(() => {});
    return res.status(400).json({
      success: false,
      message: err.message || 'Erro ao consultar Cloud SQL no GCP.',
    });
  }
});

// Helper para instanciar cliente Google Cloud Storage com credenciais da Service Account
function getStorageClient(options: { projectId?: string; credentials?: unknown; credentialsJson?: unknown }) {
  let credentialsObj = options.credentials || options.credentialsJson;
  if (typeof credentialsObj === 'string' && credentialsObj.trim()) {
    try {
      credentialsObj = JSON.parse(credentialsObj);
    } catch (e) {
      console.warn('Aviso: credenciais GCS não são JSON válido', e);
    }
  }

  const activeDefaultCreds = loadDefaultCredentials();
  if (!credentialsObj && activeDefaultCreds) {
    credentialsObj = activeDefaultCreds;
  }

  const clientConfig: Record<string, unknown> = {};

  if (credentialsObj && typeof credentialsObj === 'object') {
    clientConfig.credentials = credentialsObj;
    const credProject = (credentialsObj as Record<string, unknown>).project_id;
    if (credProject) {
      clientConfig.projectId = options.projectId && options.projectId.trim() ? options.projectId.trim() : String(credProject);
    }
  }

  if (!clientConfig.projectId && options.projectId && options.projectId.trim()) {
    clientConfig.projectId = options.projectId.trim();
  }

  if (!clientConfig.credentials && process.env.GCP_SERVICE_ACCOUNT_KEY) {
    try {
      const parsedEnvCred = JSON.parse(process.env.GCP_SERVICE_ACCOUNT_KEY);
      clientConfig.credentials = parsedEnvCred;
      if (!clientConfig.projectId && parsedEnvCred.project_id) {
        clientConfig.projectId = parsedEnvCred.project_id;
      }
    } catch {}
  }

  if (!clientConfig.projectId && process.env.GCP_PROJECT_ID) {
    clientConfig.projectId = process.env.GCP_PROJECT_ID;
  }

  return new Storage(clientConfig);
}

// Diretório de cache local para persistência de justificativas
const bucketCacheDir = path.join(process.cwd(), 'server', 'bucket_cache');
if (!fs.existsSync(bucketCacheDir)) {
  try {
    fs.mkdirSync(bucketCacheDir, { recursive: true });
  } catch {}
}

// 7. Salvar justificativas no Bucket GCP (ou cache seguro com particionamento por empresa)
app.post('/api/gcp/bucket/save', async (req: Request, res: Response) => {
  const {
    bucketName = process.env.GCP_BUCKET_NAME || 'fpa-dre-justificativas',
    companyId = 'nio',
    justifications = {},
    user = 'Analista FP&A',
    credentials,
    credentialsJson,
    projectId,
  } = req.body;

  const fileName = `justificativas_${companyId}.json`;
  const auditFileName = `audit/${companyId}_${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  const payload = {
    companyId,
    updatedAt: new Date().toISOString(),
    updatedBy: user,
    totalAccounts: Object.keys(justifications).length,
    justifications,
  };
  const jsonString = JSON.stringify(payload, null, 2);

  // 1. Sempre salva no cache do servidor primeiro para nunca perder dados
  try {
    const localCompanyFile = path.join(bucketCacheDir, fileName);
    fs.writeFileSync(localCompanyFile, jsonString, 'utf-8');
  } catch (cacheErr) {
    console.warn('[Bucket] Erro ao gravar cache local:', cacheErr);
  }

  // 2. Tenta fazer upload para o Google Cloud Storage via Service Account
  try {
    const storage = getStorageClient({ credentials, credentialsJson, projectId });
    const bucket = storage.bucket(bucketName);
    const file = bucket.file(fileName);

    await file.save(jsonString, {
      contentType: 'application/json',
      metadata: {
        companyId,
        updatedAt: new Date().toISOString(),
      },
    });

    // Grava também versão de auditoria no Bucket para conciliação histórica
    const auditFile = bucket.file(auditFileName);
    await auditFile.save(jsonString, { contentType: 'application/json' }).catch(() => {});

    return res.json({
      success: true,
      savedToGcpBucket: true,
      bucket: bucketName,
      file: fileName,
      totalAccounts: Object.keys(justifications).length,
      updatedAt: payload.updatedAt,
      message: `Justificativas da empresa ${companyId.toUpperCase()} salvas com sucesso no Bucket GCP ('${bucketName}/${fileName}')!`,
    });
  } catch (error: unknown) {
    const err = error as Error;
    console.warn('[Bucket] Não foi possível enviar diretamente ao GCS (armazenado com sucesso no servidor):', err.message);
    return res.json({
      success: true,
      savedToGcpBucket: false,
      savedToLocalCache: true,
      bucket: bucketName,
      file: fileName,
      totalAccounts: Object.keys(justifications).length,
      updatedAt: payload.updatedAt,
      message: `Justificativas salvas localmente no servidor. (Bucket GCS: ${err.message})`,
    });
  }
});

// 8. Carregar justificativas do Bucket GCP (ou cache local)
app.get('/api/gcp/bucket/load', async (req: Request, res: Response) => {
  const companyId = (req.query.companyId as string) || 'nio';
  const bucketName = (req.query.bucketName as string) || process.env.GCP_BUCKET_NAME || 'fpa-dre-justificativas';
  const fileName = `justificativas_${companyId}.json`;

  // 1. Tenta carregar do Bucket GCP
  try {
    const storage = getStorageClient({
      projectId: req.query.projectId as string,
    });
    const bucket = storage.bucket(bucketName);
    const file = bucket.file(fileName);

    const [exists] = await file.exists();
    if (exists) {
      const [contents] = await file.download();
      const parsed = JSON.parse(contents.toString('utf-8'));
      return res.json({
        success: true,
        source: 'gcp_bucket',
        bucket: bucketName,
        fileName,
        updatedAt: parsed.updatedAt,
        updatedBy: parsed.updatedBy,
        justifications: parsed.justifications || {},
      });
    }
  } catch (e) {
    console.warn('[Bucket] Leitura GCS falhou, buscando cache local:', (e as Error).message);
  }

  // 2. Fallback para cache local
  try {
    const localCompanyFile = path.join(bucketCacheDir, fileName);
    if (fs.existsSync(localCompanyFile)) {
      const raw = fs.readFileSync(localCompanyFile, 'utf-8');
      const parsed = JSON.parse(raw);
      return res.json({
        success: true,
        source: 'server_cache',
        bucket: bucketName,
        fileName,
        updatedAt: parsed.updatedAt,
        updatedBy: parsed.updatedBy,
        justifications: parsed.justifications || {},
      });
    }
  } catch {}

  return res.json({
    success: true,
    source: 'empty',
    justifications: {},
    message: 'Nenhuma justificativa prévia encontrada no bucket para esta empresa.',
  });
});

const sharedJustificationsBucket = () =>
  process.env.GCP_BUCKET_NAME || 'vtal-bucket-financeiro-prd';

const JUSTIFICATIONS_BQ_PROJECT = process.env.GCP_PROJECT_ID || 'vtal-fpea-prd';
const JUSTIFICATIONS_BQ_DATASET = process.env.JUSTIFICATIONS_BQ_DATASET || '419556';
const JUSTIFICATIONS_BQ_HISTORY_TABLE =
  process.env.JUSTIFICATIONS_BQ_HISTORY_TABLE || 'JUSTIFICATIVAS_FPA_BUCKET_HIST';

// Funções de achatamento e normalização de snapshots ficam em ./server/justificationAudit.ts

async function syncJustificationSnapshotToBigQuery(
  companyId: string, objectPath: string, payload: Record<string, unknown>, period: string,
) {
  const bigquery = getBigQueryClient({ projectId: JUSTIFICATIONS_BQ_PROJECT, credentials: defaultCredentials });
  const rows = flattenJustificationSnapshot(companyId, objectPath, payload, period);
  const rawRows = rows.map((row, index) => ({ insertId: `${row.SNAPSHOT_ID}-${index}`, json: row }));
  let lastError: unknown;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      await bigquery.dataset(JUSTIFICATIONS_BQ_DATASET).table(JUSTIFICATIONS_BQ_HISTORY_TABLE).insert(rawRows, { raw: true });
      return rows.length;
    } catch (error) {
      lastError = error;
      if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, attempt * 500));
    }
  }
  throw lastError;
}

const safeObjectSegment = (value: unknown, fallback: string) => {
  const normalized = String(value || fallback)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90);
  return normalized || fallback;
};

const buildRowStoragePath = (companyId: string, row: Record<string, unknown>) => {
  const company = safeObjectSegment(companyId, 'nio');
  const classification = safeObjectSegment(row.n3, 'sem-classificacao');
  const identity = [row.diretoria, row.area, row.n1, row.n2, row.n3, row.responsavel]
    .map((value) => String(value || ''))
    .join('|');
  const rowHash = createHash('sha256').update(identity).digest('hex').slice(0, 16);
  return `justificativas/${company}/${classification}/${rowHash}.json`;
};

// Cache em memória + disco para justificativas de cada empresa (evita baixar 180+ arquivos a cada troca de mês/empresa)
interface CompanyJustificationsCacheItem {
  loadedAt: number;
  entriesByPath: Record<string, Record<string, unknown>>;
}

const companyJustificationsMemoryCache = new Map<string, CompanyJustificationsCacheItem>();
const companyJustificationsInFlight = new Map<string, Promise<CompanyJustificationsCacheItem>>();
const JUSTIFICATIONS_CACHE_TTL_MS = 3 * 60 * 1000; // 3 minutos

const getCompanyEntriesDiskCachePath = (companyId: string) =>
  path.join(bucketCacheDir, `company_entries_v2_${safeObjectSegment(companyId, 'nio')}.json`);

const saveCompanyEntriesToDisk = (companyId: string, item: CompanyJustificationsCacheItem) => {
  try {
    fs.writeFileSync(getCompanyEntriesDiskCachePath(companyId), JSON.stringify(item), 'utf-8');
  } catch (err) {
    console.warn('[Justificativas Cache] Falha ao gravar cache em disco:', err);
  }
};

const loadCompanyEntriesFromDisk = (companyId: string): CompanyJustificationsCacheItem | null => {
  try {
    const diskPath = getCompanyEntriesDiskCachePath(companyId);
    if (fs.existsSync(diskPath)) {
      const parsed = JSON.parse(fs.readFileSync(diskPath, 'utf-8')) as CompanyJustificationsCacheItem;
      if (parsed && parsed.entriesByPath && typeof parsed.entriesByPath === 'object') {
        return parsed;
      }
    }
  } catch {}
  return null;
};

async function syncCompanyEntriesFromGcs(companyId: string): Promise<CompanyJustificationsCacheItem> {
  const cleanCompany = safeObjectSegment(companyId, 'nio');
  const existingPromise = companyJustificationsInFlight.get(cleanCompany);
  if (existingPromise) return existingPromise;

  const syncPromise = (async () => {
    try {
      const bucketName = sharedJustificationsBucket();
      const storage = getStorageClient({ projectId: process.env.GCP_PROJECT_ID || 'vtal-fpea-prd' });
      const [files] = await storage.bucket(bucketName).getFiles({ prefix: `justificativas/${cleanCompany}/` });
      const entriesByPath: Record<string, Record<string, unknown>> = {};

      // Concorrência de 25 para baixar todos os JSONs ~5x mais rápido sem estourar conexões
      const BATCH_SIZE = 25;
      for (let index = 0; index < files.length; index += BATCH_SIZE) {
        await Promise.all(
          files.slice(index, index + BATCH_SIZE).map(async (file) => {
            try {
              const [contents] = await file.download();
              const parsed = JSON.parse(contents.toString('utf-8')) as Record<string, unknown>;
              if (parsed && typeof parsed === 'object') {
                entriesByPath[file.name] = parsed;
              }
            } catch {
              // Ignora arquivos inválidos
            }
          })
        );
      }

      const cacheItem: CompanyJustificationsCacheItem = {
        loadedAt: Date.now(),
        entriesByPath,
      };
      companyJustificationsMemoryCache.set(cleanCompany, cacheItem);
      saveCompanyEntriesToDisk(cleanCompany, cacheItem);
      console.log(`[Justificativas Cache] ${cleanCompany.toUpperCase()}: ${Object.keys(entriesByPath).length} arquivos sincronizados.`);
      return cacheItem;
    } finally {
      companyJustificationsInFlight.delete(cleanCompany);
    }
  })();

  companyJustificationsInFlight.set(cleanCompany, syncPromise);
  return syncPromise;
}

async function getCompanyEntriesFast(companyId: string, forceRefresh = false): Promise<CompanyJustificationsCacheItem> {
  const cleanCompany = safeObjectSegment(companyId, 'nio');

  if (!forceRefresh) {
    const mem = companyJustificationsMemoryCache.get(cleanCompany);
    if (mem) {
      if (Date.now() - mem.loadedAt > JUSTIFICATIONS_CACHE_TTL_MS) {
        syncCompanyEntriesFromGcs(cleanCompany).catch(() => {});
      }
      return mem;
    }

    const disk = loadCompanyEntriesFromDisk(cleanCompany);
    if (disk && Object.keys(disk.entriesByPath).length > 0) {
      companyJustificationsMemoryCache.set(cleanCompany, disk);
      // Atualiza em background para manter sempre fresco
      syncCompanyEntriesFromGcs(cleanCompany).catch(() => {});
      return disk;
    }
  }

  return syncCompanyEntriesFromGcs(cleanCompany);
}

// Salva uma linha em um único JSON acumulado. Cada mês ocupa uma chave em `periods`.
// A condição de geração impede que duas gravações concorrentes apaguem alterações.
app.post('/api/gcp/justifications/save-row', async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as {
      companyId?: unknown;
      period?: unknown;
      row?: Record<string, unknown>;
      justifications?: unknown;
      user?: unknown;
      visitorId?: unknown;
    };
    const companyId = typeof body.companyId === 'string' && body.companyId.trim() ? body.companyId : 'nio';
    const period = typeof body.period === 'string' ? body.period.trim() : '';
    const row = body.row;
    const justifications = body.justifications;

    if (!row || !row.id || !justifications || !period) {
      return res.status(400).json({ success: false, message: 'Linha, mês e justificativas são obrigatórios.' });
    }
    const cleanCompany = safeObjectSegment(companyId, 'nio');
    if (!isPeriodEditableForCompany(period, cleanCompany)) {
      return res.status(403).json({
        success: false,
        message: `O período ${period} está bloqueado para edição. Edição liberada apenas para ${formatEditablePeriodsLabel(cleanCompany)}.`,
      });
    }

    const audit = await resolveJustificationAuditContext({
      req,
      bodyUser: body.user,
      bodyVisitorId: body.visitorId,
    });

    const bucketName = sharedJustificationsBucket();
    const objectPath = buildRowStoragePath(cleanCompany, row);
    const updatedAt = new Date().toISOString();
    const storage = getStorageClient({ projectId: process.env.GCP_PROJECT_ID || 'vtal-fpea-prd' });
    const file = storage.bucket(bucketName).file(objectPath);

    for (let attempt = 1; attempt <= 5; attempt += 1) {
      try {
        const [exists] = await file.exists();
        let current: Record<string, unknown> = {};
        let generation = 0;
        if (exists) {
          const [[contents], [metadata]] = await Promise.all([file.download(), file.getMetadata()]);
          current = JSON.parse(contents.toString('utf-8')) as Record<string, unknown>;
          generation = Number(metadata.generation || 0);
        }

        const payload = buildUpdatedJustificationPayload({
          existingPayload: current,
          cleanCompany,
          period,
          row,
          justifications,
          updatedAt,
          audit,
        });

        await file.save(JSON.stringify(payload, null, 2), {
          contentType: 'application/json',
          resumable: false,
          preconditionOpts: { ifGenerationMatch: generation },
          metadata: {
            cacheControl: 'no-store',
            metadata: {
              companyId: cleanCompany,
              rowId: String(row.id),
              updatedAt,
              updatedBy: audit.updatedBy,
              ...(audit.visitorId ? { visitorId: audit.visitorId } : {}),
            },
          },
        });

        // Atualiza imediatamente o cache em memória e em disco
        const mem = companyJustificationsMemoryCache.get(cleanCompany) || loadCompanyEntriesFromDisk(cleanCompany) || {
          loadedAt: Date.now(),
          entriesByPath: {},
        };
        mem.entriesByPath[objectPath] = payload;
        mem.loadedAt = Date.now();
        companyJustificationsMemoryCache.set(cleanCompany, mem);
        saveCompanyEntriesToDisk(cleanCompany, mem);

        const syncedRows = await syncJustificationSnapshotToBigQuery(
          cleanCompany,
          objectPath,
          payload,
          period,
        );

        return res.json({
          success: true,
          bucket: bucketName,
          objectPath,
          period,
          updatedAt,
          updatedBy: audit.updatedBy,
          visitorId: audit.visitorId || null,
          identitySource: audit.identitySource,
          bigQuerySynced: true,
          bigQueryRows: syncedRows,
        });
      } catch (error: unknown) {
        const code = (error as { code?: number | string }).code;
        if ((code === 412 || code === '412') && attempt < 5) continue;
        throw error;
      }
    }

    throw new Error('Não foi possível concluir a gravação concorrente após 5 tentativas.');
  } catch (error: unknown) {
    console.error('[Justificativas] Falha ao salvar linha no Bucket:', error);
    return res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Falha ao salvar no Bucket.',
    });
  }
});

const normalizeReportPeriod = (value: unknown) => {
  const text = String(value || '').trim();
  const match = text.match(/^(\d{4})[\/-](\d{1,2})$/);
  if (!match) return null;
  const month = Number(match[2]);
  return month >= 1 && month <= 12 ? `${match[1]}/${month}` : null;
};

const parsePeriodSortKey = (value: unknown): number => {
  const norm = normalizeReportPeriod(value);
  if (!norm) return 0;
  const [y, m] = norm.split('/').map(Number);
  return (y || 0) * 100 + (m || 0);
};

interface StoredImpactItem {
  id?: string;
  name?: string;
  value?: number;
  justification?: string;
}

interface StoredPeriodJustifications {
  momImpacts?: StoredImpactItem[];
  vsOrcadoImpacts?: StoredImpactItem[];
  ytdImpacts?: StoredImpactItem[];
  suppressHistorical?: boolean;
}

const hasMeaningfulJustificationText = (impacts: unknown): boolean => {
  if (!Array.isArray(impacts) || impacts.length === 0) return false;
  return impacts.some((item) => {
    const text = String((item as StoredImpactItem)?.justification || '').trim();
    return text.length > 0 && text !== '0';
  });
};

const cleanHistoricalImpactsList = (impacts: StoredImpactItem[]): StoredImpactItem[] => {
  if (!Array.isArray(impacts)) return [];
  const withText = impacts.filter((item) => {
    const text = String(item?.justification || '').trim();
    return text.length > 0 && text !== '0';
  });
  return (withText.length > 0 ? withText : impacts).map((item) => ({ ...item }));
};

/**
 * Resolve as justificativas de uma linha para um determinado período (ex: 2026/9):
 * - Se o período já possuir justificativas próprias preenchidas pelo usuário, usa-as.
 * - Caso contrário (ex: mês 9 ainda não preenchido), traz como referência histórica o último
 *   comentário disponível até o mês selecionado (priorizando 2026/8, depois 2026/7, 2026/6, etc.)
 *   tanto para "Mês vs Orçado" (vsOrcadoImpacts) quanto para "YTD vs Orçado" (ytdImpacts).
 * - "MoM (vs Mês Anterior)" (momImpacts) permanece vazio ([]) quando o mês ainda não foi preenchido.
 */
function resolveEntryForPeriod(
  entry: Record<string, unknown>,
  requestedPeriod: string
): StoredPeriodJustifications | null {
  const targetNorm = normalizeReportPeriod(requestedPeriod) || requestedPeriod || '2026/8';
  const targetOrder = parsePeriodSortKey(targetNorm);

  const rawPeriods = entry.periods && typeof entry.periods === 'object'
    ? (entry.periods as Record<string, unknown>)
    : {};

  const normalizedPeriods: Record<string, StoredPeriodJustifications> = {};
  for (const [k, v] of Object.entries(rawPeriods)) {
    if (v && typeof v === 'object') {
      const normK = normalizeReportPeriod(k) || k;
      normalizedPeriods[normK] = v as StoredPeriodJustifications;
    }
  }
  if (entry.justifications && typeof entry.justifications === 'object' && entry.period) {
    const normK = normalizeReportPeriod(entry.period) || String(entry.period);
    if (!normalizedPeriods[normK]) {
      normalizedPeriods[normK] = entry.justifications as StoredPeriodJustifications;
    }
  }

  const allPeriodKeys = Object.keys(normalizedPeriods);
  if (requiresExactJustifications(targetNorm)) {
    return exactPeriodJustifications(normalizedPeriods[targetNorm]) as StoredPeriodJustifications;
  }
  if (allPeriodKeys.length === 0) return null;

  // Ordena todos os períodos <= targetNorm do mais recente para o mais antigo (ex: 2026/9, 2026/8, 2026/7, 2026/6, 2026/5)
  const candidatePeriods = allPeriodKeys
    .filter((p) => {
      const order = parsePeriodSortKey(p);
      return targetOrder === 0 || (order > 0 && order <= targetOrder);
    })
    .sort((a, b) => parsePeriodSortKey(b) - parsePeriodSortKey(a));

  if (candidatePeriods.length === 0) return null;

  const exact = normalizedPeriods[targetNorm];

  // Uma limpeza explícita precisa prevalecer sobre a herança histórica. Isso permite
  // zerar uma competência sem apagar os comentários preservados nos meses anteriores.
  if (exact?.suppressHistorical === true) {
    return {
      momImpacts: Array.isArray(exact.momImpacts) ? exact.momImpacts.map((item) => ({ ...item })) : [],
      vsOrcadoImpacts: Array.isArray(exact.vsOrcadoImpacts) ? exact.vsOrcadoImpacts.map((item) => ({ ...item })) : [],
      ytdImpacts: Array.isArray(exact.ytdImpacts) ? exact.ytdImpacts.map((item) => ({ ...item })) : [],
      suppressHistorical: true,
    };
  }

  // 1. MoM (vs Mês Anterior): exclusivo do mês selecionado. Se não houver no próprio mês, fica vazio ([]).
  const momImpacts: StoredImpactItem[] =
    exact && Array.isArray(exact.momImpacts)
      ? exact.momImpacts.map((item) => ({ ...item }))
      : [];

  // 2. Mês vs Orçado (vsOrcadoImpacts):
  // Se o próprio mês já tem texto de justificativa (ou item editado manualmente pelo usuário), usa o próprio mês.
  // Caso contrário, busca no histórico (do mês mais recente <= targetNorm, começando por 2026/8) o último comentário escrito.
  let vsOrcadoImpacts: StoredImpactItem[] = [];
  const exactOrc = exact && Array.isArray(exact.vsOrcadoImpacts) ? exact.vsOrcadoImpacts : [];
  const exactOrcHasUserItem = exactOrc.some((i) => !String(i?.id || '').startsWith('historico-'));

  if (hasMeaningfulJustificationText(exactOrc) || exactOrcHasUserItem) {
    vsOrcadoImpacts = cleanHistoricalImpactsList(exactOrc);
  } else {
    let historicalOrc: StoredImpactItem[] | null = null;
    for (const pKey of candidatePeriods) {
      const pOrc = normalizedPeriods[pKey]?.vsOrcadoImpacts;
      if (hasMeaningfulJustificationText(pOrc)) {
        historicalOrc = cleanHistoricalImpactsList(pOrc!);
        break;
      }
    }
    if (historicalOrc && historicalOrc.length > 0) {
      // Se o mês exato (ex: 2026/8 na Tecto) tinha apenas 1 impacto residual sem texto para fechar o delta do mês 8,
      // preserva o valor conciliado do mês exato e aplica o comentário histórico mais recente.
      if (
        exactOrc.length === 1 &&
        String(exactOrc[0]?.id || '').startsWith('historico-residual-') &&
        historicalOrc.length === 1
      ) {
        vsOrcadoImpacts = [
          {
            ...historicalOrc[0],
            value: exactOrc[0].value,
          },
        ];
      } else {
        vsOrcadoImpacts = historicalOrc;
      }
    } else {
      vsOrcadoImpacts = exactOrc.map((item) => ({ ...item }));
    }
  }

  // 3. YTD vs Orçado (ytdImpacts):
  // Se o próprio mês já tem texto de justificativa YTD (ou item editado pelo usuário), usa o próprio mês.
  // Caso contrário, traz o último YTD preenchido (ex: "Resumo histórico até 2026/8").
  let ytdImpacts: StoredImpactItem[] = [];
  const exactYtd = exact && Array.isArray(exact.ytdImpacts) ? exact.ytdImpacts : [];
  const exactYtdHasUserItem = exactYtd.some((i) => !String(i?.id || '').startsWith('historico-'));

  if (hasMeaningfulJustificationText(exactYtd) || exactYtdHasUserItem) {
    ytdImpacts = cleanHistoricalImpactsList(exactYtd);
  } else {
    let historicalYtd: StoredImpactItem[] | null = null;
    for (const pKey of candidatePeriods) {
      const pYtd = normalizedPeriods[pKey]?.ytdImpacts;
      if (hasMeaningfulJustificationText(pYtd)) {
        historicalYtd = cleanHistoricalImpactsList(pYtd!);
        break;
      }
    }
    if (historicalYtd && historicalYtd.length > 0) {
      ytdImpacts = historicalYtd;
    } else {
      ytdImpacts = exactYtd.map((item) => ({ ...item }));
    }
  }

  if (momImpacts.length === 0 && vsOrcadoImpacts.length === 0 && ytdImpacts.length === 0) {
    return null;
  }

  return {
    momImpacts,
    vsOrcadoImpacts,
    ytdImpacts,
  };
}

// Carrega todas as linhas persistidas de uma empresa e devolve o mesmo mapa usado pela tela + todos os períodos.
app.get('/api/gcp/justifications/load-company', async (req: Request, res: Response) => {
  try {
    const companyId = safeObjectSegment(req.query.companyId || 'nio', 'nio');
    const period = normalizeReportPeriod(req.query.period) || EDITABLE_JUSTIFICATION_PERIOD;
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const bucketName = sharedJustificationsBucket();

    const cacheItem = await getCompanyEntriesFast(companyId, forceRefresh);
    const entries = Object.values(cacheItem.entriesByPath);

    const targetPeriodsSet = new Set<string>([
      '2026/5',
      '2026/6',
      '2026/7',
      '2026/8',
      '2026/9',
      '2026/10',
      '2026/11',
      '2026/12',
    ]);
    if (period) targetPeriodsSet.add(period);

    const allPeriods: Record<string, Record<string, unknown>> = {};
    const allLookupKeys: Record<string, Record<string, unknown>> = {};

    for (const pKey of targetPeriodsSet) {
      allPeriods[pKey] = {};
      allLookupKeys[pKey] = {};
    }

    for (const entry of entries) {
      if (!entry?.rowId) continue;
      const rowIdStr = String(entry.rowId);
      const rMeta = entry.row as Record<string, unknown> | undefined;
      const dir = rMeta ? String(rMeta.diretoria || '').trim().toLowerCase() : '';
      const area = rMeta ? String(rMeta.area || '').trim().toLowerCase() : '';
      const n2 = rMeta ? String(rMeta.nivel2 || '').trim().toLowerCase() : '';
      const n3 = String((rMeta && rMeta.n3) || entry.classification || '').trim().toLowerCase();

      for (const pKey of targetPeriodsSet) {
        const resolved = resolveEntryForPeriod(entry, pKey);
        if (!resolved) continue;
        allPeriods[pKey][rowIdStr] = resolved;
        if (n3) {
          if (n2) {
            allLookupKeys[pKey][`${dir}|${area}|${n2}|${n3}`] = resolved;
            allLookupKeys[pKey][`${area}|${n2}|${n3}`] = resolved;
          }
          allLookupKeys[pKey][`${dir}|${area}|${n3}`] = resolved;
          allLookupKeys[pKey][`${area}|${n3}`] = resolved;
        }
      }
    }

    const justifications = allPeriods[period] || {};
    const byLookupKey = allLookupKeys[period] || {};

    return res.json({
      success: true,
      source: 'gcp_bucket',
      bucket: bucketName,
      totalFiles: entries.length,
      totalRows: Object.keys(justifications).length,
      justifications,
      allPeriods,
      byLookupKey,
      allLookupKeys,
    });
  } catch (error: unknown) {
    console.error('[Justificativas] Falha ao carregar empresa do Bucket:', error);
    return res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Falha ao carregar justificativas.',
    });
  }
});

const stableReportRowId = (parts: string[]) => {
  let hash = 2166136261;
  for (const char of parts.join('|')) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return `dre-${(hash >>> 0).toString(16).padStart(8, '0')}`;
};

const reportValueKind = (value: unknown) => {
  const clean = String(value || '').toUpperCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]/g, '');
  if (clean.includes('ACTUAL2025') || clean.includes('FCST') || clean.includes('FORECAST')) return 'other';
  if (clean.includes('ACTUAL') || clean.includes('REAL') || clean === 'R' || clean.startsWith('ACT')) return 'real';
  if (clean.includes('BUDGET') || clean.includes('ORCAD') || clean.includes('ORCAMENT') || clean === 'B' || clean.startsWith('ORC')) return 'budget';
  return 'other';
};

const normalizeLookupText = (value: unknown) => String(value || '').trim().toLowerCase();

async function loadReportJustifications(companyId: ReportCompanyId, period: string) {
  const cacheItem = await getCompanyEntriesFast(companyId, false);
  const result: Record<string, Record<string, unknown>> = {};
  for (const entry of Object.values(cacheItem.entriesByPath)) {
    if (!entry?.rowId) continue;
    const resolved = resolveEntryForPeriod(entry, period);
    if (resolved) {
      const val = resolved as unknown as Record<string, unknown>;
      result[String(entry.rowId)] = val;
      const rMeta = entry.row as Record<string, unknown> | undefined;
      const dir = normalizeLookupText(rMeta?.diretoria);
      const area = normalizeLookupText(rMeta?.area);
      const n2 = normalizeLookupText(rMeta?.nivel2);
      const n3 = normalizeLookupText(rMeta?.n3 || entry.classification);
      if (n3) {
        if (dir && area && n2) result[`${dir}|${area}|${n2}|${n3}`] = val;
        if (dir && area) result[`${dir}|${area}|${n3}`] = val;
        if (area && n2) result[`${area}|${n2}|${n3}`] = val;
        if (area) result[`${area}|${n3}`] = val;
        if (!result[n3]) result[n3] = val;
      }
    }
  }
  return result;
}

// Gera a leitura executiva em Word a partir das bases oficiais e das justificativas salvas.
app.post('/api/reports/executive-word', async (req: Request, res: Response) => {
  try {
    const companyId = String(req.body?.companyId || '').toLowerCase() as ReportCompanyId;
    const period = normalizeReportPeriod(req.body?.period);
    if (!['nio', 'vtal', 'tecto'].includes(companyId) || !period) {
      return res.status(400).json({ success: false, message: 'Empresa ou mês de referência inválido.' });
    }

    const [yearText, monthText] = period.split('/');
    const year = Number(yearText);
    const month = Number(monthText);
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    let financialColumns = new Set<string>();
    if (companyId === 'nio') {
      try {
        const [metadata] = await bigquery.dataset('419556').table('DRE_FINAL_EXECUTIVA').getMetadata();
        financialColumns = new Set((metadata.schema?.fields || []).map((field: { name: string }) => field.name.toLowerCase()));
      } catch (error) {
        console.warn('[Word] Não foi possível inspecionar o schema financeiro:', error);
      }
    }
    const nioResponsibleColumn = financialColumns.has('responsavel_nio') && financialColumns.has('ponto_focal_financeiro_nio')
      ? "COALESCE(RESPONSAVEL_NIO, PONTO_FOCAL_FINANCEIRO_NIO, 'Não informado')"
      : financialColumns.has('responsavel_nio')
        ? "COALESCE(RESPONSAVEL_NIO, 'Não informado')"
        : financialColumns.has('ponto_focal_financeiro_nio')
          ? "COALESCE(PONTO_FOCAL_FINANCEIRO_NIO, 'Não informado')"
          : "'Não informado'";
    const companyFilter = companyId === 'nio'
      ? "LOWER(TRIM(NIVEL_2)) = 'nio' AND NIO_N1 IS NOT NULL AND TRIM(NIO_N1) NOT IN ('', '0', 'SEM_REGRA') AND NIO_N3 IS NOT NULL AND TRIM(NIO_N3) NOT IN ('', '0', 'SEM_REGRA')"
      : companyId === 'tecto'
        ? "TRIM(NIVEL_2) = 'Tecto' AND AREA IS NOT NULL AND CLASSIFICACAO_FPA IS NOT NULL"
        : "TRIM(NIVEL_2) IN ('V.tal', 'V.tal (LTLA)', 'B2B', 'Mobile Solutions', 'UmTelecom') AND AREA IS NOT NULL AND CLASSIFICACAO_FPA IS NOT NULL";
    const dimensions = companyId === 'nio'
      ? `TRIM(COALESCE(NIVEL_0, 'BAU')) AS n0,
         TRIM(COALESCE(NIVEL_1, '-')) AS n1Type,
         TRIM(COALESCE(NULLIF(DIRETORIA_NIO, ''), '-')) AS diretoria,
         TRIM(COALESCE(NULLIF(AREA_NIO, ''), '-')) AS area,
         TRIM(${nioResponsibleColumn}) AS responsavel,
         TRIM(COALESCE(NIO_N1, 'Custos & Despesas')) AS n1,
         TRIM(COALESCE(NIO_N2, 'Operacional')) AS n2,
         TRIM(COALESCE(NIO_N3, 'Item DRE')) AS n3`
      : `TRIM(COALESCE(NIVEL_0, 'BAU')) AS n0,
         TRIM(COALESCE(NIVEL_1, '-')) AS n1Type,
         '-' AS diretoria,
         TRIM(COALESCE(AREA, '-')) AS area,
         TRIM(COALESCE(NIVEL_4, '-')) AS responsavel,
         TRIM(COALESCE(NIVEL_3, '-')) AS n1,
         TRIM(COALESCE(NIVEL_2, '-')) AS n2,
         TRIM(COALESCE(CLASSIFICACAO_FPA, 'Item DRE')) AS n3`;
    const financialQuery = `
      SELECT ${dimensions}, TRIM(CAST(anomes AS STRING)) AS anomes,
        TRIM(CAST(TIPO AS STRING)) AS tipo, SUM(SAFE_CAST(valor AS FLOAT64)) AS valor
      FROM \`vtal-fpea-prd.419556.DRE_FINAL_EXECUTIVA\`
      WHERE ${companyFilter}
        AND TRIM(UPPER(NIVEL_0)) IN ('BAU', 'NEW BUSINESS', 'SPECIAL PROJECTS')
        AND SAFE_CAST(REGEXP_EXTRACT(CAST(anomes AS STRING), r'^(\\d{4})') AS INT64) = @year
      GROUP BY 1,2,3,4,5,6,7,8,9,10`;
    const physicalOrigins = companyId === 'nio' ? ['Realizado FTTH', 'Orçado FTTH'] : companyId === 'tecto'
      ? ['Data Centers'] : ['Business Support', 'Mobile Solutions', 'VOIP', 'Wholesale'];
    const physicalQuery = `
      SELECT TRIM(CAST(INDICADOR AS STRING)) AS indicador, TRIM(CAST(TIPO AS STRING)) AS tipo,
        TRIM(CAST(ANOMES AS STRING)) AS anomes, TRIM(CAST(CP AS STRING)) AS cp,
        SUM(SAFE_CAST(VALOR AS FLOAT64)) AS valor
      FROM \`vtal-fpea-prd.agente_fpa.fFisicosBaseUnica\`
      WHERE SAFE_CAST(REGEXP_EXTRACT(CAST(ANOMES AS STRING), r'^(\\d{4})') AS INT64) = @year
        AND TRIM(CAST(ORIGEM AS STRING)) IN UNNEST(@origins)
        AND INDICADOR IS NOT NULL
        ${companyId === 'nio' ? "AND UPPER(TRIM(CAST(CP AS STRING))) = 'ANCHOR'" : ''}
      GROUP BY 1,2,3,4 ORDER BY 3,1,2`;

    const runQuery = async (query: string, params: Record<string, unknown>) => {
      const options = { query, params, location: 'southamerica-east1' };
      try {
        const [rows] = await bigquery.query(options);
        return rows as Record<string, unknown>[];
      } catch {
        const [rows] = await bigquery.query({ query, params });
        return rows as Record<string, unknown>[];
      }
    };
    const paddedPeriod = `${year}/${String(month).padStart(2, '0')}`;
    const compactPeriod = `${year}${String(month).padStart(2, '0')}`;
    const [rawFinancial, rawPhysical, justifications] = await Promise.all([
      runQuery(financialQuery, { year }),
      runQuery(physicalQuery, { year, origins: physicalOrigins }),
      loadReportJustifications(companyId, period),
    ]);

    type Acc = Omit<FinancialReportRow, 'id' | 'classification' | 'level3' | 'level4'> & {
      n0: string; n1Type: string; diretoria: string; area: string; responsavel: string; n1: string; n2: string; n3: string;
    };
    const financialMap = new Map<string, Acc>();
    const isMissingDimension = (value: unknown) => {
      const normalized = String(value ?? '').trim().toLocaleLowerCase('pt-BR');
      return !normalized || normalized === '-' || normalized === 'não informado' || normalized === 'nao informado';
    };
    const reportHierarchyKey = (row: Record<string, unknown>) =>
      ['n1', 'n2', 'n3'].map((key) => String(row[key] ?? '').trim().toLocaleLowerCase('pt-BR')).join('|');
    const reportActualDimensions = new Map<string, Pick<Acc, 'diretoria' | 'area' | 'responsavel'>>();
    for (const row of rawFinancial) {
      if (reportValueKind(row.tipo) !== 'real') continue;
      const candidate = {
        diretoria: String(row.diretoria ?? '-'),
        area: String(row.area ?? '-'),
        responsavel: String(row.responsavel ?? '-'),
      };
      const key = reportHierarchyKey(row);
      const current = reportActualDimensions.get(key);
      const score = Object.values(candidate).filter((value) => !isMissingDimension(value)).length;
      const currentScore = current ? Object.values(current).filter((value) => !isMissingDimension(value)).length : -1;
      if (score > currentScore) reportActualDimensions.set(key, candidate);
    }

    for (const sourceRow of rawFinancial) {
      const inherited = reportActualDimensions.get(reportHierarchyKey(sourceRow));
      const row = inherited ? {
        ...sourceRow,
        diretoria: isMissingDimension(sourceRow.diretoria) ? inherited.diretoria : sourceRow.diretoria,
        area: isMissingDimension(sourceRow.area) ? inherited.area : sourceRow.area,
        responsavel: isMissingDimension(sourceRow.responsavel) ? inherited.responsavel : sourceRow.responsavel,
      } : sourceRow;
      const dims = ['n0', 'n1Type', 'diretoria', 'area', 'responsavel', 'n1', 'n2', 'n3'].map((key) => String(row[key] ?? '-'));
      const key = dims.join('|');
      const acc = financialMap.get(key) || {
        n0: dims[0], n1Type: dims[1], diretoria: dims[2], area: dims[3], responsavel: dims[4], n1: dims[5], n2: dims[6], n3: dims[7],
        realCurrent: 0, budgetCurrent: 0, realYtd: 0, budgetYtd: 0,
      };
      const periodMatch = normalizeReportPeriod(row.anomes);
      if (!periodMatch) continue;
      const [, rowMonthText] = periodMatch.split('/');
      const rowMonth = Number(rowMonthText);
      const amount = Number(row.valor) || 0;
      const kind = reportValueKind(row.tipo);
      if (kind === 'real') {
        if (rowMonth === month) acc.realCurrent += amount;
        if (rowMonth <= month) acc.realYtd += amount;
      } else if (kind === 'budget') {
        if (rowMonth === month) acc.budgetCurrent += amount;
        if (rowMonth <= month) acc.budgetYtd += amount;
      }
      financialMap.set(key, acc);
    }
    const financialRows: FinancialReportRow[] = Array.from(financialMap.values())
      .filter(
        (row) =>
          Math.abs(row.realCurrent) >= 0.01 ||
          Math.abs(row.budgetCurrent) >= 0.01 ||
          Math.abs(row.realYtd) >= 0.01 ||
          Math.abs(row.budgetYtd) >= 0.01
      )
      .map((row) => {
        const id = stableReportRowId([row.diretoria, row.area, row.responsavel, row.n1, row.n2, row.n3]);
        if (!justifications[id]) {
          const dir = normalizeLookupText(row.diretoria || '');
          const area = normalizeLookupText(row.area || '');
          const n2 = normalizeLookupText(row.n2 || '');
          const n3 = normalizeLookupText(row.n3 || '');
          const fallback =
            justifications[`${dir}|${area}|${n2}|${n3}`] ||
            justifications[`${dir}|${area}|${n3}`] ||
            justifications[`${area}|${n2}|${n3}`] ||
            justifications[`${area}|${n3}`] ||
            justifications[n3];
          if (fallback) {
            justifications[id] = fallback;
          }
        }
        return {
          id,
          classification: row.n3,
          area: row.area,
          level0: row.n0,
          level1: row.n1Type,
          level2: row.n2,
          level3: row.n1,
          level4: row.responsavel,
          realCurrent: row.realCurrent,
          budgetCurrent: row.budgetCurrent,
          realYtd: row.realYtd,
          budgetYtd: row.budgetYtd,
        };
      });

    const previousMonth = month === 1 ? 12 : month - 1;
    const physicalRows: PhysicalReportRow[] = [];
    if (companyId === 'nio') {
      const aggregatePhysical = (indicator: string, kind: 'real' | 'budget', scope: 'current' | 'previous' | 'ytd') => {
        return rawPhysical.reduce((total, row) => {
          if (String(row.indicador || '').trim().toUpperCase() !== indicator) return total;
          if (reportValueKind(row.tipo) !== kind) return total;
          const normalized = normalizeReportPeriod(row.anomes);
          if (!normalized) return total;
          const [rowYearText, rowMonthText] = normalized.split('/');
          const rowYear = Number(rowYearText);
          const rowMonth = Number(rowMonthText);
          const matches = scope === 'current'
            ? rowYear === year && rowMonth === month
            : scope === 'previous'
              ? rowYear === (month === 1 ? year - 1 : year) && rowMonth === previousMonth
              : rowYear === year && rowMonth <= month;
          return matches ? total + (Number(row.valor) || 0) : total;
        }, 0);
      };
      const rules = [
        { label: 'Base EOP', realIndicator: 'HC', budgetIndicator: 'EOP' },
        // Na base oficial, o realizado de Net Adds está em NETADDS_BASE e o orçamento em NETADDS.
        { label: 'Net Adds', realIndicator: 'NETADDS_BASE', budgetIndicator: 'NETADDS' },
        { label: 'Gross Adds', realIndicator: 'GROSS', budgetIndicator: 'GROSS' },
        { label: 'Churn', realIndicator: 'CHURN', budgetIndicator: 'CHURN' },
      ];
      for (const rule of rules) {
        physicalRows.push({
          indicator: rule.label,
          real: aggregatePhysical(rule.realIndicator, 'real', 'current'),
          budget: aggregatePhysical(rule.budgetIndicator, 'budget', 'current'),
          realPrevious: aggregatePhysical(rule.realIndicator, 'real', 'previous'),
          budgetPrevious: aggregatePhysical(rule.budgetIndicator, 'budget', 'previous'),
          realYtd: aggregatePhysical(rule.realIndicator, 'real', 'ytd'),
          budgetYtd: aggregatePhysical(rule.budgetIndicator, 'budget', 'ytd'),
        });
      }
    } else {
      const physicalMap = new Map<string, PhysicalReportRow>();
      for (const row of rawPhysical) {
        const indicator = String(row.indicador || 'Indicador');
        const current = physicalMap.get(indicator) || { indicator, real: 0, budget: 0 };
        const kind = reportValueKind(row.tipo);
        const normalized = normalizeReportPeriod(row.anomes);
        if (normalized === period && kind === 'real') current.real += Number(row.valor) || 0;
        if (normalized === period && kind === 'budget') current.budget += Number(row.valor) || 0;
        physicalMap.set(indicator, current);
      }
      physicalRows.push(...Array.from(physicalMap.values()).filter((row) => Math.abs(row.real) >= 0.0001 || Math.abs(row.budget) >= 0.0001));
    }
    const logoPath = path.resolve(process.cwd(), 'public', 'Logos', `${companyId}.png`);
    const document = await generateExecutiveWordReport({
      companyId, period, financialRows, physicalRows,
      justifications: justifications as never,
      logo: fs.existsSync(logoPath) ? fs.readFileSync(logoPath) : Buffer.alloc(0),
    });
    const filename = `${companyId.toUpperCase()}_Fechamento_${year}_${String(month).padStart(2, '0')}_Leitura.docx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(document);
  } catch (error: unknown) {
    console.error('[Word] Falha ao gerar leitura executiva:', error);
    return res.status(500).json({ success: false, message: error instanceof Error ? error.message : 'Falha ao gerar o Word.' });
  }
});

// Exporta o Razão Detalhado ou o Resumo Executivo (Razão Executiva) em Excel (.xlsx) conforme empresa e filtros selecionados
app.post('/api/reports/export-razao-excel', async (req: Request, res: Response) => {
  try {
    const companyId = String(req.body?.companyId || 'nio').toLowerCase() as ReportCompanyId;
    const diretoria = String(req.body?.diretoria || 'ALL').trim();
    const area = String(req.body?.area || 'ALL').trim();
    const period = String(req.body?.period || '').trim();
    const periodMatch = period.match(/^(\d{4})[\/-](\d{1,2})$/);

    if (!['nio', 'vtal', 'tecto'].includes(companyId)) {
      return res.status(400).json({ success: false, message: 'Empresa inválida.' });
    }
    if (!periodMatch || Number(periodMatch[2]) < 1 || Number(periodMatch[2]) > 12) {
      return res.status(400).json({ success: false, message: 'Período inválido para a extração.' });
    }

    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });

    const detailedSelectCols = `
      atribuicao, empresa, n_documento, conta_do_razao, tipo_de_documento,
      data_de_lancamento, data_do_documento, valor, texto, centro_custo,
      anomes, referencia, documento_de_compras, documento_de_compras_item,
      centro_de_lucro, elemento_pep, usuario, ORDEM, ORDEM_DESCRICAO,
      cat_class_contabil, CHAVE_OPEX, CHAVE_RECEITA, material_final,
      CONTA_CONTABIL_DESCRICAO, DENOMINACAO_CENTRO_DE_CUSTO,
      RESPONSAVEL_CENTRO_DE_CUSTO, DEPARTAMENTO_CENTRO_DE_CUSTO,
      DESCRICAO_CENTRO_DE_CUSTO, CLASSIFICACAO_FPA, NIVEL_0, NIVEL_1,
      NIVEL_2, NIVEL_3, NIVEL_4, NIVEL_5, AREA, NIO_N1, NIO_N2, NIO_N3,
      AREA_NIO, PONTO_FOCAL_FINANCEIRO_NIO, RESPONSAVEL_NIO,
      AREA_RESPONSAVEL_NIO, DIRETOR_NIO, DIRETORIA_NIO, SOURCE, TIPO,
      Pais, LTLA, Conta_Contabil_GNET, Montante_em_moeda_interna_GNET,
      Moeda_interna, Moeda_do_grupo, Montante_avaliado_MI3,
      Montante_avaliado_MI2, Empresa_Gnet, Cambio, fornecedor_original,
      nome_fornecedor, grupo_doc, cliente_original, nome_cliente
    `;

    const baseScopeFilter = `
      (ARVORE_DF2 <> 'PÓS-EBITDA' OR ARVORE_DF2 IS NULL)
      AND (NIVEL_0 NOT IN ('Below Ebitda', 'CAPEX', 'FÍSICOS') OR NIVEL_0 IS NULL)
    `;

    let query = '';
    let fallbackQuery = '';
    const compactPeriod = `${periodMatch[1]}${String(Number(periodMatch[2])).padStart(2, '0')}`;
    const periodFilter = `CONCAT(
      REGEXP_EXTRACT(CAST(anomes AS STRING), r'^(\\d{4})'),
      LPAD(REGEXP_EXTRACT(CAST(anomes AS STRING), r'[\\/-](\\d{1,2})'), 2, '0')
    ) = @compactPeriod`;
    const params: Record<string, unknown> = { compactPeriod };
    let sheetName = 'Razao';
    let fileLabel = 'Razao';

    if (companyId === 'nio') {
      if (!diretoria || diretoria === 'ALL') {
        // Todas as diretorias -> Resumo Executivo da Nio (DRE_FINAL_EXECUTIVA onde NIVEL_2 = 'Nio')
        query = `
          SELECT *
          FROM \`vtal-fpea-prd.419556.DRE_FINAL_EXECUTIVA\`
          WHERE TRIM(NIVEL_2) = 'Nio'
            AND ${baseScopeFilter}
            AND ${periodFilter}
        `;
        sheetName = 'Razao Executiva Nio';
        fileLabel = 'Razao_Executiva_Nio';
      } else {
        // Diretoria específica -> Razão Detalhado da Nio filtrado por DIRETORIA_NIO
        params.diretoria = diretoria;
        query = `
          SELECT *
          FROM \`vtal-fpea-prd.relatorios.VW_DRE_RELATORIO\`
          WHERE TRIM(NIVEL_2) = 'Nio'
            AND TRIM(DIRETORIA_NIO) = @diretoria
            AND ${periodFilter}
        `;
        fallbackQuery = `
          SELECT ${detailedSelectCols}
          FROM \`vtal-fpea-prd.agente_fpa.DRE_FINAL\`
          WHERE TIPO IN ('ACTUAL 2026', 'Budget 2026')
            AND ${baseScopeFilter}
            AND TRIM(NIVEL_2) = 'Nio'
            AND TRIM(DIRETORIA_NIO) = @diretoria
            AND ${periodFilter}
        `;
        sheetName = `Razao ${diretoria}`.slice(0, 31);
        fileLabel = `Razao_Nio_${diretoria.replace(/[^a-zA-Z0-9_-]+/g, '_')}`;
      }
    } else if (companyId === 'vtal') {
      if (!area || area === 'ALL') {
        // Todas as Áreas -> Resumo Executivo da Vtal (DRE_FINAL_EXECUTIVA onde NIVEL_2 != 'Nio' e 'Tecto')
        query = `
          SELECT *
          FROM \`vtal-fpea-prd.419556.DRE_FINAL_EXECUTIVA\`
          WHERE NIVEL_2 IS NOT NULL
            AND TRIM(NIVEL_2) NOT IN ('Nio', 'Tecto')
            AND ${baseScopeFilter}
            AND ${periodFilter}
        `;
        sheetName = 'Razao Executiva Vtal';
        fileLabel = 'Razao_Executiva_Vtal';
      } else {
        // Área específica -> Razão Detalhado da Vtal filtrado por AREA
        params.area = area;
        query = `
          SELECT *
          FROM \`vtal-fpea-prd.relatorios.VW_DRE_RELATORIO\`
          WHERE NIVEL_2 IS NOT NULL
            AND TRIM(NIVEL_2) NOT IN ('Nio', 'Tecto')
            AND TRIM(AREA) = @area
            AND ${periodFilter}
        `;
        fallbackQuery = `
          SELECT ${detailedSelectCols}
          FROM \`vtal-fpea-prd.agente_fpa.DRE_FINAL\`
          WHERE TIPO IN ('ACTUAL 2026', 'Budget 2026')
            AND ${baseScopeFilter}
            AND NIVEL_2 IS NOT NULL
            AND TRIM(NIVEL_2) NOT IN ('Nio', 'Tecto')
            AND TRIM(AREA) = @area
            AND ${periodFilter}
        `;
        sheetName = `Razao ${area}`.slice(0, 31);
        fileLabel = `Razao_Vtal_${area.replace(/[^a-zA-Z0-9_-]+/g, '_')}`;
      }
    } else {
      // Tecto (NIVEL_2 = 'Tecto') -> Sempre Razão Detalhada Tecto sem filtro de área
      query = `
        SELECT *
        FROM \`vtal-fpea-prd.relatorios.VW_DRE_RELATORIO\`
        WHERE TRIM(NIVEL_2) = 'Tecto'
          AND ${periodFilter}
      `;
      fallbackQuery = `
        SELECT ${detailedSelectCols}
        FROM \`vtal-fpea-prd.agente_fpa.DRE_FINAL\`
        WHERE TIPO IN ('ACTUAL 2026', 'Budget 2026')
          AND ${baseScopeFilter}
          AND TRIM(NIVEL_2) = 'Tecto'
          AND ${periodFilter}
      `;
      sheetName = 'Razao Detalhada Tecto';
      fileLabel = 'Razao_Detalhada_Tecto';
    }

    let rows: Record<string, unknown>[];
    try {
      rows = await queryBigQueryFast(bigquery, query, params);
    } catch (primaryErr) {
      if (fallbackQuery) {
        rows = await queryBigQueryFast(bigquery, fallbackQuery, params);
      } else {
        throw primaryErr;
      }
    }

    const xlsxBuffer = await buildFastXlsxBuffer(rows, sheetName);
    const filename = `${fileLabel}.xlsx`;

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(xlsxBuffer);
  } catch (error: unknown) {
    console.error('[Excel Razão] Falha ao exportar razão em Excel:', error);
    return res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Falha ao exportar planilha Excel.',
    });
  }
});

// Helper para formatar moeda BRL no backend
function formatBRLServer(val: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val);
}

// Endpoint de Chat com Agente Vertex AI Search, Gemini Data Analytics e BigQuery Live
app.post('/api/agent/chat', async (req: Request, res: Response) => {
  try {
    const { message, companyId = 'all', history = [], attachments = [] } = req.body || {};
    if (!message || typeof message !== 'string') {
      return res.status(400).json({ success: false, message: 'Mensagem é obrigatória.' });
    }

    const trimmedMsg = message.trim();
    const inputFiles: ChatFilePayload[] = Array.isArray(attachments)
      ? attachments.slice(0, 4).filter((file: ChatFilePayload) =>
          file && typeof file.name === 'string' && typeof file.mimeType === 'string' &&
          typeof file.dataBase64 === 'string' && file.dataBase64.length <= 12_000_000
        )
      : [];
    const requestedFormat = requestedArtifactFormat(trimmedMsg);
    const extractedFileContext = await extractAttachmentContext(inputFiles);
    const fileContext = inputFiles.length
      ? `\n\nARQUIVOS ANEXADOS PELO USUÁRIO: ${inputFiles.map((file) => file.name).join(', ')}. Analise o conteúdo dos arquivos junto com a solicitação.${extractedFileContext}`
      : '';
    const deckPlanningInstruction = requestedFormat === 'pptx' || requestedFormat === 'pdf'
      ? `\n\nINSTRUÇÃO PARA GERAR O ARQUIVO: além da resposta executiva normal, finalize com um plano de apresentação em JSON válido entre os marcadores <<<DECK_SPEC_JSON>>> e <<<END_DECK_SPEC_JSON>>>. O plano deve ser criado por você a partir da pergunta e dos arquivos: escolha livremente entre 3 e 15 slides de conteúdo, somente os necessários para contar a história. Não use roteiro fixo. Estrutura: {"title":"...","subtitle":"...","slides":[{"title":"Tema | Recorte","subtitle":"unidade e período","type":"summary|chart|table|recommendations|content","takeaway":"conclusão numérica","kpis":[{"label":"...","value":"...","note":"...","tone":"primary|positive|negative|neutral"}],"chart":{"type":"column|bar|line|stacked","categories":["..."],"series":[{"name":"...","values":[1,2]}]},"table":{"headers":["..."],"rows":[["...",1]]},"bullets":[{"title":"...","text":"..."}],"recommendations":[{"title":"...","detail":"...","badge":"..."}]}]}. Use números exatos dos dados; escolha gráficos coerentes; evite duplicar o mesmo insight; cada slide precisa de uma mensagem e, quando aplicável, uma conclusão no takeaway. O JSON é para o renderizador e não substitui a resposta ao usuário.`
      : '';
    const groundedPrompt = buildGroundedAgentPrompt(trimmedMsg + fileContext + deckPlanningInstruction, history);
    const agentRoute = classifyAgentRoute(trimmedMsg);
    let agentReply: string | null = null;
    const agentFiles: ChatFilePayload[] = [];
    let citations: Array<{ title: string; url?: string; snippet?: string }> = [];

    // Perguntas gerais e analises de arquivos usam Claude. Se a chave ainda nao estiver
    // configurada, o fluxo existente do Gemini permanece como contingencia.
    if (agentRoute === 'general' && isClaudeConfigured()) {
      try {
        agentReply = await callClaudeAgent({
          prompt: groundedPrompt,
          files: inputFiles,
          purpose: 'general',
        });
        if (agentReply) console.log('[AI Router] Rota geral processada pelo provedor de apresentacoes.');
      } catch (claudeError) {
        console.warn('[AI Router] Falha na rota geral; usando contingencia GCP:', claudeError);
      }
    }

    // 1. TENTATIVA 1: Agente Executivo de FP&A no Cloud Run (fpa-a2a-agent / A2A Protocol)
    // Conecta automaticamente ao mesmo serviço chamado por '@ Agente Executivo de FP&A V.tal' no Gemini
    if (!agentReply && defaultCredentials) {
      try {
        const auth = new GoogleAuth({ credentials: defaultCredentials as never });
        const a2aUrl = 'https://fpa-a2a-agent-7kylviopuq-uc.a.run.app';
        const idClient = await auth.getIdTokenClient(a2aUrl);
        const headers = await idClient.getRequestHeaders();
        const authHeaders = typeof (headers as Headers).entries === 'function'
          ? Object.fromEntries((headers as Headers).entries())
          : { ...(headers as unknown as Record<string, string>) };

        const messageId = `portal-${Date.now()}`;

        const a2aRes = await fetch(a2aUrl, {
          method: 'POST',
          headers: { ...authHeaders, 'Content-Type': 'application/json', 'Accept': 'text/event-stream' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: messageId,
            method: 'message/stream',
            params: {
              configuration: { blocking: true, acceptedOutputModes: [] },
              message: {
                kind: 'message',
                messageId,
                role: 'user',
                parts: [
                  { kind: 'text', text: groundedPrompt },
                  ...inputFiles.map((file) => ({
                    kind: 'file',
                    file: { name: file.name, mimeType: file.mimeType, bytes: file.dataBase64 },
                  })),
                ],
              },
            },
          })
        });

        if (a2aRes.ok) {
          const sseText = await a2aRes.text();
          let fullText = '';
          const lines = sseText.split('\n');

          let finalResponseText = '';
          let dataResultText = '';

          for (const line of lines) {
            if (line.startsWith('data: ')) {
              try {
                const json = JSON.parse(line.slice(6));
                const event = json.result || json;
                if (event.artifact?.parts) {
                  for (const part of event.artifact.parts) {
                    if (part.text) {
                      if (event.artifact.name === 'Final response') {
                        finalResponseText += (finalResponseText ? '\n\n' : '') + part.text;
                      } else {
                        dataResultText += (dataResultText ? '\n\n' : '') + part.text;
                      }
                    }
                    if (part.file) {
                      const file = part.file;
                      if (typeof file.bytes === 'string' && file.bytes.length <= 20_000_000) {
                        agentFiles.push({
                          name: file.name || `arquivo-${agentFiles.length + 1}`,
                          mimeType: file.mimeType || 'application/octet-stream',
                          dataBase64: file.bytes,
                        });
                      } else if (typeof file.uri === 'string' && /^https:\/\//i.test(file.uri)) {
                        agentFiles.push({
                          name: file.name || `arquivo-${agentFiles.length + 1}`,
                          mimeType: file.mimeType || 'application/octet-stream',
                          url: file.uri,
                        });
                      }
                    }
                  }
                }
              } catch (_) {}
            }
          }

          const chosen = finalResponseText.trim() || dataResultText.trim();
          if (chosen) {
            agentReply = normalizeAgentReplyMarkdown(chosen);
          }
        } else {
          console.warn('[Cloud Run fpa-a2a-agent] Resposta HTTP não autorizada:', a2aRes.status, await a2aRes.text());
        }
      } catch (a2aErr) {
        console.warn('[Cloud Run fpa-a2a-agent] Falha ao consultar agente A2A:', a2aErr);
      }
    }

    // 2. TENTATIVA 2: Vertex AI Search nos motores corporativos da V.tal
    if (!agentReply && defaultCredentials) {
      try {
        const auth = new GoogleAuth({
          credentials: defaultCredentials as never,
          scopes: ['https://www.googleapis.com/auth/cloud-platform']
        });
        const client = await auth.getClient();
        const token = (await client.getAccessToken()).token;

        if (token) {
          const projectNum = '626253571564';
          const engines = [
            { id: 'busca-fpa-financeiro_1781900529276', label: 'Repositório Financeiro GCS' },
            { id: 'busca-fpa-bigquery_1781901951414', label: 'DRE Executiva BigQuery' }
          ];

          for (const eng of engines) {
            const searchEndpoint = `https://discoveryengine.googleapis.com/v1/projects/${projectNum}/locations/global/collections/default_collection/engines/${eng.id}/servingConfigs/default_search:search`;
            
            const searchRes = await fetch(searchEndpoint, {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                query: trimmedMsg,
                pageSize: 3,
                queryExpansionSpec: { condition: 'AUTO' },
                spellCorrectionSpec: { mode: 'AUTO' },
                contentSearchSpec: {
                  snippetSpec: { returnSnippet: true },
                  summarySpec: {
                    summaryResultCount: 3,
                    includeCitations: true
                  }
                }
              })
            });

            if (searchRes.ok) {
              const data = await searchRes.json();
              const summaryText = data.summary?.summaryText;
              
              if (summaryText && summaryText.trim().length > 0) {
                agentReply = `**Resposta do Agente Vertex AI (${eng.label}):**\n\n${summaryText}`;
                
                if (data.results && data.results.length > 0) {
                  data.results.forEach((r: any) => {
                    const docData = r.document?.derivedStructData || r.document?.structData;
                    const title = docData?.title || r.document?.name?.split('/').pop() || eng.label;
                    const snippet = docData?.snippets?.[0]?.snippet || '';
                    citations.push({ title, snippet: snippet ? snippet.replace(/<[^>]*>/g, '') : undefined });
                  });
                }
                break; // Encontrou resposta satisfatória com resumo LLM
              } else if (data.results && data.results.length > 0 && !agentReply) {
                // Snippets caso não haja summary gerado
                const snippets: string[] = [];
                data.results.forEach((r: any) => {
                  const docData = r.document?.derivedStructData || r.document?.structData;
                  const title = docData?.title || r.document?.name?.split('/').pop() || eng.label;
                  const snippet = docData?.snippets?.[0]?.snippet || '';
                  if (snippet) {
                    snippets.push(`• **${title}**: ${snippet.replace(/<[^>]*>/g, '')}`);
                  }
                  citations.push({ title, snippet: snippet ? snippet.replace(/<[^>]*>/g, '') : undefined });
                });

                if (snippets.length > 0) {
                  agentReply = `**Resultados encontrados no Vertex AI Search (${eng.label}):**\n\n${snippets.join('\n\n')}`;
                  break;
                }
              }
            }
          }
        }
      } catch (discErr) {
        console.warn('[Discovery Engine] Erro ao consultar Vertex AI Search:', discErr);
      }
    }

    // 3. TENTATIVA 3 (SOLUÇÃO IMEDIATA): Consulta em Tempo Real ao BigQuery Oficial
    // A conta de serviço já é Administradora do BigQuery no projeto vtal-fpea-prd!
    if (!agentReply && defaultCredentials) {
      try {
        const bq = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
        const lower = trimmedMsg.toLowerCase();

        // Identifica empresa solicitada
        let empresaFilter = '';
        if (companyId === 'nio' || lower.includes('nio')) {
          empresaFilter = "AND (empresa = 'BR20' OR NIO_N1 IS NOT NULL)";
        } else if (companyId === 'vtal' || lower.includes('vtal')) {
          empresaFilter = "AND (empresa = 'BR10' OR empresa = 'BR20')";
        } else if (companyId === 'tecto' || lower.includes('tecto')) {
          empresaFilter = "AND (empresa = 'BR30' OR empresa = 'BR31')";
        }

        // Executa agregação dinâmica no BigQuery
        const bqQuery = `
          SELECT 
            COALESCE(NIO_N1, CLASSIFICACAO_FPA, ARVORE_DF2, 'Outras Despesas') as categoria,
            COALESCE(NIO_N2, NIVEL_2, 'Geral') as subcategoria,
            ROUND(SUM(valor), 2) as total_valor,
            COUNT(*) as total_linhas
          FROM \`vtal-fpea-prd.agente_fpa.DRE_FINAL_EXECUTIVA_IA\`
          WHERE anomes IN ('2026/8', '2026/9')
            AND valor < 0
            AND COALESCE(NIO_N1, CLASSIFICACAO_FPA, '') NOT IN ('0', '', 'SEM_REGRA')
            ${empresaFilter}
          GROUP BY 1, 2
          HAVING total_valor IS NOT NULL
          ORDER BY total_valor ASC
          LIMIT 6
        `;

        const [rows] = await bq.query({ query: bqQuery });

        if (rows && rows.length > 0) {
          const compName = companyId === 'nio' ? 'NIO Fibra' : companyId === 'vtal' ? 'V.tal' : companyId === 'tecto' ? 'Tecto' : 'Consolidado do Grupo';
          
          let responseText = `**Análise BigQuery em Tempo Real · ${compName}**\n\n`;
          responseText += `Principais ofensores de despesas extraídos diretamente da tabela \`vtal-fpea-prd.agente_fpa.DRE_FINAL_EXECUTIVA_IA\` (competência 2026/08 - 2026/09):\n\n`;

          rows.forEach((r: any, idx: number) => {
            const formatted = formatBRLServer(Number(r.total_valor) || 0);
            responseText += `${idx + 1}. **${r.categoria}** → *${r.subcategoria}*: \`${formatted}\` (${r.total_linhas} lançamentos)\n`;
          });

          responseText += `\n💡 *Dados consultados diretamente no BigQuery oficial com a credencial de serviço. Assim que o administrador conceder a permissão do agente Gemini/Vertex AI, você também poderá conversar diretamente com o modelo em linguagem livre!*`;

          agentReply = responseText;
          citations.push({
            title: 'BigQuery: vtal-fpea-prd.agente_fpa.DRE_FINAL_EXECUTIVA_IA',
            snippet: `Consulta agregada em tempo real para ${compName}`
          });
        }
      } catch (bqErr) {
        console.warn('[BigQuery Live Query] Falha ao rodar consulta:', bqErr);
      }
    }

    // Em pedidos corporativos, o Gemini/BigQuery continua sendo a fonte dos dados.
    // O Claude recebe apenas a resposta governada para melhorar narrativa e planejar arquivos.
    if (agentReply && agentRoute === 'corporate-data' && isClaudeConfigured()) {
      try {
        const governedReply = agentReply;
        const synthesisPrompt = `${groundedPrompt}\n\nDADOS CORPORATIVOS GOVERNADOS JÁ CONSULTADOS PELO MECANISMO INTERNO:\n${governedReply}\n\nProduza a resposta final usando exclusivamente os dados acima. Preserve números, unidades, períodos e ressalvas.`;
        const improved = await callClaudeAgent({
          prompt: synthesisPrompt,
          files: [],
          purpose: 'corporate-synthesis',
        });
        if (improved) agentReply = improved;
      } catch (claudeError) {
        console.warn('[AI Router] Falha na sintese corporativa; preservando resposta governada:', claudeError);
      }
    }

    if (agentReply) {
      if (requestedFormat && agentFiles.length === 0) {
        try {
          agentFiles.push(await buildChatArtifact(requestedFormat, trimmedMsg, agentReply, inputFiles));
        } catch (artifactError) {
          console.warn('[Chat Agent] Não foi possível gerar o arquivo solicitado:', artifactError);
        }
      }
      return res.json({
        success: true,
        reply: stripDeckSpec(normalizeAgentReplyMarkdown(agentReply)),
        files: agentFiles,
        citations,
        source: 'Agente FP&A'
      });
    }

    // Resposta contextualizada executiva padrão
    const companyNames: Record<string, string> = {
      nio: 'NIO Fibra (Operação FTTH)',
      vtal: 'V.tal (Rede Neutra & Infraestrutura)',
      tecto: 'Tecto Data Centers',
      all: 'Consolidado do Grupo (NIO, V.tal e Tecto)'
    };

    const targetCompany = companyNames[companyId] || 'Operação Selecionada';
    return res.json({
      success: true,
      reply: `Com base nos dados de FP&A de **${targetCompany}**:\n\nA sua solicitação foi recebida. As conexões com o BigQuery e os Agentes do GCP (\`vtal-fpea-prd\`) estão ativas e aguardando as permissões finais do IAM.`,
      citations: [],
      source: 'fpa-lakehouse-assistant'
    });
  } catch (error: any) {
    console.error('[Chat Agent] Erro no processamento:', error);
    return res.status(500).json({ success: false, message: 'Erro interno ao processar chat.' });
  }
});

function parseEnergyFiltersFromSource(source: Record<string, unknown>): EnergyFilterParams {
  const str = (val: unknown) => (typeof val === 'string' && val.trim() ? val.trim() : undefined);
  return {
    anomes: str(source.anomes),
    contrato: str(source.contrato),
    uf: str(source.uf),
    ufMode: source.ufMode === 'registered' ? 'registered' : 'consolidated',
    centroCusto: str(source.centroCusto),
    estacao: str(source.estacao),
    fornecedor: str(source.fornecedor),
    empresa: str(source.empresa),
    tipoContrato: str(source.tipoContrato),
    search: str(source.search),
  };
}

app.get('/api/energy/filters', async (_req: Request, res: Response) => {
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const data = await getEnergyFilterOptions(bigquery);
    return res.json({ success: true, data });
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[Energy Filters] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

app.get('/api/energy/dashboard', async (req: Request, res: Response) => {
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const filters = parseEnergyFiltersFromSource(req.query as Record<string, unknown>);
    const data = await getEnergyDashboardData(bigquery, filters);
    return res.json({ success: true, data });
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[Energy Dashboard] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

app.get('/api/energy/uf-drill', async (req: Request, res: Response) => {
  const uf = typeof req.query.uf === 'string' ? req.query.uf.trim() : '';
  if (!uf) {
    return res.status(400).json({ success: false, message: 'Informe a UF para detalhamento.' });
  }
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const filters = parseEnergyFiltersFromSource(req.query as Record<string, unknown>);
    const data = await getEnergyUfDrilldown(bigquery, uf, filters);
    return res.json({ success: true, data });
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[Energy UF Drill] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

app.get('/api/energy/ledger', async (req: Request, res: Response) => {
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const filters = parseEnergyFiltersFromSource(req.query as Record<string, unknown>);
    const page = Number(req.query.page || 1);
    const pageSize = Number(req.query.pageSize || 50);
    const sortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'valor_abs';
    const data = await getEnergyLedgerPage(bigquery, filters, { page, pageSize, sortBy });
    return res.json({ success: true, data });
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[Energy Ledger] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

app.post('/api/energy/export-excel', async (req: Request, res: Response) => {
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const filters = parseEnergyFiltersFromSource((req.body || {}) as Record<string, unknown>);
    const { buffer } = await exportEnergyExcelBuffer(bigquery, filters);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="Energia_ACTUAL_2026_Razao_Detalhado.xlsx"'
    );
    return res.send(buffer);
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[Energy Export Excel] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

function parseRealEstateFiltersFromSource(source: Record<string, unknown>): RealEstateFilterParams {
  const str = (val: unknown) => (typeof val === 'string' && val.trim() ? val.trim() : undefined);
  return {
    tipo: str(source.tipo),
    anomes: str(source.anomes),
    contrato: str(source.contrato),
    uf: str(source.uf),
    ufMode: source.ufMode === 'registered' ? 'registered' : 'consolidated',
    centroCusto: str(source.centroCusto),
    estacao: str(source.estacao),
    fornecedor: str(source.fornecedor),
    pais: str(source.pais),
    tipoOperacao: str(source.tipoOperacao),
    tipoRe: str(source.tipoRe),
    classificacao: str(source.classificacao),
    search: str(source.search),
  };
}

app.get('/api/real-estate/filters', async (req: Request, res: Response) => {
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const tipo = typeof req.query.tipo === 'string' && req.query.tipo.trim() ? req.query.tipo.trim() : 'ACTUAL 2026';
    const data = await getRealEstateFilterOptions(bigquery, tipo);
    return res.json({ success: true, data });
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[Real Estate Filters] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

app.get('/api/real-estate/dashboard', async (req: Request, res: Response) => {
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const filters = parseRealEstateFiltersFromSource(req.query as Record<string, unknown>);
    const data = await getRealEstateDashboardData(bigquery, filters);
    return res.json({ success: true, data });
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[Real Estate Dashboard] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

app.get('/api/real-estate/uf-drill', async (req: Request, res: Response) => {
  const uf = typeof req.query.uf === 'string' ? req.query.uf.trim() : '';
  if (!uf) {
    return res.status(400).json({ success: false, message: 'Informe a UF para detalhamento.' });
  }
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const filters = parseRealEstateFiltersFromSource(req.query as Record<string, unknown>);
    const data = await getRealEstateUfDrilldown(bigquery, uf, filters);
    return res.json({ success: true, data });
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[Real Estate UF Drill] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

app.get('/api/real-estate/ledger', async (req: Request, res: Response) => {
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const filters = parseRealEstateFiltersFromSource(req.query as Record<string, unknown>);
    const page = Number(req.query.page || 1);
    const pageSize = Number(req.query.pageSize || 50);
    const sortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'valor_abs';
    const data = await getRealEstateLedgerPage(bigquery, filters, { page, pageSize, sortBy });
    return res.json({ success: true, data });
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[Real Estate Ledger] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

app.post('/api/real-estate/export-excel', async (req: Request, res: Response) => {
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const filters = parseRealEstateFiltersFromSource((req.body || {}) as Record<string, unknown>);
    const { buffer } = await exportRealEstateExcelBuffer(bigquery, filters);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="Real_Estate_Razao_Detalhado.xlsx"'
    );
    return res.send(buffer);
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[Real Estate Export Excel] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

app.get('/api/real-estate/excel-model', async (req: Request, res: Response) => {
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const actCutoffMonth = Number(req.query.actCutoffMonth || 10);
    const includeOverheadCc = req.query.includeOverheadCc !== 'false';
    const filters = parseRealEstateFiltersFromSource(req.query as Record<string, unknown>);
    const data = await getRealEstateExcelModelData(bigquery, {
      actCutoffMonth,
      includeOverheadCc,
      filters,
    });
    return res.json({ success: true, data });
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[Real Estate Excel Model] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

app.post('/api/real-estate/export-model-excel', async (req: Request, res: Response) => {
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const body = (req.body || {}) as Record<string, unknown>;
    const actCutoffMonth = Number(body.actCutoffMonth || 10);
    const includeOverheadCc = body.includeOverheadCc !== false;
    const excelSign = body.excelSign !== false;
    const filters = parseRealEstateFiltersFromSource(body);
    const { buffer } = await exportRealEstateExcelModelBuffer(bigquery, {
      actCutoffMonth,
      includeOverheadCc,
      excelSign,
      filters,
    });
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="Real_Estate_Modelo_Base_PL_2026.xlsx"'
    );
    return res.send(buffer);
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[Real Estate Export Model Excel] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

app.get('/api/real-estate/export-depara-rules', (_req: Request, res: Response) => {
  try {
    const buffer = exportRealEstateDeparaRulesBuffer();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="Real_Estate_Regras_DePara.xlsx"'
    );
    return res.send(buffer);
  } catch (error: unknown) {
    console.error('[Real Estate Export De/Para] Erro:', error);
    return res.status(500).json({ success: false, message: 'Erro ao gerar planilha de regras De/Para.' });
  }
});

function parseLegalFiltersFromSource(source: Record<string, unknown>): LegalFilterParams {
  const str = (val: unknown) => (typeof val === 'string' && val.trim() ? val.trim() : undefined);
  return {
    empresa: str(source.empresa),
    classificacao: str(source.classificacao),
    diretoria: str(source.diretoria),
    gerencia: str(source.gerencia) || str(source.gerente),
    descricao: str(source.descricao),
    pais: str(source.pais),
    centroCusto: str(source.centroCusto),
    fornecedor: str(source.fornecedor),
    contaRazao: str(source.contaRazao),
    pedidoCompra: str(source.pedidoCompra),
    atribuicao: str(source.atribuicao),
    anomes: str(source.anomes),
    search: str(source.search),
    ledgerTipo: str(source.ledgerTipo),
  };
}

app.get('/api/legal/filters', async (_req: Request, res: Response) => {
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const data = await getLegalFilterOptions(bigquery);
    return res.json({ success: true, data });
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[Legal Filters] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

function normalizeJustificationImpacts(raw: unknown): Array<{
  id: string;
  name: string;
  value: number;
  justification: string;
}> {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const name = String(obj.name || 'Desvio').trim();
      const value = Number(obj.value);
      const safeValue = Number.isFinite(value) ? value : 0;
      const justification = String(obj.justification || '').trim();
      return {
        id: String(obj.id || `impact-${idx}`),
        name,
        value: safeValue,
        justification,
      };
    })
    .filter((item) => item.justification.length > 0 || Math.abs(item.value) >= 1);
}

interface LegalDashboardLike {
  refMonth: number;
  byClassification: Array<{ classificacao: string } & Record<string, unknown>>;
  [key: string]: unknown;
}

async function enrichLegalDashboardWithJustifications(
  data: LegalDashboardLike,
  filters: LegalFilterParams
): Promise<LegalDashboardLike & { justificationsPeriod?: string }> {
  const anomesList = parseAnomesList(filters.anomes);
  const lastSelectedAnomes = anomesList.length > 0 ? anomesList[anomesList.length - 1] : null;
  const explicitPeriod = lastSelectedAnomes ? normalizeReportPeriod(lastSelectedAnomes) : null;
  const requestedPeriod = explicitPeriod || `2026/${data.refMonth}`;

  try {
    const cacheItem = await getCompanyEntriesFast('vtal', false);
    const entries = Object.values(cacheItem.entriesByPath || {});

    // Indexar entradas do bucket pela classificação FP&A, priorizando AREA = Legal
    const entryByClassif = new Map<string, Record<string, unknown>>();
    for (const entry of entries) {
      const rMeta = entry.row as Record<string, unknown> | undefined;
      const area = String(rMeta?.area || '').trim().toLowerCase();
      const classif = String((rMeta && rMeta.n3) || entry.classification || '')
        .trim()
        .toLowerCase();
      if (!classif) continue;
      if (area === 'legal' || !entryByClassif.has(classif)) {
        entryByClassif.set(classif, entry);
      }
    }

    const matchedEntries = data.byClassification
      .map((c) => entryByClassif.get(c.classificacao.trim().toLowerCase()))
      .filter((e): e is Record<string, unknown> => Boolean(e));

    let effectivePeriod = requestedPeriod;
    let isFallbackPeriod = false;

    // Se "Todos os meses" estiver ativo e o mês corrente (ex: 2026/11) ainda não tiver
    // justificativas fechadas no bucket, exibe o último fechamento disponível (ex: 2026/10)
    if (!explicitPeriod && matchedEntries.length > 0) {
      const hasAnyForRequested = matchedEntries.some((entry) => {
        const resolved = resolveEntryForPeriod(entry, requestedPeriod);
        if (!resolved) return false;
        return (
          normalizeJustificationImpacts(resolved.vsOrcadoImpacts).length > 0 ||
          normalizeJustificationImpacts(resolved.momImpacts).length > 0 ||
          normalizeJustificationImpacts(resolved.ytdImpacts).length > 0
        );
      });

      if (!hasAnyForRequested) {
        const reqOrder = parsePeriodSortKey(requestedPeriod);
        const candidatePeriods = new Set<string>();
        for (const entry of matchedEntries) {
          const rawPeriods =
            entry.periods && typeof entry.periods === 'object'
              ? (entry.periods as Record<string, unknown>)
              : {};
          for (const pKey of Object.keys(rawPeriods)) {
            const norm = normalizeReportPeriod(pKey);
            if (norm && (reqOrder === 0 || parsePeriodSortKey(norm) <= reqOrder)) {
              candidatePeriods.add(norm);
            }
          }
        }
        const sortedCandidates = Array.from(candidatePeriods).sort(
          (a, b) => parsePeriodSortKey(b) - parsePeriodSortKey(a)
        );
        if (sortedCandidates.length > 0) {
          effectivePeriod = sortedCandidates[0];
          isFallbackPeriod = true;
        }
      }
    }

    const enrichedByClassification = data.byClassification.map((row) => {
      const entry = entryByClassif.get(row.classificacao.trim().toLowerCase());
      if (!entry) {
        return {
          ...row,
          justifications: {
            period: effectivePeriod,
            isFallbackPeriod,
            vsOrcadoImpacts: [],
            momImpacts: [],
            ytdImpacts: [],
          },
        };
      }

      const resolved = resolveEntryForPeriod(entry, effectivePeriod);
      const periodMetaMap =
        entry.periodMetadata && typeof entry.periodMetadata === 'object'
          ? (entry.periodMetadata as Record<string, Record<string, unknown>>)
          : {};
      const periodMeta = periodMetaMap[effectivePeriod] || {};

      return {
        ...row,
        justifications: {
          period: effectivePeriod,
          isFallbackPeriod,
          updatedAt: typeof periodMeta.updatedAt === 'string' ? periodMeta.updatedAt : undefined,
          updatedBy: typeof periodMeta.updatedBy === 'string' ? periodMeta.updatedBy : undefined,
          vsOrcadoImpacts: normalizeJustificationImpacts(resolved?.vsOrcadoImpacts),
          momImpacts: normalizeJustificationImpacts(resolved?.momImpacts),
          ytdImpacts: normalizeJustificationImpacts(resolved?.ytdImpacts),
        },
      };
    });

    return {
      ...data,
      justificationsPeriod: effectivePeriod,
      byClassification: enrichedByClassification,
    };
  } catch (err) {
    console.warn('[Legal Justifications] Falha ao anexar justificativas:', err);
    return {
      ...data,
      justificationsPeriod: requestedPeriod,
    };
  }
}

app.get('/api/legal/dashboard', async (req: Request, res: Response) => {
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const filters = parseLegalFiltersFromSource(req.query as Record<string, unknown>);
    const rawData = (await getLegalDashboardData(bigquery, filters)) as LegalDashboardLike;
    const data = await enrichLegalDashboardWithJustifications(rawData, filters);
    return res.json({ success: true, data });
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[Legal Dashboard] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

app.get('/api/legal/ledger', async (req: Request, res: Response) => {
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const filters = parseLegalFiltersFromSource(req.query as Record<string, unknown>);
    const page = Number(req.query.page || 1);
    const pageSize = Number(req.query.pageSize || 50);
    const sortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'valor_abs';
    const data = await getLegalLedgerPage(bigquery, filters, { page, pageSize, sortBy });
    return res.json({ success: true, data });
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[Legal Ledger] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

app.post('/api/legal/export-excel', async (req: Request, res: Response) => {
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const filters = parseLegalFiltersFromSource((req.body || {}) as Record<string, unknown>);
    const { buffer } = await exportLegalExcelBuffer(bigquery, filters);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="Legal_Governanca_Razao_2026.xlsx"'
    );
    return res.send(buffer);
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[Legal Export Excel] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

function parseB2bFiltersFromSource(source: Record<string, unknown>): B2bFilterParams {
  const str = (val: unknown) => (typeof val === 'string' && val.trim() ? val.trim() : undefined);
  const rawHr = str(source.hrMode);
  const hrMode: B2bHrMode =
    rawHr === 'exclude_hr' || rawHr === 'only_hr' ? rawHr : 'all';
  const rawInc = source.includeInactiveCc;
  const includeInactiveCc =
    rawInc === false || rawInc === 'false' || rawInc === '0' ? false : true;

  return {
    team: str(source.team),
    manager: str(source.manager),
    centroCusto: str(source.centroCusto),
    hrMode,
    includeInactiveCc,
    classificacao: str(source.classificacao),
    areaDre: str(source.areaDre),
    fornecedor: str(source.fornecedor),
    contaRazao: str(source.contaRazao),
    pedidoCompra: str(source.pedidoCompra),
    anomes: str(source.anomes),
    search: str(source.search),
    ledgerTipo: str(source.ledgerTipo),
  };
}

app.get('/api/b2b/filters', async (_req: Request, res: Response) => {
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const data = await getB2bFilterOptions(bigquery);
    return res.json({ success: true, data });
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[B2B Filters] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

app.get('/api/b2b/dashboard', async (req: Request, res: Response) => {
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const filters = parseB2bFiltersFromSource(req.query as Record<string, unknown>);
    const data = await getB2bDashboardData(bigquery, filters);
    return res.json({ success: true, data });
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[B2B Dashboard] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

app.get('/api/b2b/ledger', async (req: Request, res: Response) => {
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const filters = parseB2bFiltersFromSource(req.query as Record<string, unknown>);
    const page = Number(req.query.page || 1);
    const pageSize = Number(req.query.pageSize || 50);
    const sortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'valor_abs';
    const data = await getB2bLedgerPage(bigquery, filters, { page, pageSize, sortBy });
    return res.json({ success: true, data });
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[B2B Ledger] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

app.post('/api/b2b/export-excel', async (req: Request, res: Response) => {
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const filters = parseB2bFiltersFromSource((req.body || {}) as Record<string, unknown>);
    const { buffer } = await exportB2bExcelBuffer(bigquery, filters);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="B2B_Governanca_Razao_2026.xlsx"'
    );
    return res.send(buffer);
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[B2B Export Excel] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

function parseIfrs16FiltersFromSource(source: Record<string, unknown>): Ifrs16FilterParams {
  const str = (val: unknown) => (typeof val === 'string' && val.trim() ? val.trim() : undefined);
  return {
    contaRazao: str(source.contaRazao),
    tipoLancamento: str(source.tipoLancamento),
    contaContrapartida: str(source.contaContrapartida),
    anomes: str(source.anomes),
    search: str(source.search),
  };
}

app.get('/api/ifrs16/dashboard', async (req: Request, res: Response) => {
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const filters = parseIfrs16FiltersFromSource(req.query as Record<string, unknown>);
    const forceRefresh = req.query.refresh === '1';
    const data = await getIfrs16DashboardData(bigquery, filters, forceRefresh);
    return res.json({ success: true, data });
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[IFRS16 Dashboard] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

app.post('/api/ifrs16/export-excel', async (req: Request, res: Response) => {
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const filters = parseIfrs16FiltersFromSource((req.body || {}) as Record<string, unknown>);
    const { buffer } = await exportIfrs16ExcelBuffer(bigquery, filters);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', 'attachment; filename="IFRS16_VW_IFRS16.xlsx"');
    return res.send(buffer);
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[IFRS16 Export Excel] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

function parseRhFiltersFromSource(source: Record<string, unknown>): RhFilterParams {
  const str = (val: unknown) => (typeof val === 'string' && val.trim() ? val.trim() : undefined);
  const rawNat = str(source.natureza)?.toUpperCase();
  const natureza: RhFilterParams['natureza'] =
    rawNat === 'OPEX' || rawNat === 'CAPEX' ? rawNat : 'ALL';
  return {
    natureza,
    empresa: str(source.empresa),
    centroCusto: str(source.centroCusto),
    mes: str(source.mes),
  };
}

app.get('/api/rh/dashboard', (req: Request, res: Response) => {
  try {
    const filters = parseRhFiltersFromSource(req.query as Record<string, unknown>);
    const data = getRhDashboardData(filters);
    return res.json({ success: true, data });
  } catch (error: unknown) {
    console.error('[RH Dashboard] Erro:', error);
    return res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Erro ao carregar painel RH 2027.',
    });
  }
});

app.post('/api/rh/import', (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as { fileName?: unknown; base64?: unknown };
    const fileName = typeof body.fileName === 'string' && body.fileName.trim()
      ? body.fileName.trim()
      : 'RH_Budget_2027.xlsx';
    const base64 = typeof body.base64 === 'string' ? body.base64.trim() : '';
    if (!base64) {
      return res.status(400).json({
        success: false,
        message: 'Nenhum conteúdo Excel recebido para importação.',
      });
    }
    const cleanB64 = base64.includes(',') ? base64.split(',').pop() || '' : base64;
    const buffer = Buffer.from(cleanB64, 'base64');
    const meta = importRhWorkbookBuffer(buffer, fileName);
    const data = getRhDashboardData({});
    return res.json({ success: true, meta, data });
  } catch (error: unknown) {
    console.error('[RH Import Excel] Erro:', error);
    return res.status(400).json({
      success: false,
      message: error instanceof Error ? error.message : 'Falha ao processar planilha Excel do RH.',
    });
  }
});

app.post('/api/rh/export-excel', async (req: Request, res: Response) => {
  try {
    const filters = parseRhFiltersFromSource((req.body || {}) as Record<string, unknown>);
    const buffer = await exportRhExcelBuffer(filters);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', 'attachment; filename="Quadro_HR_Budget_2027.xlsx"');
    return res.send(buffer);
  } catch (error: unknown) {
    console.error('[RH Export Excel] Erro:', error);
    return res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Erro ao exportar Excel do RH.',
    });
  }
});

// =========================================================================
// MÓDULO LTV (LIFE TIME VALUE) — UPLOAD & ANÁLISE (CAC + CUSTO DE SERVIR)
// =========================================================================

app.get('/api/ltv/state', (_req: Request, res: Response) => {
  try {
    const data = getLtvState();
    return res.json({ success: true, data });
  } catch (error: unknown) {
    console.error('[LTV State] Erro:', error);
    return res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Erro ao carregar estado do módulo LTV.',
    });
  }
});

app.post(
  '/api/ltv/upload-chunk',
  express.raw({ type: 'application/octet-stream', limit: '8mb' }),
  (req: Request, res: Response) => {
    try {
      const uploadId =
        typeof req.query.uploadId === 'string'
          ? req.query.uploadId.trim()
          : String(req.headers['x-upload-id'] || '').trim();
      const chunkIndexRaw =
        typeof req.query.chunkIndex === 'string'
          ? req.query.chunkIndex
          : String(req.headers['x-chunk-index'] || '');
      const chunkIndex = Number(chunkIndexRaw);
      const slotRaw =
        typeof req.query.slot === 'string'
          ? req.query.slot.trim()
          : String(req.headers['x-ltv-slot'] || '').trim();

      if (!isValidLtvSlot(slotRaw)) {
        return res.status(400).json({ success: false, message: 'Slot de arquivo LTV inválido.' });
      }
      if (!isValidUploadId(uploadId)) {
        return res.status(400).json({ success: false, message: 'Identificador de upload inválido.' });
      }
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        return res.status(400).json({ success: false, message: 'Parte do arquivo vazia ou inválida.' });
      }

      const result = appendLtvUploadChunk(uploadId, chunkIndex, req.body);
      return res.json({ success: true, ...result });
    } catch (error: unknown) {
      console.error('[LTV Upload Chunk] Erro:', error);
      return res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Falha ao receber parte do arquivo.',
      });
    }
  }
);

app.post('/api/ltv/upload-complete', async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as {
      slot?: unknown;
      uploadId?: unknown;
      fileName?: unknown;
      totalChunks?: unknown;
    };
    const slotRaw = typeof body.slot === 'string' ? body.slot.trim() : '';
    const uploadId = typeof body.uploadId === 'string' ? body.uploadId.trim() : '';
    const fileName =
      typeof body.fileName === 'string' && body.fileName.trim()
        ? body.fileName.trim()
        : `${slotRaw}.csv`;
    const totalChunks = Number(body.totalChunks);

    if (!isValidLtvSlot(slotRaw)) {
      return res.status(400).json({ success: false, message: 'Slot de arquivo LTV inválido.' });
    }
    if (!isValidUploadId(uploadId)) {
      return res.status(400).json({ success: false, message: 'Identificador de upload inválido.' });
    }
    if (!Number.isInteger(totalChunks) || totalChunks <= 0) {
      return res.status(400).json({ success: false, message: 'Quantidade de partes inválida.' });
    }

    const data = await finalizeLtvChunkUpload(slotRaw, uploadId, fileName, totalChunks);
    if (slotRaw === 'comissao' && fileName.toLowerCase().endsWith('.csv')) {
      try {
        const storage = getStorageClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
        const csvPath = path.resolve(process.cwd(), 'server', 'data', 'ltv', 'comissao.csv');
        const sync = await syncComissaoResumoCsvToGcs(csvPath, storage);
        console.log('[LTV GCS Sync] tb_comissao_resumo.csv:', sync);
      } catch (syncErr) {
        console.warn('[LTV GCS Sync] Falha não bloqueante ao atualizar bucket:', syncErr);
      }
    }
    return res.json({ success: true, data });
  } catch (error: unknown) {
    console.error('[LTV Upload Complete] Erro:', error);
    return res.status(400).json({
      success: false,
      message: error instanceof Error ? error.message : 'Falha ao finalizar processamento do arquivo.',
    });
  }
});

app.post('/api/ltv/upload', async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as {
      slot?: unknown;
      fileName?: unknown;
      base64?: unknown;
    };
    const slotRaw = typeof body.slot === 'string' ? body.slot.trim() : '';
    if (!isValidLtvSlot(slotRaw)) {
      return res.status(400).json({
        success: false,
        message: 'Slot de arquivo LTV inválido.',
      });
    }
    const fileName =
      typeof body.fileName === 'string' && body.fileName.trim()
        ? body.fileName.trim()
        : `${slotRaw}.xlsx`;
    const base64 = typeof body.base64 === 'string' ? body.base64.trim() : '';
    if (!base64) {
      return res.status(400).json({
        success: false,
        message: 'Nenhum conteúdo de arquivo recebido.',
      });
    }
    const cleanB64 = base64.includes(',') ? base64.split(',').pop() || '' : base64;
    const buffer = Buffer.from(cleanB64, 'base64');
    if (buffer.length > 36 * 1024 * 1024) {
      return res.status(413).json({
        success: false,
        message: 'Arquivo acima do limite permitido (36 MB).',
      });
    }
    const data = await importLtvFileBuffer(slotRaw, buffer, fileName);
    return res.json({ success: true, data });
  } catch (error: unknown) {
    console.error('[LTV Upload] Erro:', error);
    return res.status(400).json({
      success: false,
      message: error instanceof Error ? error.message : 'Falha ao processar arquivo enviado.',
    });
  }
});

app.delete('/api/ltv/files/:slot', (req: Request, res: Response) => {
  try {
    const slotRaw = String(req.params.slot || '').trim();
    if (!isValidLtvSlot(slotRaw)) {
      return res.status(400).json({ success: false, message: 'Slot de arquivo LTV inválido.' });
    }
    const data = deleteLtvFileSlot(slotRaw);
    return res.json({ success: true, data });
  } catch (error: unknown) {
    console.error('[LTV Delete] Erro:', error);
    return res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Erro ao remover arquivo.',
    });
  }
});

app.get('/api/ltv/preview', async (req: Request, res: Response) => {
  try {
    const slotRaw = typeof req.query.slot === 'string' ? req.query.slot.trim() : '';
    if (!isValidLtvSlot(slotRaw)) {
      return res.status(400).json({ success: false, message: 'Slot de arquivo LTV inválido.' });
    }
    const sheetName = typeof req.query.sheet === 'string' ? req.query.sheet : undefined;
    const offset = Number(req.query.offset || 0);
    const limit = Number(req.query.limit || 80);
    const search = typeof req.query.search === 'string' ? req.query.search : '';
    const data = await getLtvSheetPreview(slotRaw, sheetName, { offset, limit, search });
    return res.json({ success: true, data });
  } catch (error: unknown) {
    console.error('[LTV Preview] Erro:', error);
    return res.status(400).json({
      success: false,
      message: error instanceof Error ? error.message : 'Erro ao visualizar aba do arquivo.',
    });
  }
});

app.get('/api/ltv/dashboard', async (req: Request, res: Response) => {
  try {
    const refresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const data = await getLtvExecutiveDashboard(bigquery, refresh);
    return res.json({ success: true, data });
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[LTV Dashboard] Erro:', error);
    return res.status(500).json({
      success: false,
      message: formatted.message || 'Erro ao carregar visão executiva LTV em tempo real.',
    });
  }
});

app.post('/api/ltv/export-executive-excel', async (_req: Request, res: Response) => {
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const buffer = await exportLtvExecutiveExcelBuffer(bigquery);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', 'attachment; filename="Life_Time_Value_2026.xlsx"');
    return res.send(buffer);
  } catch (error: unknown) {
    console.error('[LTV Export Executive Excel] Erro:', error);
    return res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Erro ao exportar Excel executivo LTV.',
    });
  }
});

app.post('/api/ltv/export-excel', async (_req: Request, res: Response) => {
  try {
    const buffer = await exportLtvCommissionExcelBuffer();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', 'attachment; filename="LTV_Comissao_Consolidada.xlsx"');
    return res.send(buffer);
  } catch (error: unknown) {
    console.error('[LTV Export Excel] Erro:', error);
    return res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Erro ao exportar planilha LTV.',
    });
  }
});

// Garante resposta JSON (nunca HTML) para erros de payload nas rotas /api/ltv
app.use(
  '/api/ltv',
  (err: unknown, _req: Request, res: Response, _next: express.NextFunction) => {
    const status =
      typeof err === 'object' && err !== null && 'status' in err && typeof err.status === 'number'
        ? err.status
        : 400;
    const message =
      status === 413
        ? 'Parte do arquivo acima do limite permitido pelo servidor.'
        : err instanceof Error
          ? err.message
          : 'Erro ao processar requisição do módulo LTV.';
    return res.status(status).json({ success: false, message });
  }
);

function parsePlanFinFiltersFromSource(source: Record<string, unknown>): PlanFinFilterParams {
  const str = (val: unknown) => (typeof val === 'string' && val.trim() ? val.trim() : undefined);
  return {
    anomes: str(source.anomes),
    pacote: str(source.pacote),
    subPacote: str(source.subPacote),
  };
}

app.get('/api/plan-fin/filters', async (_req: Request, res: Response) => {
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const data = await getPlanFinFilterOptions(bigquery);
    return res.json({ success: true, data });
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[Plan Fin Filters] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

app.get('/api/plan-fin/dashboard', async (req: Request, res: Response) => {
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const filters = parsePlanFinFiltersFromSource(req.query as Record<string, unknown>);
    const data = await getPlanFinDashboardData(bigquery, filters);
    return res.json({ success: true, data });
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[Plan Fin Dashboard] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

app.get('/api/plan-fin/justifications', async (req: Request, res: Response) => {
  try {
    const anomes =
      typeof req.query.anomes === 'string' && req.query.anomes.trim()
        ? req.query.anomes.trim()
        : undefined;
    const rawRefMonth = Number(req.query.refMonth);
    const maxClosedMonth =
      Number.isFinite(rawRefMonth) && rawRefMonth >= 1 && rawRefMonth <= 12
        ? Math.trunc(rawRefMonth)
        : 11;
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';

    const cacheItem = await getCompanyEntriesFast('vtal', forceRefresh);
    const entries = Object.values(cacheItem.entriesByPath);
    const data = buildPlanFinJustifications({
      entries,
      anomes,
      maxClosedMonth,
      resolveEntryForPeriod,
    });
    return res.json({ success: true, data });
  } catch (error: unknown) {
    console.error('[Plan Fin Justifications] Erro:', error);
    return res.status(500).json({
      success: false,
      message:
        error instanceof Error ? error.message : 'Erro ao carregar justificativas de V.tal.',
    });
  }
});

app.post('/api/plan-fin/export-excel', async (req: Request, res: Response) => {
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const filters = parsePlanFinFiltersFromSource((req.body || {}) as Record<string, unknown>);
    const { buffer } = await exportPlanFinExcelBuffer(bigquery, filters);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="Plan_Fin_Executivo_Vtal_OPEX_2026.xlsx"'
    );
    return res.send(buffer);
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[Plan Fin Export Excel] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

function parseCapexBody(body: Record<string, unknown>): CapexCustomQueryParams {
  const arr = (val: unknown): string[] | undefined =>
    Array.isArray(val) ? val.filter((v): v is string => typeof v === 'string' && Boolean(v.trim())) : undefined;
  const str = (val: unknown): string | undefined =>
    typeof val === 'string' && val.trim() ? val.trim() : undefined;
  return {
    reports: arr(body.reports),
    months: arr(body.months),
    areas: arr(body.areas),
    empresas: arr(body.empresas),
    pepTypes: arr(body.pepTypes),
    entryTypes: arr(body.entryTypes),
    docTypes: arr(body.docTypes),
    projectPrefix: str(body.projectPrefix),
    selectedProjects: arr(body.selectedProjects),
    textSearch: str(body.textSearch),
    columns: arr(body.columns),
    limit: typeof body.limit === 'number' ? body.limit : undefined,
  };
}

app.get('/api/capex/executive', async (req: Request, res: Response) => {
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const forceRefresh = req.query.refresh === '1';
    const data = await getCapexExecutiveData(bigquery, forceRefresh);
    return res.json({ success: true, data });
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[CAPEX Executive] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

app.get('/api/capex/builder-options', async (req: Request, res: Response) => {
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const forceRefresh = req.query.refresh === '1';
    const data = await getCapexBuilderOptions(bigquery, forceRefresh);
    return res.json({ success: true, data });
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[CAPEX Builder Options] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

app.post('/api/capex/preview', async (req: Request, res: Response) => {
  try {
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const filters = parseCapexBody((req.body || {}) as Record<string, unknown>);
    const data = await previewCapexCustomReport(bigquery, filters);
    return res.json({ success: true, data });
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[CAPEX Preview] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

app.post('/api/capex/export/start', async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const filters = parseCapexBody(body);
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });
    const job = startCapexCsvExportJob(bigquery, filters);

    return res.json({
      success: true,
      jobId: job.jobId,
      status: job.status,
    });
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[CAPEX Export Start] Erro:', error);
    return res.status(500).json({ success: false, message: formatted.message });
  }
});

app.get('/api/capex/export/status/:jobId', (req: Request, res: Response) => {
  const job = getCapexExportJob(String(req.params.jobId || ''));
  if (!job) {
    return res.status(404).json({
      success: false,
      message: 'Tarefa de exportação não encontrada ou expirada.',
    });
  }

  return res.json({
    success: true,
    job: {
      jobId: job.jobId,
      status: job.status,
      phaseLabel: job.phaseLabel,
      totalRows: job.totalRows,
      processedRows: job.processedRows,
      totalBytesWritten: job.totalBytesWritten,
      partsCount: job.partsCount,
      percent: job.percent,
      errorMessage: job.errorMessage,
      parts: job.parts.map((p) => ({
        index: p.index,
        fileName: p.fileName,
        sizeBytes: p.sizeBytes,
        rowCount: p.rowCount,
      })),
    },
  });
});

app.post('/api/capex/export/cancel/:jobId', (req: Request, res: Response) => {
  const cancelled = cancelCapexExportJob(String(req.params.jobId || ''));
  return res.json({ success: cancelled });
});

app.get('/api/capex/export/download/:jobId/:partIndex', (req: Request, res: Response) => {
  const job = getCapexExportJob(String(req.params.jobId || ''));
  if (!job || job.status !== 'ready') {
    return res.status(404).json({
      success: false,
      message: 'Arquivo CSV não encontrado ou ainda em preparação.',
    });
  }

  const partIndex = Number.parseInt(String(req.params.partIndex || ''), 10);
  if (!Number.isInteger(partIndex) || partIndex < 0 || partIndex >= job.parts.length) {
    return res.status(400).json({
      success: false,
      message: 'Índice de parte inválido.',
    });
  }

  const part = job.parts[partIndex];
  if (!fs.existsSync(part.tempPath)) {
    return res.status(404).json({
      success: false,
      message: 'Arquivo temporário expirado. Gere o download novamente.',
    });
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Length', String(part.sizeBytes));
  res.setHeader('Content-Disposition', `attachment; filename="${part.fileName}"`);

  const readStream = fs.createReadStream(part.tempPath);
  readStream.on('error', (err) => {
    console.error('[CAPEX Export Part Download] Erro:', err);
    if (!res.headersSent) {
      res.status(500).json({ success: false, message: 'Erro ao ler arquivo CSV gerado.' });
    } else if (!res.writableEnded) {
      res.end();
    }
  });
  readStream.pipe(res);
});

app.post('/api/capex/export', async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const filters = parseCapexBody(body);
    const bigquery = getBigQueryClient({ projectId: 'vtal-fpea-prd', credentials: defaultCredentials });

    const { headerLine, stream, formatRow } = createCapexCsvStream(bigquery, filters);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="CAPEX_SAP_Personalizado.csv"');
    res.write('\uFEFF' + headerLine);

    stream.on('data', (row: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(formatRow(row));
      }
    });
    stream.on('end', () => {
      if (!res.writableEnded) res.end();
    });
    stream.on('error', (err: Error) => {
      console.error('[CAPEX Export CSV Stream] Erro:', err);
      if (!res.headersSent) {
        res.status(500).json({ success: false, message: err.message });
      } else if (!res.writableEnded) {
        res.end();
      }
    });
    return;
  } catch (error: unknown) {
    const formatted = formatBigQueryError(error, 'vtal-fpea-prd');
    console.error('[CAPEX Export] Erro:', error);
    return res.status(400).json({ success: false, message: formatted.message });
  }
});

// -------------------------------------------------------------
// Monitoramento de Acessos e Autenticação Admin
// -------------------------------------------------------------
const requireAdminAuth = (req: Request, res: Response, next: () => void) => {
  if (!verifyAdminBearerToken(req.headers.authorization)) {
    return res.status(401).json({
      success: false,
      message: 'Acesso não autorizado. Autentique-se como Administrador.',
    });
  }
  next();
};

app.post('/api/analytics/track', async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const result = await recordAccessEvent(req, body);
    return res.json({ success: true, recorded: result.recorded });
  } catch (err) {
    console.warn('[Analytics Track] Falha silenciosa:', (err as Error).message);
    return res.json({ success: false });
  }
});

app.get('/api/analytics/whoami', async (req: Request, res: Response) => {
  try {
    const visitorId = String(req.query.visitorId || '').trim();
    const info = await getWhoAmI(req, visitorId);
    return res.json({ success: true, ...info });
  } catch {
    return res.json({ success: true, ssoUser: null, knownUser: null });
  }
});

app.post('/api/analytics/identify', async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as { visitorId?: unknown; userIdentifier?: unknown };
    const result = await identifyVisitorByVisitorId({
      visitorId: String(body.visitorId || ''),
      userIdentifier: String(body.userIdentifier || ''),
    });
    return res.json({ success: true, ...result });
  } catch (err) {
    return res.status(400).json({ success: false, message: (err as Error).message });
  }
});

app.get('/api/admin/auth/status', async (_req: Request, res: Response) => {
  try {
    await initAccessAnalytics({
      getStorage: () => getStorageClient({ projectId: process.env.GCP_PROJECT_ID || 'vtal-fpea-prd' }),
      getBucketName: sharedJustificationsBucket,
    });
    return res.json({ success: true, ...getAdminAuthStatus() });
  } catch (err) {
    return res.status(500).json({ success: false, message: (err as Error).message });
  }
});

app.post('/api/admin/auth/setup', async (req: Request, res: Response) => {
  try {
    const password = String((req.body as { password?: unknown })?.password || '');
    const session = await setupInitialAdminPassword(password);
    return res.json({ success: true, ...session });
  } catch (err) {
    const statusCode = (err as { statusCode?: number }).statusCode || 400;
    return res.status(statusCode).json({ success: false, message: (err as Error).message });
  }
});

app.post('/api/admin/auth/login', async (req: Request, res: Response) => {
  const clientIp = extractClientIp(req);
  const rateCheck = checkAndRecordAuthRateLimit(clientIp, false);
  if (!rateCheck.allowed) {
    return res.status(429).json({
      success: false,
      message: `Muitas tentativas incorretas. Aguarde ${rateCheck.retryAfterSec}s e tente novamente.`,
    });
  }

  try {
    const status = getAdminAuthStatus();
    if (status.needsInitialSetup) {
      return res.status(400).json({
        success: false,
        message: 'Defina primeiro a senha de Administrador.',
      });
    }

    const password = String((req.body as { password?: unknown })?.password || '');
    const isValid = await verifyAdminPassword(password);
    if (!isValid) {
      checkAndRecordAuthRateLimit(clientIp, true);
      return res.status(401).json({
        success: false,
        message: 'Senha de Administrador incorreta.',
      });
    }

    clearAuthRateLimit(clientIp);
    const session = issueAdminToken();
    return res.json({ success: true, ...session });
  } catch (err) {
    return res.status(500).json({ success: false, message: (err as Error).message });
  }
});

app.post('/api/admin/auth/change-password', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as { currentPassword?: unknown; newPassword?: unknown };
    await changeAdminPassword(String(body.currentPassword || ''), String(body.newPassword || ''));
    return res.json({ success: true, message: 'Senha atualizada com sucesso.' });
  } catch (err) {
    const statusCode = (err as { statusCode?: number }).statusCode || 400;
    return res.status(statusCode).json({ success: false, message: (err as Error).message });
  }
});

app.get('/api/admin/access-summary', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const daysRaw = Number.parseInt(String(req.query.days || '0'), 10);
    const days = Number.isFinite(daysRaw) && daysRaw > 0 ? daysRaw : 0;
    const search = String(req.query.search || '').trim();
    const summary = await getAccessAnalyticsSummary({ days, search });
    return res.json({ success: true, summary });
  } catch (err) {
    return res.status(500).json({ success: false, message: (err as Error).message });
  }
});

app.get('/api/admin/access-export-csv', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const daysRaw = Number.parseInt(String(req.query.days || '0'), 10);
    const days = Number.isFinite(daysRaw) && daysRaw > 0 ? daysRaw : 0;
    const search = String(req.query.search || '').trim();
    const csv = await buildAccessLogsCsv({ days, search });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="Acessos_Plataforma_Financeira.csv"');
    return res.send(csv);
  } catch (err) {
    return res.status(500).json({ success: false, message: (err as Error).message });
  }
});

// Iniciar servidor em desenvolvimento com Vite middlewares ou produção
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[NIO Fibra DRE Server] Rodando na porta ${PORT} (${isProd ? 'produção' : 'desenvolvimento'})`);
    // Inicializa monitoramento de acessos + pré-aquece caches em background
    initAccessAnalytics({
      getStorage: () => getStorageClient({ projectId: process.env.GCP_PROJECT_ID || 'vtal-fpea-prd' }),
      getBucketName: sharedJustificationsBucket,
    }).catch((err) => console.warn('[Init AccessAnalytics]', err));

    setTimeout(() => {
      fetchBigQueryAutoLoadData().catch((err) => console.warn('[Pre-warm BigQuery]', err));
      (['nio', 'vtal', 'tecto'] as const).forEach((cid) => {
        getCompanyEntriesFast(cid, false).catch((err) => console.warn(`[Pre-warm GCS ${cid}]`, err));
      });
    }, 150);
  });

  const gracefulFlush = () => {
    flushAccessAnalyticsNow().finally(() => process.exit(0));
  };
  process.once('SIGTERM', gracefulFlush);
  process.once('SIGINT', gracefulFlush);
}

startServer();
