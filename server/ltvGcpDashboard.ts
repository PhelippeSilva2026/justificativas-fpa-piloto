import fs from 'fs';
import readline from 'readline';
import type { BigQuery } from '@google-cloud/bigquery';
import type { Storage } from '@google-cloud/storage';
import * as XLSX from 'xlsx';
import type {
  LtvCacChannelBlock,
  LtvCacFpaBlock,
  LtvChannelMetricGroup,
  LtvCostToServeData,
  LtvCostToServeLine,
  LtvExecutiveDashboardData,
  LtvExecutiveSummaryMonth,
} from '../src/types/ltv';
import { buildLtvSingleSheetExcelBuffer } from './ltvExcelExport';

const BQ_PROJECT = 'vtal-fpea-prd';
const BQ_DATASET = '419556';
const LTV_BUCKET_NAME = process.env.GCP_BUCKET_NAME || 'vtal-bucket-financeiro-prd';
const LTV_BUCKET_FOLDER = `gs://${LTV_BUCKET_NAME}/LTV/`;

const MONTH_PT: Record<string, string> = {
  '01': 'Jan/26',
  '02': 'Fev/26',
  '03': 'Mar/26',
  '04': 'Abr/26',
  '05': 'Mai/26',
  '06': 'Jun/26',
  '07': 'Jul/26',
  '08': 'Ago/26',
  '09': 'Set/26',
  '10': 'Out/26',
  '11': 'Nov/26',
  '12': 'Dez/26',
};

const GROUP_ORDER = ['LOCAL', 'DIGITAL', 'REMOTOS', 'OUTROS', 'INORGÂNICO (M&A)'];
const CHILD_ORDER: Record<string, string[]> = {
  LOCAL: ['PAP', 'PAP EPS'],
  DIGITAL: ['NÃO ASSISTIDO', 'ASSISTIDO', 'DEALER DIGITAL B2B'],
  REMOTOS: [
    'DEALER DIGITAL',
    'TELEAGENTES',
    'FRANQUIAS EMP',
    'INBOUND B2C',
    'INBOUND B2B',
    'PARCERIAS',
    'OUTBOUND B2C',
    'OUTBOUND B2B',
  ],
};

function formatMonthLabel(anomes: string): string {
  const m = String(anomes || '').trim().match(/^(\d{4})(\d{2})$/);
  if (!m) return anomes;
  const label = MONTH_PT[m[2]];
  if (label && m[1] === '2026') return label;
  const months = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const idx = Number(m[2]) - 1;
  return months[idx] ? `${months[idx]}/${m[1].slice(2)}` : anomes;
}

function safeNum(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function isInorganicGroup(name: string): boolean {
  const u = name.toUpperCase();
  return u.includes('INORG') || u.includes('M&A');
}

function isOutrosGroup(name: string): boolean {
  return name.toUpperCase().trim() === 'OUTROS';
}

let cachedDashboard: { timestamp: number; data: LtvExecutiveDashboardData } | null = null;
let inFlightDashboard: Promise<LtvExecutiveDashboardData> | null = null;
const CACHE_TTL_MS = 3 * 60 * 1000;

export function invalidateLtvDashboardCache() {
  cachedDashboard = null;
}

interface RawComissaoRow {
  ANOMES: string;
  CANAL_AGRUPADO: string;
  CANAL_NOVO: string;
  QTD: number;
  TOTAL_COMISSAO: number;
  INVESTIMENTO_MIDIA: number;
}

interface RawFpaRow {
  ANOMES: string;
  CLASS_LTV: string;
  CLASSIFICACAO_FPA: string;
  VALOR: number;
}

interface RawCustoServirRow {
  ANOMES: string;
  AOP_HC: number;
  GROSS_ORGANICO: number;
  GROSS_INORGANICO: number;
  CUSTOMER_SERVICE: number;
  COLLECTIONS: number;
  BILLING: number;
  MESSAGING_SERVICE: number;
  FEE: number;
  CONTENT_ACQUISITION: number;
  COS_TOTAL: number;
  COS_UNIT_HC: number;
}

function buildChannelBlock(
  id: 'comissao' | 'midia',
  label: string,
  sourceNote: string,
  financialLabel: string,
  rows: RawComissaoRow[],
  months: string[],
  valueSelector: (r: RawComissaoRow) => number
): LtvCacChannelBlock {
  const groupAcc = new Map<
    string,
    {
      byMonthQtd: Record<string, number>;
      byMonthValue: Record<string, number>;
      children: Map<string, { byMonthQtd: Record<string, number>; byMonthValue: Record<string, number> }>;
    }
  >();

  const byMonthQtdTotal: Record<string, number> = {};
  const byMonthQtdExMa: Record<string, number> = {};
  const byMonthValueTotal: Record<string, number> = {};

  for (const m of months) {
    byMonthQtdTotal[m] = 0;
    byMonthQtdExMa[m] = 0;
    byMonthValueTotal[m] = 0;
  }

  for (const r of rows) {
    const anomes = String(r.ANOMES || '').trim();
    const grupo = String(r.CANAL_AGRUPADO || 'OUTROS').trim().toUpperCase();
    const novo = String(r.CANAL_NOVO || 'OUTROS').trim().toUpperCase();
    const qtd = safeNum(r.QTD);
    const val = safeNum(valueSelector(r));

    if (!groupAcc.has(grupo)) {
      groupAcc.set(grupo, { byMonthQtd: {}, byMonthValue: {}, children: new Map() });
    }
    const g = groupAcc.get(grupo)!;
    g.byMonthQtd[anomes] = (g.byMonthQtd[anomes] || 0) + qtd;
    g.byMonthValue[anomes] = (g.byMonthValue[anomes] || 0) + val;

    if (!g.children.has(novo)) {
      g.children.set(novo, { byMonthQtd: {}, byMonthValue: {} });
    }
    const c = g.children.get(novo)!;
    c.byMonthQtd[anomes] = (c.byMonthQtd[anomes] || 0) + qtd;
    c.byMonthValue[anomes] = (c.byMonthValue[anomes] || 0) + val;

    byMonthQtdTotal[anomes] = (byMonthQtdTotal[anomes] || 0) + qtd;
    byMonthValueTotal[anomes] = (byMonthValueTotal[anomes] || 0) + val;
    if (!isInorganicGroup(grupo)) {
      byMonthQtdExMa[anomes] = (byMonthQtdExMa[anomes] || 0) + qtd;
    }
  }

  const sortGroups = (a: string, b: string) => {
    const ia = GROUP_ORDER.indexOf(a);
    const ib = GROUP_ORDER.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  };

  const groups: LtvChannelMetricGroup[] = Array.from(groupAcc.keys())
    .sort(sortGroups)
    .map((grupo) => {
      const g = groupAcc.get(grupo)!;
      const desiredChildOrder = CHILD_ORDER[grupo] || [];
      const children = Array.from(g.children.entries())
        .sort(([a], [b]) => {
          const ia = desiredChildOrder.indexOf(a);
          const ib = desiredChildOrder.indexOf(b);
          if (ia !== -1 && ib !== -1) return ia - ib;
          if (ia !== -1) return -1;
          if (ib !== -1) return 1;
          return a.localeCompare(b);
        })
        .map(([canalNovo, c]) => {
          const byMonthUnit: Record<string, number> = {};
          let totalQtd = 0;
          let totalValue = 0;
          for (const m of months) {
            const q = c.byMonthQtd[m] || 0;
            const v = c.byMonthValue[m] || 0;
            byMonthUnit[m] = q > 0 ? v / q : 0;
            totalQtd += q;
            totalValue += v;
          }
          return {
            canalNovo,
            byMonthQtd: c.byMonthQtd,
            byMonthValue: c.byMonthValue,
            byMonthUnit,
            totalQtd,
            totalValue,
            avgUnit: totalQtd > 0 ? totalValue / totalQtd : 0,
          };
        });

      const byMonthUnit: Record<string, number> = {};
      let totalQtd = 0;
      let totalValue = 0;
      for (const m of months) {
        const q = g.byMonthQtd[m] || 0;
        const v = g.byMonthValue[m] || 0;
        byMonthUnit[m] = q > 0 ? v / q : 0;
        totalQtd += q;
        totalValue += v;
      }

      return {
        canalAgrupado: grupo,
        isInorganic: isInorganicGroup(grupo),
        isOutros: isOutrosGroup(grupo),
        byMonthQtd: g.byMonthQtd,
        byMonthValue: g.byMonthValue,
        byMonthUnit,
        totalQtd,
        totalValue,
        avgUnit: totalQtd > 0 ? totalValue / totalQtd : 0,
        children,
      };
    });

  const byMonthUnitTotal: Record<string, number> = {};
  const byMonthUnitExMa: Record<string, number> = {};
  let totalQtd = 0;
  let totalQtdExMa = 0;
  let totalValue = 0;
  let totalValueExMa = 0;

  for (const m of months) {
    const qTot = byMonthQtdTotal[m] || 0;
    const qEx = byMonthQtdExMa[m] || 0;
    const vTot = byMonthValueTotal[m] || 0;
    const vEx = groups
      .filter((g) => !g.isInorganic)
      .reduce((sum, g) => sum + (g.byMonthValue[m] || 0), 0);

    byMonthUnitTotal[m] = qTot > 0 ? vTot / qTot : 0;
    byMonthUnitExMa[m] = qEx > 0 ? vEx / qEx : 0;
    totalQtd += qTot;
    totalQtdExMa += qEx;
    totalValue += vTot;
    totalValueExMa += vEx;
  }

  return {
    id,
    label,
    sourceNote,
    financialLabel,
    totalQtd,
    totalQtdExMa,
    totalValue,
    avgUnitTotal: totalQtd > 0 ? totalValue / totalQtd : 0,
    avgUnitExMa: totalQtdExMa > 0 ? totalValueExMa / totalQtdExMa : 0,
    byMonthQtdTotal,
    byMonthQtdExMa,
    byMonthValueTotal,
    byMonthUnitTotal,
    byMonthUnitExMa,
    groups,
  };
}

function buildFpaCacBlock(
  id: 'advertising' | 'field_marketing' | 'brand_building',
  label: string,
  classLtvName: string,
  sourceNote: string,
  fpaRule: string,
  fpaRows: RawFpaRow[],
  months: string[],
  grossTotalByMonth: Record<string, number>,
  grossExMaByMonth: Record<string, number>
): LtvCacFpaBlock {
  const filtered = fpaRows.filter((r) => String(r.CLASS_LTV || '').trim() === classLtvName);
  const byMonthValue: Record<string, number> = {};
  const breakdownMap = new Map<string, Record<string, number>>();

  for (const m of months) byMonthValue[m] = 0;

  for (const r of filtered) {
    const anomes = String(r.ANOMES || '').trim();
    const cls = String(r.CLASSIFICACAO_FPA || 'Sem classificação').trim();
    // No BigQuery ACTUAL 2026 despesas são negativas; exibimos o valor absoluto como despesa positiva para consistência no bloco CAC (preservando créditos que reduzem a despesa).
    const val = safeNum(r.VALOR);
    byMonthValue[anomes] = (byMonthValue[anomes] || 0) + val;

    if (!breakdownMap.has(cls)) breakdownMap.set(cls, {});
    const b = breakdownMap.get(cls)!;
    b[anomes] = (b[anomes] || 0) + val;
  }

  const byMonthUnitTotal: Record<string, number> = {};
  const byMonthUnitExMa: Record<string, number> = {};
  let totalValue = 0;
  let totalQtd = 0;
  let totalQtdExMa = 0;
  let valueWithGross = 0;

  for (const m of months) {
    const v = byMonthValue[m] || 0;
    const qTot = grossTotalByMonth[m] || 0;
    const qEx = grossExMaByMonth[m] || 0;
    byMonthUnitTotal[m] = qTot > 0 ? v / qTot : 0;
    byMonthUnitExMa[m] = qEx > 0 ? v / qEx : 0;
    totalValue += v;
    if (qTot > 0) {
      totalQtd += qTot;
      totalQtdExMa += qEx;
      valueWithGross += v;
    }
  }

  const breakdown = Array.from(breakdownMap.entries())
    .map(([classificacaoFpa, byMonth]) => ({
      classificacaoFpa,
      totalValue: Object.values(byMonth).reduce((s, n) => s + n, 0),
      byMonth,
    }))
    .sort((a, b) => Math.abs(b.totalValue) - Math.abs(a.totalValue));

  return {
    id,
    label,
    sourceNote,
    fpaRule,
    totalValue,
    totalQtd,
    totalQtdExMa,
    avgUnitTotal: totalQtd > 0 ? valueWithGross / totalQtd : 0,
    avgUnitExMa: totalQtdExMa > 0 ? valueWithGross / totalQtdExMa : 0,
    byMonthValue,
    byMonthUnitTotal,
    byMonthUnitExMa,
    breakdown,
  };
}

export async function getLtvExecutiveDashboard(
  bigquery: BigQuery,
  forceRefresh = false
): Promise<LtvExecutiveDashboardData> {
  if (!forceRefresh && cachedDashboard && Date.now() - cachedDashboard.timestamp < CACHE_TTL_MS) {
    return {
      ...cachedDashboard.data,
      gcp: { ...cachedDashboard.data.gcp, fromCache: true },
    };
  }
  if (inFlightDashboard) return inFlightDashboard;

  inFlightDashboard = (async () => {
    try {
      const comissaoQuery = `
        SELECT
          TRIM(CAST(ANOMES AS STRING)) AS ANOMES,
          TRIM(COALESCE(CANAL_AGRUPADO, 'OUTROS')) AS CANAL_AGRUPADO,
          TRIM(COALESCE(CANAL_NOVO, 'OUTROS')) AS CANAL_NOVO,
          SUM(SAFE_CAST(QTD AS FLOAT64)) AS QTD,
          SUM(SAFE_CAST(TOTAL_COMISSAO AS FLOAT64)) AS TOTAL_COMISSAO,
          SUM(SAFE_CAST(INVESTIMENTO_MIDIA AS FLOAT64)) AS INVESTIMENTO_MIDIA
        FROM \`${BQ_PROJECT}.${BQ_DATASET}.EXT_LTV_COMISSAO_RESUMO\`
        WHERE REGEXP_CONTAINS(TRIM(CAST(ANOMES AS STRING)), r'^20\\d{4}$')
        GROUP BY 1, 2, 3
        ORDER BY 1, 2, 3
      `;

      const fpaQuery = `
        SELECT
          ANOMES,
          CLASS_LTV,
          CLASSIFICACAO_FPA,
          ROUND(SUM(VALOR), 2) AS VALOR
        FROM \`${BQ_PROJECT}.${BQ_DATASET}.VW_LTV_FPA_ACTUAL_2026\`
        WHERE CLASS_LTV IN ('Advertising / Marketing', 'Field Marketing', 'Brand Building')
        GROUP BY 1, 2, 3
        ORDER BY 1, 2, 3
      `;

      const csQuery = `
        SELECT
          ANOMES,
          AOP_HC,
          GROSS_ORGANICO,
          GROSS_INORGANICO,
          CUSTOMER_SERVICE,
          COLLECTIONS,
          BILLING,
          MESSAGING_SERVICE,
          FEE,
          CONTENT_ACQUISITION,
          COS_TOTAL,
          COS_UNIT_HC
        FROM \`${BQ_PROJECT}.${BQ_DATASET}.VW_LTV_CUSTO_SERVIR\`
        ORDER BY ANOMES
      `;

      const [[comissaoRowsRaw], [fpaRowsRaw], [csRowsRaw]] = await Promise.all([
        bigquery.query({ query: comissaoQuery }),
        bigquery.query({ query: fpaQuery }),
        bigquery.query({ query: csQuery }),
      ]);

      const comissaoRows = comissaoRowsRaw as RawComissaoRow[];
      const fpaRows = fpaRowsRaw as RawFpaRow[];
      const csRows = csRowsRaw as RawCustoServirRow[];

      const monthSet = new Set<string>();
      for (const r of comissaoRows) if (r.ANOMES) monthSet.add(String(r.ANOMES).trim());
      for (const r of fpaRows) if (r.ANOMES) monthSet.add(String(r.ANOMES).trim());
      for (const r of csRows) if (r.ANOMES) monthSet.add(String(r.ANOMES).trim());
      const months = Array.from(monthSet).sort();

      const monthLabels: Record<string, string> = {};
      for (const m of months) monthLabels[m] = formatMonthLabel(m);

      // Comissao & Midia blocks
      const comissaoBlock = buildChannelBlock(
        'comissao',
        'Comissão',
        'Base TB_COMISSAO_PAINEL.csv (GCS LTV/ → BigQuery EXT_LTV_COMISSAO_RESUMO) · Físico: QTD | Financeiro: TOTAL_COMISSAO',
        'Comissão Total (R$)',
        comissaoRows,
        months,
        (r) => r.TOTAL_COMISSAO
      );

      const midiaBlock = buildChannelBlock(
        'midia',
        'Mídia',
        'Base TB_COMISSAO_PAINEL.csv (GCS LTV/ → BigQuery EXT_LTV_COMISSAO_RESUMO) · Físico: QTD | Financeiro: INVESTIMENTO_MIDIA',
        'Investimento em Mídia (R$)',
        comissaoRows,
        months,
        (r) => r.INVESTIMENTO_MIDIA
      );

      // FP&A CAC blocks (real-time ACTUAL 2026) — inverted sign? Keep signed OR show cost clearly:
      // Wait: BigQuery ACTUAL 2026 stores expenses as negative numbers.
      // For the executive CAC comparison table alongside Comissão/Mídia (positive costs),
      // let's keep the exact FP&A sign for Custo de Servir (matching the Excel model `-9.60 R$/HC`)
      // and for CAC FP&A blocks let's expose the exact FP&A signed values so users can verify penny-for-penny!
      const advertisingBlock = buildFpaCacBlock(
        'advertising',
        'Advertising / Marketing',
        'Advertising / Marketing',
        'Financeiro em tempo real: BigQuery VW_LTV_FPA_ACTUAL_2026 (ACTUAL 2026) · Gross: TB_COMISSAO_PAINEL',
        'NIO_N2 = Comunicação e Marca (exceto Field Marketing_Field Marketing)',
        fpaRows,
        months,
        comissaoBlock.byMonthQtdTotal,
        comissaoBlock.byMonthQtdExMa
      );

      const fieldMarketingBlock = buildFpaCacBlock(
        'field_marketing',
        'Field Marketing',
        'Field Marketing',
        'Financeiro em tempo real: BigQuery VW_LTV_FPA_ACTUAL_2026 (ACTUAL 2026) · Gross: TB_COMISSAO_PAINEL',
        'CLASSIFICACAO_FPA = Field Marketing_Field Marketing',
        fpaRows,
        months,
        comissaoBlock.byMonthQtdTotal,
        comissaoBlock.byMonthQtdExMa
      );

      const brandBuildingBlock = buildFpaCacBlock(
        'brand_building',
        'Brand Building',
        'Brand Building',
        'Financeiro em tempo real: BigQuery VW_LTV_FPA_ACTUAL_2026 (ACTUAL 2026) · Gross: TB_COMISSAO_PAINEL',
        'NIO_N2 = Brand Building / Nova Marca_Comunicação',
        fpaRows,
        months,
        comissaoBlock.byMonthQtdTotal,
        comissaoBlock.byMonthQtdExMa
      );

      // Custo de Servir block (mirrors model sheet `Custo de servir`)
      const aopByMonth: Record<string, number> = {};
      const grossOrgByMonth: Record<string, number> = {};
      const grossInorgByMonth: Record<string, number> = {};
      const cosByMonthValue: Record<string, number> = {};
      const cosByMonthUnitHc: Record<string, number> = {};

      const lineDefs: Array<{
        id: LtvCostToServeLine['id'];
        label: string;
        field: keyof RawCustoServirRow;
        fpaRule: string;
        includedInCos: boolean;
      }> = [
        {
          id: 'customer_service',
          label: 'Customer Service',
          field: 'CUSTOMER_SERVICE',
          fpaRule: 'Atendimento (Especializado, Comercial, Técnico, Fidelização, PIS/COFINS)',
          includedInCos: true,
        },
        {
          id: 'collections',
          label: 'Collections',
          field: 'COLLECTIONS',
          fpaRule: 'Cobrança, Crédito e Fraude',
          includedInCos: true,
        },
        {
          id: 'billing',
          label: 'Billing',
          field: 'BILLING',
          fpaRule: 'Arrecadação, Faturamento (Envio/Impressão) e PIS/COFINS',
          includedInCos: true,
        },
        {
          id: 'messaging_service',
          label: 'Messaging Service',
          field: 'MESSAGING_SERVICE',
          fpaRule: 'Mensageria_Mensageria',
          includedInCos: true,
        },
        {
          id: 'fee',
          label: 'Fee (Penalty Revenue 0,7%)',
          field: 'FEE',
          fpaRule: 'Multas_Multas (receita redutora do custo de servir)',
          includedInCos: true,
        },
        {
          id: 'content_acquisition',
          label: 'Content Acquisition',
          field: 'CONTENT_ACQUISITION',
          fpaRule: 'Custo de servir_Aquisição de Conteúdo (SVA/OTT)',
          includedInCos: false,
        },
      ];

      const linesAcc = lineDefs.map((def) => ({
        def,
        byMonthValue: {} as Record<string, number>,
        byMonthUnitHc: {} as Record<string, number>,
        totalValue: 0,
        activeSum: 0,
      }));

      const activeMonths: string[] = [];
      let sumAopActive = 0;
      let sumCosActive = 0;
      let totalCosYtd = 0;
      let contentAcqTotal = 0;
      let contentAcqActive = 0;

      for (const r of csRows) {
        const m = String(r.ANOMES || '').trim();
        const aop = safeNum(r.AOP_HC);
        const cosVal = safeNum(r.COS_TOTAL);
        aopByMonth[m] = aop;
        grossOrgByMonth[m] = safeNum(r.GROSS_ORGANICO);
        grossInorgByMonth[m] = safeNum(r.GROSS_INORGANICO);
        cosByMonthValue[m] = cosVal;
        cosByMonthUnitHc[m] = aop > 0 ? cosVal / aop : 0;
        totalCosYtd += cosVal;
        contentAcqTotal += safeNum(r.CONTENT_ACQUISITION);

        if (aop > 0) {
          activeMonths.push(m);
          sumAopActive += aop;
          sumCosActive += cosVal;
          contentAcqActive += safeNum(r.CONTENT_ACQUISITION);
        }

        for (const l of linesAcc) {
          const val = safeNum(r[l.def.field]);
          l.byMonthValue[m] = val;
          l.byMonthUnitHc[m] = aop > 0 ? val / aop : 0;
          l.totalValue += val;
          if (aop > 0) l.activeSum += val;
        }
      }

      const lines: LtvCostToServeLine[] = linesAcc.map((l) => ({
        id: l.def.id,
        label: l.def.label,
        fpaRule: l.def.fpaRule,
        includedInCos: l.def.includedInCos,
        byMonthValue: l.byMonthValue,
        byMonthUnitHc: l.byMonthUnitHc,
        totalValue: l.totalValue,
        avgUnitHc: sumAopActive > 0 ? l.activeSum / sumAopActive : 0,
      }));

      const custoServir: LtvCostToServeData = {
        months,
        activeMonths,
        aopByMonth,
        avgAopHc: activeMonths.length > 0 ? sumAopActive / activeMonths.length : 0,
        grossOrgByMonth,
        grossInorgByMonth,
        cosByMonthValue,
        cosByMonthUnitHc,
        totalCosYtd,
        avgCosUnitHc: sumAopActive > 0 ? sumCosActive / sumAopActive : 0,
        contentAcqTotal,
        contentAcqAvgUnitHc: sumAopActive > 0 ? contentAcqActive / sumAopActive : 0,
        lines,
      };

      // Executive Summary by month (closed months = months with Gross > 0)
      const closedMonths = months.filter((m) => (comissaoBlock.byMonthQtdTotal[m] || 0) > 0);
      const summaryByMonth: LtvExecutiveSummaryMonth[] = months.map((m) => {
        const grossTotal = comissaoBlock.byMonthQtdTotal[m] || 0;
        const grossExMa = comissaoBlock.byMonthQtdExMa[m] || 0;
        const com = comissaoBlock.byMonthValueTotal[m] || 0;
        const mid = midiaBlock.byMonthValueTotal[m] || 0;
        // CAC FP&A expenses in BigQuery are negative; convert to positive outlay (-val) when summing total CAC
        const advCost = -(advertisingBlock.byMonthValue[m] || 0);
        const fmCost = -(fieldMarketingBlock.byMonthValue[m] || 0);
        const bbCost = -(brandBuildingBlock.byMonthValue[m] || 0);
        const cacTotal = com + mid + advCost + fmCost + bbCost;
        return {
          anomes: m,
          label: monthLabels[m] || m,
          grossTotal,
          grossExMa,
          aopHc: aopByMonth[m] || 0,
          comissao: com,
          midia: mid,
          advertising: advCost,
          fieldMarketing: fmCost,
          brandBuilding: bbCost,
          cacTotal,
          cacUnitGross: grossTotal > 0 ? cacTotal / grossTotal : 0,
          cacUnitExMa: grossExMa > 0 ? cacTotal / grossExMa : 0,
          cosTotal: cosByMonthValue[m] || 0,
          cosUnitHc: cosByMonthUnitHc[m] || 0,
        };
      });

      const activeCacRows = summaryByMonth.filter((r) => r.grossTotal > 0);
      const totalCacYtd = activeCacRows.reduce((s, r) => s + r.cacTotal, 0);
      const totalGrossClosed = activeCacRows.reduce((s, r) => s + r.grossTotal, 0);
      const totalGrossExMaClosed = activeCacRows.reduce((s, r) => s + r.grossExMa, 0);

      const data: LtvExecutiveDashboardData = {
        months,
        closedMonths,
        monthLabels,
        cac: {
          comissao: comissaoBlock,
          midia: midiaBlock,
          advertising: advertisingBlock,
          field_marketing: fieldMarketingBlock,
          brand_building: brandBuildingBlock,
          totalCacYtd,
          avgCacUnitGross: totalGrossClosed > 0 ? totalCacYtd / totalGrossClosed : 0,
          avgCacUnitExMa: totalGrossExMaClosed > 0 ? totalCacYtd / totalGrossExMaClosed : 0,
        },
        custoServir,
        summaryByMonth,
        gcp: {
          bucketFolder: LTV_BUCKET_FOLDER,
          views: [
            {
              name: `${BQ_PROJECT}.${BQ_DATASET}.VW_LTV_FPA_ACTUAL_2026`,
              role: 'Despesas ACTUAL 2026 (CAC Marketing & Custo de Servir)',
              source: 'DRE_FINAL_EXECUTIVA (tempo real)',
            },
            {
              name: `${BQ_PROJECT}.${BQ_DATASET}.VW_LTV_CUSTO_SERVIR`,
              role: 'Custo de Servir Consolidado e R$/HC',
              source: 'VW_LTV_FPA_ACTUAL_2026 + EXT_LTV_FISICOS',
            },
            {
              name: `${BQ_PROJECT}.${BQ_DATASET}.EXT_LTV_COMISSAO_RESUMO`,
              role: 'Gross Adds, Comissões e Mídia por Canal',
              source: `${LTV_BUCKET_FOLDER}tb_comissao_resumo.csv`,
            },
            {
              name: `${BQ_PROJECT}.${BQ_DATASET}.EXT_LTV_FISICOS`,
              role: 'Base Físicos BI NIO (AOP HC)',
              source: `${LTV_BUCKET_FOLDER}fisicos_bi_nio.csv`,
            },
            {
              name: `${BQ_PROJECT}.${BQ_DATASET}.EXT_LTV_DEPARA_FPA`,
              role: 'De-Para Classificação FP&A → Class LTV',
              source: `${LTV_BUCKET_FOLDER}depara_class_ltv.csv`,
            },
          ],
          updatedAt: new Date().toISOString(),
          fromCache: false,
        },
      };

      cachedDashboard = { timestamp: Date.now(), data };
      return data;
    } finally {
      inFlightDashboard = null;
    }
  })();

  return inFlightDashboard;
}

/**
 * Aggregates a locally uploaded TB_COMISSAO_PAINEL.csv into a compact summary CSV
 * and uploads it directly to gs://vtal-bucket-financeiro-prd/LTV/tb_comissao_resumo.csv
 * so BigQuery EXT_LTV_COMISSAO_RESUMO updates automatically.
 */
export async function syncComissaoResumoCsvToGcs(
  csvFilePath: string,
  storage: Storage,
  bucketName = LTV_BUCKET_NAME
): Promise<{ synced: boolean; rows: number }> {
  if (!fs.existsSync(csvFilePath)) return { synced: false, rows: 0 };

  const parseNum = (s: string | undefined) => {
    if (!s) return 0;
    let clean = s.trim();
    if (!clean) return 0;
    if (clean.includes(',') && clean.includes('.')) {
      clean = clean.replace(/\./g, '').replace(',', '.');
    } else if (clean.includes(',')) {
      clean = clean.replace(',', '.');
    }
    const n = Number(clean);
    return Number.isFinite(n) ? n : 0;
  };

  // Detect encoding quickly
  const sampleBuf = Buffer.alloc(16384);
  const fd = fs.openSync(csvFilePath, 'r');
  const bytesRead = fs.readSync(fd, sampleBuf, 0, 16384, 0);
  fs.closeSync(fd);
  const sample = sampleBuf.subarray(0, bytesRead);
  const isBom = sample.length >= 3 && sample[0] === 0xef && sample[1] === 0xbb && sample[2] === 0xbf;
  const utf8Sample = sample.subarray(isBom ? 3 : 0).toString('utf8');
  const encoding: BufferEncoding = (utf8Sample.match(/\uFFFD/g) || []).length > 0 ? 'latin1' : 'utf8';
  const firstLine = utf8Sample.split(/\r?\n/).find((l) => l.trim().length > 0) || '';
  const delim = firstLine.split(';').length >= firstLine.split(',').length ? ';' : ',';

  const rs = fs.createReadStream(csvFilePath, { start: isBom ? 3 : 0, encoding });
  const rl = readline.createInterface({ input: rs, crlfDelay: Infinity });

  const norm = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[_\s-]+/g, ' ')
      .trim();

  let headers: string[] | null = null;
  let iA = -1, iG = -1, iN = -1, iQ = -1, iC = -1, iM = -1;
  const agg = new Map<
    string,
    { anomes: string; grupo: string; novo: string; qtd: number; comissao: number; midia: number; rows: number }
  >();

  for await (const line of rl) {
    if (!line.trim()) continue;
    const p = line.split(delim);
    if (!headers) {
      headers = p.map((h) => norm(h));
      iA = headers.findIndex((h) => h === 'DT ANOMES' || h === 'ANOMES' || h === 'PERIODO');
      iG = headers.findIndex((h) => h === 'CANAL AGRUPADO');
      iN = headers.findIndex((h) => h === 'CANAL NOVO');
      iQ = headers.findIndex((h) => h === 'QTD' || h === 'QUANTIDADE');
      iC = headers.findIndex((h) => h === 'TOTAL COMISSAO');
      iM = headers.findIndex((h) => h === 'INVESTIMENTO MIDIA');
      if (iA < 0 || iG < 0 || iQ < 0 || iC < 0) {
        return { synced: false, rows: 0 };
      }
      continue;
    }
    const rawA = (p[iA] || '').replace(/[^0-9]/g, '');
    const anomes = rawA.slice(0, 6);
    if (!/^20\d{4}$/.test(anomes)) continue;
    const grupo = (p[iG] || '').trim().replace(/;/g, ' ') || 'OUTROS';
    const novo = (iN >= 0 ? p[iN] || '' : '').trim().replace(/;/g, ' ') || 'OUTROS';
    const key = `${anomes}|${grupo}|${novo}`;
    let acc = agg.get(key);
    if (!acc) {
      acc = { anomes, grupo, novo, qtd: 0, comissao: 0, midia: 0, rows: 0 };
      agg.set(key, acc);
    }
    acc.qtd += parseNum(p[iQ]);
    acc.comissao += parseNum(p[iC]);
    acc.midia += iM >= 0 ? parseNum(p[iM]) : 0;
    acc.rows += 1;
  }

  if (agg.size === 0) return { synced: false, rows: 0 };

  const lines = ['ANOMES;CANAL_AGRUPADO;CANAL_NOVO;QTD;TOTAL_COMISSAO;INVESTIMENTO_MIDIA;REGISTROS'];
  for (const a of agg.values()) {
    lines.push([a.anomes, a.grupo, a.novo, Math.round(a.qtd), a.comissao.toFixed(2), a.midia.toFixed(2), a.rows].join(';'));
  }

  await storage
    .bucket(bucketName)
    .file('LTV/tb_comissao_resumo.csv')
    .save(lines.join('\n') + '\n', { contentType: 'text/csv; charset=utf-8' });

  invalidateLtvDashboardCache();
  return { synced: true, rows: agg.size };
}

export async function exportLtvExecutiveExcelBuffer(
  bigquery: BigQuery
): Promise<Buffer> {
  const data = await getLtvExecutiveDashboard(bigquery, false);
  return buildLtvSingleSheetExcelBuffer(data);
}
