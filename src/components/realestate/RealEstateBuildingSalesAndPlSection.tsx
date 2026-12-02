import React, { useMemo, useState } from 'react';
import { Layers } from 'lucide-react';
import { RealEstatePlOpeningRow } from '../../types/realEstate';
import { formatBrlCompact } from './realEstateFormatters';

interface RealEstateBuildingSalesAndPlSectionProps {
  plOpenings: RealEstatePlOpeningRow[];
  onSelectPlLeafFilter: (leafKey: string) => void;
}

const GROUP_ORDER = [
  'Net Revenue',
  'Rentals',
  'Facilities',
  'Água, Esgoto & Gás',
  'Provisões',
  'Internacional',
  'Overhead',
];

export const RealEstateBuildingSalesAndPlSection: React.FC<
  RealEstateBuildingSalesAndPlSectionProps
> = ({
  plOpenings,
  onSelectPlLeafFilter,
}) => {
  const [groupFilter, setGroupFilter] = useState<string>('ALL');

  const groupedOpenings = useMemo(() => {
    const groups = new Map<
      string,
      {
        group: string;
        bgt26: number;
        act26: number;
        fct84: number;
        fct48: number;
        fct102: number;
        rows: number;
        items: RealEstatePlOpeningRow[];
      }
    >();

    for (const item of plOpenings) {
      if (groupFilter !== 'ALL' && item.group !== groupFilter) continue;
      const existing = groups.get(item.group) || {
        group: item.group,
        bgt26: 0,
        act26: 0,
        fct84: 0,
        fct48: 0,
        fct102: 0,
        rows: 0,
        items: [],
      };
      existing.bgt26 += item.bgt26;
      existing.act26 += item.act26;
      existing.fct84 += item.fct84;
      existing.fct48 += item.fct48;
      existing.fct102 += item.fct102 ?? 0;
      existing.rows += item.rows;
      existing.items.push(item);
      groups.set(item.group, existing);
    }

    return Array.from(groups.values()).sort(
      (a, b) =>
        (GROUP_ORDER.indexOf(a.group) === -1 ? 99 : GROUP_ORDER.indexOf(a.group)) -
        (GROUP_ORDER.indexOf(b.group) === -1 ? 99 : GROUP_ORDER.indexOf(b.group))
    );
  }, [plOpenings, groupFilter]);

  const totals = useMemo(() => {
    return plOpenings.reduce(
      (acc, r) => {
        acc.bgt26 += r.bgt26;
        acc.act26 += r.act26;
        acc.fct84 += r.fct84;
        acc.fct48 += r.fct48;
        acc.fct102 += r.fct102 ?? 0;
        return acc;
      },
      { bgt26: 0, act26: 0, fct84: 0, fct48: 0, fct102: 0 }
    );
  }, [plOpenings]);

  return (
    <section className="w-full">
      {/* Aberturas P&L Real Estate (BGT vs ACTUAL vs FCST) */}
      <div className="w-full bg-white rounded-2xl border border-[#D5DCD2] shadow-xs p-5 flex flex-col">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-3.5 border-b border-[#E6EBE4]">
          <div>
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-[#EEF4F1] text-[#315F52] flex items-center justify-center shrink-0">
                <Layers className="w-4 h-4" />
              </div>
              <h2 className="text-base font-extrabold text-[#1E3A32] tracking-tight">
                Aberturas P&amp;L de Real Estate · BGT × ACT × FCST
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {['ALL', 'Net Revenue', 'Rentals', 'Facilities', 'Água, Esgoto & Gás'].map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGroupFilter(g)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  groupFilter === g
                    ? 'bg-[#315F52] text-white'
                    : 'bg-[#FAFBF9] text-[#52605A] border border-[#D5DCD2] hover:bg-[#F3F6F3] hover:text-[#1E3A32]'
                }`}
              >
                {g === 'ALL' ? 'Todas' : g}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3.5 overflow-x-auto border border-[#D5DCD2] rounded-xl flex-1">
          <table className="w-full text-left text-xs min-w-[780px]">
            <thead className="bg-[#F3F6F3] text-[11px] font-bold text-[#52605A] border-b border-[#D5DCD2] sticky top-0">
              <tr>
                <th className="py-2.5 px-3">Abertura Real Estate</th>
                <th className="py-2.5 px-3 text-right">BGT 26</th>
                <th className="py-2.5 px-3 text-right">ACTUAL 26</th>
                <th className="py-2.5 px-3 text-right">FCST 4+8</th>
                <th className="py-2.5 px-3 text-right">FCST 8+4</th>
                <th className="py-2.5 px-3 text-right">FCST 10+2</th>
                <th className="py-2.5 px-3 text-right">Δ (ACT − BGT)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EBE4]">
              {groupedOpenings.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#68756E]">
                    Sem aberturas P&amp;L para os filtros aplicados.
                  </td>
                </tr>
              ) : (
                groupedOpenings.map((grp) => {
                  const grpDelta = grp.act26 - grp.bgt26;
                  const grpFav = grpDelta >= 0;
                  return (
                    <React.Fragment key={grp.group}>
                      <tr className="bg-[#FAFBF9] font-extrabold text-[#1E3A32]">
                        <td className="py-2 px-3 whitespace-nowrap">{grp.group}</td>
                        <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                          {formatBrlCompact(grp.bgt26)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                          {formatBrlCompact(grp.act26)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                          {formatBrlCompact(grp.fct48)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                          {formatBrlCompact(grp.fct84)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                          {formatBrlCompact(grp.fct102)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-bold ${
                              grpFav
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : 'bg-rose-50 text-rose-800 border border-rose-200'
                            }`}
                          >
                            {grpDelta > 0 ? '+' : ''}
                            {formatBrlCompact(grpDelta)}
                          </span>
                        </td>
                      </tr>
                      {grp.items.map((item) => {
                        const delta = item.act26 - item.bgt26;
                        const isFav = delta >= 0;
                        return (
                          <tr
                            key={item.leafKey}
                            onClick={() => onSelectPlLeafFilter(item.leafKey)}
                            className="hover:bg-[#F3F6F3] transition-colors cursor-pointer"
                            title="Clique para filtrar lançamentos relacionados no painel"
                          >
                            <td className="py-1.5 pl-6 pr-3 text-[#1E3A32] font-medium whitespace-nowrap">
                              {item.label}
                            </td>
                            <td className="py-1.5 px-3 text-right text-[#52605A] tabular-nums whitespace-nowrap">
                              {formatBrlCompact(item.bgt26)}
                            </td>
                            <td className="py-1.5 px-3 text-right font-bold text-[#1E3A32] tabular-nums whitespace-nowrap">
                              {formatBrlCompact(item.act26)}
                            </td>
                            <td className="py-1.5 px-3 text-right text-[#68756E] tabular-nums whitespace-nowrap">
                              {formatBrlCompact(item.fct48)}
                            </td>
                            <td className="py-1.5 px-3 text-right text-[#52605A] tabular-nums whitespace-nowrap">
                              {formatBrlCompact(item.fct84)}
                            </td>
                            <td className="py-1.5 px-3 text-right text-[#52605A] tabular-nums whitespace-nowrap">
                              {formatBrlCompact(item.fct102 ?? 0)}
                            </td>
                            <td
                              className={`py-1.5 px-3 text-right font-semibold tabular-nums whitespace-nowrap ${
                                isFav ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {delta > 0 ? '+' : ''}
                              {formatBrlCompact(delta)}
                            </td>
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
            {groupedOpenings.length > 0 && (
              <tfoot>
                <tr className="bg-[#315F52] text-white font-extrabold text-xs">
                  <td className="py-2.5 px-3">Total Real Estate Consolidado</td>
                  <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                    {formatBrlCompact(totals.bgt26)}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                    {formatBrlCompact(totals.act26)}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                    {formatBrlCompact(totals.fct48)}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                    {formatBrlCompact(totals.fct84)}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                    {formatBrlCompact(totals.fct102)}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                    {totals.act26 - totals.bgt26 > 0 ? '+' : ''}
                    {formatBrlCompact(totals.act26 - totals.bgt26)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

    </section>
  );
};
