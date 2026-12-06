import React, { useState } from 'react';
import { Calendar } from 'lucide-react';
import { Ifrs16MonthlyPoint } from '../../types/ifrs16';
import { formatAnomesLabel, formatBrl, formatBrlCompact, formatInt } from '../b2b/b2bFormatters';
import { parseAnomesValues } from '../../utils/anomesRange';

interface Ifrs16MonthlyChartProps {
  monthly: Ifrs16MonthlyPoint[];
  selectedAnomes: string;
  onSelectMonth: (anomes: string) => void;
}

export const Ifrs16MonthlyChart: React.FC<Ifrs16MonthlyChartProps> = ({
  monthly,
  selectedAnomes,
  onSelectMonth,
}) => {
  const [hoveredMonth, setHoveredMonth] = useState<Ifrs16MonthlyPoint | null>(null);

  const maxMagnitude = Math.max(1, ...monthly.map((m) => Math.abs(m.total)));
  const selectedList = parseAnomesValues(selectedAnomes);
  const activePoint =
    hoveredMonth ||
    (selectedList.length === 1 ? monthly.find((m) => m.anomes === selectedList[0]) || null : null);

  return (
    <section className="bg-white rounded-2xl border border-[#D5DCD2] shadow-xs p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-[#E6EBE4]">
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-[#315F52]" />
          <h2 className="text-base font-extrabold text-[#1E3A32] tracking-tight">
            Evolução Mensal por Competência
          </h2>
        </div>

        <div className="text-[11px] font-medium text-[#52605A]">
          Clique em uma competência para filtrar a tabela abaixo
        </div>
      </div>

      <div className="mt-3 mb-3 min-h-[34px] flex items-center">
        {activePoint ? (
          <div className="w-full rounded-xl bg-[#FAFBF9] border border-[#E6EBE4] px-3.5 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="font-bold text-[#1E3A32]">
              {activePoint.anomes === '2026/S1' ? (
                <>
                  Jan–Jun/26 · 151 milhões
                  <span className="text-[#68756E] font-medium ml-2 tabular-nums">
                    · Consolidado travado em Locação Postes
                  </span>
                </>
              ) : (
                <>
                  {formatAnomesLabel(activePoint.anomes)} ({activePoint.anomes})
                  <span className="text-[#68756E] font-medium ml-2 tabular-nums">
                    · {formatInt(activePoint.rowCount)} registros
                  </span>
                </>
              )}
            </div>
            <div className="tabular-nums text-[#52605A]">
              Soma de Valor:{' '}
              <strong className="text-[#1E3A32]">{formatBrl(activePoint.total)}</strong>
            </div>
          </div>
        ) : (
          <div className="text-[11px] text-[#68756E]">
            Passe o mouse sobre uma competência para ver o valor exato em R$.
          </div>
        )}
      </div>

      {monthly.length === 0 ? (
        <div className="py-8 text-center text-xs text-[#68756E]">
          Sem dados mensais para os filtros selecionados.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 items-end pt-1">
          {monthly.map((m) => {
            const barH =
              Math.abs(m.total) > 0
                ? Math.max(8, Math.round((Math.abs(m.total) / maxMagnitude) * 96))
                : 0;
            const isSelected = selectedList.includes(m.anomes);
            const isH1 = m.anomes === '2026/S1';

            return (
              <button
                key={m.anomes}
                type="button"
                onMouseEnter={() => setHoveredMonth(m)}
                onMouseLeave={() => setHoveredMonth(null)}
                onClick={() =>
                  onSelectMonth(isSelected && selectedList.length === 1 ? 'ALL' : m.anomes)
                }
                className={`group flex flex-col items-center px-1.5 py-2 rounded-xl border transition-all cursor-pointer min-w-0 ${
                  isSelected
                    ? 'border-[#315F52] bg-[#EBF2EE] ring-1 ring-[#315F52]'
                    : 'border-transparent hover:border-[#D5DCD2] hover:bg-[#FAFBF9]'
                }`}
              >
                <div className="text-[10px] font-bold text-[#1E3A32] tabular-nums mb-1.5 truncate max-w-full">
                  {formatBrlCompact(m.total)}
                </div>

                <div className="w-full h-24 flex items-end justify-center border-b border-[#E6EBE4]">
                  <svg width="26" height="96" viewBox="0 0 26 96" aria-hidden="true">
                    <title>
                      {`${isH1 ? 'Jan–Jun/26 (151 milhões)' : m.anomes}: ${formatBrl(m.total)}`}
                    </title>
                    {barH > 0 && (
                      <rect
                        x="4"
                        y={96 - barH}
                        width="18"
                        height={barH}
                        rx="3"
                        fill={isSelected ? '#1E3A32' : '#315F52'}
                      />
                    )}
                  </svg>
                </div>

                <div className="mt-1.5 text-[11px] font-bold text-[#1E3A32] whitespace-nowrap">
                  {formatAnomesLabel(m.anomes)}
                </div>
                <div className="text-[10px] text-[#68756E] tabular-nums whitespace-nowrap">
                  {isH1 ? '151 milhões' : m.anomes}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
};
