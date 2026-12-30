export type LtvFileSlot = 'mapa' | 'comissao' | 'terceira_base';

export type LtvCacSubTab =
  | 'comissao'
  | 'midia'
  | 'advertising'
  | 'field_marketing'
  | 'brand_building';

export type LtvMainTab = 'resumo' | 'cac' | 'custo_servir' | 'bases';

export interface LtvSheetSummary {
  name: string;
  rowCount: number;
  colCount: number;
  cellA1: string;
  headers: string[];
  matchedCategory:
    | 'comissao'
    | 'midia'
    | 'advertising'
    | 'field_marketing'
    | 'brand_building'
    | 'custo_servir'
    | 'outro';
}

export interface LtvUploadedFileMeta {
  slot: LtvFileSlot;
  fileName: string;
  savedPathName: string;
  fileSizeBytes: number;
  uploadedAt: string;
  rowCount: number;
  headers: string[];
  sheets: LtvSheetSummary[];
  encoding?: string;
  delimiter?: string;
  notes?: string[];
  detectedColumns?: {
    canalAgrupado?: string | null;
    canalNovo?: string | null;
    qtd?: string | null;
    totalComissao?: string | null;
    periodo?: string | null;
  };
}

export interface LtvCommissionChannelChild {
  canalNovo: string;
  qtd: number;
  totalComissao: number;
  custoUnitario: number;
  shareFinanceiro: number;
  shareFisico: number;
  rows: number;
  byMonth: Record<string, { qtd: number; totalComissao: number }>;
}

export interface LtvCommissionGroupRow {
  canalAgrupado: string;
  qtd: number;
  totalComissao: number;
  custoUnitario: number;
  shareFinanceiro: number;
  shareFisico: number;
  rows: number;
  byMonth: Record<string, { qtd: number; totalComissao: number }>;
  children: LtvCommissionChannelChild[];
}

export interface LtvCommissionSummary {
  totalQtd: number;
  totalComissao: number;
  custoMedioUnitario: number;
  totalRows: number;
  distinctCanalAgrupado: number;
  distinctCanalNovo: number;
  months: string[];
  monthTotals: Array<{
    periodo: string;
    qtd: number;
    totalComissao: number;
    custoUnitario: number;
  }>;
  groups: LtvCommissionGroupRow[];
  detectedColumns: {
    canalAgrupado: string | null;
    canalNovo: string | null;
    qtd: string | null;
    totalComissao: string | null;
    periodo: string | null;
  };
  missingColumns: string[];
}

export interface LtvSheetPreviewData {
  slot: LtvFileSlot;
  sheetName: string;
  cellA1: string;
  headers: string[];
  totalRows: number;
  offset: number;
  limit: number;
  rows: string[][];
}

export interface LtvStateResponse {
  files: Record<LtvFileSlot, LtvUploadedFileMeta | null>;
  commission: LtvCommissionSummary | null;
}

/* ===== NOVO MODELO EXECUTIVO LTV (TEMPO REAL BIGQUERY + GCS LTV/) ===== */

export interface LtvChannelMetricChild {
  canalNovo: string;
  byMonthQtd: Record<string, number>;
  byMonthValue: Record<string, number>;
  byMonthUnit: Record<string, number>;
  totalQtd: number;
  totalValue: number;
  avgUnit: number;
}

export interface LtvChannelMetricGroup {
  canalAgrupado: string;
  isInorganic: boolean;
  isOutros: boolean;
  byMonthQtd: Record<string, number>;
  byMonthValue: Record<string, number>;
  byMonthUnit: Record<string, number>;
  totalQtd: number;
  totalValue: number;
  avgUnit: number;
  children: LtvChannelMetricChild[];
}

export interface LtvCacChannelBlock {
  id: 'comissao' | 'midia';
  label: string;
  sourceNote: string;
  financialLabel: string;
  totalQtd: number;
  totalQtdExMa: number;
  totalValue: number;
  avgUnitTotal: number;
  avgUnitExMa: number;
  byMonthQtdTotal: Record<string, number>;
  byMonthQtdExMa: Record<string, number>;
  byMonthValueTotal: Record<string, number>;
  byMonthUnitTotal: Record<string, number>;
  byMonthUnitExMa: Record<string, number>;
  groups: LtvChannelMetricGroup[];
}

export interface LtvCacFpaBlock {
  id: 'advertising' | 'field_marketing' | 'brand_building';
  label: string;
  sourceNote: string;
  fpaRule: string;
  totalValue: number;
  totalQtd: number;
  totalQtdExMa: number;
  avgUnitTotal: number;
  avgUnitExMa: number;
  byMonthValue: Record<string, number>;
  byMonthUnitTotal: Record<string, number>;
  byMonthUnitExMa: Record<string, number>;
  breakdown: Array<{
    classificacaoFpa: string;
    totalValue: number;
    byMonth: Record<string, number>;
  }>;
}

export interface LtvCostToServeLine {
  id:
    | 'customer_service'
    | 'collections'
    | 'billing'
    | 'messaging_service'
    | 'fee'
    | 'content_acquisition';
  label: string;
  fpaRule: string;
  includedInCos: boolean;
  byMonthValue: Record<string, number>;
  byMonthUnitHc: Record<string, number>;
  totalValue: number;
  avgUnitHc: number;
}

export interface LtvCostToServeData {
  months: string[];
  activeMonths: string[];
  aopByMonth: Record<string, number>;
  avgAopHc: number;
  grossOrgByMonth: Record<string, number>;
  grossInorgByMonth: Record<string, number>;
  cosByMonthValue: Record<string, number>;
  cosByMonthUnitHc: Record<string, number>;
  totalCosYtd: number;
  avgCosUnitHc: number;
  contentAcqTotal: number;
  contentAcqAvgUnitHc: number;
  lines: LtvCostToServeLine[];
}

export interface LtvExecutiveSummaryMonth {
  anomes: string;
  label: string;
  grossTotal: number;
  grossExMa: number;
  aopHc: number;
  comissao: number;
  midia: number;
  advertising: number;
  fieldMarketing: number;
  brandBuilding: number;
  cacTotal: number;
  cacUnitGross: number;
  cacUnitExMa: number;
  cosTotal: number;
  cosUnitHc: number;
}

export interface LtvGcpSourceInfo {
  bucketFolder: string;
  views: Array<{
    name: string;
    role: string;
    source: string;
  }>;
  updatedAt: string;
  fromCache: boolean;
}

export interface LtvExecutiveDashboardData {
  months: string[];
  closedMonths: string[];
  monthLabels: Record<string, string>;
  cac: {
    comissao: LtvCacChannelBlock;
    midia: LtvCacChannelBlock;
    advertising: LtvCacFpaBlock;
    field_marketing: LtvCacFpaBlock;
    brand_building: LtvCacFpaBlock;
    totalCacYtd: number;
    avgCacUnitGross: number;
    avgCacUnitExMa: number;
  };
  custoServir: LtvCostToServeData;
  summaryByMonth: LtvExecutiveSummaryMonth[];
  gcp: LtvGcpSourceInfo;
}
