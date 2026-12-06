import React, { useMemo, useState } from 'react';
import { Ifrs16FilterState, Ifrs16PivotAccount } from '../../types/ifrs16';
import { parseAnomesValues } from '../../utils/anomesRange';

interface Ifrs16PivotTableProps {
  pivotAccounts: Ifrs16PivotAccount[];
  monthColumns: string[];
  totalsByMonth: Record<string, number>;
  totalGeral: number;
  filters: Ifrs16FilterState;
  onSelectFilter: (patch: Partial<Ifrs16FilterState>) => void;
}

type PivotViewMode = 'pivot' | 'flat';
type UnitMode = 'brl' | 'mm';

function formatIfrs16ColHeader(anomes: string): string {
  if (anomes === '2026/S1') return 'Jan–Jun/26 (151M)';
  return anomes;
}

function formatPivotValue(value: number | undefined, unit: UnitMode): string {
  if (value === undefined || Math.abs(value) < 0.005) return '—';
  if (unit === 'mm') {
    return new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value / 1_000_000);
  }
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export const Ifrs16PivotTable: React.FC<Ifrs16PivotTableProps> = ({
  pivotAccounts,
  monthColumns,
  totalsByMonth,
  totalGeral,
  filters,
  onSelectFilter,
}) => {
  const [viewMode, setViewMode] = useState<PivotViewMode>('pivot');
  const [unit, setUnit] = useState<UnitMode>('brl');
  const [collapsedAccounts, setCollapsedAccounts] = useState<Record<string, boolean>>({});
  const [collapsedTipos, setCollapsedTipos] = useState<Record<string, boolean>>({});

  const anyCollapsed = useMemo(() => {
    return (
      Object.values(collapsedAccounts).some(Boolean) ||
      Object.values(collapsedTipos).some(Boolean)
    );
  }, [collapsedAccounts, collapsedTipos]);

  const toggleExpandAll = () => {
    if (anyCollapsed) {
      setCollapsedAccounts({});
      setCollapsedTipos({});
    } else {
      const nextAccounts: Record<string, boolean> = {};
      const nextTipos: Record<string, boolean> = {};
      pivotAccounts.forEach((acc) => {
        acc.tipos.forEach((t) => {
          nextTipos[`${acc.contaRazao}::${t.tipoLancamento}`] = true;
        });
      });
      setCollapsedAccounts(nextAccounts);
      setCollapsedTipos(nextTipos);
    }
  };

  const flatRows = useMemo(() => {
    const list: Array<{
      key: string;
      contaRazao: string;
      descContaRazao: string;
      tipoLancamento: string;
      descTipoLancamento: string;
      contaContrapartida: string;
      descContrapartida: string;
      byMonth: Record<string, number>;
      total: number;
    }> = [];

    for (const acc of pivotAccounts) {
      for (const t of acc.tipos) {
        for (const cp of t.contrapartidas) {
          list.push({
            key: `${acc.contaRazao}|${t.tipoLancamento}|${cp.contaContrapartida}|${cp.descContrapartida}`,
            contaRazao: acc.contaRazao,
            descContaRazao: acc.descContaRazao,
            tipoLancamento: t.tipoLancamento,
            descTipoLancamento: t.descTipoLancamento,
            contaContrapartida: cp.contaContrapartida,
            descContrapartida: cp.descContrapartida,
            byMonth: cp.byMonth,
            total: cp.total,
          });
        }
      }
    }
    return list;
  }, [pivotAccounts]);

  const unitLabel = unit === 'mm' ? 'R$ MM' : 'R$';

  return (
    <section className="bg-white border border-[#D5DCD2] shadow-xs rounded-2xl p-4 sm:p-5 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E6EBE4]">
        <div>
          <h2 className="text-base font-extrabold text-[#1E3A32] tracking-tight">
            Matriz IFRS 16 — Conta do Razão, Tipo de Lançamento e Contrapartida
          </h2>
          <p className="text-xs text-[#52605A] mt-0.5">
            Consolidado por competência e Total Geral · Valores em {unitLabel}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-0.5 bg-[#F3F6F3] border border-[#D5DCD2] rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('pivot')}
              className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'pivot'
                  ? 'bg-[#315F52] text-white'
                  : 'text-[#52605A] hover:text-[#1E3A32]'
              }`}
            >
              Pivot Hierárquica
            </button>
            <button
              type="button"
              onClick={() => setViewMode('flat')}
              className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'flat'
                  ? 'bg-[#315F52] text-white'
                  : 'text-[#52605A] hover:text-[#1E3A32]'
              }`}
            >
              Tabela Plana
            </button>
          </div>

          <div className="inline-flex items-center p-0.5 bg-[#F3F6F3] border border-[#D5DCD2] rounded-lg">
            <button
              type="button"
              onClick={() => setUnit('brl')}
              className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                unit === 'brl'
                  ? 'bg-[#315F52] text-white'
                  : 'text-[#52605A] hover:text-[#1E3A32]'
              }`}
            >
              R$ Exato
            </button>
            <button
              type="button"
              onClick={() => setUnit('mm')}
              className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                unit === 'mm'
                  ? 'bg-[#315F52] text-white'
                  : 'text-[#52605A] hover:text-[#1E3A32]'
              }`}
            >
              R$ MM
            </button>
          </div>

          {viewMode === 'pivot' && pivotAccounts.length > 0 && (
            <button
              type="button"
              onClick={toggleExpandAll}
              className="px-2.5 py-1 text-[11px] font-bold text-[#1E3A32] bg-[#FAFBF9] hover:bg-[#F3F6F3] border border-[#D5DCD2] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {anyCollapsed ? 'Expandir tudo' : 'Recolher tipos'}
            </button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto border border-[#D5DCD2] rounded-xl">
        {viewMode === 'pivot' ? (
          <table className="w-full text-left border-collapse text-xs min-w-[820px]">
            <thead>
              <tr className="bg-[#1E3A32] text-white text-[11px] font-bold whitespace-nowrap">
                <th className="py-2.5 px-3 min-w-[340px]">
                  Conta Razão ▸ Tipo Lançamento ▸ Contrapartida
                </th>
                <th className="py-2.5 px-3 min-w-[200px]">Descrição</th>
                {monthColumns.map((m) => {
                  const selectedList = parseAnomesValues(filters.anomes);
                  const isMonthSelected = selectedList.includes(m);
                  const isH1 = m === '2026/S1';
                  return (
                    <th key={m} className="py-2 px-2.5 text-right border-l border-white/15">
                      <button
                        type="button"
                        onClick={() =>
                          onSelectFilter({
                            anomes: isMonthSelected && selectedList.length === 1 ? 'ALL' : m,
                          })
                        }
                        className={`font-bold cursor-pointer hover:underline ${
                          isMonthSelected ? 'underline text-emerald-200' : 'text-white'
                        }`}
                        title={
                          isH1
                            ? 'Jan–Jun/2026 consolidado e travado em R$ 151 milhões (Locação Postes)'
                            : 'Clique para filtrar esta competência'
                        }
                      >
                        {formatIfrs16ColHeader(m)}
                      </button>
                    </th>
                  );
                })}
                <th className="py-2.5 px-3 text-right border-l border-white/25 bg-[#162C26]">
                  Total Geral
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-[#E6EBE4]">
              {pivotAccounts.length === 0 ? (
                <tr>
                  <td
                    colSpan={monthColumns.length + 3}
                    className="py-10 text-center text-[#68756E]"
                  >
                    Nenhum registro encontrado em VW_IFRS16 para os filtros atuais.
                  </td>
                </tr>
              ) : (
                pivotAccounts.map((acc) => {
                  const isAccCollapsed = !!collapsedAccounts[acc.contaRazao];
                  const isAccSelected = filters.contaRazao === acc.contaRazao;

                  return (
                    <React.Fragment key={acc.contaRazao}>
                      {/* Nível 1: Conta do Razão */}
                      <tr
                        onClick={() =>
                          onSelectFilter({
                            contaRazao: isAccSelected ? 'ALL' : acc.contaRazao,
                          })
                        }
                        className={`cursor-pointer transition-colors font-bold ${
                          isAccSelected
                            ? 'bg-[#DCE8E1]'
                            : 'bg-[#EEF3EE] hover:bg-[#E4ECE5]'
                        }`}
                      >
                        <td className="py-2.5 px-3 text-[#1E3A32]">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setCollapsedAccounts((prev) => ({
                                  ...prev,
                                  [acc.contaRazao]: !prev[acc.contaRazao],
                                }));
                              }}
                              aria-label={isAccCollapsed ? 'Expandir conta' : 'Recolher conta'}
                              className="w-4 h-4 rounded-[3px] border border-[#B5C4B2] bg-white text-[#315F52] flex items-center justify-center text-[11px] font-extrabold leading-none shrink-0 cursor-pointer"
                            >
                              {isAccCollapsed ? '+' : '−'}
                            </button>
                            <span className="font-mono">{acc.contaRazao}</span>
                          </div>
                        </td>
                        <td
                          className="py-2.5 px-3 text-[#1E3A32] max-w-[280px] truncate"
                          title={acc.descContaRazao}
                        >
                          {acc.descContaRazao}
                        </td>
                        {monthColumns.map((m) => (
                          <td
                            key={m}
                            className="py-2.5 px-2.5 text-right tabular-nums text-[#1E3A32] border-l border-[#D5DCD2]/60"
                          >
                            {formatPivotValue(acc.byMonth[m], unit)}
                          </td>
                        ))}
                        <td className="py-2.5 px-3 text-right tabular-nums text-[#1E3A32] border-l border-[#C5D0C3] bg-[#E5ECE6]">
                          {formatPivotValue(acc.total, unit)}
                        </td>
                      </tr>

                      {/* Nível 2: Tipo de Lançamento */}
                      {!isAccCollapsed &&
                        acc.tipos.map((t) => {
                          const tipoKey = `${acc.contaRazao}::${t.tipoLancamento}`;
                          const isTipoCollapsed = !!collapsedTipos[tipoKey];
                          const isTipoSelected = filters.tipoLancamento === t.tipoLancamento;

                          return (
                            <React.Fragment key={tipoKey}>
                              <tr
                                onClick={() =>
                                  onSelectFilter({
                                    tipoLancamento: isTipoSelected ? 'ALL' : t.tipoLancamento,
                                  })
                                }
                                className={`cursor-pointer transition-colors font-semibold ${
                                  isTipoSelected
                                    ? 'bg-[#EBF2EE]'
                                    : 'bg-[#FAFBF9] hover:bg-[#F3F6F3]'
                                }`}
                              >
                                <td className="py-2 pl-8 pr-3 text-[#1E3A32]">
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setCollapsedTipos((prev) => ({
                                          ...prev,
                                          [tipoKey]: !prev[tipoKey],
                                        }));
                                      }}
                                      aria-label={isTipoCollapsed ? 'Expandir tipo' : 'Recolher tipo'}
                                      className="w-4 h-4 rounded-[3px] border border-[#CCD8C7] bg-white text-[#315F52] flex items-center justify-center text-[11px] font-bold leading-none shrink-0 cursor-pointer"
                                    >
                                      {isTipoCollapsed ? '+' : '−'}
                                    </button>
                                    <span className="font-mono text-[#315F52]">{t.tipoLancamento}</span>
                                    <span className="text-[#1E3A32]">{t.descTipoLancamento}</span>
                                  </div>
                                </td>
                                <td className="py-2 px-3 text-[#52605A] text-[11px]">
                                  Subtotal {t.descTipoLancamento}
                                </td>
                                {monthColumns.map((m) => (
                                  <td
                                    key={m}
                                    className="py-2 px-2.5 text-right tabular-nums text-[#1E3A32] border-l border-[#E6EBE4]"
                                  >
                                    {formatPivotValue(t.byMonth[m], unit)}
                                  </td>
                                ))}
                                <td className="py-2 px-3 text-right tabular-nums font-bold text-[#1E3A32] border-l border-[#D5DCD2] bg-[#F3F6F3]">
                                  {formatPivotValue(t.total, unit)}
                                </td>
                              </tr>

                              {/* Nível 3: Conta Contrapartida */}
                              {!isTipoCollapsed &&
                                t.contrapartidas.map((cp) => {
                                  const isCpSelected =
                                    filters.contaContrapartida === cp.contaContrapartida;
                                  return (
                                    <tr
                                      key={`${tipoKey}::${cp.contaContrapartida}::${cp.descContrapartida}`}
                                      onClick={() =>
                                        onSelectFilter({
                                          contaContrapartida: isCpSelected
                                            ? 'ALL'
                                            : cp.contaContrapartida,
                                        })
                                      }
                                      className={`cursor-pointer transition-colors text-[11px] ${
                                        isCpSelected
                                          ? 'bg-[#EBF2EE] font-semibold'
                                          : 'bg-white hover:bg-[#FAFBF9]'
                                      }`}
                                    >
                                      <td className="py-1.5 pl-14 pr-3 text-[#52605A]">
                                        <div className="flex items-center gap-1.5">
                                          <span className="text-[#94A39D] select-none">└</span>
                                          <span className="font-mono font-bold text-[#1E3A32]">
                                            {cp.contaContrapartida}
                                          </span>
                                          <span className="text-[#68756E]">
                                            · {t.descTipoLancamento}
                                          </span>
                                        </div>
                                      </td>
                                      <td
                                        className="py-1.5 px-3 text-[#52605A] max-w-[260px] truncate"
                                        title={cp.descContrapartida}
                                      >
                                        {cp.descContrapartida}
                                      </td>
                                      {monthColumns.map((m) => (
                                        <td
                                          key={m}
                                          className="py-1.5 px-2.5 text-right tabular-nums text-[#3F4A45] border-l border-[#F0F3EF]"
                                        >
                                          {formatPivotValue(cp.byMonth[m], unit)}
                                        </td>
                                      ))}
                                      <td className="py-1.5 px-3 text-right tabular-nums font-semibold text-[#1E3A32] border-l border-[#E6EBE4] bg-[#FAFBF9]">
                                        {formatPivotValue(cp.total, unit)}
                                      </td>
                                    </tr>
                                  );
                                })}
                            </React.Fragment>
                          );
                        })}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>

            <tfoot>
              <tr className="bg-[#1E3A32] text-white font-extrabold tabular-nums text-xs">
                <td colSpan={2} className="py-2.5 px-3">
                  Total Geral IFRS 16
                </td>
                {monthColumns.map((m) => (
                  <td key={m} className="py-2.5 px-2.5 text-right border-l border-white/15">
                    {formatPivotValue(totalsByMonth[m], unit)}
                  </td>
                ))}
                <td className="py-2.5 px-3 text-right border-l border-white/25 bg-[#162C26]">
                  {formatPivotValue(totalGeral, unit)}
                </td>
              </tr>
            </tfoot>
          </table>
        ) : (
          <table className="w-full text-left border-collapse text-xs min-w-[1060px]">
            <thead>
              <tr className="bg-[#1E3A32] text-white text-[11px] font-bold whitespace-nowrap">
                <th className="py-2.5 px-3">Conta Razão</th>
                <th className="py-2.5 px-3">Descrição Conta Razão</th>
                <th className="py-2.5 px-3">Tipo</th>
                <th className="py-2.5 px-3">Contrapartida</th>
                <th className="py-2.5 px-3">Descrição Tipo Lançamento</th>
                <th className="py-2.5 px-3">Descrição Contrapartida</th>
                {monthColumns.map((m) => (
                  <th
                    key={m}
                    className="py-2.5 px-2.5 text-right border-l border-white/15"
                    title={
                      m === '2026/S1'
                        ? 'Jan–Jun/2026 consolidado e travado em R$ 151 milhões (Locação Postes)'
                        : undefined
                    }
                  >
                    {formatIfrs16ColHeader(m)}
                  </th>
                ))}
                <th className="py-2.5 px-3 text-right border-l border-white/25 bg-[#162C26]">
                  Total Geral
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EBE4]">
              {flatRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={monthColumns.length + 7}
                    className="py-10 text-center text-[#68756E]"
                  >
                    Nenhum registro encontrado em VW_IFRS16 para os filtros atuais.
                  </td>
                </tr>
              ) : (
                flatRows.map((row) => (
                  <tr key={row.key} className="hover:bg-[#FAFBF9] text-[11px]">
                    <td className="py-2 px-3 font-mono font-bold text-[#1E3A32] whitespace-nowrap">
                      {row.contaRazao}
                    </td>
                    <td
                      className="py-2 px-3 text-[#1E3A32] max-w-[220px] truncate"
                      title={row.descContaRazao}
                    >
                      {row.descContaRazao}
                    </td>
                    <td className="py-2 px-3 font-mono font-bold text-[#315F52] whitespace-nowrap">
                      {row.tipoLancamento}
                    </td>
                    <td className="py-2 px-3 font-mono font-semibold text-[#1E3A32] whitespace-nowrap">
                      {row.contaContrapartida}
                    </td>
                    <td className="py-2 px-3 text-[#1E3A32] whitespace-nowrap">
                      {row.descTipoLancamento}
                    </td>
                    <td
                      className="py-2 px-3 text-[#52605A] max-w-[220px] truncate"
                      title={row.descContrapartida}
                    >
                      {row.descContrapartida}
                    </td>
                    {monthColumns.map((m) => (
                      <td
                        key={m}
                        className="py-2 px-2.5 text-right tabular-nums text-[#1E3A32] border-l border-[#F0F3EF]"
                      >
                        {formatPivotValue(row.byMonth[m], unit)}
                      </td>
                    ))}
                    <td className="py-2 px-3 text-right tabular-nums font-bold text-[#1E3A32] border-l border-[#E6EBE4] bg-[#FAFBF9]">
                      {formatPivotValue(row.total, unit)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr className="bg-[#1E3A32] text-white font-extrabold tabular-nums text-xs">
                <td colSpan={6} className="py-2.5 px-3">
                  Total Geral IFRS 16
                </td>
                {monthColumns.map((m) => (
                  <td key={m} className="py-2.5 px-2.5 text-right border-l border-white/15">
                    {formatPivotValue(totalsByMonth[m], unit)}
                  </td>
                ))}
                <td className="py-2.5 px-3 text-right border-l border-white/25 bg-[#162C26]">
                  {formatPivotValue(totalGeral, unit)}
                </td>
              </tr>
            </tfoot>
          </table>
        )}
      </div>
    </section>
  );
};
