import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { LtvCacChannelBlock, LtvCacFpaBlock, LtvCacSubTab, LtvExecutiveDashboardData } from '../../types/ltv';
import { LtvSimpleChart } from './LtvSimpleChart';

interface LtvCacExplorerProps {
  dashboard: LtvExecutiveDashboardData;
  activeTab: LtvCacSubTab;
  onChangeTab: (tab: LtvCacSubTab) => void;
}

const CAC_TABS: Array<{ id: LtvCacSubTab; label: string }> = [
  { id: 'comissao', label: 'Comissão' },
  { id: 'midia', label: 'Mídia' },
  { id: 'advertising', label: 'Advertising / Marketing' },
  { id: 'field_marketing', label: 'Field Marketing' },
  { id: 'brand_building', label: 'Brand Building' },
];

type ChannelViewMode = 'unitario' | 'valor' | 'fisico';

const fmtMoney = (v: number) => {
  const abs = Math.abs(v).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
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

const fmtUnit = (v: number) => {
  const abs = Math.abs(v).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return v < 0 ? `-R$ ${abs}` : `R$ ${abs}`;
};

const fmtInt = (v: number) => Math.round(v).toLocaleString('pt-BR');

const fmtAxisMn = (val: number) => {
  const mn = val / 1e6;
  return `${mn < 0 ? '-' : ''}${Math.abs(mn).toFixed(1).replace('.', ',')}M`;
};

const ChannelBlockView: React.FC<{
  block: LtvCacChannelBlock;
  months: string[];
  monthLabels: Record<string, string>;
}> = ({ block, months, monthLabels }) => {
  const [viewMode, setViewMode] = useState<ChannelViewMode>('unitario');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    LOCAL: true,
    DIGITAL: true,
    REMOTOS: false,
  });

  const activeMonths = useMemo(
    () => months.filter((m) => (block.byMonthQtdTotal[m] || 0) > 0 || (block.byMonthValueTotal[m] || 0) !== 0),
    [months, block]
  );

  const toggle = (grupo: string) =>
    setExpanded((prev) => ({ ...prev, [grupo]: !prev[grupo] }));

  const formatCell = (val: number) => {
    if (viewMode === 'fisico') return val === 0 ? '—' : fmtInt(val);
    if (viewMode === 'valor') return val === 0 ? '—' : fmtMn(val);
    return val === 0 ? '—' : fmtUnit(val);
  };

  const chartData = activeMonths.map((m) => ({
    label: monthLabels[m] || m,
    value: block.byMonthValueTotal[m] || 0,
    secondaryValue: block.byMonthUnitTotal[m] || 0,
  }));

  return (
    <div className="space-y-5">
      {/* KPIs do bloco */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-[#D5DCD2] px-5 py-4">
          <div className="text-[13px] font-bold text-[#52605A]">{block.financialLabel}</div>
          <div className="mt-1 text-2xl font-extrabold text-[#1E3A32] tabular-nums">
            {fmtMn(block.totalValue)}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-[#D5DCD2] px-5 py-4">
          <div className="text-[13px] font-bold text-[#52605A]">Gross Adds Total</div>
          <div className="mt-1 text-2xl font-extrabold text-[#1E3A32] tabular-nums">
            {fmtInt(block.totalQtd)}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-[#D5DCD2] px-5 py-4">
          <div className="text-[13px] font-bold text-[#52605A]">Unitário Geral</div>
          <div className="mt-1 text-2xl font-extrabold text-[#1E3A32] tabular-nums">
            {fmtUnit(block.avgUnitTotal)}
          </div>
          <div className="mt-0.5 text-xs text-[#68756E]">Por Gross total</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#D5DCD2] px-5 py-4">
          <div className="text-[13px] font-bold text-[#52605A]">Unitário ex-M&amp;A</div>
          <div className="mt-1 text-2xl font-extrabold text-[#1E3A32] tabular-nums">
            {fmtUnit(block.avgUnitExMa)}
          </div>
          <div className="mt-0.5 text-xs text-[#68756E]">LOCAL + DIGITAL + REMOTOS</div>
        </div>
      </div>

      <LtvSimpleChart
        title={`${block.label} · Evolução Mensal`}
        subtitle={block.sourceNote}
        data={chartData}
        barColor="#315F52"
        secondaryColor="#B87A2B"
        barLabel="Total (R$)"
        secondaryLabel="R$/Gross"
        valueFormatter={fmtAxisMn}
        secondaryFormatter={fmtUnit}
        height={230}
      />

      {/* Tabela expansível */}
      <section className="bg-white rounded-2xl border border-[#D5DCD2] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-extrabold text-[#1E3A32]">
              Abertura por Canal · {block.label}
            </h3>
            <p className="text-[13px] text-[#52605A]">
              Clique no grupo (<code className="font-semibold">LOCAL</code>,{' '}
              <code className="font-semibold">DIGITAL</code>,{' '}
              <code className="font-semibold">REMOTOS</code>) para expandir os subcanais.
            </p>
          </div>

          <div className="inline-flex rounded-xl bg-[#F4F6F4] p-1 border border-[#D5DCD2] gap-1">
            {(
              [
                { id: 'unitario', label: 'Unitário (R$/Gross)' },
                { id: 'valor', label: 'Financeiro (R$)' },
                { id: 'fisico', label: 'Físico (Gross)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setViewMode(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-[13px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  viewMode === opt.id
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
                <th className="py-3 px-4 text-left sticky left-0 bg-[#274D42] min-w-[230px]">
                  Canal Agrupado / Novo
                </th>
                {activeMonths.map((m) => (
                  <th key={m} className="py-3 px-3 text-right whitespace-nowrap">
                    {monthLabels[m] || m}
                  </th>
                ))}
                <th className="py-3 px-4 text-right whitespace-nowrap bg-[#1E3A32]">
                  {viewMode === 'unitario' ? 'Média' : 'Total YTD'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EBE4]">
              {block.groups.map((g) => {
                const isOpen = Boolean(expanded[g.canalAgrupado]);
                const monthVals =
                  viewMode === 'fisico'
                    ? g.byMonthQtd
                    : viewMode === 'valor'
                      ? g.byMonthValue
                      : g.byMonthUnit;
                const totalVal =
                  viewMode === 'fisico' ? g.totalQtd : viewMode === 'valor' ? g.totalValue : g.avgUnit;

                return (
                  <React.Fragment key={g.canalAgrupado}>
                    <tr
                      onClick={() => toggle(g.canalAgrupado)}
                      className="bg-[#F6F9F7] hover:bg-[#ECF2EE] font-extrabold text-[#1E3A32] cursor-pointer"
                    >
                      <td className="py-2.5 px-4 sticky left-0 bg-[#F6F9F7] whitespace-nowrap">
                        <span className="inline-flex items-center gap-2">
                          {isOpen ? (
                            <ChevronDown className="w-4 h-4 text-[#315F52] shrink-0" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-[#315F52] shrink-0" />
                          )}
                          <span>{g.canalAgrupado}</span>
                        </span>
                      </td>
                      {activeMonths.map((m) => (
                        <td key={m} className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                          {formatCell(monthVals[m] || 0)}
                        </td>
                      ))}
                      <td className="py-2.5 px-4 text-right tabular-nums whitespace-nowrap bg-[#EAF1EC]">
                        {formatCell(totalVal)}
                      </td>
                    </tr>

                    {isOpen &&
                      g.children.map((c) => {
                        const cVals =
                          viewMode === 'fisico'
                            ? c.byMonthQtd
                            : viewMode === 'valor'
                              ? c.byMonthValue
                              : c.byMonthUnit;
                        const cTotal =
                          viewMode === 'fisico'
                            ? c.totalQtd
                            : viewMode === 'valor'
                              ? c.totalValue
                              : c.avgUnit;

                        return (
                          <tr key={`${g.canalAgrupado}-${c.canalNovo}`} className="hover:bg-[#FAFBF9] text-[#2F4039]">
                            <td className="py-2 px-4 pl-10 sticky left-0 bg-white whitespace-nowrap font-medium">
                              {c.canalNovo}
                            </td>
                            {activeMonths.map((m) => (
                              <td key={m} className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                                {formatCell(cVals[m] || 0)}
                              </td>
                            ))}
                            <td className="py-2 px-4 text-right tabular-nums whitespace-nowrap font-bold bg-[#F7FAF8]">
                              {formatCell(cTotal)}
                            </td>
                          </tr>
                        );
                      })}
                  </React.Fragment>
                );
              })}

              {/* Total ex-Inorgânico */}
              <tr className="bg-[#EEF4F0] font-extrabold text-[#1E3A32] border-t-2 border-[#BBD0C4]">
                <td className="py-2.5 px-4 sticky left-0 bg-[#EEF4F0] whitespace-nowrap">
                  Total ex - INORGÂNICO (M&amp;A)
                </td>
                {activeMonths.map((m) => {
                  const val =
                    viewMode === 'fisico'
                      ? block.byMonthQtdExMa[m] || 0
                      : viewMode === 'valor'
                        ? block.groups
                            .filter((g) => !g.isInorganic && !g.isOutros)
                            .reduce((s, g) => s + (g.byMonthValue[m] || 0), 0)
                        : block.byMonthUnitExMa[m] || 0;
                  return (
                    <td key={m} className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                      {formatCell(val)}
                    </td>
                  );
                })}
                <td className="py-2.5 px-4 text-right tabular-nums whitespace-nowrap bg-[#E3EDE7]">
                  {formatCell(
                    viewMode === 'fisico'
                      ? block.totalQtdExMa
                      : viewMode === 'valor'
                        ? block.groups
                            .filter((g) => !g.isInorganic && !g.isOutros)
                            .reduce((s, g) => s + g.totalValue, 0)
                        : block.avgUnitExMa
                  )}
                </td>
              </tr>

              {/* Total Geral */}
              <tr className="bg-[#274D42] text-white font-extrabold">
                <td className="py-3 px-4 sticky left-0 bg-[#274D42] whitespace-nowrap">
                  Total Geral
                </td>
                {activeMonths.map((m) => {
                  const val =
                    viewMode === 'fisico'
                      ? block.byMonthQtdTotal[m] || 0
                      : viewMode === 'valor'
                        ? block.byMonthValueTotal[m] || 0
                        : block.byMonthUnitTotal[m] || 0;
                  return (
                    <td key={m} className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                      {formatCell(val)}
                    </td>
                  );
                })}
                <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap bg-[#1E3A32]">
                  {formatCell(
                    viewMode === 'fisico'
                      ? block.totalQtd
                      : viewMode === 'valor'
                        ? block.totalValue
                        : block.avgUnitTotal
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

const FpaBlockView: React.FC<{
  block: LtvCacFpaBlock;
  months: string[];
  monthLabels: Record<string, string>;
  grossTotalByMonth: Record<string, number>;
  grossExMaByMonth: Record<string, number>;
}> = ({ block, months, monthLabels, grossTotalByMonth, grossExMaByMonth }) => {
  const activeMonths = months.filter(
    (m) => (grossTotalByMonth[m] || 0) > 0 || (block.byMonthValue[m] || 0) !== 0
  );

  const chartData = activeMonths
    .filter((m) => (grossTotalByMonth[m] || 0) > 0)
    .map((m) => ({
      label: monthLabels[m] || m,
      value: Math.abs(block.byMonthValue[m] || 0),
      secondaryValue: Math.abs(block.byMonthUnitTotal[m] || 0),
    }));

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-[#D5DCD2] px-5 py-4">
          <div className="text-[13px] font-bold text-[#52605A]">Despesa FP&amp;A (YTD)</div>
          <div className="mt-1 text-2xl font-extrabold text-[#1E3A32] tabular-nums">
            {fmtMn(block.totalValue)}
          </div>
          <div className="mt-0.5 text-xs text-[#68756E]">Sinal oficial ACTUAL 2026</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#D5DCD2] px-5 py-4">
          <div className="text-[13px] font-bold text-[#52605A]">Gross Adds (Meses fechados)</div>
          <div className="mt-1 text-2xl font-extrabold text-[#1E3A32] tabular-nums">
            {fmtInt(block.totalQtd)}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-[#D5DCD2] px-5 py-4">
          <div className="text-[13px] font-bold text-[#52605A]">Unitário ex-M&amp;A</div>
          <div className="mt-1 text-2xl font-extrabold text-[#1E3A32] tabular-nums">
            {fmtUnit(block.avgUnitExMa)}
          </div>
          <div className="mt-0.5 text-xs text-[#68756E]">LOCAL + DIGITAL + REMOTOS</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#D5DCD2] px-5 py-4">
          <div className="text-[13px] font-bold text-[#52605A]">Unitário Geral</div>
          <div className="mt-1 text-2xl font-extrabold text-[#1E3A32] tabular-nums">
            {fmtUnit(block.avgUnitTotal)}
          </div>
          <div className="mt-0.5 text-xs text-[#68756E]">Todos os canais</div>
        </div>
      </div>

      <LtvSimpleChart
        title={`${block.label} · Evolução Mensal`}
        subtitle={block.fpaRule}
        data={chartData}
        barColor="#315F52"
        secondaryColor="#B87A2B"
        barLabel="Despesa (magnitude R$)"
        secondaryLabel="R$/Gross"
        valueFormatter={fmtAxisMn}
        secondaryFormatter={fmtUnit}
        height={230}
      />

      {/* Resumo mensal executivo idêntico ao modelo Excel */}
      <section className="bg-white rounded-2xl border border-[#D5DCD2] p-5 sm:p-6 space-y-4">
        <div>
          <h3 className="text-base sm:text-lg font-extrabold text-[#1E3A32]">
            {block.label} · Resumo Mensal (Tempo Real BigQuery)
          </h3>
          <p className="text-[13px] text-[#52605A]">{block.sourceNote}</p>
        </div>

        <div className="overflow-x-auto border border-[#D5DCD2] rounded-xl">
          <table className="w-full border-collapse text-[13px] sm:text-sm">
            <thead>
              <tr className="bg-[#274D42] text-white text-[13px] font-bold">
                <th className="py-3 px-4 text-left sticky left-0 bg-[#274D42] min-w-[240px]">Linha</th>
                {activeMonths.map((m) => (
                  <th key={m} className="py-3 px-3 text-right whitespace-nowrap">
                    {monthLabels[m] || m}
                  </th>
                ))}
                <th className="py-3 px-4 text-right whitespace-nowrap bg-[#1E3A32]">YTD / Média</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EBE4]">
              <tr className="hover:bg-[#FAFBF9]">
                <td className="py-2.5 px-4 font-semibold text-[#1E3A32] sticky left-0 bg-white">
                  Gross Adds ex-M&amp;A
                </td>
                {activeMonths.map((m) => (
                  <td key={m} className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                    {grossExMaByMonth[m] ? fmtInt(grossExMaByMonth[m]) : '—'}
                  </td>
                ))}
                <td className="py-2.5 px-4 text-right tabular-nums font-bold bg-[#F7FAF8]">
                  {fmtInt(block.totalQtdExMa)}
                </td>
              </tr>

              <tr className="hover:bg-[#FAFBF9]">
                <td className="py-2.5 px-4 font-semibold text-[#1E3A32] sticky left-0 bg-white">
                  Gross Adds Total
                </td>
                {activeMonths.map((m) => (
                  <td key={m} className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                    {grossTotalByMonth[m] ? fmtInt(grossTotalByMonth[m]) : '—'}
                  </td>
                ))}
                <td className="py-2.5 px-4 text-right tabular-nums font-bold bg-[#F7FAF8]">
                  {fmtInt(block.totalQtd)}
                </td>
              </tr>

              <tr className="bg-[#F0F5F2] font-extrabold text-[#1E3A32]">
                <td className="py-2.5 px-4 sticky left-0 bg-[#F0F5F2]">
                  Despesa FP&amp;A (R$)
                </td>
                {activeMonths.map((m) => (
                  <td key={m} className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                    {block.byMonthValue[m] ? fmtMn(block.byMonthValue[m]) : '—'}
                  </td>
                ))}
                <td className="py-2.5 px-4 text-right tabular-nums whitespace-nowrap bg-[#E3EDE7]">
                  {fmtMn(block.totalValue)}
                </td>
              </tr>

              <tr className="hover:bg-[#FAFBF9]">
                <td className="py-2.5 px-4 font-bold text-[#315F52] sticky left-0 bg-white">
                  Unitário ex-M&amp;A (R$/Gross)
                </td>
                {activeMonths.map((m) => (
                  <td key={m} className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap font-semibold">
                    {grossExMaByMonth[m] > 0 ? fmtUnit(block.byMonthUnitExMa[m] || 0) : '—'}
                  </td>
                ))}
                <td className="py-2.5 px-4 text-right tabular-nums font-extrabold bg-[#F7FAF8]">
                  {fmtUnit(block.avgUnitExMa)}
                </td>
              </tr>

              <tr className="bg-[#274D42] text-white font-extrabold">
                <td className="py-3 px-4 sticky left-0 bg-[#274D42]">
                  Unitário Geral (R$/Gross)
                </td>
                {activeMonths.map((m) => (
                  <td key={m} className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                    {grossTotalByMonth[m] > 0 ? fmtUnit(block.byMonthUnitTotal[m] || 0) : '—'}
                  </td>
                ))}
                <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap bg-[#1E3A32]">
                  {fmtUnit(block.avgUnitTotal)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Quebra por CLASSIFICACAO_FPA */}
        {block.breakdown.length > 0 && (
          <div className="pt-2 space-y-2.5">
            <h4 className="text-sm font-extrabold text-[#1E3A32]">
              Composição por CLASSIFICACAO_FPA (YTD 2026)
            </h4>
            <div className="overflow-x-auto border border-[#E2E8E0] rounded-xl">
              <table className="w-full border-collapse text-[13px]">
                <thead>
                  <tr className="bg-[#F4F6F4] text-[#1E3A32] font-bold">
                    <th className="py-2.5 px-4 text-left">CLASSIFICACAO_FPA</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Total YTD (R$)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2EE]">
                  {block.breakdown.map((b) => (
                    <tr key={b.classificacaoFpa} className="hover:bg-[#FAFBF9]">
                      <td className="py-2 px-4 text-[#1E3A32] font-medium">{b.classificacaoFpa}</td>
                      <td className="py-2 px-4 text-right tabular-nums font-semibold text-[#1E3A32]">
                        {fmtMoney(b.totalValue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};

export const LtvCacExplorer: React.FC<LtvCacExplorerProps> = ({
  dashboard,
  activeTab,
  onChangeTab,
}) => {
  return (
    <div className="space-y-5">
      <div className="inline-flex flex-wrap rounded-xl bg-white p-1.5 border border-[#D5DCD2] gap-1">
        {CAC_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onChangeTab(t.id)}
            className={`px-4 py-2 rounded-lg text-[13px] font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === t.id
                ? 'bg-[#315F52] text-white'
                : 'text-[#52605A] hover:text-[#1E3A32]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'comissao' && (
        <ChannelBlockView
          block={dashboard.cac.comissao}
          months={dashboard.months}
          monthLabels={dashboard.monthLabels}
        />
      )}

      {activeTab === 'midia' && (
        <ChannelBlockView
          block={dashboard.cac.midia}
          months={dashboard.months}
          monthLabels={dashboard.monthLabels}
        />
      )}

      {activeTab === 'advertising' && (
        <FpaBlockView
          block={dashboard.cac.advertising}
          months={dashboard.months}
          monthLabels={dashboard.monthLabels}
          grossTotalByMonth={dashboard.cac.comissao.byMonthQtdTotal}
          grossExMaByMonth={dashboard.cac.comissao.byMonthQtdExMa}
        />
      )}

      {activeTab === 'field_marketing' && (
        <FpaBlockView
          block={dashboard.cac.field_marketing}
          months={dashboard.months}
          monthLabels={dashboard.monthLabels}
          grossTotalByMonth={dashboard.cac.comissao.byMonthQtdTotal}
          grossExMaByMonth={dashboard.cac.comissao.byMonthQtdExMa}
        />
      )}

      {activeTab === 'brand_building' && (
        <FpaBlockView
          block={dashboard.cac.brand_building}
          months={dashboard.months}
          monthLabels={dashboard.monthLabels}
          grossTotalByMonth={dashboard.cac.comissao.byMonthQtdTotal}
          grossExMaByMonth={dashboard.cac.comissao.byMonthQtdExMa}
        />
      )}
    </div>
  );
};
