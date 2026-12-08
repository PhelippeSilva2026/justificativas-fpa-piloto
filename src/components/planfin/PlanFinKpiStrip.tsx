import React from 'react';
import { PlanFinSummary } from '../../types/planFin';
import { formatAnomesSelectionLabel, parseAnomesMonthNums } from '../../utils/anomesRange';
import {
  PlanFinTargetScenarioKey,
  pickTargetScenarioPair,
  resolveFyForTarget,
  TARGET_SCENARIO_BY_KEY,
} from './planFinScenarios';

interface PlanFinKpiStripProps {
  summary: PlanFinSummary;
  refMonth: number;
  anomesFilter?: string;
  targetScenario: PlanFinTargetScenarioKey;
}

const MONTH_FULL_NAMES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

function formatMm(val: number): string {
  const safe = Number.isFinite(val) ? val / 1_000_000 : 0;
  return `R$ ${new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe)} MM`;
}

function formatSignedMm(val: number): string {
  const safe = Number.isFinite(val) ? val / 1_000_000 : 0;
  const prefix = safe > 0 ? '+' : '';
  return `${prefix}R$ ${new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe)} MM`;
}

function calcVarPct(actual: number, base: number): number | null {
  if (!Number.isFinite(base) || Math.abs(base) < 1) return null;
  return ((actual - base) / Math.abs(base)) * 100;
}

export const PlanFinKpiStrip: React.FC<PlanFinKpiStripProps> = ({
  summary,
  refMonth,
  anomesFilter,
  targetScenario,
}) => {
  const monthIdx = Math.max(0, Math.min(11, refMonth - 1));
  const monthName = MONTH_FULL_NAMES_PT[monthIdx] || 'Outubro';
  const selectedNums = parseAnomesMonthNums(anomesFilter);
  const periodTitle =
    anomesFilter === 'ALL'
      ? 'Ano Completo'
      : selectedNums.length > 1
        ? formatAnomesSelectionLabel(anomesFilter)
        : monthName;

  const targetMeta = TARGET_SCENARIO_BY_KEY[targetScenario];
  const targetPair = pickTargetScenarioPair(summary, targetScenario);

  const monthDiff = summary.actMonth - targetPair.monthVal;
  const monthPct = calcVarPct(summary.actMonth, targetPair.monthVal);
  const ytdDiff = summary.actYtd - targetPair.ytdVal;
  const ytdPct = calcVarPct(summary.actYtd, targetPair.ytdVal);

  const fy = resolveFyForTarget(summary, targetScenario);
  const fyDiff = fy.projVal - fy.baseVal;
  const fyPct = calcVarPct(fy.projVal, fy.baseVal);

  return (
    <section className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
      {/* Card 1: Período Selecionado — Realizado vs Cenário Escolhido */}
      <div className="bg-white border border-[#D5DCD2] rounded-xl px-4 py-2.5 flex flex-col justify-between gap-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#52605A]">
            OPEX {periodTitle} · Realizado
          </span>
          <span className="text-base font-semibold text-[#1E3A32] tabular-nums tracking-tight">
            {formatMm(summary.actMonth)}
          </span>
        </div>
        <div className="pt-1.5 border-t border-[#E6EBE4] flex items-center justify-between text-[11px] gap-2">
          <span className="text-[#52605A] tabular-nums">
            {targetMeta.label}:{' '}
            <span className="font-semibold text-[#1E3A32]">{formatMm(targetPair.monthVal)}</span>
          </span>
          <span
            className={`font-semibold tabular-nums ${
              monthDiff <= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {formatSignedMm(monthDiff)}
            {monthPct !== null ? ` (${monthPct > 0 ? '+' : ''}${monthPct.toFixed(1)}%)` : ''}
          </span>
        </div>
      </div>

      {/* Card 2: Acumulado YTD — Realizado vs Cenário Escolhido */}
      <div className="bg-white border border-[#D5DCD2] rounded-xl px-4 py-2.5 flex flex-col justify-between gap-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#52605A]">
            Acumulado YTD (Jan–{monthName.slice(0, 3)}) · Realizado
          </span>
          <span className="text-base font-semibold text-[#1E3A32] tabular-nums tracking-tight">
            {formatMm(summary.actYtd)}
          </span>
        </div>
        <div className="pt-1.5 border-t border-[#E6EBE4] flex items-center justify-between text-[11px] gap-2">
          <span className="text-[#52605A] tabular-nums">
            {targetMeta.label} YTD:{' '}
            <span className="font-semibold text-[#1E3A32]">{formatMm(targetPair.ytdVal)}</span>
          </span>
          <span
            className={`font-semibold tabular-nums ${
              ytdDiff <= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {formatSignedMm(ytdDiff)}
            {ytdPct !== null ? ` (${ytdPct > 0 ? '+' : ''}${ytdPct.toFixed(1)}%)` : ''}
          </span>
        </div>
      </div>

      {/* Card 3: Visão Anual 2026 */}
      <div className="bg-white border border-[#D5DCD2] rounded-xl px-4 py-2.5 flex flex-col justify-between gap-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#52605A]">
            Visão Anual 2026 · {fy.projLabel}
          </span>
          <span className="text-base font-semibold text-[#1E3A32] tabular-nums tracking-tight">
            {formatMm(fy.projVal)}
          </span>
        </div>
        <div className="pt-1.5 border-t border-[#E6EBE4] flex items-center justify-between text-[11px] gap-2">
          <span className="text-[#52605A] tabular-nums">
            {fy.baseLabel}:{' '}
            <span className="font-semibold text-[#1E3A32]">{formatMm(fy.baseVal)}</span>
          </span>
          <span
            className={`font-semibold tabular-nums ${
              fyDiff <= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {formatSignedMm(fyDiff)}
            {fyPct !== null ? ` (${fyPct > 0 ? '+' : ''}${fyPct.toFixed(1)}%)` : ''}
          </span>
        </div>
      </div>
    </section>
  );
};
