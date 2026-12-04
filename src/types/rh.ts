export type RhNaturezaFilter = 'ALL' | 'OPEX' | 'CAPEX';
export type RhUnitMode = 'mm' | 'brl';

export interface RhFilterState {
  natureza: RhNaturezaFilter;
  empresa: string;
  centroCusto: string;
  mes: string;
}

export interface RhFilterOptionItem {
  value: string;
  label: string;
  rows: number;
}

export interface RhFilterOptions {
  empresas: RhFilterOptionItem[];
  costCenters: RhFilterOptionItem[];
  months: RhFilterOptionItem[];
}

export interface RhDatasetMeta {
  fileName: string;
  uploadedAt: string;
  razaoRowsCount: number;
  costSharingRowsCount: number;
  sourceScaleIsReais: boolean;
  detectedSheets: string[];
}

export interface RhQuadroData {
  totalGrupoRazao: number;
  vtalGrupo: number;
  nioGrupo: number;
  tectoGrupo: number;
  diferenca: number;
  costSharingLiquido: number;
  ccSemLinhaDre: number;

  vtal: {
    total: number;
    holding: {
      total: number;
      overheadVtal: number;
      csOutNio: number;
      csOutTecto: number;
      csInNio: number;
    };
    engenhariaOperacao: number;
    comercial: number;
    outros: number;
    globenet: {
      total: number;
      engenhariaOperacao: number;
      comercial: number;
      overhead: number;
      outros: number;
    };
    b2b: {
      total: number;
      b2bVtal: number;
      umTelecom: number;
    };
    mobile: number;
  };

  nio: {
    total: number;
    holding: {
      total: number;
      overheadNio: number;
      csOutVtal: number;
      csOutTecto: number;
      csInVtal: number;
    };
    negociosNio: number;
  };

  tecto: {
    total: number;
    holding: {
      total: number;
      overheadTecto: number;
      csInVtal: number;
      csInNio: number;
    };
    negociosTecto: number;
  };

  opexTotal: number;
  capexTotal: number;
  distinctCcs: number;
}

export interface RhBreakdownRow {
  key: string;
  empresa: string;
  linhaDre: string;
  natureza: string;
  centroCusto: string;
  centroCustoDesc: string;
  opex: number;
  capex: number;
  total: number;
  rowsCount: number;
}

export interface RhDashboardResponse {
  hasDataset: boolean;
  meta: RhDatasetMeta | null;
  options: RhFilterOptions;
  quadro: RhQuadroData | null;
  breakdown: RhBreakdownRow[];
  unmappedLines: Array<{ empresa: string; linhaDre: string; total: number; rows: number }>;
}
