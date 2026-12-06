import React, { useState } from 'react';
import { Calendar } from 'lucide-react';
import { B2bMonthlyPoint } from '../../types/b2b';
import { formatAnomesLabel, formatBrl, formatBrlCompact, formatInt } from './b2bFormatters';
import { parseAnomesValues } from '../../utils/anomesRange';

interface B2bMonthlyChartProps {
  monthly: B2bMonthlyPoint[];
  selectedAnomes: string;
  hasFct102: boolean;
  onSelectMonth: (anomes: string) => void;
}

export const B2bMonthlyChart: React.FC<B2bMonthlyChartProps> = ({
  monthly,
  selectedAnomes,
  hasFct102,
  onSelectMonth,
}) => {
  const [hoveredMonth, setHoveredMonth] = useState<B2bMonthlyPoint | null>(null);

  const maxMagnitude = Math.max(
    1,
    ...monthly.map((m) =>
      Math.max(Math.abs(m.bgt), Math.abs(m.act), Math.abs(m.fct48), Math.abs(m.fct102))
    )
  );

  const selectedList = parseAnomesValues(selectedAnomes);
  const activePoint =
    hoveredMonth ||
    (selectedList.length === 1 ? monthly.find((m) => m.anomes === selectedList[0]) || null : null);

  return (
    <section className="bg-white rounded-2xl border border-[#D5DCD2] shadow-xs p-5">
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#E6EBE4]">
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-[#315F52]" />
          <h2 className="text-base font-extrabold text-[#1E3A32] tracking-tight">
            Evolução Mensal 2026 (Budget vs Realizado)
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[11px] font-semibold text-[#52605A]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#B5C4B2]" />
            Budget 2026
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#315F52]" />
            Realizado (ACTUAL 2026)
          </span>
        </div>
      </div>

      {/* Barra de inspeção do mês em hover ou selecionado */}
      <div className="mt-3 mb-3 min-h-[36px] flex items-center">
        {activePoint ? (
          <div className="w-full rounded-xl bg-[#FAFBF9] border border-[#E6EBE4] px-3.5 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="font-bold text-[#1E3A32]">
              {formatAnomesLabel(activePoint.anomes)} ({activePoint.anomes})
              <span className="text-[#68756E] font-medium ml-2 tabular-nums">
                · {formatInt(activePoint.actRows)} lançamentos ACT
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-4 tabular-nums">
              <span className="text-[#52605A]">
                Budget: <strong className="text-[#1E3A32]">{formatBrl(activePoint.bgt)}</strong>
              </span>
              <span className="text-[#52605A]">
                Realizado: <strong className="text-[#315F52]">{formatBrl(activePoint.act)}</strong>
              </span>
              <span className="text-[#52605A]">
                Variação:{' '}
                <strong
                  className={
                    activePoint.bgt - activePoint.act >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }
                >
                  {activePoint.bgt - activePoint.act > 0 ? '+' : ''}
                  {formatBrl(activePoint.bgt - activePoint.act)}
                </strong>
              </span>
              {hasFct102 && (
                <span className="text-[#52605A]">
                  FCST 10+2: <strong className="text-[#1E3A32]">{formatBrl(activePoint.fct102)}</strong>
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="text-[11px] text-[#68756E]">
            Passe o mouse sobre um mês para detalhar ou clique para filtrar a competência na página.
          </div>
        )}
      </div>

      {monthly.length === 0 ? (
        <div className="py-10 text-center text-xs text-[#68756E]">
          Sem lançamentos mensais para os filtros atuais.
        </div>
      ) : (
        <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-12 gap-1.5 items-end pt-2">
          {monthly.map((m) => {
            const bgtH = Math.abs(m.bgt) > 0 ? Math.max(4, Math.round((Math.abs(m.bgt) / maxMagnitude) * 108)) : 0;
            const actH = Math.abs(m.act) > 0 ? Math.max(4, Math.round((Math.abs(m.act) / maxMagnitude) * 108)) : 0;
            const isSelected = selectedList.includes(m.anomes);

            return (
              <button
                key={m.anomes}
                type="button"
                onMouseEnter={() => setHoveredMonth(m)}
                onMouseLeave={() => setHoveredMonth(null)}
                onClick={() =>
                  onSelectMonth(isSelected && selectedList.length === 1 ? 'ALL' : m.anomes)
                }
                className={`group flex flex-col items-center px-1 py-2 rounded-xl border transition-all cursor-pointer min-w-0 ${
                  isSelected
                    ? 'border-[#315F52] bg-[#EBF2EE] ring-1 ring-[#315F52]'
                    : 'border-transparent hover:border-[#D5DCD2] hover:bg-[#FAFBF9]'
                }`}
              >
                <div className="text-[10px] font-bold text-[#1E3A32] tabular-nums mb-1.5 truncate max-w-full">
                  {formatBrlCompact(m.act)}
                </div>

                <div className="w-full h-28 flex items-end justify-center px-0.5 border-b border-[#E6EBE4]">
                  <svg width="32" height="112" viewBox="0 0 32 112" aria-hidden="true">
                    <title>{`Budget: ${formatBrl(m.bgt)} | Realizado: ${formatBrl(m.act)}`}</title>
                    {bgtH > 0 && (
                      <rect
                        x="3"
                        y={112 - bgtH}
                        width="12"
                        height={bgtH}
                        rx="2"
                        fill="#B5C4B2"
                      />
                    )}
                    {actH > 0 && (
                      <rect
                        x="17"
                        y={112 - actH}
                        width="12"
                        height={actH}
                        rx="2"
                        fill={isSelected ? '#1E3A32' : '#315F52'}
                      />
                    )}
                  </svg>
                </div>

                <div className="mt-1.5 text-[11px] font-bold text-[#1E3A32] whitespace-nowrap">
                  {formatAnomesLabel(m.anomes)}
                </div>
                <div className="text-[10px] text-[#68756E] tabular-nums whitespace-nowrap">
                  BGT {formatBrlCompact(m.bgt).replace('R$ ', '')}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
};
