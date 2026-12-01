export interface CapexExecutiveData {
  kpis: {
    budgetFy: number;
    actualFcffYtd: number;
    actualFcffPeriodLabel: string;
    actualVsBudgetPct: number;
    sapVsBudgetPct: number;
    disponivelBrl: number;
    disponivelPct: number;
    forecastFy: number | null;
    forecastLabel: string | null;
    sapCji3TdrTotal: number;
    sapCji3Rows: number;
    sapFbl3nTotal: number;
    sapFbl3nRows: number;
    sapKob1Total: number;
    sapKob1Rows: number;
    totalSapRows: number;
  };
  budgetByCategory: {
    categoria: string;
    area: string;
    budgetBrl: number;
  }[];
  fcffByCategory: {
    categoria: string;
    actualBrl: number;
    rows: number;
  }[];
  fcffByEntity: {
    entidade: string;
    actualBrl: number;
    rows: number;
  }[];
  areaBreakdown: {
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
  }[];
  monthlyComparison: {
    anomes: string;
    monthNum: number;
    label: string;
    budgetBrl: number;
    actualFcffBrl: number;
    cji3TdrBrl: number;
    fbl3nBrl: number;
    kob1Brl: number;
    sapRows: number;
  }[];
}

export interface CapexOptionItem {
  value: string;
  label: string;
  rows: number;
}

export interface CapexMonthOption extends CapexOptionItem {
  monthNum: number;
  fbl3nRows: number;
  cji3Rows: number;
  kob1Rows: number;
}

export interface CapexProjectOption {
  code: string;
  description: string;
  area: string;
  nivel3: string;
  reports: string[];
  rows: number;
  totalMi: number;
}

export interface CapexColumnOption {
  key: string;
  label: string;
  group: 'identificacao' | 'projeto' | 'fpa' | 'contabil' | 'valores';
  isNumeric: boolean;
  defaultSelected: boolean;
}

export interface CapexBuilderOptions {
  reports: CapexOptionItem[];
  months: CapexMonthOption[];
  areas: CapexOptionItem[];
  empresas: CapexOptionItem[];
  pepTypes: CapexOptionItem[];
  entryTypes: CapexOptionItem[];
  docTypes: CapexOptionItem[];
  quickPrefixes: { prefix: string; projectCount: number }[];
  projects: CapexProjectOption[];
  availableColumns: CapexColumnOption[];
}

export interface CapexPreviewResponse {
  totalRows: number;
  totalMontanteMi: number;
  totalValorMoedaObjeto: number;
  columns: { key: string; label: string; isNumeric: boolean }[];
  rows: Record<string, string | number | null>[];
}

export interface CapexBuilderState {
  reports: string[];
  months: string[];
  areas: string[];
  empresas: string[];
  pepTypes: string[];
  entryTypes: string[];
  docTypes: string[];
  projectPrefix: string;
  selectedProjects: string[];
  textSearch: string;
  columns: string[];
}

export interface CapexExportPart {
  index: number;
  fileName: string;
  sizeBytes: number;
  rowCount: number;
}

export interface CapexExportJobStatusResponse {
  jobId: string;
  status: 'counting' | 'generating' | 'ready' | 'error' | 'cancelled';
  phaseLabel: string;
  totalRows: number;
  processedRows: number;
  totalBytesWritten: number;
  partsCount: number;
  percent: number;
  errorMessage?: string;
  parts: CapexExportPart[];
}

export interface CapexExportModalState {
  open: boolean;
  stage: 'preparing' | 'downloading' | 'completed' | 'error';
  jobId: string | null;
  percent: number;
  phaseLabel: string;
  totalRows: number;
  processedRows: number;
  totalBytes: number;
  downloadedBytes: number;
  currentPartIndex: number;
  parts: CapexExportPart[];
  errorMessage: string | null;
}

