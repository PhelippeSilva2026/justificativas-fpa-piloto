import React from 'react';
import { RotateCcw, Search, X } from 'lucide-react';
import { Ifrs16FilterOptions, Ifrs16FilterState } from '../../types/ifrs16';
import { formatAnomesLabel, formatBrlCompact } from '../b2b/b2bFormatters';

interface Ifrs16FilterBarProps {
  filters: Ifrs16FilterState;
  options: Ifrs16FilterOptions | null;
  onChange: (patch: Partial<Ifrs16FilterState>) => void;
  onReset: () => void;
}

export const Ifrs16FilterBar: React.FC<Ifrs16FilterBarProps> = ({
  filters,
  options,
  onChange,
  onReset,
}) => {
  const activeTags: Array<{ key: keyof Ifrs16FilterState; label: string; value: string }> = [];

  if (filters.contaRazao !== 'ALL') {
    activeTags.push({ key: 'contaRazao', label: 'Conta Razão', value: filters.contaRazao });
  }
  if (filters.tipoLancamento !== 'ALL') {
    const match = options?.tiposLancamento.find((t) => t.value === filters.tipoLancamento);
    activeTags.push({
      key: 'tipoLancamento',
      label: 'Tipo',
      value: match?.label || filters.tipoLancamento,
    });
  }
  if (filters.contaContrapartida !== 'ALL') {
    const match = options?.contasContrapartida.find(
      (c) => c.value === filters.contaContrapartida
    );
    activeTags.push({
      key: 'contaContrapartida',
      label: 'Contrapartida',
      value: match?.label || filters.contaContrapartida,
    });
  }
  if (filters.anomes !== 'ALL') {
    activeTags.push({
      key: 'anomes',
      label: 'Competência',
      value: `${formatAnomesLabel(filters.anomes)} (${filters.anomes})`,
    });
  }
  if (filters.search.trim()) {
    activeTags.push({
      key: 'search',
      label: 'Busca',
      value: `"${filters.search.trim()}"`,
    });
  }

  const selectClass =
    'w-full h-9 rounded-xl border border-[#CCD8C7] bg-[#FAFBF9] hover:bg-white px-3 text-xs font-semibold text-[#1E3A32] outline-none focus:border-[#315F52] focus:bg-white transition-colors truncate';
  const labelClass = 'block text-[11px] font-bold text-[#52605A] mb-1 truncate';

  return (
    <section className="bg-white border border-[#D5DCD2] shadow-xs rounded-2xl p-4 sm:p-5 space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div>
          <label htmlFor="ifrs16-filter-conta" className={labelClass}>
            Conta do Razão
          </label>
          <select
            id="ifrs16-filter-conta"
            value={filters.contaRazao}
            onChange={(e) => onChange({ contaRazao: e.target.value })}
            className={selectClass}
          >
            <option value="ALL">Todas as Contas</option>
            {options?.contasRazao.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="ifrs16-filter-tipo" className={labelClass}>
            Tipo de Lançamento
          </label>
          <select
            id="ifrs16-filter-tipo"
            value={filters.tipoLancamento}
            onChange={(e) => onChange({ tipoLancamento: e.target.value })}
            className={selectClass}
          >
            <option value="ALL">Todos os Tipos</option>
            {options?.tiposLancamento.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label} ({formatBrlCompact(opt.total)})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="ifrs16-filter-contra" className={labelClass}>
            Conta Contrapartida
          </label>
          <select
            id="ifrs16-filter-contra"
            value={filters.contaContrapartida}
            onChange={(e) => onChange({ contaContrapartida: e.target.value })}
            className={selectClass}
          >
            <option value="ALL">Todas as Contrapartidas</option>
            {options?.contasContrapartida.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="ifrs16-filter-anomes" className={labelClass}>
            Competência (Ano/Mês)
          </label>
          <select
            id="ifrs16-filter-anomes"
            value={filters.anomes}
            onChange={(e) => onChange({ anomes: e.target.value })}
            className={selectClass}
          >
            <option value="ALL">Todas as Competências</option>
            {options?.months.map((m) => (
              <option key={m} value={m}>
                {formatAnomesLabel(m)} ({m})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="ifrs16-filter-search" className={labelClass}>
            Busca rápida
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#68756E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="ifrs16-filter-search"
              type="text"
              value={filters.search}
              onChange={(e) => onChange({ search: e.target.value })}
              placeholder="Ex: Postes, 2107020101, LP..."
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

      {activeTags.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E6EBE4]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-[#52605A]">Filtros ativos:</span>
            {activeTags.map((tag) => (
              <button
                key={tag.key}
                type="button"
                onClick={() => onChange({ [tag.key]: tag.key === 'search' ? '' : 'ALL' })}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold bg-[#315F52] hover:bg-[#274D42] text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span className="text-white/80">{tag.label}:</span>
                <span className="max-w-[200px] truncate">{tag.value}</span>
                <X className="w-3 h-3 text-white/80" />
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-[#52605A] hover:text-[#1E3A32] bg-white hover:bg-[#F3F6F3] border border-[#D5DCD2] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Limpar filtros</span>
          </button>
        </div>
      )}
    </section>
  );
};
