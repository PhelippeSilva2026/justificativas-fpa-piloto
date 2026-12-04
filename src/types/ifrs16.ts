export interface Ifrs16FilterState {
  contaRazao: string;
  tipoLancamento: string;
  contaContrapartida: string;
  anomes: string;
  search: string;
}

export interface Ifrs16FilterOption {
  value: string;
  label: string;
  total: number;
}

export interface Ifrs16FilterOptions {
  contasRazao: Ifrs16FilterOption[];
  tiposLancamento: Ifrs16FilterOption[];
  contasContrapartida: Ifrs16FilterOption[];
  months: string[];
}

export interface Ifrs16Summary {
  totalGeral: number;
  totalRows: number;
  distinctMonths: number;
  distinctAccounts: number;
  distinctTipos: number;
  latestAnomes: string | null;
  latestTotal: number;
  previousAnomes: string | null;
  previousTotal: number | null;
  momDelta: number | null;
}

export interface Ifrs16MonthlyPoint {
  anomes: string;
  total: number;
  rowCount: number;
}

export interface Ifrs16PivotContrapartida {
  contaContrapartida: string;
  descContrapartida: string;
  byMonth: Record<string, number>;
  total: number;
  rowCount: number;
}

export interface Ifrs16PivotTipo {
  tipoLancamento: string;
  descTipoLancamento: string;
  byMonth: Record<string, number>;
  total: number;
  rowCount: number;
  contrapartidas: Ifrs16PivotContrapartida[];
}

export interface Ifrs16PivotAccount {
  contaRazao: string;
  descContaRazao: string;
  byMonth: Record<string, number>;
  total: number;
  rowCount: number;
  tipos: Ifrs16PivotTipo[];
}

export interface Ifrs16TipoSummary {
  tipoLancamento: string;
  descTipoLancamento: string;
  total: number;
  rowCount: number;
  sharePct: number;
}

export interface Ifrs16ContrapartidaSummary {
  contaContrapartida: string;
  descContrapartida: string;
  total: number;
  rowCount: number;
  sharePct: number;
}

export interface Ifrs16DashboardData {
  filterOptions: Ifrs16FilterOptions;
  summary: Ifrs16Summary;
  monthColumns: string[];
  totalsByMonth: Record<string, number>;
  monthly: Ifrs16MonthlyPoint[];
  pivotAccounts: Ifrs16PivotAccount[];
  byTipoLancamento: Ifrs16TipoSummary[];
  byContrapartida: Ifrs16ContrapartidaSummary[];
}
