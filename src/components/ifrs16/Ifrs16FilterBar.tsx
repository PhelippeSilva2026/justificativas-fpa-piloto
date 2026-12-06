import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, RotateCcw, Search, X } from 'lucide-react';
import { Ifrs16FilterOptions, Ifrs16FilterState } from '../../types/ifrs16';
import { formatBrlCompact } from '../b2b/b2bFormatters';
import { parseAnomesValues } from '../../utils/anomesRange';

interface Ifrs16FilterBarProps {
  filters: Ifrs16FilterState;
  options: Ifrs16FilterOptions | null;
  onChange: (patch: Partial<Ifrs16FilterState>) => void;
  onReset: () => void;
}

const IFRS16_PERIOD_SLOTS = [
  { key: '2026/S1', label: 'Jan–Jun (151 milhões)', isH1: true },
  { key: '2026/7', label: 'Julho', isH1: false },
  { key: '2026/8', label: 'Agosto', isH1: false },
  { key: '2026/9', label: 'Setembro', isH1: false },
  { key: '2026/10', label: 'Outubro', isH1: false },
  { key: '2026/11', label: 'Novembro', isH1: false },
  { key: '2026/12', label: 'Dezembro', isH1: false },
] as const;

const SLOT_INDEX_BY_KEY = new Map<string, number>(
  IFRS16_PERIOD_SLOTS.map((s, idx) => [s.key.toUpperCase(), idx])
);

function parseIfrs16SelectedIndices(anomes: string | undefined): number[] {
  const vals = parseAnomesValues(anomes);
  if (vals.length === 0) return [];
  const indices = new Set<number>();
  for (const val of vals) {
    const upper = val.toUpperCase();
    const direct = SLOT_INDEX_BY_KEY.get(upper);
    if (direct !== undefined) {
      indices.add(direct);
      continue;
    }
    const parts = upper.split('/');
    if (parts.length === 2 && parts[0] === '2026') {
      const m = Number(parts[1]);
      if (Number.isFinite(m) && m >= 1 && m <= 6) {
        indices.add(0);
      } else if (Number.isFinite(m) && m >= 7 && m <= 12) {
        indices.add(m - 6);
      }
    }
  }
  return Array.from(indices).sort((a, b) => a - b);
}

function buildIfrs16RangeValue(startIdx: number, endIdx: number): string {
  const s = Math.min(startIdx, endIdx);
  const e = Math.max(startIdx, endIdx);
  if (s <= 0 && e >= IFRS16_PERIOD_SLOTS.length - 1) return 'ALL';
  const keys: string[] = [];
  for (let i = s; i <= e; i += 1) {
    keys.push(IFRS16_PERIOD_SLOTS[i].key);
  }
  return keys.join(',');
}

function formatIfrs16PeriodSummary(anomes: string | undefined): string {
  const selected = parseIfrs16SelectedIndices(anomes);
  if (selected.length === 0 || selected.length === IFRS16_PERIOD_SLOTS.length) {
    return 'Jan–Jun (151 milhões) a Dezembro';
  }
  if (selected.length === 1) {
    return IFRS16_PERIOD_SLOTS[selected[0]].label;
  }

  const runs: Array<{ start: number; end: number }> = [];
  let start = selected[0];
  let end = selected[0];
  for (let i = 1; i < selected.length; i += 1) {
    const cur = selected[i];
    if (cur === end + 1) {
      end = cur;
    } else {
      runs.push({ start, end });
      start = cur;
      end = cur;
    }
  }
  runs.push({ start, end });

  return runs
    .map((r) =>
      r.start === r.end
        ? IFRS16_PERIOD_SLOTS[r.start].label
        : `${IFRS16_PERIOD_SLOTS[r.start].label} a ${IFRS16_PERIOD_SLOTS[r.end].label}`
    )
    .join(', ');
}

export const Ifrs16FilterBar: React.FC<Ifrs16FilterBarProps> = ({
  filters,
  options,
  onChange,
  onReset,
}) => {
  const [anchorIdx, setAnchorIdx] = useState<number | null>(null);
  const dragStartIdxRef = useRef<number | null>(null);
  const dragMovedRef = useRef(false);

  useEffect(() => {
    const handleMouseUp = () => {
      dragStartIdxRef.current = null;
    };
    window.addEventListener('mouseup', handleMouseUp);
    return () => window.removeEventListener('mouseup', handleMouseUp);
  }, []);

  const selectedIndices = useMemo(
    () => parseIfrs16SelectedIndices(filters.anomes),
    [filters.anomes]
  );
  const selectedIdxSet = useMemo(() => new Set(selectedIndices), [selectedIndices]);
  const isAllMode =
    selectedIndices.length === 0 || selectedIndices.length === IFRS16_PERIOD_SLOTS.length;
  const periodSummary = useMemo(
    () => formatIfrs16PeriodSummary(filters.anomes),
    [filters.anomes]
  );

  const handleSlotMouseDown = (idx: number) => {
    dragStartIdxRef.current = idx;
    dragMovedRef.current = false;
  };

  const handleSlotMouseEnter = (idx: number) => {
    const start = dragStartIdxRef.current;
    if (start === null || start === idx) return;
    dragMovedRef.current = true;
    onChange({ anomes: buildIfrs16RangeValue(start, idx) });
  };

  const handleSlotClick = (idx: number, e: React.MouseEvent) => {
    if (dragMovedRef.current) {
      dragMovedRef.current = false;
      return;
    }

    if (e.shiftKey) {
      const start = anchorIdx ?? (selectedIndices.length > 0 ? selectedIndices[0] : 0);
      setAnchorIdx(start);
      onChange({ anomes: buildIfrs16RangeValue(start, idx) });
      return;
    }

    setAnchorIdx(idx);

    if (selectedIndices.length === 0) {
      onChange({ anomes: IFRS16_PERIOD_SLOTS[idx].key });
      return;
    }

    const next = new Set(selectedIndices);
    if (next.has(idx)) {
      next.delete(idx);
    } else {
      next.add(idx);
    }

    if (next.size === 0 || next.size === IFRS16_PERIOD_SLOTS.length) {
      onChange({ anomes: 'ALL' });
      return;
    }

    const sorted = Array.from(next).sort((a, b) => a - b);
    onChange({ anomes: sorted.map((i) => IFRS16_PERIOD_SLOTS[i].key).join(',') });
  };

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
      label: 'Período',
      value: periodSummary,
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
    <section className="bg-white border border-[#D5DCD2] shadow-xs rounded-2xl p-4 sm:p-5 space-y-3.5">
      <div className="space-y-2 select-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-[11px]">
            <Calendar className="w-3.5 h-3.5 text-[#315F52] shrink-0" />
            <span className="font-bold text-[#52605A]">Meses:</span>
            <span className="font-bold text-[#1D4B3B] bg-[#E4F2EA] border border-[#B8D8C6] rounded-md px-2 py-0.5 leading-tight">
              {periodSummary}
            </span>
          </div>

          {!isAllMode && (
            <button
              type="button"
              onClick={() => {
                setAnchorIdx(null);
                onChange({ anomes: 'ALL' });
              }}
              className="text-[11px] font-semibold text-[#315F52] hover:text-[#1E3A32] hover:underline cursor-pointer whitespace-nowrap"
            >
              Todos (Jan–Dez)
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-1.5">
          {IFRS16_PERIOD_SLOTS.map((slot, idx) => {
            const isActive = isAllMode || selectedIdxSet.has(idx);

            return (
              <button
                key={slot.key}
                type="button"
                onMouseDown={() => handleSlotMouseDown(idx)}
                onMouseEnter={() => handleSlotMouseEnter(idx)}
                onClick={(e) => handleSlotClick(idx, e)}
                title={
                  slot.isH1
                    ? 'Jan–Jun/2026 consolidado e travado em R$ 151 milhões (Locação Postes)'
                    : `${slot.label} 2026`
                }
                className={`h-9 px-2.5 rounded-xl text-xs font-bold transition-colors border cursor-pointer truncate focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315F52]/40 ${
                  slot.isH1 ? 'col-span-2' : ''
                } ${
                  isActive
                    ? 'bg-[#E4F2EA] text-[#1D4B3B] border-[#9EC7B2] hover:bg-[#D5ECDF] hover:border-[#315F52] shadow-2xs'
                    : 'bg-white/75 text-[#8E9B95] border-[#E6EBE4] hover:text-[#1E3A32] hover:border-[#B5C4B2] hover:bg-white'
                }`}
              >
                {slot.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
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
