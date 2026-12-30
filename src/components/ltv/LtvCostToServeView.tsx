import React, { useState } from 'react';
import type { LtvExecutiveDashboardData } from '../../types/ltv';
import { LtvSimpleChart } from './LtvSimpleChart';

interface LtvCostToServeViewProps {
  dashboard: LtvExecutiveDashboardData;
}

type CostViewMode = 'unit' | 'mn' | 'rs';

const fmtInt = (v: number) => Math.round(v).toLocaleString('pt-BR');

const fmtUnit = (v: number) => {
  const abs = Math.abs(v).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return v < 0 ? `-R$ ${abs}` : `R$ ${abs}`;
};

const fmtMn = (v: number) => {
  const mn = v / 1e6;
  const abs = Math.abs(mn).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return mn < 0 ? `-R$ ${abs}M` : `R$ ${abs}M`;
};

const fmtMoney = (v: number) => {
  const abs = Math.abs(v).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
  return v < 0 ? `-R$ ${abs}` : `R$ ${abs}`;
};

export const LtvCostToServeView: React.FC<LtvCostToServeViewProps> = ({ dashboard }) => {
  const [mode, setMode] = useState<CostViewMode>('unit');
  const cs = dashboard.custoServir;
  const visibleMonths = cs.activeMonths.length > 0 ? cs.activeMonths : cs.months;

  const formatCell = (valueRs: number, unitHc: number, isZeroEmpty = true) => {
    if (isZeroEmpty && valueRs === 0 && unitHc === 0) return '—';
    if (mode === 'unit') return fmtUnit(unitHc);
    if (mode === 'mn') return fmtMn(valueRs);
    return fmtMoney(valueRs);
  };

  const cosLines = cs.lines.filter((l) => l.includedInCos);
  const contentLine = cs.lines.find((l) => !l.includedInCos);

  const chartData = visibleMonths.map((m) => ({
    label: dashboard.monthLabels[m] || m,
    value: Math.abs(cs.cosByMonthUnitHc[m] || 0),
    secondaryValue: Math.abs((cs.cosByMonthValue[m] || 0) / 1e6),
  }));

  return (
    <div className="space-y-5">
      {/* 4 KPIs grandes */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-[#D5DCD2] px-6 py-5">
          <div className="text-[13px] font-bold text-[#52605A]">COS Total (YTD)</div>
          <div className="mt-1.5 text-2xl sm:text-[30px] font-extrabold text-[#1E3A32] tabular-nums">
            {fmtMn(cs.totalCosYtd)}
          </div>
          <div className="mt-1 text-[13px] text-[#68756E]">5 linhas operacionais (ACTUAL 2026)</div>
        </div>

        <div className="bg-white rounded-2xl border border-[#D5DCD2] px-6 py-5">
          <div className="text-[13px] font-bold text-[#52605A]">COS Unitário Médio</div>
          <div className="mt-1.5 text-2xl sm:text-[30px] font-extrabold text-[#1E3A32] tabular-nums">
            {fmtUnit(cs.avgCosUnitHc)}
          </div>
          <div className="mt-1 text-[13px] text-[#68756E]">R$/HC ao mês (base AOP)</div>
        </div>

        <div className="bg-white rounded-2xl border border-[#D5DCD2] px-6 py-5">
          <div className="text-[13px] font-bold text-[#52605A]">AOP Médio (HC)</div>
          <div className="mt-1.5 text-2xl sm:text-[30px] font-extrabold text-[#1E3A32] tabular-nums">
            {fmtInt(cs.avgAopHc)}
          </div>
          <div className="mt-1 text-[13px] text-[#68756E]">
            {visibleMonths.length} meses com físicos
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#D5DCD2] px-6 py-5">
          <div className="text-[13px] font-bold text-[#52605A]">Content Acquisition</div>
          <div className="mt-1.5 text-2xl sm:text-[30px] font-extrabold text-[#1E3A32] tabular-nums">
            {fmtMn(cs.contentAcqTotal)}
          </div>
          <div className="mt-1 text-[13px] text-[#68756E] tabular-nums">
            {fmtUnit(cs.contentAcqAvgUnitHc)} / HC mês
          </div>
        </div>
      </div>

      <LtvSimpleChart
        title="Custo de Servir · R$/HC Mensal"
        subtitle="Magnitude do custo mensal por assinante ativo (AOP HC) e total em R$ milhões"
        data={chartData}
        barColor="#315F52"
        secondaryColor="#B87A2B"
        barLabel="COS Unitário (R$/HC)"
        secondaryLabel="Total (R$ M)"
        valueFormatter={(v) => `R$ ${v.toFixed(2).replace('.', ',')}`}
        secondaryFormatter={(v) => `R$ ${v.toFixed(1).replace('.', ',')}M`}
        height={240}
      />

      {/* Matriz executiva fiel à aba modelo "Custo de servir" */}
      <section className="bg-white rounded-2xl border border-[#D5DCD2] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-extrabold text-[#1E3A32]">
              Financial Model Nio · Custo de Servir (Tempo Real BigQuery)
            </h3>
            <p className="text-[13px] text-[#52605A]">
              Cruzamento automático de <strong>VW_LTV_FPA_ACTUAL_2026</strong> com{' '}
              <strong>EXT_LTV_FISICOS</strong> (AOP HC). Despesas mantêm o sinal negativo oficial do FP&amp;A; Fee (multas) é crédito positivo.
            </p>
          </div>

          <div className="inline-flex rounded-xl bg-[#F4F6F4] p-1 border border-[#D5DCD2] gap-1">
            {(
              [
                { id: 'unit', label: 'R$ / HC' },
                { id: 'mn', label: 'R$ milhões' },
                { id: 'rs', label: 'R$ cheio' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMode(opt.id)}
                className={`px-3.5 py-1.5 rounded-lg text-[13px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  mode === opt.id
                    ? 'bg-[#315F52] text-white'
                    : 'text-[#52605A] hover:text-[#1E3A32]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto border border-[#D5DCD2] rounded-xl">
          <table className="w-full border-collapse text-[13px] sm:text-sm">
            <thead>
              <tr className="bg-[#274D42] text-white text-[13px] font-bold">
                <th className="py-3 px-4 text-left sticky left-0 bg-[#274D42] min-w-[240px]">
                  Linha · Financial Model Nio
                </th>
                <th className="py-3 px-3 text-center whitespace-nowrap">Unidade</th>
                {visibleMonths.map((m) => (
                  <th key={m} className="py-3 px-3 text-right whitespace-nowrap">
                    {dashboard.monthLabels[m] || m}
                  </th>
                ))}
                <th className="py-3 px-4 text-right whitespace-nowrap bg-[#1E3A32]">
                  {mode === 'unit' ? 'Média' : 'YTD'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EBE4]">
              {/* AOP HC */}
              <tr className="bg-[#F6F9F7] font-bold text-[#1E3A32]">
                <td className="py-2.5 px-4 sticky left-0 bg-[#F6F9F7] whitespace-nowrap">
                  AOP (HC)
                </td>
                <td className="py-2.5 px-3 text-center text-[#52605A] text-xs font-semibold">HC</td>
                {visibleMonths.map((m) => (
                  <td key={m} className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                    {cs.aopByMonth[m] ? fmtInt(cs.aopByMonth[m]) : '—'}
                  </td>
                ))}
                <td className="py-2.5 px-4 text-right tabular-nums whitespace-nowrap bg-[#EAF1EC]">
                  {fmtInt(cs.avgAopHc)}
                </td>
              </tr>

              {/* 5 linhas que compõem o COS */}
              {cosLines.map((line) => (
                <tr key={line.id} className="hover:bg-[#FAFBF9] text-[#1E3A32]">
                  <td className="py-2.5 px-4 sticky left-0 bg-white">
                    <div className="font-semibold">{line.label}</div>
                    <div className="text-xs text-[#68756E] max-w-[300px] truncate" title={line.fpaRule}>
                      {line.fpaRule}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-center text-xs font-semibold text-[#52605A] whitespace-nowrap">
                    {mode === 'unit' ? 'R$/HC' : mode === 'mn' ? 'R$ mn' : 'R$'}
                  </td>
                  {visibleMonths.map((m) => (
                    <td
                      key={m}
                      className={`py-2.5 px-3 text-right tabular-nums whitespace-nowrap ${
                        line.id === 'fee' && (line.byMonthValue[m] || 0) > 0
                          ? 'text-[#1E6B42] font-semibold'
                          : ''
                      }`}
                    >
                      {formatCell(line.byMonthValue[m] || 0, line.byMonthUnitHc[m] || 0)}
                    </td>
                  ))}
                  <td
                    className={`py-2.5 px-4 text-right tabular-nums whitespace-nowrap font-bold bg-[#F7FAF8] ${
                      line.id === 'fee' ? 'text-[#1E6B42]' : ''
                    }`}
                  >
                    {formatCell(line.totalValue, line.avgUnitHc, false)}
                  </td>
                </tr>
              ))}

              {/* Total COS */}
              <tr className="bg-[#274D42] text-white font-extrabold">
                <td className="py-3 px-4 sticky left-0 bg-[#274D42] whitespace-nowrap">
                  COS Total (Custo de Servir)
                </td>
                <td className="py-3 px-3 text-center text-xs font-semibold text-[#D5E6DF] whitespace-nowrap">
                  {mode === 'unit' ? 'R$/HC' : mode === 'mn' ? 'R$ mn' : 'R$'}
                </td>
                {visibleMonths.map((m) => (
                  <td key={m} className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                    {formatCell(cs.cosByMonthValue[m] || 0, cs.cosByMonthUnitHc[m] || 0)}
                  </td>
                ))}
                <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap bg-[#1E3A32]">
                  {formatCell(cs.totalCosYtd, cs.avgCosUnitHc, false)}
                </td>
              </tr>

              {/* Content Acquisition abaixo (separado do COS igual à aba modelo) */}
              {contentLine && (
                <tr className="bg-[#FAFBF9] hover:bg-[#F3F6F3] text-[#1E3A32] border-t-2 border-[#D5DCD2]">
                  <td className="py-3 px-4 sticky left-0 bg-[#FAFBF9]">
                    <div className="font-bold">{contentLine.label}</div>
                    <div className="text-xs text-[#68756E]">{contentLine.fpaRule}</div>
                  </td>
                  <td className="py-3 px-3 text-center text-xs font-semibold text-[#52605A] whitespace-nowrap">
                    {mode === 'unit' ? 'R$/HC' : mode === 'mn' ? 'R$ mn' : 'R$'}
                  </td>
                  {visibleMonths.map((m) => (
                    <td key={m} className="py-3 px-3 text-right tabular-nums whitespace-nowrap font-medium">
                      {formatCell(contentLine.byMonthValue[m] || 0, contentLine.byMonthUnitHc[m] || 0)}
                    </td>
                  ))}
                  <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap font-bold bg-[#EEF2EE]">
                    {formatCell(contentLine.totalValue, contentLine.avgUnitHc, false)}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
