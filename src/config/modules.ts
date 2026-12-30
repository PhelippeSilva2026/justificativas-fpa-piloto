export type PlatformPageId =
  | 'hub'
  | 'closing-justifications'
  | 'capex'
  | 'energy'
  | 'real-estate'
  | 'legal'
  | 'travel'
  | 'engineering'
  | 'operations'
  | 'marketing'
  | 'b2b'
  | 'ifrs16'
  | 'rh'
  | 'ltv'
  | 'central-plano-fim'
  | 'admin-acessos';

export type FinancialModuleId = Exclude<PlatformPageId, 'hub'>;

export interface FinancialModuleConfig {
  id: FinancialModuleId;
  title: string;
  description: string;
  iconName:
    | 'BarChart3'
    | 'FileCheck2'
    | 'Layers'
    | 'Zap'
    | 'Building2'
    | 'Scale'
    | 'Plane'
    | 'HardHat'
    | 'Settings2'
    | 'Megaphone'
    | 'Briefcase'
    | 'Landmark'
    | 'Users'
    | 'TrendingUp'
    | 'ShieldCheck';
}

export const FINANCIAL_MODULES: FinancialModuleConfig[] = [
  {
    id: 'central-plano-fim',
    title: 'Plan Fin Executivo',
    description: 'Visão executiva OPEX V.tal — Orçado, Realizado e Forecasts por Pacote.',
    iconName: 'BarChart3',
  },
  {
    id: 'closing-justifications',
    title: 'Fechamento e Justificativas',
    description: 'Análise mensal, desvios e justificativas por empresa.',
    iconName: 'FileCheck2',
  },
  {
    id: 'capex',
    title: 'CAPEX',
    description: 'Visão executiva CAPEX por área, orçamento e extração personalizada SAP.',
    iconName: 'Layers',
  },
  {
    id: 'energy',
    title: 'Energia',
    description: 'Consumo, contratos, orçamento e eficiência energética.',
    iconName: 'Zap',
  },
  {
    id: 'real-estate',
    title: 'Real Estate',
    description: 'Imóveis, ocupação, contratos e despesas patrimoniais.',
    iconName: 'Building2',
  },
  {
    id: 'legal',
    title: 'Legal',
    description: 'Custos jurídicos, processos, escritórios e contingências.',
    iconName: 'Scale',
  },
  {
    id: 'b2b',
    title: 'B2B',
    description: 'Ronald, Carlos e Daniel sob Rui — Business Development, Corporate e Baixa Latência.',
    iconName: 'Briefcase',
  },
  {
    id: 'ifrs16',
    title: 'IFRS 16',
    description: 'Arrendamentos por conta do razão, tipo de lançamento, contrapartida e competência.',
    iconName: 'Landmark',
  },
  {
    id: 'rh',
    title: 'RH',
    description: 'Quadro HR Budget 2027 — OPEX/CAPEX, Holding, Cost Sharing e abertura por empresa.',
    iconName: 'Users',
  },
  {
    id: 'travel',
    title: 'Viagens',
    description: 'Despesas, fornecedores, destinos e aderência às políticas.',
    iconName: 'Plane',
  },
  {
    id: 'engineering',
    title: 'Engenharia',
    description: 'Projetos, implantação, materiais e acompanhamento financeiro.',
    iconName: 'HardHat',
  },
  {
    id: 'operations',
    title: 'Operações',
    description: 'Indicadores operacionais, custos e eficiência.',
    iconName: 'Settings2',
  },
  {
    id: 'marketing',
    title: 'Marketing',
    description: 'Campanhas, mídia, fornecedores e retorno dos investimentos.',
    iconName: 'Megaphone',
  },
  {
    id: 'ltv',
    title: 'Life Time Value',
    description: 'CAC (Comissão, Mídia digital, Marketing e Brand) e Custo de Servir.',
    iconName: 'TrendingUp',
  },
  {
    id: 'admin-acessos',
    title: 'Acessos Admin',
    description: 'Mapeamento de usuários, frequência de uso e páginas acessadas (restrito).',
    iconName: 'ShieldCheck',
  },
];
