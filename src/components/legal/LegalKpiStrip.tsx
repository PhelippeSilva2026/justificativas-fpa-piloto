import React from 'react';
import { LegalSummary } from '../../types/legal';
import {
  calcConsumptionPct,
  formatAnomesSelectionLabel,
  formatBrlCompact,
  formatInt,
  getDisponivelTone,
} from './legalFormatters';

const MONTH_SHORT_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

interface LegalKpiStripProps {
  summary: LegalSummary;
  maxActMonth: number;
  compareScope: 'ytd' | 'fy';
  anomesFilter: string;
  selectedMonthsCount?: number;
  hasFct102?: boolean;
}

export const LegalKpiStrip: React.FC<LegalKpiStripProps> = ({
  summary,
  maxActMonth,
  compareScope,
  anomesFilter,
  selectedMonthsCount = 0,
  hasFct102 = true,
}) => {
  const hasCustomPeriod = selectedMonthsCount > 0 && anomesFilter !== 'ALL';
  const refMonthShort = MONTH_SHORT_PT[Math.max(0, Math.min(11, maxActMonth - 1))] || 'Nov';

  const fct102Selected = hasCustomPeriod
    ? summary.fct102Total
    : compareScope === 'ytd'
      ? summary.fct102Ytd
      : summary.fct102Total;

  const actSelected = hasCustomPeriod
    ? summary.actTotal
    : compareScope === 'ytd'
      ? summary.actYtd
      : summary.actTotal;

  const disponivelSelected = hasCustomPeriod
    ? summary.disponivelFcstFy
    : compareScope === 'ytd'
      ? summary.disponivelFcstYtd
      : summary.disponivelFcstFy;

  const periodTag = hasCustomPeriod
    ? formatAnomesSelectionLabel(anomesFilter)
    : compareScope === 'ytd'
      ? `Jan–${refMonthShort}/26 (YTD)`
      : 'Jan–Dez/26 (FY)';

  const scopeSuffix = hasCustomPeriod ? 'Período' : compareScope.toUpperCase();

  const consumptionPct = calcConsumptionPct(actSelected, fct102Selected);
  const dispTone = getDisponivelTone(disponivelSelected, fct102Selected);
  const barRatio =
    consumptionPct === null ? 0 : Math.min(100, Math.max(0, consumptionPct));

  const bgtPeriodRef = hasCustomPeriod
    ? summary.bgtFy
    : compareScope === 'ytd'
      ? summary.bgtYtd
      : summary.bgtFy;

  return (
    <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {/* KPI 1: Forecast 2026 (FCST 10+2) + referência discreta de Budget abaixo */}
      <div className="bg-white border border-[#D5DCD2] rounded-2xl p-5 flex flex-col justify-between shadow-2xs">
        <div>
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-xs font-bold text-[#52605A]">
              Forecast 2026 (FCST 10+2)
            </span>
            <span className="text-[11px] font-medium text-[#68756E] tabular-nums truncate">
              {periodTag}
            </span>
          </div>
          <div className="text-2xl font-black text-[#1E3A32] tabular-nums tracking-tight mt-1">
            {hasFct102 ? formatBrlCompact(fct102Selected) : '—'}
          </div>
          {!hasFct102 && (
            <div className="text-[10px] text-[#68756E] mt-0.5">
              Sem linhas de FCST 10+2 para este recorte
            </div>
          )}
        </div>

        <div className="mt-3 pt-2.5 border-t border-[#E6EBE4] flex items-center justify-between gap-2 text-[11px] text-[#68756E]">
          <span className="truncate">
            Budget 2026 ({scopeSuffix}):{' '}
            <strong className="font-semibold text-[#52605A] tabular-nums">
              {formatBrlCompact(bgtPeriodRef)}
            </strong>
          </span>
          {!hasCustomPeriod && (
            <span className="tabular-nums shrink-0">
              {compareScope === 'ytd' ? 'FCST FY: ' : 'FCST YTD: '}
              <strong className="font-bold text-[#1E3A32]">
                {formatBrlCompact(
                  compareScope === 'ytd' ? summary.fct102Total : summary.fct102Ytd
                )}
              </strong>
            </span>
          )}
        </div>
      </div>

      {/* KPI 2: Realizado (ACTUAL 2026) */}
      <div className="bg-white border border-[#D5DCD2] rounded-2xl p-5 flex flex-col justify-between shadow-2xs">
        <div>
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-xs font-bold text-[#52605A]">
              Realizado (ACTUAL 2026)
            </span>
            <span className="text-[11px] font-medium text-[#68756E] tabular-nums">
              {formatInt(summary.actRows)} lançamentos
            </span>
          </div>
          <div className="text-2xl font-black text-[#1E3A32] tabular-nums tracking-tight mt-1">
            {formatBrlCompact(actSelected)}
          </div>
        </div>

        <div className="mt-3 pt-2.5 border-t border-[#E6EBE4] flex items-center justify-between gap-2 text-[11px] text-[#52605A]">
          <span>Consumo sobre FCST 10+2 ({scopeSuffix}):</span>
          <span className="font-bold text-[#1E3A32] tabular-nums">
            {consumptionPct !== null ? `${consumptionPct.toFixed(1).replace('.', ',')}%` : 'N/A'}
          </span>
        </div>
      </div>

      {/* KPI 3: Disponível (FCST 10+2 - Realizado) */}
      <div className="bg-white border border-[#D5DCD2] rounded-2xl p-5 flex flex-col justify-between shadow-2xs">
        <div>
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-xs font-bold text-[#52605A]">
              Disponível (FCST 10+2 − Realizado)
            </span>
            <span className={`text-[11px] font-bold ${dispTone.textClass}`}>
              {dispTone.label}
            </span>
          </div>
          <div className={`text-2xl font-black tabular-nums tracking-tight mt-1 ${dispTone.textClass}`}>
            {formatBrlCompact(disponivelSelected)}
          </div>
        </div>

        <div className="mt-3 pt-2.5 border-t border-[#E6EBE4]">
          <div className="flex items-center justify-between text-[11px] text-[#52605A] mb-1.5">
            {hasCustomPeriod ? (
              <span>
                FCST − Real no recorte:{' '}
                <strong className="text-[#1E3A32] tabular-nums">
                  {formatInt(summary.distinctCcs)} CCs
                </strong>
              </span>
            ) : (
              <span>
                {compareScope === 'ytd' ? 'Saldo FCST FY:' : 'Saldo FCST YTD:'}{' '}
                <strong className="text-[#1E3A32] tabular-nums">
                  {formatBrlCompact(
                    compareScope === 'ytd'
                      ? summary.disponivelFcstFy
                      : summary.disponivelFcstYtd
                  )}
                </strong>
              </span>
            )}
            <span className="tabular-nums text-[#68756E]">
              {consumptionPct !== null ? `${consumptionPct.toFixed(0)}% usado` : 'Sem FCST'}
            </span>
          </div>
          <svg
            viewBox="0 0 200 6"
            className="w-full h-1.5 block rounded-sm overflow-hidden"
            aria-hidden="true"
          >
            <rect x="0" y="0" width="200" height="6" rx="3" fill="#E6EBE4" />
            <rect
              x="0"
              y="0"
              width={Math.max(0, Math.min(200, (barRatio / 100) * 200))}
              height="6"
              rx="3"
              fill={dispTone.barFill}
            />
          </svg>
        </div>
      </div>
    </section>
  );
};
