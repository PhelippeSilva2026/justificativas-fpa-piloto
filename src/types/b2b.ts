export type B2bHrMode = 'all' | 'exclude_hr' | 'only_hr';

export interface B2bFilterState {
  team: string;
  manager: string;
  centroCusto: string;
  hrMode: B2bHrMode;
  includeInactiveCc: boolean;
  classificacao: string;
  areaDre: string;
  fornecedor: string;
  contaRazao: string;
  pedidoCompra: string;
  anomes: string;
  search: string;
  ledgerTipo: string;
}

export interface B2bFilterOptionItem {
  value: string;
  label: string;
  rows?: number;
  actTotal?: number;
}

export interface B2bCostCenterOption extends B2bFilterOptionItem {
  team: string;
  manager: string;
  role: string;
  status: string;
  isActive: boolean;
}

export interface B2bManagerOption extends B2bFilterOptionItem {
  team: string;
  role: string;
}

export interface B2bTeamOption {
  value: string;
  label: string;
  ccCount: number;
  actTotal: number;
}

export interface B2bFilterOptions {
  teams: B2bTeamOption[];
  managers: B2bManagerOption[];
  costCenters: B2bCostCenterOption[];
  classifications: B2bFilterOptionItem[];
  areasDre: B2bFilterOptionItem[];
  suppliers: B2bFilterOptionItem[];
  accounts: B2bFilterOptionItem[];
  purchaseOrders: B2bFilterOptionItem[];
  months: string[];
}

export interface B2bSummary {
  totalRows: number;
  actRows: number;
  bgtFy: number;
  bgtYtd: number;
  bgtMonth: number;
  actTotal: number;
  actYtd: number;
  actMonth: number;
  variacaoYtd: number;
  variacaoFy: number;
  fct48Total: number;
  fct84Total: number;
  fct84Ytd: number;
  fct102Total: number;
  fct102Ytd: number;
  hrBgtTotal: number;
  hrActTotal: number;
  nonHrBgtTotal: number;
  nonHrActTotal: number;
  distinctCcs: number;
  activeCcsCount: number;
  distinctSuppliers: number;
  distinctAccounts: number;
}

export interface B2bCostCenterRow {
  cc: string;
  team: 'Ronald' | 'Daniel' | 'Carlos';
  teamDirector: string;
  executiveHead: 'Rui';
  manager: string;
  role: string;
  status: 'Ativo' | 'Inativo' | 'MKT (c/ Thiago)';
  isActive: boolean;
  note: string;
  descS4h: string;
  actRows: number;
  bgtMonth: number;
  actMonth: number;
  disponivelMonth: number;
  bgtFy: number;
  bgtYtd: number;
  actTotal: number;
  actYtd: number;
  disponivelYtd: number;
  disponivelFy: number;
  fct48Total: number;
  fct84Total: number;
  fct84Ytd: number;
  fct102Total: number;
}

export interface B2bTeamRow {
  team: 'Ronald' | 'Daniel' | 'Carlos';
  teamDirector: string;
  executiveHead: 'Rui';
  ccCount: number;
  activeCcCount: number;
  actRows: number;
  bgtMonth: number;
  actMonth: number;
  disponivelMonth: number;
  bgtFy: number;
  bgtYtd: number;
  actTotal: number;
  actYtd: number;
  disponivelYtd: number;
  disponivelFy: number;
  fct48Total: number;
  fct84Total: number;
  fct84Ytd: number;
  fct102Total: number;
  children: B2bCostCenterRow[];
}

export interface B2bMonthlyPoint {
  anomes: string;
  actRows: number;
  bgt: number;
  act: number;
  fct48: number;
  fct84: number;
  fct102: number;
}

export interface B2bClassificationRow {
  classificacao: string;
  actRows: number;
  bgtFy: number;
  bgtYtd: number;
  actTotal: number;
  actYtd: number;
  disponivelYtd: number;
  disponivelFy: number;
  fct48Total: number;
  fct84Total: number;
  fct102Total: number;
}

export interface B2bAreaDreRow {
  areaDre: string;
  actRows: number;
  bgtFy: number;
  bgtYtd: number;
  actTotal: number;
  disponivelYtd: number;
  disponivelFy: number;
  fct48Total: number;
  fct84Total: number;
}

export interface B2bSupplierRow {
  fornecedor: string;
  mainCc: string;
  mainManager: string;
  mainTeam: string;
  posCount: number;
  contractsCount: number;
  accountsCount: number;
  actRows: number;
  actTotal: number;
  fct84Total: number;
  fct48Total: number;
}

export interface B2bAccountRow {
  conta: string;
  contaDesc: string;
  actRows: number;
  bgtFy: number;
  actTotal: number;
  variacaoFy: number;
  fct48Total: number;
  fct84Total: number;
}

export interface B2bPurchaseOrderRow {
  poOrContract: string;
  docKind: string;
  fornecedor: string;
  cc: string;
  manager: string;
  team: string;
  atribuicao: string;
  texto: string;
  rows: number;
  actTotal: number;
  fct84Total: number;
}

export interface B2bDashboardData {
  maxActMonth: number;
  refMonth: number;
  hasFct102: boolean;
  summary: B2bSummary;
  byTeam: B2bTeamRow[];
  byCostCenter: B2bCostCenterRow[];
  monthly: B2bMonthlyPoint[];
  byClassification: B2bClassificationRow[];
  byAreaDre: B2bAreaDreRow[];
  bySupplier: B2bSupplierRow[];
  byAccount: B2bAccountRow[];
  byPurchaseOrder: B2bPurchaseOrderRow[];
}

export interface B2bLedgerRow {
  tipo: string;
  anomes: string;
  dataLancamento: string;
  documento: string;
  cc: string;
  ccDesc: string;
  team: string;
  manager: string;
  role: string;
  statusCc: string;
  areaDre: string;
  classificacao: string;
  contaRazao: string;
  contaDesc: string;
  fornecedor: string;
  pedidoCompra: string;
  pedidoItem: string;
  contratoRe: string;
  atribuicao: string;
  texto: string;
  valor: number;
}

export interface B2bLedgerResponse {
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  rows: B2bLedgerRow[];
}
