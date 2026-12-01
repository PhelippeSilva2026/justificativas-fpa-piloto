import React, { useEffect, useRef, useState } from 'react';
import { Calendar } from 'lucide-react';
import { CapexMonthOption } from '../../types/capex';
import { formatInt } from './capexFormatters';

interface CapexMonthBarProps {
  months: CapexMonthOption[];
  selectedMonths: string[];
  onChangeMonths: (next: string[]) => void;
}

export const CapexMonthBar: React.FC<CapexMonthBarProps> = ({
  months,
  selectedMonths,
  onChangeMonths,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [dragMode, setDragMode] = useState<'select' | 'range'>('range');
  const dragAnchorRef = useRef<number | null>(null);
  const lastHoverRef = useRef<number | null>(null);

  useEffect(() => {
    const stopDrag = () => {
      setIsDragging(false);
      dragAnchorRef.current = null;
      lastHoverRef.current = null;
    };
    window.addEventListener('pointerup', stopDrag);
    return () => window.removeEventListener('pointerup', stopDrag);
  }, []);

  const allValues = months.map((m) => m.value);
  const isAllSelected = selectedMonths.length === 0 || selectedMonths.length === months.length;

  const applyRange = (startIdx: number, endIdx: number) => {
    const low = Math.min(startIdx, endIdx);
    const high = Math.max(startIdx, endIdx);
    const slice = months.slice(low, high + 1).map((m) => m.value);
    onChangeMonths(slice);
  };

  const handlePointerDown = (idx: number, e: React.PointerEvent) => {
    e.preventDefault();
    const clickedVal = months[idx].value;
    if (e.ctrlKey || e.metaKey) {
      // Ctrl/Cmd permite ligar/desligar meses avulsos
      setDragMode('select');
      const current = isAllSelected ? [] : [...selectedMonths];
      const next = current.includes(clickedVal)
        ? current.filter((v) => v !== clickedVal)
        : [...current, clickedVal];
      onChangeMonths(next);
      return;
    }

    if (e.shiftKey && selectedMonths.length > 0) {
      const firstSelectedIdx = months.findIndex((m) => m.value === selectedMonths[0]);
      if (firstSelectedIdx >= 0) {
        applyRange(firstSelectedIdx, idx);
        return;
      }
    }

    // Arrastar na barra seleciona um intervalo contínuo; clique simples em um mês já único alterna
    setIsDragging(true);
    setDragMode('range');
    dragAnchorRef.current = idx;
    lastHoverRef.current = idx;
    if (selectedMonths.length === 1 && selectedMonths[0] === clickedVal) {
      onChangeMonths([]);
    } else {
      onChangeMonths([clickedVal]);
    }
  };

  const handlePointerEnter = (idx: number) => {
    if (!isDragging || dragMode !== 'range' || dragAnchorRef.current === null) return;
    if (lastHoverRef.current === idx) return;
    lastHoverRef.current = idx;
    applyRange(dragAnchorRef.current, idx);
  };

  const selectQuarter = (startNum: number, endNum: number) => {
    const slice = months
      .filter((m) => m.monthNum >= startNum && m.monthNum <= endNum)
      .map((m) => m.value);
    onChangeMonths(slice);
  };

  const selectionSummary = (() => {
    if (months.length === 0) return 'Carregando competências...';
    if (isAllSelected) {
      return `Todos os meses (${months[0]?.label} – ${months[months.length - 1]?.label})`;
    }
    const ordered = months.filter((m) => selectedMonths.includes(m.value));
    if (ordered.length === 1) return `${ordered[0].label} (1 mês)`;
    return `${ordered.map((m) => m.label).join(', ')} (${ordered.length} meses)`;
  })();

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Calendar className="w-3.5 h-3.5 text-[#315F52]" />
          <span className="text-xs font-bold text-[#1E3A32]">
            Competência (arraste na barra para selecionar vários meses)
          </span>
          <span className="text-xs text-[#52605A]">· {selectionSummary}</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => onChangeMonths([])}
            className={`px-2 py-1 rounded-md font-semibold cursor-pointer transition-colors whitespace-nowrap ${
              isAllSelected
                ? 'bg-[#315F52] text-white'
                : 'bg-[#F3F6F3] text-[#52605A] hover:text-[#1E3A32]'
            }`}
          >
            Todos
          </button>
          <button
            type="button"
            onClick={() => selectQuarter(1, 3)}
            className="px-2 py-1 rounded-md bg-[#F3F6F3] text-[#52605A] hover:text-[#1E3A32] font-semibold cursor-pointer transition-colors whitespace-nowrap"
          >
            1º Tri
          </button>
          <button
            type="button"
            onClick={() => selectQuarter(4, 6)}
            className="px-2 py-1 rounded-md bg-[#F3F6F3] text-[#52605A] hover:text-[#1E3A32] font-semibold cursor-pointer transition-colors whitespace-nowrap"
          >
            2º Tri
          </button>
          <button
            type="button"
            onClick={() => selectQuarter(7, 9)}
            className="px-2 py-1 rounded-md bg-[#F3F6F3] text-[#52605A] hover:text-[#1E3A32] font-semibold cursor-pointer transition-colors whitespace-nowrap"
          >
            3º Tri
          </button>
          {months.length > 0 && (
            <button
              type="button"
              onClick={() => onChangeMonths([allValues[allValues.length - 1]])}
              className="px-2 py-1 rounded-md bg-[#F3F6F3] text-[#52605A] hover:text-[#1E3A32] font-semibold cursor-pointer transition-colors whitespace-nowrap"
            >
              Último Mês
            </button>
          )}
        </div>
      </div>

      {/* Barra horizontal contínua de seleção multi-mês */}
      <div
        role="group"
        aria-label="Barra de seleção de competência mensal"
        className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-11 gap-1 p-1.5 rounded-xl bg-[#F3F6F3] border border-[#D5DCD2] select-none touch-none"
      >
        {months.map((m, idx) => {
          const isActive = isAllSelected ? false : selectedMonths.includes(m.value);
          return (
            <button
              key={m.value}
              type="button"
              onPointerDown={(e) => handlePointerDown(idx, e)}
              onPointerEnter={() => handlePointerEnter(idx)}
              title={`${m.label} · ${formatInt(m.rows)} linhas SAP (Clique ou arraste; Ctrl+Clique para avulso)`}
              className={`flex flex-col items-center justify-center py-2 px-1.5 rounded-lg text-center transition-colors cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'bg-[#315F52] text-white font-bold shadow-2xs'
                  : isAllSelected
                  ? 'bg-white text-[#1E3A32] font-semibold border border-[#D5DCD2]/70 hover:border-[#315F52]'
                  : 'bg-white/60 text-[#52605A] font-medium hover:bg-white hover:text-[#1E3A32]'
              }`}
            >
              <span className="text-xs leading-tight">{m.label}</span>
              <span
                className={`text-[10px] tabular-nums mt-0.5 ${
                  isActive ? 'text-white/80' : 'text-[#68756E]'
                }`}
              >
                {formatInt(Math.round(m.rows / 1000))}k
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
