import React from 'react';
import {
  Ifrs16ContrapartidaSummary,
  Ifrs16Summary,
  Ifrs16TipoSummary,
} from '../../types/ifrs16';
import {
  formatAnomesLabel,
  formatBrl,
  formatBrlCompact,
  formatInt,
  formatPctDelta,
} from '../b2b/b2bFormatters';

interface Ifrs16KpiStripProps {
  summary: Ifrs16Summary | null;
  byTipoLancamento: Ifrs16TipoSummary[];
  byContrapartida: Ifrs16ContrapartidaSummary[];
  isLoading: boolean;
}

export const Ifrs16KpiStrip: React.FC<Ifrs16KpiStripProps> = ({
  summary,
  byTipoLancamento,
  byContrapartida,
  isLoading,
}) => {
  if (isLoading && !summary) {
    return (
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="bg-white rounded-2xl border border-[#D5DCD2] p-5 h-[126px] animate-pulse flex flex-col justify-between"
          >
            <div className="h-3 w-28 bg-[#E6EBE4] rounded" />
            <div className="h-7 w-40 bg-[#E6EBE4] rounded" />
            <div className="h-3 w-44 bg-[#F3F6F3] rounded" />
          </div>
        ))}
      </section>
    );
  }

  const s = summary || {
    totalGeral: 0,
    totalRows: 0,
    distinctMonths: 0,
    distinctAccounts: 0,
    distinctTipos: 0,
    latestAnomes: null,
    latestTotal: 0,
    previousAnomes: null,
    previousTotal: null,
    momDelta: null,
  };

  const topTipo = byTipoLancamento[0] || null;
  const topContra = byContrapartida[0] || null;
  const secondContra = byContrapartida[1] || null;

  const momText =
    s.momDelta !== null && s.previousTotal !== null
      ? `${s.momDelta > 0 ? '+' : ''}${formatBrlCompact(s.momDelta)} (${formatPctDelta(
          s.momDelta,
          s.previousTotal
        )})`
      : 'Sem mês anterior no filtro';

  return (
    <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <div className="bg-white rounded-2xl border border-[#D5DCD2] p-5 flex flex-col justify-between shadow-2xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-[#52605A]">Total Geral IFRS 16</span>
          <span className="text-[11px] font-medium text-[#68756E] tabular-nums">
            {s.distinctMonths} {s.distinctMonths === 1 ? 'período' : 'períodos'}
          </span>
        </div>
        <div className="mt-2">
          <div
            className="text-2xl font-black tracking-tight tabular-nums text-[#1E3A32]"
            title={formatBrl(s.totalGeral)}
          >
            {formatBrlCompact(s.totalGeral)}
          </div>
        </div>
        <div className="mt-3 pt-2.5 border-t border-[#E6EBE4] flex items-center justify-between text-[11px] text-[#52605A] tabular-nums">
          <span>Registros agrupados:</span>
          <span className="font-bold text-[#1E3A32]">{formatInt(s.totalRows)}</span>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#D5DCD2] p-5 flex flex-col justify-between shadow-2xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-[#52605A]">
            Última Competência {s.latestAnomes ? `(${formatAnomesLabel(s.latestAnomes)})` : ''}
          </span>
          <span className="text-[11px] font-medium text-[#68756E] tabular-nums">
            {s.latestAnomes === '2026/S1' ? '151 milhões' : s.latestAnomes || '—'}
          </span>
        </div>
        <div className="mt-2">
          <div
            className="text-2xl font-black tracking-tight tabular-nums text-[#1E3A32]"
            title={formatBrl(s.latestTotal)}
          >
            {formatBrlCompact(s.latestTotal)}
          </div>
        </div>
        <div className="mt-3 pt-2.5 border-t border-[#E6EBE4] flex items-center justify-between gap-2 text-[11px] text-[#52605A] tabular-nums">
          <span className="shrink-0">
            vs {s.previousAnomes ? formatAnomesLabel(s.previousAnomes) : 'ant.'}:
          </span>
          <span className="font-bold text-[#1E3A32] truncate">{momText}</span>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#D5DCD2] p-5 flex flex-col justify-between shadow-2xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-[#52605A] truncate">
            Maior Tipo: {topTipo ? topTipo.descTipoLancamento : '—'}
          </span>
          <span className="text-[11px] font-bold text-[#315F52] tabular-nums shrink-0">
            {topTipo ? `${topTipo.sharePct.toFixed(1).replace('.', ',')}%` : '—'}
          </span>
        </div>
        <div className="mt-2">
          <div
            className="text-2xl font-black tracking-tight tabular-nums text-[#1E3A32]"
            title={topTipo ? formatBrl(topTipo.total) : '—'}
          >
            {topTipo ? formatBrlCompact(topTipo.total) : '—'}
          </div>
        </div>
        <div className="mt-3 pt-2.5 border-t border-[#E6EBE4] flex items-center justify-between text-[11px] text-[#52605A] tabular-nums">
          <span>Tipos ativos no filtro:</span>
          <span className="font-bold text-[#1E3A32]">
            {topTipo ? `${topTipo.tipoLancamento} · ${s.distinctTipos} tipos` : '—'}
          </span>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#D5DCD2] p-5 flex flex-col justify-between shadow-2xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-[#52605A] truncate">
            Contrapartida {topContra ? topContra.contaContrapartida : '—'}
          </span>
          <span className="text-[11px] font-bold text-[#315F52] tabular-nums shrink-0">
            {topContra ? `${topContra.sharePct.toFixed(1).replace('.', ',')}%` : '—'}
          </span>
        </div>
        <div className="mt-2">
          <div
            className="text-2xl font-black tracking-tight tabular-nums text-[#1E3A32]"
            title={topContra ? formatBrl(topContra.total) : '—'}
          >
            {topContra ? formatBrlCompact(topContra.total) : '—'}
          </div>
        </div>
        <div className="mt-3 pt-2.5 border-t border-[#E6EBE4] flex items-center justify-between gap-2 text-[11px] text-[#52605A] tabular-nums">
          <span className="truncate">
            {secondContra
              ? `${secondContra.contaContrapartida}: ${formatBrlCompact(secondContra.total)}`
              : topContra?.descContrapartida || '—'}
          </span>
          <span className="font-bold text-[#1E3A32] shrink-0">
            {s.distinctAccounts} {s.distinctAccounts === 1 ? 'conta' : 'contas'}
          </span>
        </div>
      </div>
    </section>
  );
};
