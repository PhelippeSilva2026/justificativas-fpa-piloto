import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  Loader2,
} from 'lucide-react';
import { RealEstateExcelModelData, RealEstatePlRow } from '../../types/realEstate';
import { formatAnomesLabel, formatExcelNumber } from './realEstateFormatters';
import { DatabaseUpdatingNotice } from '../DatabaseUpdatingNotice';
import { parseAnomesMonthNums } from '../../utils/anomesRange';

export type PlBlockFocus = 'all' | 'bgt' | 'fct' | 'fct102' | 'act_fct' | 'totals';

export const REAL_ESTATE_CUTOFF_OPTIONS = [
  { value: 8, label: 'Ago/26 (8m ACT + 4m FCT)' },
  { value: 9, label: 'Set/26 (9m ACT + 3m FCT)' },
  { value: 10, label: 'Out/26 (10m ACT + M+2 FCT)' },
  { value: 11, label: 'Nov/26 (11m ACT + 1m FCT)' },
];

const GROUP_CHILDREN: Record<string, string[]> = {
  net_revenue: ['rev_locacoes', 'rev_venda_predios', 'rev_outras'],
  rentals: [
    'rentals_adm',
    'rentals_tec',
    'rentals_ifrs16',
    'rentals_iptu',
    'rentals_comodato',
    'rentals_demais',
  ],
  facilities: ['fac_manutencao', 'fac_limpeza', 'fac_comodato'],
  utilities: ['util_agua', 'util_comodato'],
  overhead: ['ovh_consultoria', 'ovh_bpo', 'ovh_viagens', 'ovh_others'],
};

interface RealEstateBasePlSectionProps {
  data: RealEstateExcelModelData | null;
  isLoading: boolean;
  error: string | null;
  unit: 'mi' | 'full';
  excelSign: boolean;
  onRetry: () => void;
  onExportModelExcel?: (excelSign: boolean) => void;
  isExporting?: boolean;
  onSelectPlLeafFilter?: (leafKey: string) => void;
  selectedAnomes?: string;
  selectedTipo?: string;
  hasActualOnlyFilter?: boolean;
  activeFiltersSummary?: string[];
}

export const RealEstateBasePlSection: React.FC<RealEstateBasePlSectionProps> = ({
  data,
  isLoading,
  error,
  unit,
  excelSign,
  onRetry,
  onExportModelExcel,
  isExporting = false,
  onSelectPlLeafFilter,
  selectedAnomes = 'ALL',
  selectedTipo = 'ACTUAL 2026',
  hasActualOnlyFilter = false,
  activeFiltersSummary = [],
}) => {
  const [blockFocus, setBlockFocus] = useState<PlBlockFocus>('all');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const prevActualOnlyRef = useRef<boolean>(false);
  const prevTipoRef = useRef<string>(selectedTipo);

  useEffect(() => {
    if (hasActualOnlyFilter && !prevActualOnlyRef.current) {
      setBlockFocus('act_fct');
    } else if (!hasActualOnlyFilter && prevActualOnlyRef.current) {
      setBlockFocus('all');
    }
    prevActualOnlyRef.current = hasActualOnlyFilter;
  }, [hasActualOnlyFilter]);

  useEffect(() => {
    if (selectedTipo !== prevTipoRef.current) {
      const upper = selectedTipo.trim().toUpperCase();
      if (!hasActualOnlyFilter) {
        if (upper === 'BUDGET 2026') setBlockFocus('bgt');
        else if (upper === 'FCST 8+4') setBlockFocus('fct');
        else if (upper === 'FCST 10+2 BANCO') setBlockFocus('fct102');
        else setBlockFocus('all');
      }
      prevTipoRef.current = selectedTipo;
    }
  }, [selectedTipo, hasActualOnlyFilter]);

  const toggleGroup = (groupId: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const hiddenChildIds = useMemo(() => {
    const hidden = new Set<string>();
    for (const [groupId, isCollapsed] of Object.entries(collapsedGroups)) {
      if (isCollapsed && GROUP_CHILDREN[groupId]) {
        GROUP_CHILDREN[groupId].forEach((cid) => hidden.add(cid));
      }
    }
    return hidden;
  }, [collapsedGroups]);

  const visibleMonthIndices = useMemo(() => {
    const monthNums = parseAnomesMonthNums(selectedAnomes);
    if (monthNums.length === 0 || monthNums.length === 12) {
      return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    }
    return monthNums.map((m) => m - 1);
  }, [selectedAnomes]);

  const isMonthSubset = visibleMonthIndices.length < 12;
  const periodTotalLabel = isMonthSubset ? 'Período' : 'FY 26';

  const fmtPl = (v: number) => formatExcelNumber(v, { unit, decimals: 1, excelSign });

  const showBgt = blockFocus === 'all' || blockFocus === 'bgt';
  const showFct = blockFocus === 'all' || blockFocus === 'fct';
  const showFct102 = blockFocus === 'all' || blockFocus === 'fct102';
  const showActFct = blockFocus === 'all' || blockFocus === 'act_fct';
  const showTotals = blockFocus === 'all' || blockFocus === 'totals';

  return (
    <section className="bg-white rounded-2xl border border-[#D5DCD2] shadow-xs p-4 sm:p-5 flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-base font-extrabold text-[#1E3A32] tracking-tight">
            Base P&amp;L · Real Estate 2026 ({unit === 'mi' ? 'R$ Milhões' : 'R$ Completo'})
          </h2>
          {isLoading && data && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#315F52] bg-[#EBF2EE] border border-[#C6DCD0] rounded-lg px-2 py-0.5 whitespace-nowrap">
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>Aplicando filtros...</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap rounded-xl bg-[#F3F6F3] p-1 border border-[#D5DCD2] gap-1">
            {(
              [
                { id: 'all', label: 'Todos os Blocos' },
                { id: 'act_fct', label: 'ACT + FCT (M+2)' },
                { id: 'bgt', label: 'BGT 26' },
                { id: 'fct', label: 'FCT 8+4' },
                { id: 'fct102', label: 'FCST 10+2' },
                { id: 'totals', label: 'Totalizadores YTD / FY' },
              ] as const
            ).map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setBlockFocus(b.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  blockFocus === b.id
                    ? 'bg-[#315F52] text-white'
                    : 'text-[#52605A] hover:text-[#1E3A32]'
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>

          {onExportModelExcel && (
            <button
              type="button"
              onClick={() => onExportModelExcel(excelSign)}
              disabled={isExporting || isLoading || !data}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl bg-[#315F52] hover:bg-[#274D42] text-white text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {isExporting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>Exportar Modelo P&amp;L (.xlsx)</span>
            </button>
          )}
        </div>
      </div>

      {activeFiltersSummary.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F6F9F7] border border-[#DCE5DE] text-[11px] text-[#315F52]">
          <div className="flex flex-wrap items-center gap-1.5 font-semibold">
            <span className="font-extrabold text-[#1E3A32]">Filtros aplicados na tabela:</span>
            <span>{activeFiltersSummary.join(' · ')}</span>
          </div>
          {hasActualOnlyFilter && (
            <span className="text-[10px] font-semibold text-[#52605A]">
              Obs.: BGT e Forecasts corporativos não têm abertura por Contrato/UF/Estação/Fornecedor na base (valores em ACT + FCT).
            </span>
          )}
        </div>
      )}

      {error && <DatabaseUpdatingNotice compact errorMessage={error} onRetry={onRetry} />}

      {isLoading && !data ? (
        <div className="space-y-3 py-4 animate-pulse">
          <div className="h-7 w-64 bg-[#E6EBE4] rounded" />
          <div className="h-80 bg-[#F3F6F3] rounded-xl" />
        </div>
      ) : !data ? null : (
        <div
          className={`overflow-x-auto border border-[#D5DCD2] rounded-xl transition-opacity ${
            isLoading ? 'opacity-60' : 'opacity-100'
          }`}
        >
          <table className="w-full text-[11px] border-collapse">
            <thead>
              {/* Linha 1 do cabeçalho: Grupos (BGT 26 | FCT 8+4 | FCST 10+2 | ACT + FCT | YTD | FY) */}
              <tr className="bg-[#274D42] text-white font-extrabold">
                <th
                  rowSpan={2}
                  className="sticky left-0 z-20 bg-[#274D42] text-left py-2 px-3 min-w-[230px] border-r border-[#467768]"
                >
                  Estrutura P&amp;L Real Estate
                </th>

                {showBgt && (
                  <th
                    colSpan={visibleMonthIndices.length + 1}
                    className="py-1.5 px-2 text-center bg-[#315F52] border-r border-[#467768]"
                  >
                    BGT 26 (Budget 2026)
                  </th>
                )}
                {showFct && (
                  <th
                    colSpan={visibleMonthIndices.length + 1}
                    className="py-1.5 px-2 text-center bg-[#3D6F61] border-r border-[#558A7B]"
                  >
                    FCT 8+4 (Forecast 8+4)
                  </th>
                )}
                {showFct102 && (
                  <th
                    colSpan={visibleMonthIndices.length + 1}
                    className="py-1.5 px-2 text-center bg-[#2E5B4E] border-r border-[#467768]"
                  >
                    FCST 10+2
                  </th>
                )}
                {showActFct && (
                  <th
                    colSpan={visibleMonthIndices.length + 1}
                    className="py-1.5 px-2 text-center bg-[#1E3A32] border-r border-[#467768]"
                  >
                    ACT + FCT (Realizado 1–{data.actCutoffMonth} + FCT {data.actCutoffMonth + 1}–12)
                  </th>
                )}
                {showTotals && (
                  <>
                    <th
                      colSpan={3}
                      className="py-1.5 px-2 text-center bg-[#315F52] border-r border-[#467768]"
                    >
                      YTD (Meses 1–{data.actCutoffMonth})
                    </th>
                    <th colSpan={3} className="py-1.5 px-2 text-center bg-[#274D42]">
                      {isMonthSubset ? 'Período Selecionado' : 'FY 2026 (Ano Completo)'}
                    </th>
                  </>
                )}
              </tr>

              {/* Linha 2 do cabeçalho: Meses individuais e variações */}
              <tr className="bg-[#356658] text-white/95 font-bold text-[10px]">
                {showBgt && (
                  <>
                    {visibleMonthIndices.map((idx) => {
                      const m = data.months[idx];
                      return (
                        <th key={`bgt-h-${m}`} className="py-1.5 px-2 text-right whitespace-nowrap">
                          {formatAnomesLabel(m)}
                        </th>
                      );
                    })}
                    <th className="py-1.5 px-2 text-right bg-[#274D42] border-r border-[#467768] whitespace-nowrap">
                      {periodTotalLabel}
                    </th>
                  </>
                )}

                {showFct && (
                  <>
                    {visibleMonthIndices.map((idx) => {
                      const m = data.months[idx];
                      return (
                        <th key={`fct-h-${m}`} className="py-1.5 px-2 text-right whitespace-nowrap">
                          {formatAnomesLabel(m)}
                        </th>
                      );
                    })}
                    <th className="py-1.5 px-2 text-right bg-[#315F52] border-r border-[#558A7B] whitespace-nowrap">
                      {periodTotalLabel}
                    </th>
                  </>
                )}

                {showFct102 && (
                  <>
                    {visibleMonthIndices.map((idx) => {
                      const m = data.months[idx];
                      return (
                        <th key={`fct102-h-${m}`} className="py-1.5 px-2 text-right whitespace-nowrap">
                          {formatAnomesLabel(m)}
                        </th>
                      );
                    })}
                    <th className="py-1.5 px-2 text-right bg-[#274D42] border-r border-[#467768] whitespace-nowrap">
                      {periodTotalLabel}
                    </th>
                  </>
                )}

                {showActFct && (
                  <>
                    {visibleMonthIndices.map((idx) => {
                      const m = data.months[idx];
                      const isMPlusFct = idx >= data.actCutoffMonth;
                      return (
                        <th
                          key={`act-h-${m}`}
                          className={`py-1.5 px-2 text-right whitespace-nowrap ${
                            isMPlusFct ? 'bg-rose-800 text-white' : ''
                          }`}
                          title={
                            isMPlusFct
                              ? 'Mês projetado via Fcst 8+4 (M+2)'
                              : 'Mês realizado (ACTUAL 2026)'
                          }
                        >
                          {formatAnomesLabel(m)}
                          {isMPlusFct ? ' (F)' : ''}
                        </th>
                      );
                    })}
                    <th className="py-1.5 px-2 text-right bg-[#1E3A32] border-r border-[#467768] whitespace-nowrap">
                      {periodTotalLabel}
                    </th>
                  </>
                )}

                {showTotals && (
                  <>
                    <th className="py-1.5 px-2 text-right whitespace-nowrap">ACT vs ACT25</th>
                    <th className="py-1.5 px-2 text-right whitespace-nowrap">ACT vs BGT</th>
                    <th className="py-1.5 px-2 text-right border-r border-[#467768] whitespace-nowrap">
                      ACT vs FCT
                    </th>
                    <th className="py-1.5 px-2 text-right whitespace-nowrap">
                      {isMonthSubset ? 'Per. vs ACT25' : 'FY vs ACT25'}
                    </th>
                    <th className="py-1.5 px-2 text-right whitespace-nowrap">
                      {isMonthSubset ? 'Per. vs BGT' : 'FY vs BGT'}
                    </th>
                    <th className="py-1.5 px-2 text-right whitespace-nowrap">
                      {isMonthSubset ? 'Per. vs FCT' : 'FY vs FCT'}
                    </th>
                  </>
                )}
              </tr>
            </thead>

            <tbody className="divide-y divide-[#E6EBE4]">
              {data.basePl
                .filter((row: RealEstatePlRow) => !hiddenChildIds.has(row.id))
                .map((row: RealEstatePlRow) => {
                  const hasChildren = Boolean(GROUP_CHILDREN[row.id]);
                  const isCollapsed = Boolean(collapsedGroups[row.id]);
                  const isDarkTotal = row.isTotal;
                  const isSection = row.isSectionHeader && !row.isTotal;
                  const canClickLeaf = Boolean(!hasChildren && row.level === 2 && onSelectPlLeafFilter);

                  const rowBg = isDarkTotal
                    ? 'bg-[#EBF2EE] text-[#1E3A32] font-extrabold'
                    : isSection
                      ? 'bg-[#F3F6F3] text-[#1E3A32] font-extrabold'
                      : 'bg-white text-[#52605A] hover:bg-[#FAFBF9]';

                  const stickyBg = isDarkTotal
                    ? 'bg-[#EBF2EE] text-[#1E3A32]'
                    : isSection
                      ? 'bg-[#F3F6F3] text-[#1E3A32]'
                      : 'bg-white text-[#1E3A32]';

                  return (
                    <tr key={row.id} className={rowBg}>
                      <td
                        className={`sticky left-0 z-10 py-2 px-3 border-r border-[#D5DCD2] whitespace-nowrap ${stickyBg} ${
                          row.level === 2 ? 'pl-7 font-medium' : ''
                        }`}
                      >
                        {hasChildren ? (
                          <button
                            type="button"
                            onClick={() => toggleGroup(row.id)}
                            className="inline-flex items-center gap-1.5 cursor-pointer text-left"
                          >
                            {isCollapsed ? (
                              <ChevronRight className="w-3.5 h-3.5 text-[#315F52]" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5 text-[#315F52]" />
                            )}
                            <span>{row.label}</span>
                          </button>
                        ) : canClickLeaf ? (
                          <button
                            type="button"
                            onClick={() => onSelectPlLeafFilter?.(row.id)}
                            className="cursor-pointer text-left hover:text-[#315F52] hover:underline"
                            title="Clique para filtrar lançamentos relacionados no painel"
                          >
                            {row.label}
                          </button>
                        ) : (
                          <span>{row.label}</span>
                        )}
                      </td>

                      {showBgt && (
                        <>
                          {visibleMonthIndices.map((i) => (
                            <td
                              key={`${row.id}-bgt-${i}`}
                              className="py-2 px-2 text-right tabular-nums whitespace-nowrap"
                            >
                              {fmtPl(row.bgt[i] ?? 0)}
                            </td>
                          ))}
                          <td className="py-2 px-2 text-right tabular-nums font-extrabold border-r border-[#D5DCD2] whitespace-nowrap">
                            {fmtPl(row.bgtFy)}
                          </td>
                        </>
                      )}

                      {showFct && (
                        <>
                          {visibleMonthIndices.map((i) => (
                            <td
                              key={`${row.id}-fct-${i}`}
                              className="py-2 px-2 text-right tabular-nums whitespace-nowrap"
                            >
                              {fmtPl(row.fct[i] ?? 0)}
                            </td>
                          ))}
                          <td className="py-2 px-2 text-right tabular-nums font-extrabold border-r border-[#D5DCD2] whitespace-nowrap">
                            {fmtPl(row.fctFy)}
                          </td>
                        </>
                      )}

                      {showFct102 && (
                        <>
                          {visibleMonthIndices.map((i) => (
                            <td
                              key={`${row.id}-fct102-${i}`}
                              className="py-2 px-2 text-right tabular-nums whitespace-nowrap"
                            >
                              {fmtPl((row.fct102 ?? [])[i] ?? 0)}
                            </td>
                          ))}
                          <td className="py-2 px-2 text-right tabular-nums font-extrabold border-r border-[#D5DCD2] whitespace-nowrap">
                            {fmtPl(row.fct102Fy ?? 0)}
                          </td>
                        </>
                      )}

                      {showActFct && (
                        <>
                          {visibleMonthIndices.map((i) => {
                            const isFctMonth = i >= data.actCutoffMonth;
                            return (
                              <td
                                key={`${row.id}-act-${i}`}
                                className={`py-2 px-2 text-right tabular-nums whitespace-nowrap ${
                                  isFctMonth ? 'bg-rose-50/70' : ''
                                }`}
                              >
                                {fmtPl(row.actFct[i] ?? 0)}
                              </td>
                            );
                          })}
                          <td className="py-2 px-2 text-right tabular-nums font-extrabold border-r border-[#D5DCD2] whitespace-nowrap">
                            {fmtPl(row.actFctFy)}
                          </td>
                        </>
                      )}

                      {showTotals && (
                        <>
                          <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap">
                            {fmtPl(row.ytd.act26VsAct25)}
                          </td>
                          <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap">
                            {fmtPl(row.ytd.act26VsBgt26)}
                          </td>
                          <td className="py-2 px-2 text-right tabular-nums border-r border-[#D5DCD2] whitespace-nowrap">
                            {fmtPl(row.ytd.act26VsFct26)}
                          </td>
                          <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap">
                            {fmtPl(row.fy.act26VsAct25)}
                          </td>
                          <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap">
                            {fmtPl(row.fy.act26VsBgt26)}
                          </td>
                          <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap">
                            {fmtPl(row.fy.act26VsFct26)}
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
