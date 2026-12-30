import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Search, Upload, X } from 'lucide-react';
import { LtvCommissionSummary } from '../../types/ltv';

interface LtvCommissionViewProps {
  commission: LtvCommissionSummary | null;
  cellA1Note?: string;
  onGoToUploads: () => void;
}

const fmtCurrency = (val: number) =>
  new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: Math.abs(val) >= 1000 ? 0 : 2,
  }).format(val);

const fmtInt = (val: number) =>
  new Intl.NumberFormat('pt-BR', {
    maximumFractionDigits: 0,
  }).format(val);

const fmtPct = (val: number) => `${val.toFixed(1).replace('.', ',')}%`;

export const LtvCommissionView: React.FC<LtvCommissionViewProps> = ({
  commission,
  cellA1Note,
  onGoToUploads,
}) => {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [selectedMonth, setSelectedMonth] = useState<string>('ALL');
  const [search, setSearch] = useState<string>('');

  const filteredGroups = useMemo(() => {
    if (!commission) return [];
    const term = search.trim().toLowerCase();

    return commission.groups
      .map((group) => {
        const children = group.children
          .map((child) => {
            const monthSlice =
              selectedMonth === 'ALL'
                ? { qtd: child.qtd, totalComissao: child.totalComissao }
                : child.byMonth[selectedMonth] || { qtd: 0, totalComissao: 0 };
            return {
              ...child,
              qtdDisplay: monthSlice.qtd,
              comissaoDisplay: monthSlice.totalComissao,
              unitDisplay: monthSlice.qtd > 0 ? monthSlice.totalComissao / monthSlice.qtd : 0,
            };
          })
          .filter((child) => {
            if (selectedMonth !== 'ALL' && child.qtdDisplay === 0 && child.comissaoDisplay === 0) {
              return false;
            }
            if (!term) return true;
            return (
              group.canalAgrupado.toLowerCase().includes(term) ||
              child.canalNovo.toLowerCase().includes(term)
            );
          })
          .sort((a, b) => Math.abs(b.comissaoDisplay) - Math.abs(a.comissaoDisplay));

        const totalQtd = children.reduce((s, c) => s + c.qtdDisplay, 0);
        const totalComissao = children.reduce((s, c) => s + c.comissaoDisplay, 0);

        return {
          canalAgrupado: group.canalAgrupado,
          qtdDisplay: totalQtd,
          comissaoDisplay: totalComissao,
          unitDisplay: totalQtd > 0 ? totalComissao / totalQtd : 0,
          children,
        };
      })
      .filter((g) => g.children.length > 0)
      .sort((a, b) => Math.abs(b.comissaoDisplay) - Math.abs(a.comissaoDisplay));
  }, [commission, selectedMonth, search]);

  const totals = useMemo(() => {
    const qtd = filteredGroups.reduce((s, g) => s + g.qtdDisplay, 0);
    const comissao = filteredGroups.reduce((s, g) => s + g.comissaoDisplay, 0);
    return {
      qtd,
      comissao,
      unit: qtd > 0 ? comissao / qtd : 0,
    };
  }, [filteredGroups]);

  if (!commission) {
    return (
      <div className="bg-white rounded-2xl border border-[#D5DCD2] p-8 flex flex-col items-center text-center gap-3">
        <h3 className="text-base font-extrabold text-[#1E3A32]">
          Base de Comissões ainda não enviada
        </h3>
        <p className="text-xs text-[#52605A] max-w-lg leading-relaxed">
          Envie o arquivo <strong className="text-[#1E3A32]">TB_COMISSAO_PAINEL.csv</strong> na aba{' '}
          <strong className="text-[#1E3A32]">Bases &amp; Upload</strong> para visualizar a abertura
          automática por <span className="font-mono">canal_agrupado</span> e{' '}
          <span className="font-mono">canal_novo</span>, cruzando físico (QTD) e financeiro
          (TOTAL_COMISSAO).
        </p>
        <button
          type="button"
          onClick={onGoToUploads}
          className="mt-1 inline-flex items-center gap-2 h-9 px-4 rounded-xl bg-[#315F52] hover:bg-[#274D42] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>Ir para Bases &amp; Upload</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {cellA1Note && (
        <div className="bg-[#F6F9F7] border border-[#DCE5DE] rounded-xl px-4 py-2.5 text-xs text-[#315F52]">
          <span className="font-extrabold text-[#1E3A32]">Origem (Célula A1):</span>{' '}
          <span>{cellA1Note}</span>
        </div>
      )}

      {commission.missingColumns.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 text-xs text-amber-900">
          <strong>Atenção:</strong> não encontramos automaticamente as colunas{' '}
          <span className="font-mono">{commission.missingColumns.join(', ')}</span>. Confira o
          arquivo enviado na aba <strong>Bases &amp; Upload</strong>.
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-[#D5DCD2] px-5 py-4">
          <div className="text-[11px] font-bold text-[#52605A]">Financeiro · Total Comissão</div>
          <div className="mt-1 text-xl font-extrabold text-[#1E3A32] tabular-nums">
            {fmtCurrency(totals.comissao)}
          </div>
          <div className="mt-1 text-[11px] text-[#68756E] tabular-nums">
            {commission.detectedColumns.totalComissao || 'TOTAL_COMISSAO'} ·{' '}
            {commission.totalRows.toLocaleString('pt-BR')} registros
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#D5DCD2] px-5 py-4">
          <div className="text-[11px] font-bold text-[#52605A]">Físico · Gross (QTD)</div>
          <div className="mt-1 text-xl font-extrabold text-[#1E3A32] tabular-nums">
            {fmtInt(totals.qtd)}
          </div>
          <div className="mt-1 text-[11px] text-[#68756E] tabular-nums">
            {commission.detectedColumns.qtd || 'QTD'} · {filteredGroups.length} canal(is) agrupado(s)
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#D5DCD2] px-5 py-4">
          <div className="text-[11px] font-bold text-[#52605A]">CAC Comissão / Gross</div>
          <div className="mt-1 text-xl font-extrabold text-[#1E3A32] tabular-nums">
            {totals.qtd > 0 ? fmtCurrency(totals.unit) : '—'}
          </div>
          <div className="mt-1 text-[11px] text-[#68756E]">
            Total Comissão ÷ QTD
          </div>
        </div>
      </div>

      <section className="bg-white rounded-2xl border border-[#D5DCD2] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-[#1E3A32]">
              Abertura por canal_agrupado → canal_novo
            </h3>
            <p className="text-[11px] text-[#52605A]">
              Clique em um canal agrupado para expandir os subcanais.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {commission.months.length > 1 && (
              <select
                aria-label="Filtrar período"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="h-9 rounded-xl border border-[#CCD8C7] bg-[#FAFBF9] px-3 text-xs font-semibold text-[#1E3A32] outline-none focus:border-[#315F52]"
              >
                <option value="ALL">Todos os períodos ({commission.months.length})</option>
                {commission.months.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            )}

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#68756E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar canal..."
                className="h-9 w-52 rounded-xl border border-[#CCD8C7] bg-[#FAFBF9] focus:bg-white pl-8 pr-7 text-xs font-medium text-[#1E3A32] placeholder:text-[#9AA8A1] outline-none focus:border-[#315F52]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Limpar busca"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#68756E] hover:text-[#1E3A32] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto border border-[#D5DCD2] rounded-xl">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[#274D42] text-white font-bold text-[11px]">
                <th className="py-2.5 px-3 text-left min-w-[260px]">Canal (Agrupado / Novo)</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Físico (QTD)</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Financeiro (R$)</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">R$ / Gross</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">% Físico</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">% Financeiro</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EBE4]">
              {filteredGroups.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-[#68756E]">
                    Nenhum canal encontrado para o filtro aplicado.
                  </td>
                </tr>
              ) : (
                filteredGroups.map((group) => {
                  const isOpen = expanded[group.canalAgrupado] !== false;
                  const shareFin =
                    totals.comissao !== 0 ? (group.comissaoDisplay / totals.comissao) * 100 : 0;
                  const shareFis = totals.qtd !== 0 ? (group.qtdDisplay / totals.qtd) * 100 : 0;

                  return (
                    <React.Fragment key={group.canalAgrupado}>
                      <tr className="bg-[#F3F6F3] text-[#1E3A32] font-extrabold">
                        <td className="py-2 px-3">
                          <button
                            type="button"
                            onClick={() =>
                              setExpanded((prev) => ({
                                ...prev,
                                [group.canalAgrupado]: !isOpen,
                              }))
                            }
                            className="inline-flex items-center gap-1.5 text-left cursor-pointer"
                          >
                            {isOpen ? (
                              <ChevronDown className="w-3.5 h-3.5 text-[#315F52] shrink-0" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 text-[#315F52] shrink-0" />
                            )}
                            <span>{group.canalAgrupado}</span>
                          </button>
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                          {fmtInt(group.qtdDisplay)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                          {fmtCurrency(group.comissaoDisplay)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                          {group.qtdDisplay > 0 ? fmtCurrency(group.unitDisplay) : '—'}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                          {fmtPct(shareFis)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                          {fmtPct(shareFin)}
                        </td>
                      </tr>

                      {isOpen &&
                        group.children.map((child) => {
                          const cShareFin =
                            totals.comissao !== 0
                              ? (child.comissaoDisplay / totals.comissao) * 100
                              : 0;
                          const cShareFis =
                            totals.qtd !== 0 ? (child.qtdDisplay / totals.qtd) * 100 : 0;

                          return (
                            <tr
                              key={`${group.canalAgrupado}-${child.canalNovo}`}
                              className="bg-white text-[#52605A] hover:bg-[#FAFBF9]"
                            >
                              <td className="py-2 pl-9 pr-3 font-medium text-[#1E3A32]">
                                {child.canalNovo}
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                                {fmtInt(child.qtdDisplay)}
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                                {fmtCurrency(child.comissaoDisplay)}
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                                {child.qtdDisplay > 0 ? fmtCurrency(child.unitDisplay) : '—'}
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                                {fmtPct(cShareFis)}
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                                {fmtPct(cShareFin)}
                              </td>
                            </tr>
                          );
                        })}
                    </React.Fragment>
                  );
                })
              )}
              {filteredGroups.length > 0 && (
                <tr className="bg-[#EBF2EE] text-[#1E3A32] font-extrabold border-t border-[#C5D5CA]">
                  <td className="py-2.5 px-3">Total Geral</td>
                  <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                    {fmtInt(totals.qtd)}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                    {fmtCurrency(totals.comissao)}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                    {totals.qtd > 0 ? fmtCurrency(totals.unit) : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">100,0%</td>
                  <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">100,0%</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
