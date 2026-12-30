import React from 'react';
import { ArrowRight, Database } from 'lucide-react';
import type { LtvCacSubTab, LtvExecutiveDashboardData } from '../../types/ltv';
import { LtvSimpleChart } from './LtvSimpleChart';

interface LtvExecutiveSummaryProps {
  dashboard: LtvExecutiveDashboardData;
  onOpenCac: (tab: LtvCacSubTab) => void;
  onOpenCostToServe: () => void;
  onOpenBases: () => void;
}

const fmtMn = (val: number) => {
  const mn = val / 1e6;
  const abs = Math.abs(mn).toLocaleString('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return mn < 0 ? `-R$ ${abs}M` : `R$ ${abs}M`;
};

const fmtUnit = (val: number) => {
  const abs = Math.abs(val).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return val < 0 ? `-R$ ${abs}` : `R$ ${abs}`;
};

const fmtInt = (val: number) => Math.round(val).toLocaleString('pt-BR');

const fmtAxisMn = (val: number) => {
  const mn = val / 1e6;
  return `${mn < 0 ? '-' : ''}${Math.abs(mn).toFixed(1).replace('.', ',')}M`;
};

export const LtvExecutiveSummary: React.FC<LtvExecutiveSummaryProps> = ({
  dashboard,
  onOpenCac,
  onOpenCostToServe,
  onOpenBases,
}) => {
  const closedRows = dashboard.summaryByMonth.filter((m) => m.grossTotal > 0);
  const totalGross = closedRows.reduce((s, r) => s + r.grossTotal, 0);
  const totalGrossExMa = closedRows.reduce((s, r) => s + r.grossExMa, 0);

  const cacChartData = closedRows.map((r) => ({
    label: r.label,
    value: r.cacTotal,
    secondaryValue: r.cacUnitGross,
  }));

  const cosChartData = dashboard.custoServir.activeMonths.map((m) => ({
    label: dashboard.monthLabels[m] || m,
    value: Math.abs(dashboard.custoServir.cosByMonthValue[m] || 0),
    secondaryValue: Math.abs(dashboard.custoServir.cosByMonthUnitHc[m] || 0),
  }));

  const summaryItems: Array<{
    label: string;
    detail: string;
    total: number;
    avgUnit: number;
    unitSuffix: string;
    onClick: () => void;
    highlight?: boolean;
  }> = [
    {
      label: 'Comissão',
      detail: 'TB_COMISSAO_PAINEL (TOTAL_COMISSAO)',
      total: dashboard.cac.comissao.totalValue,
      avgUnit: dashboard.cac.comissao.avgUnitTotal,
      unitSuffix: '/Gross',
      onClick: () => onOpenCac('comissao'),
    },
    {
      label: 'Mídia',
      detail: 'TB_COMISSAO_PAINEL (INVESTIMENTO_MIDIA)',
      total: dashboard.cac.midia.totalValue,
      avgUnit: dashboard.cac.midia.avgUnitTotal,
      unitSuffix: '/Gross',
      onClick: () => onOpenCac('midia'),
    },
    {
      label: 'Advertising / Marketing',
      detail: 'FP&A tempo real (ACTUAL 2026)',
      total: closedRows.reduce((s, r) => s + r.advertising, 0),
      avgUnit: totalGross > 0 ? closedRows.reduce((s, r) => s + r.advertising, 0) / totalGross : 0,
      unitSuffix: '/Gross',
      onClick: () => onOpenCac('advertising'),
    },
    {
      label: 'Field Marketing',
      detail: 'FP&A tempo real (ACTUAL 2026)',
      total: closedRows.reduce((s, r) => s + r.fieldMarketing, 0),
      avgUnit: totalGross > 0 ? closedRows.reduce((s, r) => s + r.fieldMarketing, 0) / totalGross : 0,
      unitSuffix: '/Gross',
      onClick: () => onOpenCac('field_marketing'),
    },
    {
      label: 'Brand Building',
      detail: 'FP&A tempo real (ACTUAL 2026)',
      total: closedRows.reduce((s, r) => s + r.brandBuilding, 0),
      avgUnit: totalGross > 0 ? closedRows.reduce((s, r) => s + r.brandBuilding, 0) / totalGross : 0,
      unitSuffix: '/Gross',
      onClick: () => onOpenCac('brand_building'),
    },
    {
      label: 'CAC Total (5 blocos)',
      detail: `Base fechada: ${fmtInt(totalGross)} Gross (${fmtInt(totalGrossExMa)} ex-M&A)`,
      total: dashboard.cac.totalCacYtd,
      avgUnit: dashboard.cac.avgCacUnitGross,
      unitSuffix: '/Gross',
      onClick: () => onOpenCac('comissao'),
      highlight: true,
    },
    {
      label: 'Custo de Servir (COS)',
      detail: 'Customer Service + Collections + Billing + Messaging + Fee',
      total: dashboard.custoServir.totalCosYtd,
      avgUnit: dashboard.custoServir.avgCosUnitHc,
      unitSuffix: '/HC mês',
      onClick: onOpenCostToServe,
      highlight: true,
    },
  ];

  return (
    <div className="space-y-6">
      {/* 4 KPI Cards Grandes e Executivos */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-[#D5DCD2] px-6 py-5">
          <div className="text-[13px] font-bold text-[#52605A]">CAC Total (YTD fechado)</div>
          <div className="mt-1.5 text-2xl sm:text-[30px] font-extrabold text-[#1E3A32] tabular-nums leading-tight">
            {fmtMn(dashboard.cac.totalCacYtd)}
          </div>
          <div className="mt-1.5 text-[13px] font-medium text-[#68756E] tabular-nums">
            {closedRows.length} meses com Gross fechado
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#D5DCD2] px-6 py-5">
          <div className="text-[13px] font-bold text-[#52605A]">CAC Unitário Médio</div>
          <div className="mt-1.5 text-2xl sm:text-[30px] font-extrabold text-[#1E3A32] tabular-nums leading-tight">
            {fmtUnit(dashboard.cac.avgCacUnitGross)}
          </div>
          <div className="mt-1.5 text-[13px] font-medium text-[#68756E] tabular-nums">
            Ex-M&amp;A: {fmtUnit(dashboard.cac.avgCacUnitExMa)} / Gross
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#D5DCD2] px-6 py-5">
          <div className="text-[13px] font-bold text-[#52605A]">Custo de Servir (COS)</div>
          <div className="mt-1.5 text-2xl sm:text-[30px] font-extrabold text-[#1E3A32] tabular-nums leading-tight">
            {fmtMn(dashboard.custoServir.totalCosYtd)}
          </div>
          <div className="mt-1.5 text-[13px] font-medium text-[#68756E] tabular-nums">
            Média mensal: {fmtUnit(dashboard.custoServir.avgCosUnitHc)} / HC
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#D5DCD2] px-6 py-5">
          <div className="text-[13px] font-bold text-[#52605A]">Gross Adds (Total)</div>
          <div className="mt-1.5 text-2xl sm:text-[30px] font-extrabold text-[#1E3A32] tabular-nums leading-tight">
            {fmtInt(totalGross)}
          </div>
          <div className="mt-1.5 text-[13px] font-medium text-[#68756E] tabular-nums">
            AOP médio: {fmtInt(dashboard.custoServir.avgAopHc)} HC
          </div>
        </div>
      </div>

      {/* Gráficos Executivos Lado a Lado */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <LtvSimpleChart
          title="Evolução Mensal do CAC"
          subtitle="Despesa total dos 5 blocos (R$ milhões) e unitário médio por Gross"
          data={cacChartData}
          barColor="#315F52"
          secondaryColor="#B87A2B"
          barLabel="CAC Total (R$)"
          secondaryLabel="R$/Gross"
          valueFormatter={fmtAxisMn}
          secondaryFormatter={fmtUnit}
        />

        <LtvSimpleChart
          title="Evolução Mensal do Custo de Servir"
          subtitle="COS em magnitude (R$ milhões) e custo mensal por HC (AOP)"
          data={cosChartData}
          barColor="#4A7C6D"
          secondaryColor="#1E3A32"
          barLabel="COS (R$)"
          secondaryLabel="R$/HC"
          valueFormatter={fmtAxisMn}
          secondaryFormatter={(v) => fmtUnit(v)}
        />
      </div>

      {/* Quadro Consolidado Executivo */}
      <section className="bg-white rounded-2xl border border-[#D5DCD2] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-[#1E3A32]">
              Visão Consolidada · CAC &amp; Custo de Servir 2026
            </h2>
            <p className="text-[13px] text-[#52605A]">
              Clique em qualquer linha para abrir o detalhamento mensal completo. No bloco CAC os valores estão apresentados como despesa acumulada; no COS mantemos o sinal oficial do FP&amp;A.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto border border-[#D5DCD2] rounded-xl">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-[#274D42] text-white text-[13px] font-bold">
                <th className="py-3 px-4 text-left">Componente</th>
                <th className="py-3 px-4 text-left hidden md:table-cell">Fonte</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Total YTD (R$)</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Unitário Médio</th>
                <th className="py-3 px-4 text-right w-28">Abrir</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EBE4]">
              {summaryItems.map((item) => (
                <tr
                  key={item.label}
                  onClick={item.onClick}
                  className={`cursor-pointer transition-colors ${
                    item.highlight
                      ? 'bg-[#F0F5F2] hover:bg-[#E5EFEA] font-extrabold text-[#1E3A32]'
                      : 'hover:bg-[#FAFBF9] text-[#1E3A32]'
                  }`}
                >
                  <td className="py-3 px-4 font-bold">{item.label}</td>
                  <td className="py-3 px-4 text-[13px] text-[#52605A] font-normal hidden md:table-cell">
                    {item.detail}
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                    {fmtMn(item.total)}
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                    {fmtUnit(item.avgUnit)} <span className="text-xs font-medium text-[#52605A]">{item.unitSuffix}</span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <span className="inline-flex items-center gap-1 text-[13px] font-bold text-[#315F52]">
                      <span>Detalhar</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Rodapé limpo de origem em tempo real */}
        <div className="pt-2 flex flex-wrap items-center justify-between gap-3 text-[13px] text-[#52605A]">
          <div className="inline-flex items-center gap-2">
            <Database className="w-4 h-4 text-[#315F52] shrink-0" />
            <span>
              Conectado ao BigQuery (<strong>ACTUAL 2026</strong> em tempo real) e bucket{' '}
              <strong>{dashboard.gcp.bucketFolder}</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenBases}
            className="font-bold text-[#315F52] hover:text-[#1E3A32] hover:underline cursor-pointer"
          >
            Ver bases e views GCP
          </button>
        </div>
      </section>
    </div>
  );
};
