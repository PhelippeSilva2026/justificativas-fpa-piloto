import React from 'react';
import { B2bHrMode, B2bSummary } from '../../types/b2b';
import {
  calcConsumptionPct,
  formatBrlCompact,
  formatInt,
  formatPctDelta,
} from './b2bFormatters';

interface B2bKpiStripProps {
  summary: B2bSummary | null;
  maxActMonth: number;
  compareScope: 'ytd' | 'fy';
  hasFct102: boolean;
  hrMode: B2bHrMode;
  onChangeHrMode: (mode: B2bHrMode) => void;
  isLoading: boolean;
}

export const B2bKpiStrip: React.FC<B2bKpiStripProps> = ({
  summary,
  maxActMonth,
  compareScope,
  hasFct102,
  hrMode,
  onChangeHrMode,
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
    actRows: 0,
    bgtFy: 0,
    bgtYtd: 0,
    bgtMonth: 0,
    actTotal: 0,
    actYtd: 0,
    actMonth: 0,
    variacaoYtd: 0,
    variacaoFy: 0,
    fct48Total: 0,
    fct84Total: 0,
    fct84Ytd: 0,
    fct102Total: 0,
    fct102Ytd: 0,
    hrBgtTotal: 0,
    hrActTotal: 0,
    nonHrBgtTotal: 0,
    nonHrActTotal: 0,
    distinctCcs: 0,
    activeCcsCount: 0,
    distinctSuppliers: 0,
    distinctAccounts: 0,
  };

  const bgtValue = compareScope === 'ytd' ? s.bgtYtd : s.bgtFy;
  const actValue = compareScope === 'ytd' ? s.actYtd : s.actTotal;
  const variacao = bgtValue - actValue;
  const isFavorable = variacao >= 0;
  const consumptionPct = calcConsumptionPct(actValue, bgtValue);
  // Economia positiva sobre orçamento (BGT - Real)
  const varPct = formatPctDelta(variacao, bgtValue);

  const fcstCards = [
    { label: 'Fcst 4+8', value: s.fct48Total, available: true },
    { label: 'Fcst 8+4', value: s.fct84Total, available: true },
    { label: 'Fcst 10+2', value: s.fct102Total, available: hasFct102 },
  ];

  return (
    <section className="space-y-3">
      {/* Linha principal: Budget, Realizado e Variação */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-[#D5DCD2] p-5 flex flex-col justify-between shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#52605A]">
              Budget ({compareScope === 'ytd' ? `YTD Jan–Mês ${maxActMonth}` : 'FY 2026'})
            </span>
            <span className="text-[11px] font-medium text-[#68756E] tabular-nums">
              {s.activeCcsCount}/{s.distinctCcs} CCs ativos
            </span>
          </div>
          <div className="mt-2">
            <div className="text-2xl font-black tracking-tight tabular-nums text-[#1E3A32]">
              {formatBrlCompact(bgtValue)}
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-[#E6EBE4] flex items-center justify-between text-[11px] text-[#52605A] tabular-nums">
            <span>{compareScope === 'ytd' ? 'BGT FY 2026:' : 'BGT YTD:'}</span>
            <span className="font-bold text-[#1E3A32]">
              {formatBrlCompact(compareScope === 'ytd' ? s.bgtFy : s.bgtYtd)}
            </span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#D5DCD2] p-5 flex flex-col justify-between shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#52605A]">Realizado (ACTUAL 2026)</span>
            <span className="text-[11px] font-medium text-[#68756E] tabular-nums">
              {formatInt(s.actRows)} lançamentos
            </span>
          </div>
          <div className="mt-2">
            <div className="text-2xl font-black tracking-tight tabular-nums text-[#1E3A32]">
              {formatBrlCompact(actValue)}
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-[#E6EBE4] flex items-center justify-between text-[11px] text-[#52605A] tabular-nums">
            <span>Consumo sobre BGT ({compareScope.toUpperCase()}):</span>
            <span className="font-bold text-[#1E3A32]">
              {consumptionPct !== null ? `${consumptionPct.toFixed(1).replace('.', ',')}%` : '—'}
            </span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#D5DCD2] p-5 flex flex-col justify-between shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#52605A]">Variação (Budget − Realizado)</span>
            <span className={`text-[11px] font-bold ${isFavorable ? 'text-emerald-700' : 'text-rose-700'}`}>
              {isFavorable ? 'Disponível' : 'Acima do BGT'}
            </span>
          </div>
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
            <span>Saldo {compareScope.toUpperCase()}</span>
            <span className={`font-bold ${isFavorable ? 'text-emerald-700' : 'text-rose-700'}`}>
              {isFavorable ? 'Favorável' : 'Desfavorável'} · {varPct}
            </span>
          </div>
        </div>
      </div>

      {/* Linha inferior: cards menores de FCST */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {fcstCards.map((card) => {
          const deltaVsBgt = s.bgtFy - card.value;
          const cardFav = deltaVsBgt >= 0;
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
                    <div className="text-[#68756E]">Δ vs BGT FY</div>
                    <div className={`font-bold ${cardFav ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {deltaVsBgt > 0 ? '+' : ''}
                      {formatBrlCompact(deltaVsBgt)}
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

      {/* Nota analítica de composição RH vs Gerenciável */}
      <div className="bg-white border border-[#D5DCD2] rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#52605A]">
        <div className="tabular-nums">
          <span className="font-bold text-[#1E3A32]">Composição da carteira:</span>{' '}
          <span>
            Folha/RH: BGT <strong className="text-[#1E3A32]">{formatBrlCompact(s.hrBgtTotal)}</strong> (alocado em BR01936605) · Realizado{' '}
            <strong className="text-[#1E3A32]">{formatBrlCompact(s.hrActTotal)}</strong> (alocado em BR01936101/6602)
          </span>
          <span className="mx-2 text-[#B5C4B2]">|</span>
          <span>
            OPEX sem RH: BGT <strong className="text-[#1E3A32]">{formatBrlCompact(s.nonHrBgtTotal)}</strong> · Realizado{' '}
            <strong className="text-[#1E3A32]">{formatBrlCompact(s.nonHrActTotal)}</strong>
          </span>
        </div>

        <button
          type="button"
          onClick={() => onChangeHrMode(hrMode === 'exclude_hr' ? 'all' : 'exclude_hr')}
          className="text-xs font-bold text-[#315F52] hover:text-[#1E3A32] underline underline-offset-2 cursor-pointer whitespace-nowrap"
        >
          {hrMode === 'exclude_hr' ? 'Voltar para visão Com RH' : 'Isolar OPEX sem RH'}
        </button>
      </div>
    </section>
  );
};
