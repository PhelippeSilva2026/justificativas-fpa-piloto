import React from 'react';
import { RotateCcw, X } from 'lucide-react';
import { RhFilterOptions, RhFilterState, RhNaturezaFilter } from '../../types/rh';

interface RhFilterBarProps {
  filters: RhFilterState;
  options: RhFilterOptions;
  onChange: (patch: Partial<RhFilterState>) => void;
  onReset: () => void;
}

const NAT_OPTIONS: Array<{ value: RhNaturezaFilter; label: string }> = [
  { value: 'ALL', label: 'OPEX + CAPEX' },
  { value: 'OPEX', label: 'OPEX' },
  { value: 'CAPEX', label: 'CAPEX' },
];

export const RhFilterBar: React.FC<RhFilterBarProps> = ({
  filters,
  options,
  onChange,
  onReset,
}) => {
  const activeTags: { key: keyof RhFilterState; label: string; value: string }[] = [];

  if (filters.natureza !== 'ALL') {
    activeTags.push({
      key: 'natureza',
      label: 'Natureza',
      value: filters.natureza,
    });
  }
  if (filters.empresa !== 'ALL') {
    const match = options.empresas.find((e) => e.value === filters.empresa);
    activeTags.push({
      key: 'empresa',
      label: 'Empresa',
      value: match?.label || filters.empresa,
    });
  }
  if (filters.centroCusto !== 'ALL') {
    const match = options.costCenters.find((c) => c.value === filters.centroCusto);
    activeTags.push({
      key: 'centroCusto',
      label: 'Centro de Custo',
      value: match?.label || filters.centroCusto,
    });
  }
  if (filters.mes !== 'ALL') {
    const match = options.months.find((m) => m.value === filters.mes);
    activeTags.push({
      key: 'mes',
      label: 'Mês',
      value: match?.label || filters.mes,
    });
  }

  const selectClass =
    'w-full h-9 rounded-xl border border-[#CCD8C7] bg-[#FAFBF9] hover:bg-white px-3 text-xs font-semibold text-[#1E3A32] outline-none focus:border-[#315F52] focus:bg-white transition-colors truncate';
  const labelClass = 'block text-[11px] font-bold text-[#52605A] mb-1 truncate';

  return (
    <section className="bg-white border border-[#D5DCD2] shadow-xs rounded-2xl p-4 sm:p-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
        {/* Filtro 1: CAPEX / OPEX */}
        <div>
          <span className={labelClass}>Classificação (OPEX / CAPEX)</span>
          <div className="grid grid-cols-3 h-9 p-0.5 rounded-xl border border-[#CCD8C7] bg-[#F3F6F3]">
            {NAT_OPTIONS.map((opt) => {
              const active = filters.natureza === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChange({ natureza: opt.value })}
                  className={`text-xs font-bold rounded-lg transition-colors whitespace-nowrap truncate px-2 cursor-pointer ${
                    active
                      ? 'bg-[#315F52] text-white'
                      : 'text-[#52605A] hover:text-[#1E3A32]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Filtro 2: Empresa */}
        <div>
          <label htmlFor="rh-filter-empresa" className={labelClass}>
            Empresa
          </label>
          <select
            id="rh-filter-empresa"
            value={filters.empresa}
            onChange={(e) => onChange({ empresa: e.target.value })}
            className={selectClass}
          >
            <option value="ALL">Todas as Empresas (Grupo)</option>
            {options.empresas.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label} ({opt.rows})
              </option>
            ))}
          </select>
        </div>

        {/* Filtro 3: Centro de Custo */}
        <div>
          <label htmlFor="rh-filter-cc" className={labelClass}>
            Centro de Custo
          </label>
          <select
            id="rh-filter-cc"
            value={filters.centroCusto}
            onChange={(e) => onChange({ centroCusto: e.target.value })}
            className={selectClass}
          >
            <option value="ALL">Todos os Centros de Custo</option>
            {options.costCenters.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Filtro 4: Mês */}
        <div>
          <label htmlFor="rh-filter-mes" className={labelClass}>
            Mês
          </label>
          <select
            id="rh-filter-mes"
            value={filters.mes}
            onChange={(e) => onChange({ mes: e.target.value })}
            className={selectClass}
          >
            <option value="ALL">Todos os Meses (Budget 2027)</option>
            {options.months.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {activeTags.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 mt-3 pt-3 border-t border-[#E6EBE4]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-[#52605A]">Filtros ativos:</span>
            {activeTags.map((tag) => (
              <button
                key={tag.key}
                type="button"
                onClick={() => onChange({ [tag.key]: 'ALL' } as Partial<RhFilterState>)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold bg-[#315F52] hover:bg-[#274D42] text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
