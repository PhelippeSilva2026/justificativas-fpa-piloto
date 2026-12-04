import React from 'react';
import { RotateCcw, Search, X } from 'lucide-react';
import { B2bFilterOptions, B2bFilterState, B2bHrMode } from '../../types/b2b';
import { formatAnomesLabel, formatBrlCompact } from './b2bFormatters';

interface B2bFilterBarProps {
  filters: B2bFilterState;
  options: B2bFilterOptions | null;
  onChange: (patch: Partial<B2bFilterState>) => void;
  onReset: () => void;
}

const HR_OPTIONS: Array<{ value: B2bHrMode; label: string }> = [
  { value: 'all', label: 'Com RH' },
  { value: 'exclude_hr', label: 'Sem RH (Gerenciável)' },
  { value: 'only_hr', label: 'Somente RH' },
];

export const B2bFilterBar: React.FC<B2bFilterBarProps> = ({
  filters,
  options,
  onChange,
  onReset,
}) => {
  const activeTags: { key: keyof B2bFilterState; label: string; value: string }[] = [];

  if (filters.team !== 'ALL') {
    activeTags.push({ key: 'team', label: 'Diretoria', value: filters.team });
  }
  if (filters.manager !== 'ALL') {
    activeTags.push({ key: 'manager', label: 'Responsável', value: filters.manager });
  }
  if (filters.centroCusto !== 'ALL') {
    const match = options?.costCenters.find((c) => c.value === filters.centroCusto);
    activeTags.push({
      key: 'centroCusto',
      label: 'CC',
      value: match?.label || filters.centroCusto,
    });
  }
  if (filters.hrMode !== 'all') {
    activeTags.push({
      key: 'hrMode',
      label: 'Escopo RH',
      value: filters.hrMode === 'exclude_hr' ? 'Sem RH (Gerenciável)' : 'Somente RH',
    });
  }
  if (!filters.includeInactiveCc) {
    activeTags.push({
      key: 'includeInactiveCc',
      label: 'CC Inativo',
      value: 'Oculto (Leonardo)',
    });
  }
  if (filters.classificacao !== 'ALL') {
    const match = options?.classifications.find((c) => c.value === filters.classificacao);
    activeTags.push({
      key: 'classificacao',
      label: 'Classif. FP&A',
      value: match?.label || filters.classificacao,
    });
  }
  if (filters.areaDre !== 'ALL') {
    const match = options?.areasDre.find((a) => a.value === filters.areaDre);
    activeTags.push({
      key: 'areaDre',
      label: 'Área DRE',
      value: match?.label || filters.areaDre,
    });
  }
  if (filters.fornecedor !== 'ALL') {
    const match = options?.suppliers.find((s) => s.value === filters.fornecedor);
    activeTags.push({
      key: 'fornecedor',
      label: 'Fornecedor',
      value: match?.label || filters.fornecedor,
    });
  }
  if (filters.contaRazao !== 'ALL') {
    const match = options?.accounts.find((a) => a.value === filters.contaRazao);
    activeTags.push({
      key: 'contaRazao',
      label: 'Conta Razão',
      value: match?.label || filters.contaRazao,
    });
  }
  if (filters.pedidoCompra !== 'ALL') {
    activeTags.push({
      key: 'pedidoCompra',
      label: 'Pedido / Ctto',
      value: filters.pedidoCompra,
    });
  }
  if (filters.anomes !== 'ALL') {
    activeTags.push({
      key: 'anomes',
      label: 'Mês',
      value: formatAnomesLabel(filters.anomes),
    });
  }
  if (filters.search.trim()) {
    activeTags.push({ key: 'search', label: 'Busca', value: `"${filters.search.trim()}"` });
  }

  const selectClass =
    'w-full h-9 rounded-xl border border-[#CCD8C7] bg-[#FAFBF9] hover:bg-white px-3 text-xs font-semibold text-[#1E3A32] outline-none focus:border-[#315F52] focus:bg-white transition-colors truncate';
  const labelClass = 'block text-[11px] font-bold text-[#52605A] mb-1 truncate';

  return (
    <section className="bg-white border border-[#D5DCD2] shadow-xs rounded-2xl p-4 sm:p-5 space-y-3.5">
      {/* Barra superior: Escopo RH + CC inativo + limpar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E6EBE4]">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center p-1 bg-[#F3F6F3] border border-[#D5DCD2] rounded-xl gap-0.5">
            {HR_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChange({ hrMode: opt.value })}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filters.hrMode === opt.value
                    ? 'bg-[#315F52] text-white'
                    : 'text-[#52605A] hover:text-[#1E3A32]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#1E3A32] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={filters.includeInactiveCc}
              onChange={(e) => onChange({ includeInactiveCc: e.target.checked })}
              className="w-4 h-4 rounded accent-[#315F52] cursor-pointer"
            />
            <span>Incluir CC inativo (Leonardo · BR01936105)</span>
          </label>
        </div>

        {activeTags.length > 0 && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-[#52605A] hover:text-[#1E3A32] bg-white hover:bg-[#F3F6F3] border border-[#D5DCD2] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Limpar filtros ({activeTags.length})</span>
          </button>
        )}
      </div>

      {/* Linha 1: Governança B2B (Diretoria, Responsável, CC) + Competência */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label htmlFor="b2b-filter-team" className={labelClass}>
            Ronald / Carlos / Daniel (sob Rui)
          </label>
          <select
            id="b2b-filter-team"
            value={filters.team}
            onChange={(e) => onChange({ team: e.target.value })}
            className={selectClass}
          >
            <option value="ALL">Todos (Ronald, Carlos e Daniel · 13 CCs)</option>
            {options?.teams.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label} ({opt.ccCount} CCs · {formatBrlCompact(opt.actTotal)})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="b2b-filter-manager" className={labelClass}>
            Responsável / Gerente
          </label>
          <select
            id="b2b-filter-manager"
            value={filters.manager}
            onChange={(e) => onChange({ manager: e.target.value })}
            className={selectClass}
          >
            <option value="ALL">Todos os Responsáveis</option>
            {options?.managers.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="b2b-filter-cc" className={labelClass}>
            Centro de Custo
          </label>
          <select
            id="b2b-filter-cc"
            value={filters.centroCusto}
            onChange={(e) => onChange({ centroCusto: e.target.value })}
            className={selectClass}
          >
            <option value="ALL">Todos os 13 Centros de Custo</option>
            {options?.costCenters.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="b2b-filter-anomes" className={labelClass}>
            Competência (Mês 2026)
          </label>
          <select
            id="b2b-filter-anomes"
            value={filters.anomes}
            onChange={(e) => onChange({ anomes: e.target.value })}
            className={selectClass}
          >
            <option value="ALL">Ano Completo / Todos os Meses</option>
            {options?.months.map((m) => (
              <option key={m} value={m}>
                {formatAnomesLabel(m)} ({m})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Linha 2: Classificação, Área DRE, Fornecedor, Conta, Busca */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div>
          <label htmlFor="b2b-filter-classif" className={labelClass}>
            Classificação FP&amp;A
          </label>
          <select
            id="b2b-filter-classif"
            value={filters.classificacao}
            onChange={(e) => onChange({ classificacao: e.target.value })}
            className={selectClass}
          >
            <option value="ALL">Todas as Classificações</option>
            {options?.classifications.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label} ({formatBrlCompact(opt.actTotal || 0)})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="b2b-filter-area" className={labelClass}>
            Área DRE (Origem Contábil)
          </label>
          <select
            id="b2b-filter-area"
            value={filters.areaDre}
            onChange={(e) => onChange({ areaDre: e.target.value })}
            className={selectClass}
          >
            <option value="ALL">Todas as Áreas DRE</option>
            {options?.areasDre.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label} ({formatBrlCompact(opt.actTotal || 0)})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="b2b-filter-supplier" className={labelClass}>
            Fornecedor
          </label>
          <select
            id="b2b-filter-supplier"
            value={filters.fornecedor}
            onChange={(e) => onChange({ fornecedor: e.target.value })}
            className={selectClass}
          >
            <option value="ALL">Todos os Fornecedores</option>
            {options?.suppliers.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="b2b-filter-account" className={labelClass}>
            Conta Razão
          </label>
          <select
            id="b2b-filter-account"
            value={filters.contaRazao}
            onChange={(e) => onChange({ contaRazao: e.target.value })}
            className={selectClass}
          >
            <option value="ALL">Todas as Contas Razão</option>
            {options?.accounts.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="b2b-filter-search" className={labelClass}>
            Busca rápida (Fornecedor, Texto, PO)
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#68756E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="b2b-filter-search"
              type="text"
              value={filters.search}
              onChange={(e) => onChange({ search: e.target.value })}
              placeholder="Ex: BR01936106, evento, 45000..."
              className="w-full h-9 rounded-xl border border-[#CCD8C7] bg-[#FAFBF9] focus:bg-white pl-8 pr-8 text-xs font-medium text-[#1E3A32] placeholder:text-[#8E9B95] outline-none focus:border-[#315F52] transition-colors"
            />
            {filters.search && (
              <button
                type="button"
                onClick={() => onChange({ search: '' })}
                aria-label="Limpar busca"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#68756E] hover:text-[#1E3A32] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Tags de filtros ativos */}
      {activeTags.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#E6EBE4]">
          <span className="text-[11px] font-semibold text-[#52605A]">Filtros ativos:</span>
          {activeTags.map((tag) => (
            <button
              key={tag.key}
              type="button"
              onClick={() => {
                if (tag.key === 'search') onChange({ search: '' });
                else if (tag.key === 'hrMode') onChange({ hrMode: 'all' });
                else if (tag.key === 'includeInactiveCc') onChange({ includeInactiveCc: true });
                else onChange({ [tag.key]: 'ALL' } as Partial<B2bFilterState>);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold bg-[#315F52] hover:bg-[#274D42] text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span className="text-white/80">{tag.label}:</span>
              <span className="max-w-[200px] truncate">{tag.value}</span>
              <X className="w-3 h-3 text-white/80" />
            </button>
          ))}
        </div>
      )}
    </section>
  );
};
