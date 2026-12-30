import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type {
  LtvCacChannelBlock,
  LtvCacFpaBlock,
  LtvCacSubTab,
  LtvExecutiveDashboardData,
} from '../../types/ltv';
import {
  InfoPremiseButton,
  LtvPremisesModal,
  type LtvPremiseTopic,
} from './LtvPremisesModal';

interface LtvCacTableProps {
  dashboard: LtvExecutiveDashboardData;
}

const CAC_GROUPS: Array<{ id: LtvCacSubTab; label: string }> = [
  { id: 'comissao', label: 'Comissão' },
  { id: 'midia', label: 'Mídia digital' },
  { id: 'advertising', label: 'Advertising / Marketing' },
  { id: 'field_marketing', label: 'Field Marketing' },
  { id: 'brand_building', label: 'Brand Building' },
];

const YEAR_2026_MONTHS = [
  '202601',
  '202602',
  '202603',
  '202604',
  '202605',
  '202606',
  '202607',
  '202608',
  '202609',
  '202610',
  '202611',
  '202612',
];

const FALLBACK_MONTH_LABELS: Record<string, string> = {
  '202601': 'Jan/26',
  '202602': 'Fev/26',
  '202603': 'Mar/26',
  '202604': 'Abr/26',
  '202605': 'Mai/26',
  '202606': 'Jun/26',
  '202607': 'Jul/26',
  '202608': 'Ago/26',
  '202609': 'Set/26',
  '202610': 'Out/26',
  '202611': 'Nov/26',
  '202612': 'Dez/26',
};

const fmtInt = (v: number) => (v === 0 ? '—' : Math.round(v).toLocaleString('pt-BR'));

const fmtRs = (v: number) => {
  if (v === 0) return '—';
  const abs = Math.abs(v).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
  return v < 0 ? `(${abs})` : abs;
};

const fmtUnit = (v: number) => {
  if (v === 0) return '—';
  const abs = Math.abs(v).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return v < 0 ? `(${abs})` : abs;
};

const toPositiveCost = (v: number) => (v === 0 ? 0 : -v);

const ChannelSectionTable: React.FC<{
  block: LtvCacChannelBlock;
  activeMonths: string[];
  monthLabels: Record<string, string>;
  sectionKey: 'qtd' | 'valor' | 'unit';
  sectionTitle: string;
  fmt: (v: number) => string;
  showExMaRow: boolean;
  expanded: Record<string, boolean>;
  onToggle: (grupo: string) => void;
}> = ({
  block,
  activeMonths,
  monthLabels,
  sectionKey,
  sectionTitle,
  fmt,
  showExMaRow,
  expanded,
  onToggle,
}) => {
  const getGroupMonth = (g: LtvCacChannelBlock['groups'][number], m: string) =>
    sectionKey === 'qtd'
      ? g.byMonthQtd[m] || 0
      : sectionKey === 'valor'
        ? g.byMonthValue[m] || 0
        : g.byMonthUnit[m] || 0;

  const getChildMonth = (
    c: LtvCacChannelBlock['groups'][number]['children'][number],
    m: string
  ) =>
    sectionKey === 'qtd'
      ? c.byMonthQtd[m] || 0
      : sectionKey === 'valor'
        ? c.byMonthValue[m] || 0
        : c.byMonthUnit[m] || 0;

  const getExMaMonth = (m: string) =>
    sectionKey === 'qtd'
      ? block.byMonthQtdExMa[m] || 0
      : sectionKey === 'valor'
        ? block.groups
            .filter((g) => !g.isInorganic)
            .reduce((s, g) => s + (g.byMonthValue[m] || 0), 0)
        : block.byMonthUnitExMa[m] || 0;

  const getTotMonth = (m: string) =>
    sectionKey === 'qtd'
      ? block.byMonthQtdTotal[m] || 0
      : sectionKey === 'valor'
        ? block.byMonthValueTotal[m] || 0
        : block.byMonthUnitTotal[m] || 0;

  return (
    <table className="w-full border-collapse text-[14.5px] border border-[#BFD3C8]">
      <thead>
        <tr className="bg-[#15362C] text-white font-bold">
          <th className="py-2.5 px-4 text-left sticky left-0 z-10 bg-[#15362C] min-w-[280px] w-[280px] border-r border-[#295749]">
            {sectionTitle}
          </th>
          {activeMonths.map((m) => (
            <th key={m} className="py-2.5 px-3 text-right whitespace-nowrap min-w-[96px]">
              {monthLabels[m] || m}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-[#E4ECE7]">
        {block.groups.map((g) => {
          const isOpen = Boolean(expanded[g.canalAgrupado]);
          const hasMultipleChildren =
            g.children.length > 1 ||
            (g.children.length === 1 && g.children[0].canalNovo !== g.canalAgrupado);

          return (
            <React.Fragment key={`${sectionKey}-${g.canalAgrupado}`}>
              <tr
                onClick={hasMultipleChildren ? () => onToggle(g.canalAgrupado) : undefined}
                className={`bg-[#F2F7F4] font-bold text-[#17392E] ${
                  hasMultipleChildren ? 'cursor-pointer hover:bg-[#E4EFE9]' : ''
                }`}
              >
                <td className="py-2 px-4 sticky left-0 z-10 bg-[#F2F7F4] min-w-[280px] w-[280px] border-r border-[#D5E2DB] whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5">
                    {hasMultipleChildren ? (
                      isOpen ? (
                        <ChevronDown className="w-4 h-4 text-[#1E6B4B] shrink-0" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-[#1E6B4B] shrink-0" />
                      )
                    ) : (
                      <span className="w-4 inline-block shrink-0" />
                    )}
                    <span>{g.canalAgrupado}</span>
                  </span>
                </td>
                {activeMonths.map((m) => (
                  <td key={m} className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                    {fmt(getGroupMonth(g, m))}
                  </td>
                ))}
              </tr>

              {hasMultipleChildren &&
                isOpen &&
                g.children.map((c) => (
                  <tr
                    key={`${sectionKey}-${g.canalAgrupado}-${c.canalNovo}`}
                    className="hover:bg-[#F8FBF9] text-[#2F4039]"
                  >
                    <td className="py-1.5 px-4 pl-10 sticky left-0 z-10 bg-white border-r border-[#E2EAE5] whitespace-nowrap">
                      {c.canalNovo}
                    </td>
                    {activeMonths.map((m) => (
                      <td key={m} className="py-1.5 px-3 text-right tabular-nums whitespace-nowrap">
                        {fmt(getChildMonth(c, m))}
                      </td>
                    ))}
                  </tr>
                ))}
            </React.Fragment>
          );
        })}

        {showExMaRow && (
          <tr className="bg-[#CBE3D6] font-extrabold text-[#123026] border-t-2 border-[#76A88F]">
            <td className="py-2 px-4 sticky left-0 z-10 bg-[#CBE3D6] border-r border-[#9FC3AF] whitespace-nowrap">
              Total Geral ex - INORGÂNICO (M&amp;A)
            </td>
            {activeMonths.map((m) => (
              <td key={m} className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                {fmt(getExMaMonth(m))}
              </td>
            ))}
          </tr>
        )}

        <tr className="bg-[#1E6B4B] font-extrabold text-white border-t border-[#145037]">
          <td className="py-2.5 px-4 sticky left-0 z-10 bg-[#1E6B4B] border-r border-[#2E7D5C] whitespace-nowrap">
            Total Geral
          </td>
          {activeMonths.map((m) => (
            <td key={m} className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
              {fmt(getTotMonth(m))}
            </td>
          ))}
        </tr>
      </tbody>
    </table>
  );
};

const SharedGrossAddsTable: React.FC<{
  block: LtvCacChannelBlock;
  activeMonths: string[];
  monthLabels: Record<string, string>;
}> = ({ block, activeMonths, monthLabels }) => {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const toggle = (grupo: string) =>
    setExpanded((prev) => ({ ...prev, [grupo]: !prev[grupo] }));

  return (
    <div className="p-4 bg-white border-b border-[#D5DCD2]">
      <div className="overflow-x-auto">
        <ChannelSectionTable
          block={block}
          activeMonths={activeMonths}
          monthLabels={monthLabels}
          sectionKey="qtd"
          sectionTitle="GROSS ADDS (Base única CAC)"
          fmt={fmtInt}
          showExMaRow={true}
          expanded={expanded}
          onToggle={toggle}
        />
      </div>
    </div>
  );
};

const ChannelExcelTable: React.FC<{
  block: LtvCacChannelBlock;
  activeMonths: string[];
  monthLabels: Record<string, string>;
}> = ({ block, activeMonths, monthLabels }) => {
  // Canais começam fechados para leitura limpa
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const toggle = (grupo: string) =>
    setExpanded((prev) => ({ ...prev, [grupo]: !prev[grupo] }));

  return (
    <div className="bg-white p-4 space-y-6">
      <div className="overflow-x-auto">
        <ChannelSectionTable
          block={block}
          activeMonths={activeMonths}
          monthLabels={monthLabels}
          sectionKey="valor"
          sectionTitle={
            block.id === 'comissao'
              ? 'DESPESA COMISSÃO (R$)'
              : 'INVESTIMENTO MÍDIA DIGITAL (R$)'
          }
          fmt={fmtRs}
          showExMaRow={true}
          expanded={expanded}
          onToggle={toggle}
        />
      </div>

      <div className="overflow-x-auto">
        <ChannelSectionTable
          block={block}
          activeMonths={activeMonths}
          monthLabels={monthLabels}
          sectionKey="unit"
          sectionTitle={
            block.id === 'comissao'
              ? 'UNITÁRIO COMISSÃO (R$/Gross)'
              : 'UNITÁRIO MÍDIA DIGITAL (R$/Gross)'
          }
          fmt={fmtUnit}
          showExMaRow={true}
          expanded={expanded}
          onToggle={toggle}
        />
      </div>
    </div>
  );
};

const FpaExcelTable: React.FC<{
  block: LtvCacFpaBlock;
  months: string[];
  monthLabels: Record<string, string>;
  grossTotalByMonth: Record<string, number>;
  grossExMaByMonth: Record<string, number>;
}> = ({ block, months, monthLabels, grossTotalByMonth, grossExMaByMonth }) => {
  const [showBreakdown, setShowBreakdown] = useState(false);

  const activeMonths = YEAR_2026_MONTHS;

  return (
    <div className="bg-white p-4 space-y-6">
      {/* Bloco 1: Despesa FP&A */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[14.5px] border border-[#BFD3C8]">
          <thead>
            <tr className="bg-[#15362C] text-white font-bold">
              <th className="py-2.5 px-4 text-left sticky left-0 z-10 bg-[#15362C] min-w-[280px] w-[280px] border-r border-[#295749]">
                DESPESA {block.label.toUpperCase()} (R$)
              </th>
              {activeMonths.map((m) => (
                <th key={m} className="py-2.5 px-3 text-right whitespace-nowrap min-w-[96px]">
                  {monthLabels[m] || m}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4ECE7]">
            <tr
              onClick={() => setShowBreakdown((v) => !v)}
              className="bg-[#1E6B4B] font-extrabold text-white cursor-pointer hover:bg-[#195B40]"
            >
              <td className="py-2.5 px-4 sticky left-0 z-10 bg-[#1E6B4B] min-w-[280px] w-[280px] border-r border-[#2E7D5C] whitespace-nowrap">
                <span className="inline-flex items-center gap-1.5">
                  {block.breakdown.length > 0 &&
                    (showBreakdown ? (
                      <ChevronDown className="w-4 h-4 text-[#D3EFE2]" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-[#D3EFE2]" />
                    ))}
                  <span>Total {block.label} (R$)</span>
                </span>
              </td>
              {activeMonths.map((m) => (
                <td key={m} className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                  {fmtRs(toPositiveCost(block.byMonthValue[m] || 0))}
                </td>
              ))}
            </tr>

            {showBreakdown &&
              block.breakdown.map((b) => (
                <tr key={b.classificacaoFpa} className="hover:bg-[#F8FBF9] text-[#2F4039]">
                  <td
                    className="py-1.5 px-4 pl-9 sticky left-0 z-10 bg-white min-w-[280px] max-w-[320px] border-r border-[#E2EAE5] truncate"
                    title={b.classificacaoFpa}
                  >
                    {b.classificacaoFpa}
                  </td>
                  {activeMonths.map((m) => (
                    <td key={m} className="py-1.5 px-3 text-right tabular-nums whitespace-nowrap">
                      {fmtRs(toPositiveCost(b.byMonth[m] || 0))}
                    </td>
                  ))}
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      {/* Bloco 2: Unitário (R$/Gross) */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[14.5px] border border-[#BFD3C8]">
          <thead>
            <tr className="bg-[#15362C] text-white font-bold">
              <th className="py-2.5 px-4 text-left sticky left-0 z-10 bg-[#15362C] min-w-[280px] w-[280px] border-r border-[#295749]">
                UNITÁRIO {block.label.toUpperCase()} (R$/Gross)
              </th>
              {activeMonths.map((m) => (
                <th key={m} className="py-2.5 px-3 text-right whitespace-nowrap min-w-[96px]">
                  {monthLabels[m] || m}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4ECE7]">
            <tr className="bg-[#CBE3D6] font-extrabold text-[#123026]">
              <td className="py-2 px-4 sticky left-0 z-10 bg-[#CBE3D6] min-w-[280px] w-[280px] border-r border-[#9FC3AF] whitespace-nowrap">
                Unitário ex - INORGÂNICO (R$/Gross)
              </td>
              {activeMonths.map((m) => (
                <td key={m} className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                  {grossExMaByMonth[m] > 0
                    ? fmtUnit(toPositiveCost(block.byMonthUnitExMa[m] || 0))
                    : '—'}
                </td>
              ))}
            </tr>

            <tr className="bg-[#1E6B4B] text-white font-extrabold border-t border-[#145037]">
              <td className="py-2.5 px-4 sticky left-0 z-10 bg-[#1E6B4B] min-w-[280px] w-[280px] border-r border-[#2E7D5C] whitespace-nowrap">
                Unitário Total Geral (R$/Gross)
              </td>
              {activeMonths.map((m) => (
                <td key={m} className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                  {grossTotalByMonth[m] > 0
                    ? fmtUnit(toPositiveCost(block.byMonthUnitTotal[m] || 0))
                    : '—'}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const LtvCacTable: React.FC<LtvCacTableProps> = ({ dashboard }) => {
  // Sempre inicia fechado ao carregar ou atualizar a página
  const [openGroups, setOpenGroups] = useState<Record<LtvCacSubTab, boolean>>({
    comissao: false,
    midia: false,
    advertising: false,
    field_marketing: false,
    brand_building: false,
  });
  const [premiseTopic, setPremiseTopic] = useState<LtvPremiseTopic | null>(null);

  const toggleGroup = (id: LtvCacSubTab) =>
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));

  const activeMonths = useMemo(() => YEAR_2026_MONTHS, []);
  const monthLabels = useMemo(
    () => ({ ...FALLBACK_MONTH_LABELS, ...dashboard.monthLabels }),
    [dashboard.monthLabels]
  );

  return (
    <section className="bg-white rounded-xl border border-[#BFD3C8] overflow-hidden">
      <div className="px-5 py-3.5 border-b border-[#BFD3C8] bg-[#EAF3EE] flex items-center gap-2.5">
        <h2 className="text-lg sm:text-xl font-extrabold text-[#15362C]">
          2. CAC — Custo de Aquisição do Cliente
        </h2>
        <InfoPremiseButton
          label="CAC e Gross Adds"
          onClick={() => setPremiseTopic('cac_overview')}
        />
      </div>

      {/* Quadro único de Gross Adds (base compartilhada por todos os blocos de CAC) */}
      <SharedGrossAddsTable
        block={dashboard.cac.comissao}
        activeMonths={activeMonths}
        monthLabels={monthLabels}
      />

      {/* Subgrupos empilhados (iniciam sempre fechados) */}
      <div className="divide-y divide-[#BFD3C8]">
        {CAC_GROUPS.map((grp) => {
          const isOpen = openGroups[grp.id];
          return (
            <div key={grp.id}>
              <div
                className={`w-full px-5 py-3.5 flex items-center justify-between gap-3 transition-colors border-l-4 ${
                  isOpen
                    ? 'bg-[#E2EFE8] border-[#1E6B4B]'
                    : 'bg-white border-transparent hover:bg-[#F3F8F5]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleGroup(grp.id)}
                  className="flex-1 flex items-center gap-2.5 min-w-0 text-left py-0.5 cursor-pointer"
                >
                  {isOpen ? (
                    <ChevronDown className="w-5 h-5 text-[#1E6B4B] shrink-0" />
                  ) : (
                    <ChevronRight className="w-5 h-5 text-[#1E6B4B] shrink-0" />
                  )}
                  <span className="text-base font-extrabold text-[#15362C]">
                    {grp.label}
                  </span>
                </button>
                <InfoPremiseButton
                  label={grp.label}
                  onClick={() => setPremiseTopic(grp.id)}
                />
              </div>

              {isOpen && (
                <div className="border-t border-[#BFD3C8]">
                  {grp.id === 'comissao' && (
                    <ChannelExcelTable
                      block={dashboard.cac.comissao}
                      activeMonths={activeMonths}
                      monthLabels={monthLabels}
                    />
                  )}

                  {grp.id === 'midia' && (
                    <ChannelExcelTable
                      block={dashboard.cac.midia}
                      activeMonths={activeMonths}
                      monthLabels={monthLabels}
                    />
                  )}

                  {grp.id === 'advertising' && (
                    <FpaExcelTable
                      block={dashboard.cac.advertising}
                      months={dashboard.months}
                      monthLabels={monthLabels}
                      grossTotalByMonth={dashboard.cac.comissao.byMonthQtdTotal}
                      grossExMaByMonth={dashboard.cac.comissao.byMonthQtdExMa}
                    />
                  )}

                  {grp.id === 'field_marketing' && (
                    <FpaExcelTable
                      block={dashboard.cac.field_marketing}
                      months={dashboard.months}
                      monthLabels={monthLabels}
                      grossTotalByMonth={dashboard.cac.comissao.byMonthQtdTotal}
                      grossExMaByMonth={dashboard.cac.comissao.byMonthQtdExMa}
                    />
                  )}

                  {grp.id === 'brand_building' && (
                    <FpaExcelTable
                      block={dashboard.cac.brand_building}
                      months={dashboard.months}
                      monthLabels={monthLabels}
                      grossTotalByMonth={dashboard.cac.comissao.byMonthQtdTotal}
                      grossExMaByMonth={dashboard.cac.comissao.byMonthQtdExMa}
                    />
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <LtvPremisesModal
        topic={premiseTopic}
        onClose={() => setPremiseTopic(null)}
      />
    </section>
  );
};
