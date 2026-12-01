import React from 'react';
import { CapexExecutiveData } from '../../types/capex';
import { formatBrlMm } from './capexFormatters';

interface CapexExecutiveSectionProps {
  data: CapexExecutiveData | null;
  isLoading: boolean;
  activeAreaFilter?: string;
  onSelectAreaForDownload: (area: string) => void;
}

export const CapexExecutiveSection: React.FC<CapexExecutiveSectionProps> = ({
  data,
  isLoading,
  activeAreaFilter,
  onSelectAreaForDownload,
}) => {
  if (isLoading && !data) {
    return (
      <div className="space-y-4">
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="bg-white rounded-2xl border border-[#D5DCD2] p-5 h-[120px] animate-pulse flex flex-col justify-between"
            >
              <div className="h-3 w-32 bg-[#E6EBE4] rounded" />
              <div className="h-7 w-44 bg-[#E6EBE4] rounded" />
              <div className="h-3 w-48 bg-[#F3F6F3] rounded" />
            </div>
          ))}
        </section>
        <div className="bg-white rounded-2xl border border-[#D5DCD2] h-[280px] animate-pulse" />
      </div>
    );
  }

  if (!data) return null;

  const { kpis, areaBreakdown } = data;

  const totalBudget = areaBreakdown.reduce((acc, r) => acc + r.budgetBrl, 0);
  const totalCji3 = areaBreakdown.reduce((acc, r) => acc + r.cji3TdrBrl, 0);
  const totalFbl3n = areaBreakdown.reduce((acc, r) => acc + r.fbl3nBrl, 0);
  const totalKob1 = areaBreakdown.reduce((acc, r) => acc + r.kob1Brl, 0);

  return (
    <div className="space-y-4">
      {/* 3 KPIs Executivos: Orçado (Budget), Realizado (SAP), Disponível */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-[#D5DCD2] p-5 flex flex-col justify-between">
          <div className="text-xs font-bold text-[#52605A]">
            CAPEX Orçado
          </div>
          <div className="mt-2 text-2xl font-black tracking-tight tabular-nums text-[#1E3A32]">
            {formatBrlMm(kpis.budgetFy)}
          </div>
          <div className="mt-3 pt-2.5 border-t border-[#E6EBE4] flex items-center justify-between text-[11px] text-[#52605A] tabular-nums">
            <span>Budget 2026</span>
            <span className="font-semibold text-[#1E3A32]">
              {kpis.forecastFy !== null
                ? `Forecast: ${formatBrlMm(kpis.forecastFy)}`
                : 'DRE Executiva'}
            </span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#D5DCD2] p-5 flex flex-col justify-between">
          <div className="text-xs font-bold text-[#52605A]">
            CAPEX Realizado
          </div>
          <div className="mt-2 text-2xl font-black tracking-tight tabular-nums text-[#315F52]">
            {formatBrlMm(kpis.sapCji3TdrTotal)}
          </div>
          <div className="mt-3 pt-2.5 border-t border-[#E6EBE4] flex items-center justify-between text-[11px] text-[#52605A] tabular-nums">
            <span>CJI3 · Projetos SAP</span>
            <span className="font-bold text-[#1E3A32]">
              {kpis.sapVsBudgetPct.toLocaleString('pt-BR', {
                minimumFractionDigits: 1,
                maximumFractionDigits: 1,
              })}
              % do Budget
            </span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#D5DCD2] p-5 flex flex-col justify-between">
          <div className="text-xs font-bold text-[#52605A]">
            CAPEX Disponível
          </div>
          <div
            className={`mt-2 text-2xl font-black tracking-tight tabular-nums ${
              kpis.disponivelBrl < 0 ? 'text-rose-700' : 'text-[#1E3A32]'
            }`}
          >
            {formatBrlMm(kpis.disponivelBrl)}
          </div>
          <div className="mt-3 pt-2.5 border-t border-[#E6EBE4] flex items-center justify-between text-[11px] text-[#52605A] tabular-nums">
            <span>Budget − Realizado</span>
            <span className="font-bold text-[#1E3A32]">
              {kpis.disponivelPct.toLocaleString('pt-BR', {
                minimumFractionDigits: 1,
                maximumFractionDigits: 1,
              })}
              % disponível
            </span>
          </div>
        </div>
      </section>

      {/* Visão Executiva por Área: Área | Budget | CJI3 | FBL3N | KOB1 */}
      <section className="bg-white rounded-2xl border border-[#D5DCD2] p-5">
        <div className="pb-3.5 border-b border-[#E6EBE4]">
          <h2 className="text-base font-extrabold text-[#1E3A32] tracking-tight">
            Visão Executiva por Área
          </h2>
        </div>

        <div className="mt-4 overflow-x-auto border border-[#D5DCD2] rounded-xl">
          <table className="w-full text-left text-xs min-w-[680px]">
            <thead className="bg-[#F3F6F3] text-[11px] font-bold text-[#52605A] border-b border-[#D5DCD2]">
              <tr>
                <th className="py-2.5 px-3.5">Área</th>
                <th className="py-2.5 px-3.5 text-right">Budget</th>
                <th className="py-2.5 px-3.5 text-right">CJI3</th>
                <th className="py-2.5 px-3.5 text-right">FBL3N</th>
                <th className="py-2.5 px-3.5 text-right">KOB1</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EBE4]">
              {areaBreakdown.map((row) => {
                const isSelected = activeAreaFilter === row.area;
                return (
                  <tr
                    key={row.area}
                    onClick={() => onSelectAreaForDownload(row.area)}
                    title="Clique para filtrar esta Área no download personalizado abaixo"
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-[#EBF2EE]' : 'hover:bg-[#FAFBF9]'
                    }`}
                  >
                    <td className="py-2.5 px-3.5 font-bold text-[#1E3A32]">
                      {row.area}
                      {isSelected && (
                        <span className="ml-2 text-[11px] font-semibold text-[#315F52]">
                          · Filtrado abaixo
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3.5 text-right tabular-nums font-semibold text-[#1E3A32]">
                      {formatBrlMm(row.budgetBrl)}
                    </td>
                    <td className="py-2.5 px-3.5 text-right tabular-nums font-semibold text-[#315F52]">
                      {formatBrlMm(row.cji3TdrBrl)}
                    </td>
                    <td className="py-2.5 px-3.5 text-right tabular-nums text-[#52605A]">
                      {formatBrlMm(row.fbl3nBrl)}
                    </td>
                    <td className="py-2.5 px-3.5 text-right tabular-nums text-[#52605A]">
                      {formatBrlMm(row.kob1Brl)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="bg-[#F3F6F3] border-t border-[#D5DCD2] font-extrabold text-[#1E3A32]">
              <tr>
                <td className="py-2.5 px-3.5">Total</td>
                <td className="py-2.5 px-3.5 text-right tabular-nums">
                  {formatBrlMm(totalBudget)}
                </td>
                <td className="py-2.5 px-3.5 text-right tabular-nums text-[#315F52]">
                  {formatBrlMm(totalCji3)}
                </td>
                <td className="py-2.5 px-3.5 text-right tabular-nums text-[#52605A]">
                  {formatBrlMm(totalFbl3n)}
                </td>
                <td className="py-2.5 px-3.5 text-right tabular-nums text-[#52605A]">
                  {formatBrlMm(totalKob1)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </div>
  );
};
