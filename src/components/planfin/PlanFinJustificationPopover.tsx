import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { MessageSquareText } from 'lucide-react';
import { PlanFinJustificationItem } from '../../types/planFin';

export interface ActiveJustificationHover {
  levelLabel: string;
  rowTitle: string;
  mode: 'month' | 'ytd';
  periodLabel: string;
  items: PlanFinJustificationItem[];
  anchorRect: {
    top: number;
    bottom: number;
    left: number;
    right: number;
  };
}

interface PlanFinJustificationPopoverProps {
  hover: ActiveJustificationHover;
  unit: 'mm' | 'brl';
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}

function formatSignedValue(value: number, unit: 'mm' | 'brl'): string {
  const safe = Number.isFinite(value) ? value : 0;
  if (unit === 'mm') {
    const mm = safe / 1_000_000;
    const prefix = mm > 0 ? '+' : '';
    return `${prefix}R$ ${new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(mm)} MM`;
  }
  const prefix = safe > 0 ? '+' : '';
  return `${prefix}${new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  }).format(safe)}`;
}

function formatCompactPeriod(period: string): string {
  const [y, m] = String(period || '').split('/').map(Number);
  const shorts = ['', 'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  if (!m || !shorts[m]) return period;
  return `${shorts[m]}/${String(y || 2026).slice(-2)}`;
}

export const PlanFinJustificationPopover: React.FC<PlanFinJustificationPopoverProps> = ({
  hover,
  unit,
  onMouseEnter,
  onMouseLeave,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number }>({
    top: hover.anchorRect.bottom + 8,
    left: hover.anchorRect.left,
  });

  const isAggregated = hover.levelLabel !== 'Classificação FP&A';
  const showPeriodOnItem =
    hover.mode === 'month' && new Set(hover.items.map((i) => i.period)).size > 1;

  const totalOpex = useMemo(
    () => hover.items.reduce((acc, item) => acc + item.opexValue, 0),
    [hover.items]
  );

  const summaryDrivers = useMemo(() => {
    if (hover.items.length < 2) return null;
    const top = hover.items.slice(0, 3).map((item) => {
      const val = formatSignedValue(item.opexValue, unit);
      return isAggregated
        ? `${item.name} (${val} · ${item.classificacao})`
        : `${item.name} (${val})`;
    });
    return top.join(', ');
  }, [hover.items, isAggregated, unit]);

  useLayoutEffect(() => {
    const el = cardRef.current;
    const width = el?.offsetWidth || (hover.items.length > 0 ? 430 : 290);
    const height = el?.offsetHeight || 160;
    const margin = 12;

    let left = hover.anchorRect.right - width;
    if (left < margin) {
      left = Math.min(hover.anchorRect.left, window.innerWidth - width - margin);
    }
    left = Math.max(margin, Math.min(left, window.innerWidth - width - margin));

    let top = hover.anchorRect.bottom + 8;
    if (top + height > window.innerHeight - margin) {
      const aboveTop = hover.anchorRect.top - height - 8;
      top = aboveTop >= margin ? aboveTop : Math.max(margin, window.innerHeight - height - margin);
    }

    setCoords({ top, left });
  }, [hover]);

  return (
    <div
      ref={cardRef}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      style={{ top: `${coords.top}px`, left: `${coords.left}px` }}
      className={`fixed z-50 bg-white border border-[#B9C8B6] rounded-xl shadow-xl overflow-hidden text-left ${
        hover.items.length > 0 ? 'w-[430px]' : 'w-[300px]'
      } max-w-[calc(100vw-24px)]`}
    >
      {/* Cabeçalho */}
      <div className="bg-[#1E3A32] text-white px-3.5 py-2.5 flex items-start justify-between gap-2.5">
        <div className="min-w-0">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-white/75 flex items-center gap-1.5">
            <MessageSquareText className="w-3 h-3 shrink-0" />
            <span className="truncate">{hover.levelLabel}</span>
          </div>
          <div className="text-xs font-bold text-white truncate mt-0.5" title={hover.rowTitle}>
            {hover.rowTitle}
          </div>
        </div>
        <span className="text-[10px] font-bold bg-white/15 text-white px-2 py-0.5 rounded-md whitespace-nowrap shrink-0">
          {hover.mode === 'ytd' ? `YTD até ${hover.periodLabel}` : `Mês · ${hover.periodLabel}`}
        </span>
      </div>

      {hover.items.length === 0 ? (
        <div className="px-3.5 py-3 text-[11px] text-[#52605A]">
          Nenhuma justificativa registrada para{' '}
          <span className="font-semibold text-[#1E3A32]">{hover.periodLabel}</span> nesta linha.
        </div>
      ) : (
        <>
          {/* Resumo executivo dos impactos ordenados por maior valor absoluto */}
          <div className="bg-[#F3F6F3] border-b border-[#D5DCD2] px-3.5 py-2 space-y-1">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-[#52605A]">
                {hover.items.length}{' '}
                {hover.items.length === 1 ? 'justificativa' : 'justificativas'} · ordem por |valor|
              </span>
              <span
                className={`font-extrabold tabular-nums ${
                  totalOpex <= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {formatSignedValue(totalOpex, unit)}
              </span>
            </div>

            {summaryDrivers && (
              <p className="text-[10px] leading-snug text-[#374740]">
                <span className="font-bold text-[#1E3A32]">Principais drivers: </span>
                {summaryDrivers}.
              </p>
            )}
          </div>

          {/* Lista ranqueada por maior impacto absoluto */}
          <div className="max-h-[300px] overflow-y-auto divide-y divide-[#E6EBE4]">
            {hover.items.map((item) => (
              <div key={item.id} className="px-3.5 py-2.5 hover:bg-[#FAFBF9] transition-colors">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-bold text-[#1E3A32]">{item.name}</span>
                      {showPeriodOnItem && (
                        <span className="text-[9px] font-bold text-[#315F52] bg-[#E8F0EC] px-1.5 py-0.5 rounded">
                          {formatCompactPeriod(item.period)}
                        </span>
                      )}
                    </div>
                    {isAggregated && (
                      <div
                        className="text-[10px] font-semibold text-[#68756E] truncate max-w-[280px]"
                        title={`${item.subPacote} › ${item.classificacao}`}
                      >
                        {hover.levelLabel === 'Sub Pacote (N4)'
                          ? item.classificacao
                          : `${item.subPacote} › ${item.classificacao}`}
                      </div>
                    )}
                  </div>
                  <span
                    className={`text-[11px] font-extrabold tabular-nums whitespace-nowrap shrink-0 ${
                      item.opexValue <= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {formatSignedValue(item.opexValue, unit)}
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed text-[#374740] whitespace-pre-line mt-1">
                  {item.justification || (
                    <span className="italic text-[#94A39D]">
                      Impacto financeiro sem texto complementar registrado.
                    </span>
                  )}
                </p>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
};
