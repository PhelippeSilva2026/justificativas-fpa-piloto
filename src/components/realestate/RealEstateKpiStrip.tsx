import React from 'react';
import { RealEstateScenarioSummary, RealEstateSummary } from '../../types/realEstate';
import { formatBrlCompact, formatInt } from './realEstateFormatters';

interface RealEstateKpiStripProps {
  summary: RealEstateSummary | null;
  scenarioSummary: RealEstateScenarioSummary | null;
  isLoading: boolean;
}

function formatPctDelta(delta: number, base: number): string {
  if (!Number.isFinite(base) || Math.abs(base) < 0.01) return '—';
  const pct = (delta / Math.abs(base)) * 100;
  return `${pct > 0 ? '+' : ''}${pct.toFixed(1).replace('.', ',')}%`;
}

export const RealEstateKpiStrip: React.FC<RealEstateKpiStripProps> = ({
  summary,
  scenarioSummary,
  isLoading,
}) => {
  if (isLoading && !summary) {
    return (
      <section className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="bg-white rounded-2xl border border-[#D5DCD2] p-5 h-[126px] animate-pulse flex flex-col justify-between"
            >
              <div className="h-3 w-24 bg-[#E6EBE4] rounded" />
              <div className="h-7 w-40 bg-[#E6EBE4] rounded" />
              <div className="h-3 w-48 bg-[#F3F6F3] rounded" />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="bg-[#FAFBF9] rounded-xl border border-[#D5DCD2] px-4 py-3 h-[76px] animate-pulse flex flex-col justify-between"
            >
              <div className="h-3 w-20 bg-[#E6EBE4] rounded" />
              <div className="h-5 w-32 bg-[#E6EBE4] rounded" />
            </div>
          ))}
        </div>
      </section>
    );
  }

  const s = summary || {
    totalRows: 0,
    netTotal: 0,
    grossCost: 0,
    grossCredit: 0,
    distinctContracts: 0,
    distinctStations: 0,
    distinctUfs: 0,
    distinctCountries: 0,
    distinctCostCenters: 0,
    distinctSuppliers: 0,
    rowsWithContract: 0,
    rowsWithStation: 0,
    rowsWithRegisteredUf: 0,
    valueWithContract: 0,
  };

  const sc = scenarioSummary || {
    bgt26: 0,
    act26: s.netTotal,
    fct48: 0,
    fct84: 0,
    fct102: 0,
    hasFct102: false,
  };

  const variacao = sc.act26 - sc.bgt26;
  const isFavorable = variacao >= 0;
  const varPct = formatPctDelta(variacao, sc.bgt26);

  const fcstCards = [
    { label: 'Fcst 4+8', value: sc.fct48, available: true },
    { label: 'Fcst 8+4', value: sc.fct84, available: true },
    { label: 'Fcst 10+2', value: sc.fct102, available: sc.hasFct102 },
  ];

  return (
    <section className="space-y-3">
      {/* Linha principal: Budget, Realizado e Variação */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-[#D5DCD2] p-5 flex flex-col justify-between shadow-2xs">
          <div className="text-xs font-bold text-[#52605A]">Budget</div>
          <div className="mt-2">
            <div className="text-2xl font-black tracking-tight tabular-nums text-[#1E3A32]">
              {formatBrlCompact(sc.bgt26)}
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-[#E6EBE4] flex items-center justify-between text-[11px] text-[#52605A] tabular-nums">
            <span>Budget 2026</span>
            <span className="font-bold text-[#1E3A32]">Base Orçada</span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#D5DCD2] p-5 flex flex-col justify-between shadow-2xs">
          <div className="text-xs font-bold text-[#52605A]">Realizado</div>
          <div className="mt-2">
            <div
              className={`text-2xl font-black tracking-tight tabular-nums ${
                sc.act26 > 0 ? 'text-emerald-700' : 'text-[#1E3A32]'
              }`}
            >
              {formatBrlCompact(sc.act26)}
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-[#E6EBE4] flex items-center justify-between text-[11px] text-[#52605A] tabular-nums">
            <span>ACTUAL 2026</span>
            <span className="font-bold text-[#1E3A32]">{formatInt(s.totalRows)} linhas</span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#D5DCD2] p-5 flex flex-col justify-between shadow-2xs">
          <div className="text-xs font-bold text-[#52605A]">Variação</div>
          <div className="mt-2">
            <div
              className={`text-2xl font-black tracking-tight tabular-nums ${
                isFavorable ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {variacao > 0 ? '+' : ''}
              {formatBrlCompact(variacao)}
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-[#E6EBE4] flex items-center justify-between text-[11px] text-[#52605A] tabular-nums">
            <span>Realizado − Budget</span>
            <span className={`font-bold ${isFavorable ? 'text-emerald-700' : 'text-rose-700'}`}>
              {isFavorable ? 'Favorável' : 'Desfavorável'} · {varPct}
            </span>
          </div>
        </div>
      </div>

      {/* Linha inferior: cards menores de FCST */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {fcstCards.map((card) => {
          const deltaBgt = card.value - sc.bgt26;
          const cardFav = deltaBgt >= 0;
          return (
            <div
              key={card.label}
              className="bg-[#FAFBF9] rounded-xl border border-[#D5DCD2] px-4 py-3 flex items-center justify-between gap-3"
            >
              <div>
                <div className="text-[11px] font-bold text-[#52605A]">{card.label}</div>
                <div className="mt-0.5 text-lg font-extrabold tracking-tight tabular-nums text-[#1E3A32]">
                  {card.available ? formatBrlCompact(card.value) : '—'}
                </div>
              </div>
              <div className="text-right tabular-nums text-[11px]">
                {card.available ? (
                  <>
                    <div className="text-[#68756E]">Δ vs Budget</div>
                    <div className={`font-bold ${cardFav ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {deltaBgt > 0 ? '+' : ''}
                      {formatBrlCompact(deltaBgt)}
                    </div>
                  </>
                ) : (
                  <div className="text-[#68756E]">Sem filtro sub-razão</div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
