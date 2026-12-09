import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MessageSquareText } from 'lucide-react';
import {
  PlanFinFilterState,
  PlanFinJustificationBucket,
  PlanFinJustificationItem,
  PlanFinJustificationsPayload,
  PlanFinPacoteRow,
} from '../../types/planFin';
import { formatAnomesSelectionLabel, parseAnomesMonthNums } from '../../utils/anomesRange';
import {
  PLAN_FIN_TARGET_SCENARIOS,
  PlanFinTargetScenarioKey,
  pickTargetScenarioPair,
  TARGET_SCENARIO_BY_KEY,
} from './planFinScenarios';
import {
  ActiveJustificationHover,
  PlanFinJustificationPopover,
} from './PlanFinJustificationPopover';

interface PlanFinMatrixProps {
  packages: PlanFinPacoteRow[];
  refMonth: number;
  filters: PlanFinFilterState;
  targetScenario: PlanFinTargetScenarioKey;
  justifications?: PlanFinJustificationsPayload | null;
  onChangeTargetScenario: (scenario: PlanFinTargetScenarioKey) => void;
  onSelectFilter: (patch: Partial<PlanFinFilterState>) => void;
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

function normJustKey(value: unknown): string {
  return String(value || '').trim().toLowerCase();
}

function sortJustItems(items: PlanFinJustificationItem[]): PlanFinJustificationItem[] {
  return [...items].sort((a, b) => {
    const absDiff = Math.abs(b.opexValue) - Math.abs(a.opexValue);
    if (Math.abs(absDiff) > 0.01) return absDiff;
    const aHas = a.justification.length > 0 ? 1 : 0;
    const bHas = b.justification.length > 0 ? 1 : 0;
    if (bHas !== aHas) return bHas - aHas;
    return a.name.localeCompare(b.name, 'pt-BR');
  });
}

function mergeJustificationBuckets(
  buckets: Array<PlanFinJustificationBucket | undefined>
): PlanFinJustificationBucket {
  const monthItems: PlanFinJustificationItem[] = [];
  const ytdItems: PlanFinJustificationItem[] = [];
  for (const b of buckets) {
    if (!b) continue;
    monthItems.push(...b.monthItems);
    ytdItems.push(...b.ytdItems);
  }
  return {
    monthItems: sortJustItems(monthItems),
    ytdItems: sortJustItems(ytdItems),
  };
}

function formatMoney(value: number, unit: 'mm' | 'brl'): string {
  const safe = Number.isFinite(value) ? value : 0;
  if (unit === 'mm') {
    const mm = safe / 1_000_000;
    return new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(mm);
  }
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  }).format(safe);
}

function calcVarPct(realVal: number, baseVal: number): number | null {
  if (!Number.isFinite(baseVal) || Math.abs(baseVal) < 1) return null;
  return ((realVal - baseVal) / Math.abs(baseVal)) * 100;
}

function OpexStatusDot({
  realVal,
  baseVal,
}: {
  realVal: number;
  baseVal: number;
}) {
  const diff = realVal - baseVal;
  let fill = '#94A39D';
  let label = 'Sem base';
  if (Math.abs(baseVal) >= 1 || Math.abs(realVal) >= 1) {
    if (diff <= 0) {
      fill = '#16A34A';
      label = 'Dentro ou abaixo da base';
    } else {
      fill = '#DC2626';
      label = 'Acima da base';
    }
  }
  return (
    <svg
      width="11"
      height="11"
      viewBox="0 0 11 11"
      className="shrink-0"
      role="img"
      aria-label={label}
    >
      <title>{label}</title>
      <circle
        cx="5.5"
        cy="5.5"
        r="4.5"
        fill={fill}
        stroke="#1E3A32"
        strokeOpacity="0.25"
        strokeWidth="1"
      />
    </svg>
  );
}

export const PlanFinMatrix: React.FC<PlanFinMatrixProps> = ({
  packages,
  refMonth,
  filters,
  targetScenario,
  justifications,
  onChangeTargetScenario,
  onSelectFilter,
}) => {
  const [unit, setUnit] = useState<'mm' | 'brl'>('mm');
  const [expandedPkgKeys, setExpandedPkgKeys] = useState<Record<string, boolean>>({});
  const [expandedSubKeys, setExpandedSubKeys] = useState<Record<string, boolean>>({});
  const [activeHover, setActiveHover] = useState<ActiveJustificationHover | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  // Por padrão, abre os pacotes (Nível 3 -> Nível 4) igual à visão executiva
  useEffect(() => {
    setExpandedPkgKeys((prev) => {
      if (Object.keys(prev).length > 0) return prev;
      const initial: Record<string, boolean> = {};
      packages.forEach((p) => {
        initial[p.key] = true;
      });
      return initial;
    });
  }, [packages]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveHover(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const cancelCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const scheduleCloseHover = useCallback(() => {
    cancelCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setActiveHover(null);
    }, 150);
  }, [cancelCloseTimer]);

  const monthIdx = Math.max(0, Math.min(11, refMonth - 1));
  const monthFullUpper = (MONTH_FULL_NAMES_PT[monthIdx] || 'Outubro').toUpperCase();
  const monthShort = MONTH_SHORT_PT[monthIdx] || 'Out';
  const selectedNums = parseAnomesMonthNums(filters.anomes);
  const periodHeaderUpper =
    filters.anomes === 'ALL'
      ? 'ANO COMPLETO'
      : selectedNums.length > 1
        ? `PERÍODO (${selectedNums.length}M)`
        : monthFullUpper;
  const periodRefLabel =
    filters.anomes === 'ALL'
      ? 'Ano Completo/26'
      : selectedNums.length > 1
        ? formatAnomesSelectionLabel(filters.anomes)
        : `${monthShort}/26`;
  const ytdPeriodLabel = `${monthShort}/26`;
  const unitSuffix = unit === 'mm' ? 'R$MM' : 'R$';

  const baseShortHeader = TARGET_SCENARIO_BY_KEY[targetScenario].shortHeader;

  const getClassifBucket = useCallback(
    (pacote: string, subPacote: string, classificacao: string): PlanFinJustificationBucket | undefined => {
      if (!justifications) return undefined;
      return justifications.byClassif[
        `${normJustKey(pacote)}::${normJustKey(subPacote)}::${normJustKey(classificacao)}`
      ];
    },
    [justifications]
  );

  const getSubBucket = useCallback(
    (pacote: string, subPacote: string): PlanFinJustificationBucket | undefined => {
      if (!justifications) return undefined;
      return justifications.bySubPacote[`${normJustKey(pacote)}::${normJustKey(subPacote)}`];
    },
    [justifications]
  );

  const getPkgBucket = useCallback(
    (pkg: PlanFinPacoteRow): PlanFinJustificationBucket | undefined => {
      if (!justifications) return undefined;
      if (filters.subPacote !== 'ALL' && pkg.subPackages.length > 0) {
        return mergeJustificationBuckets(
          pkg.subPackages.map((sub) => getSubBucket(pkg.pacote, sub.subPacote))
        );
      }
      return justifications.byPacote[normJustKey(pkg.pacote)];
    },
    [justifications, filters.subPacote, getSubBucket]
  );

  const totalBucket = useMemo(
    () => mergeJustificationBuckets(packages.map((pkg) => getPkgBucket(pkg))),
    [packages, getPkgBucket]
  );

  const openJustificationHover = useCallback(
    (
      e: React.MouseEvent<HTMLElement>,
      params: {
        levelLabel: string;
        rowTitle: string;
        mode: 'month' | 'ytd';
        bucket?: PlanFinJustificationBucket;
      }
    ) => {
      if (!justifications) return;
      cancelCloseTimer();
      const rect = e.currentTarget.getBoundingClientRect();
      const items =
        params.mode === 'ytd'
          ? params.bucket?.ytdItems || []
          : params.bucket?.monthItems || [];
      setActiveHover({
        levelLabel: params.levelLabel,
        rowTitle: params.rowTitle,
        mode: params.mode,
        periodLabel: params.mode === 'ytd' ? ytdPeriodLabel : periodRefLabel,
        items,
        anchorRect: {
          top: rect.top,
          bottom: rect.bottom,
          left: rect.left,
          right: rect.right,
        },
      });
    },
    [justifications, cancelCloseTimer, ytdPeriodLabel, periodRefLabel]
  );

  const totals = useMemo(() => {
    return packages.reduce(
      (acc, p) => {
        const basePair = pickTargetScenarioPair(p, targetScenario);
        return {
          baseMonth: acc.baseMonth + basePair.monthVal,
          realMonth: acc.realMonth + p.actMonth,
          baseYtd: acc.baseYtd + basePair.ytdVal,
          realYtd: acc.realYtd + p.actYtd,
        };
      },
      { baseMonth: 0, realMonth: 0, baseYtd: 0, realYtd: 0 }
    );
  }, [packages, targetScenario]);

  const allPkgsExpanded = useMemo(
    () => packages.length > 0 && packages.every((p) => expandedPkgKeys[p.key]),
    [packages, expandedPkgKeys]
  );

  const handleExpandPackagesOnly = () => {
    const next: Record<string, boolean> = {};
    packages.forEach((p) => {
      next[p.key] = true;
    });
    setExpandedPkgKeys(next);
    setExpandedSubKeys({});
  };

  const handleToggleAll = () => {
    if (allPkgsExpanded) {
      setExpandedPkgKeys({});
      setExpandedSubKeys({});
    } else {
      handleExpandPackagesOnly();
    }
  };

  const togglePkg = (key: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedPkgKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleSub = (key: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedSubKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const totalVarMonth = totals.realMonth - totals.baseMonth;
  const totalVarMonthPct = calcVarPct(totals.realMonth, totals.baseMonth);
  const totalVarYtd = totals.realYtd - totals.baseYtd;
  const totalVarYtdPct = calcVarPct(totals.realYtd, totals.baseYtd);

  return (
    <section className="bg-white border border-[#D5DCD2] shadow-xs rounded-2xl p-4 sm:p-5">
      {/* Barra de controle da matriz */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#52605A] whitespace-nowrap">
            Realizado vs:
          </span>
          <div className="inline-flex flex-wrap items-center p-1 bg-[#F3F6F3] border border-[#D5DCD2] rounded-xl gap-0.5">
            {PLAN_FIN_TARGET_SCENARIOS.map((sc) => (
              <button
                key={sc.key}
                type="button"
                onClick={() => onChangeTargetScenario(sc.key)}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  targetScenario === sc.key
                    ? 'bg-[#315F52] text-white'
                    : 'text-[#52605A] hover:text-[#1E3A32]'
                }`}
              >
                {sc.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold text-[#52605A] whitespace-nowrap">
            Ref: {periodRefLabel} · YTD Jan–{monthShort}
          </span>

          <div className="inline-flex items-center p-0.5 bg-[#F3F6F3] border border-[#D5DCD2] rounded-lg">
            <button
              type="button"
              onClick={() => setUnit('mm')}
              className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                unit === 'mm' ? 'bg-[#315F52] text-white' : 'text-[#52605A] hover:text-[#1E3A32]'
              }`}
            >
              R$ MM
            </button>
            <button
              type="button"
              onClick={() => setUnit('brl')}
              className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                unit === 'brl' ? 'bg-[#315F52] text-white' : 'text-[#52605A] hover:text-[#1E3A32]'
              }`}
            >
              R$ Exato
            </button>
          </div>

          <button
            type="button"
            onClick={handleToggleAll}
            className="px-2.5 py-1.5 text-[11px] font-bold text-[#1E3A32] bg-[#FAFBF9] hover:bg-[#F3F6F3] border border-[#D5DCD2] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {allPkgsExpanded ? 'Recolher tudo' : 'Expandir pacotes'}
          </button>
        </div>
      </div>

      {/* Tabela Hierárquica Executiva (Pacote -> Sub Pacote -> Classificação FP&A) */}
      <div className="overflow-x-auto border border-[#D5DCD2] rounded-xl">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-[#1E3A32] text-white text-[11px] font-bold tracking-tight uppercase whitespace-nowrap">
              <th className="py-2.5 px-3 min-w-[270px]">PACOTES (N3 ▸ N4)</th>
              <th className="py-2 px-3 text-right">
                <div>{baseShortHeader} {periodHeaderUpper}</div>
                <div className="text-[9px] font-medium text-white/70">({unitSuffix})</div>
              </th>
              <th className="py-2 px-3 text-right">
                <div>REAL {periodHeaderUpper}</div>
                <div className="text-[9px] font-medium text-white/70">({unitSuffix})</div>
              </th>
              <th className="py-2 px-3 text-right bg-[#27493F]">
                <div>REAL X {baseShortHeader}</div>
                <div className="text-[9px] font-medium text-white/70">({unitSuffix})</div>
              </th>
              <th className="py-2 px-3 text-right bg-[#27493F]">
                <div>REAL X {baseShortHeader} %</div>
                <div className="text-[9px] font-medium text-white/70">{periodHeaderUpper}</div>
              </th>
              <th className="py-2 px-3 text-right border-l border-white/15">
                <div>{baseShortHeader} ACUM</div>
                <div className="text-[9px] font-medium text-white/70">({unitSuffix})</div>
              </th>
              <th className="py-2 px-3 text-right">
                <div>REAL ACUM</div>
                <div className="text-[9px] font-medium text-white/70">({unitSuffix})</div>
              </th>
              <th className="py-2 px-3 text-right bg-[#27493F]">
                <div>REAL X {baseShortHeader} YTD</div>
                <div className="text-[9px] font-medium text-white/70">({unitSuffix})</div>
              </th>
              <th className="py-2 px-3 text-right bg-[#27493F]">
                <div>REAL X {baseShortHeader} YTD %</div>
                <div className="text-[9px] font-medium text-white/70">YTD</div>
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#E6EBE4]">
            {packages.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-8 text-center text-[#68756E]">
                  Nenhum pacote OPEX encontrado para os filtros selecionados.
                </td>
              </tr>
            ) : (
              packages.map((pkg) => {
                const pkgExpanded = !!expandedPkgKeys[pkg.key];
                const pkgSelected = filters.pacote === pkg.filterValue;
                const pkgBase = pickTargetScenarioPair(pkg, targetScenario);
                const pkgDiffMonth = pkg.actMonth - pkgBase.monthVal;
                const pkgPctMonth = calcVarPct(pkg.actMonth, pkgBase.monthVal);
                const pkgDiffYtd = pkg.actYtd - pkgBase.ytdVal;
                const pkgPctYtd = calcVarPct(pkg.actYtd, pkgBase.ytdVal);
                const pkgBucket = getPkgBucket(pkg);
                const pkgHasMonthJust = (pkgBucket?.monthItems.length || 0) > 0;
                const pkgHasYtdJust = (pkgBucket?.ytdItems.length || 0) > 0;

                return (
                  <React.Fragment key={pkg.key}>
                    {/* Nível 1: Pacote (NIVEL_3) */}
                    <tr
                      onClick={() =>
                        onSelectFilter({
                          pacote: pkgSelected ? 'ALL' : pkg.filterValue,
                          subPacote: 'ALL',
                        })
                      }
                      className={`cursor-pointer transition-colors ${
                        pkgSelected
                          ? 'bg-[#DCE8E1] font-bold'
                          : 'bg-[#F3F6F3] hover:bg-[#EBF2EE] font-bold'
                      }`}
                    >
                      <td className="py-2 px-3 text-[#1E3A32]">
                        <div className="flex items-center gap-2">
                          {pkg.subPackages.length > 0 ? (
                            <button
                              type="button"
                              onClick={(e) => togglePkg(pkg.key, e)}
                              aria-label={
                                pkgExpanded ? `Recolher ${pkg.pacote}` : `Expandir ${pkg.pacote}`
                              }
                              className="w-4 h-4 rounded-[3px] border border-[#B5C4B2] bg-white hover:bg-[#EBF2EE] text-[#315F52] flex items-center justify-center text-[11px] font-extrabold leading-none shrink-0 cursor-pointer"
                            >
                              {pkgExpanded ? '−' : '+'}
                            </button>
                          ) : (
                            <span className="w-4 h-4 shrink-0" />
                          )}
                          <span className="truncate max-w-[260px]" title={pkg.pacote}>
                            {pkg.pacote}
                          </span>
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums text-[#1E3A32]">
                        {formatMoney(pkgBase.monthVal, unit)}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums text-[#1E3A32]">
                        {formatMoney(pkg.actMonth, unit)}
                      </td>
                      <td
                        onMouseEnter={(e) =>
                          openJustificationHover(e, {
                            levelLabel: 'Pacote (N3)',
                            rowTitle: pkg.pacote,
                            mode: 'month',
                            bucket: pkgBucket,
                          })
                        }
                        onMouseLeave={scheduleCloseHover}
                        className={`py-2 px-3 text-right tabular-nums bg-[#EAEFEA]/70 ${
                          pkgDiffMonth <= 0 ? 'text-emerald-700' : 'text-rose-700'
                        } ${pkgHasMonthJust ? 'hover:bg-[#DCE8E1]' : ''}`}
                      >
                        <span
                          className={`inline-flex items-center justify-end gap-1 ${
                            pkgHasMonthJust
                              ? 'underline decoration-dotted decoration-current/60 underline-offset-4'
                              : ''
                          }`}
                        >
                          {pkgHasMonthJust && <MessageSquareText className="w-3 h-3 opacity-60 shrink-0" />}
                          <span>{formatMoney(pkgDiffMonth, unit)}</span>
                        </span>
                      </td>
                      <td
                        onMouseEnter={(e) =>
                          openJustificationHover(e, {
                            levelLabel: 'Pacote (N3)',
                            rowTitle: pkg.pacote,
                            mode: 'month',
                            bucket: pkgBucket,
                          })
                        }
                        onMouseLeave={scheduleCloseHover}
                        className="py-2 px-3 text-right tabular-nums bg-[#EAEFEA]/70"
                      >
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <span className="text-[#1E3A32]">
                            {pkgPctMonth !== null ? `${pkgPctMonth.toFixed(0)}%` : '—'}
                          </span>
                          <OpexStatusDot realVal={pkg.actMonth} baseVal={pkgBase.monthVal} />
                        </div>
                      </td>

                      <td className="py-2 px-3 text-right tabular-nums text-[#1E3A32] border-l border-[#D5DCD2]">
                        {formatMoney(pkgBase.ytdVal, unit)}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums text-[#1E3A32]">
                        {formatMoney(pkg.actYtd, unit)}
                      </td>
                      <td
                        onMouseEnter={(e) =>
                          openJustificationHover(e, {
                            levelLabel: 'Pacote (N3)',
                            rowTitle: pkg.pacote,
                            mode: 'ytd',
                            bucket: pkgBucket,
                          })
                        }
                        onMouseLeave={scheduleCloseHover}
                        className={`py-2 px-3 text-right tabular-nums bg-[#EAEFEA]/70 ${
                          pkgDiffYtd <= 0 ? 'text-emerald-700' : 'text-rose-700'
                        } ${pkgHasYtdJust ? 'hover:bg-[#DCE8E1]' : ''}`}
                      >
                        <span
                          className={`inline-flex items-center justify-end gap-1 ${
                            pkgHasYtdJust
                              ? 'underline decoration-dotted decoration-current/60 underline-offset-4'
                              : ''
                          }`}
                        >
                          {pkgHasYtdJust && <MessageSquareText className="w-3 h-3 opacity-60 shrink-0" />}
                          <span>{formatMoney(pkgDiffYtd, unit)}</span>
                        </span>
                      </td>
                      <td
                        onMouseEnter={(e) =>
                          openJustificationHover(e, {
                            levelLabel: 'Pacote (N3)',
                            rowTitle: pkg.pacote,
                            mode: 'ytd',
                            bucket: pkgBucket,
                          })
                        }
                        onMouseLeave={scheduleCloseHover}
                        className="py-2 px-3 text-right tabular-nums bg-[#EAEFEA]/70"
                      >
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <span className="text-[#1E3A32]">
                            {pkgPctYtd !== null ? `${pkgPctYtd.toFixed(0)}%` : '—'}
                          </span>
                          <OpexStatusDot realVal={pkg.actYtd} baseVal={pkgBase.ytdVal} />
                        </div>
                      </td>
                    </tr>

                    {/* Nível 2: Sub Pacote (NIVEL_4) */}
                    {pkgExpanded &&
                      pkg.subPackages.map((sub) => {
                        const subExpanded = !!expandedSubKeys[sub.key];
                        const subSelected = filters.subPacote === sub.filterValue;
                        const subBase = pickTargetScenarioPair(sub, targetScenario);
                        const subDiffMonth = sub.actMonth - subBase.monthVal;
                        const subPctMonth = calcVarPct(sub.actMonth, subBase.monthVal);
                        const subDiffYtd = sub.actYtd - subBase.ytdVal;
                        const subPctYtd = calcVarPct(sub.actYtd, subBase.ytdVal);
                        const subBucket = getSubBucket(pkg.pacote, sub.subPacote);
                        const subHasMonthJust = (subBucket?.monthItems.length || 0) > 0;
                        const subHasYtdJust = (subBucket?.ytdItems.length || 0) > 0;

                        return (
                          <React.Fragment key={sub.key}>
                            <tr
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectFilter({
                                  pacote: pkg.filterValue,
                                  subPacote: subSelected ? 'ALL' : sub.filterValue,
                                });
                              }}
                              className={`cursor-pointer transition-colors text-[11px] ${
                                subSelected
                                  ? 'bg-[#EBF2EE] font-semibold'
                                  : 'bg-white hover:bg-[#FAFBF9]'
                              }`}
                            >
                              <td className="py-1.5 pl-7 pr-3 text-[#374740]">
                                <div className="flex items-center gap-2">
                                  {sub.classifications.length > 0 ? (
                                    <button
                                      type="button"
                                      onClick={(e) => toggleSub(sub.key, e)}
                                      aria-label={
                                        subExpanded
                                          ? `Recolher ${sub.subPacote}`
                                          : `Expandir ${sub.subPacote}`
                                      }
                                      className="w-4 h-4 rounded-[3px] border border-[#C6D2C3] bg-[#FAFBF9] hover:bg-[#EBF2EE] text-[#315F52] flex items-center justify-center text-[10px] font-bold leading-none shrink-0 cursor-pointer"
                                    >
                                      {subExpanded ? '−' : '+'}
                                    </button>
                                  ) : (
                                    <span className="w-4 h-4 shrink-0" />
                                  )}
                                  <span className="truncate max-w-[240px]" title={sub.subPacote}>
                                    {sub.subPacote}
                                  </span>
                                </div>
                              </td>
                              <td className="py-1.5 px-3 text-right tabular-nums text-[#52605A]">
                                {formatMoney(subBase.monthVal, unit)}
                              </td>
                              <td className="py-1.5 px-3 text-right tabular-nums text-[#1E3A32] font-medium">
                                {formatMoney(sub.actMonth, unit)}
                              </td>
                              <td
                                onMouseEnter={(e) =>
                                  openJustificationHover(e, {
                                    levelLabel: 'Sub Pacote (N4)',
                                    rowTitle: sub.subPacote,
                                    mode: 'month',
                                    bucket: subBucket,
                                  })
                                }
                                onMouseLeave={scheduleCloseHover}
                                className={`py-1.5 px-3 text-right tabular-nums font-medium bg-[#F4F6F4]/80 ${
                                  subDiffMonth <= 0 ? 'text-emerald-700' : 'text-rose-700'
                                } ${subHasMonthJust ? 'hover:bg-[#E4EFE9]' : ''}`}
                              >
                                <span
                                  className={`inline-flex items-center justify-end gap-1 ${
                                    subHasMonthJust
                                      ? 'underline decoration-dotted decoration-current/60 underline-offset-4'
                                      : ''
                                  }`}
                                >
                                  {subHasMonthJust && (
                                    <MessageSquareText className="w-2.5 h-2.5 opacity-60 shrink-0" />
                                  )}
                                  <span>{formatMoney(subDiffMonth, unit)}</span>
                                </span>
                              </td>
                              <td
                                onMouseEnter={(e) =>
                                  openJustificationHover(e, {
                                    levelLabel: 'Sub Pacote (N4)',
                                    rowTitle: sub.subPacote,
                                    mode: 'month',
                                    bucket: subBucket,
                                  })
                                }
                                onMouseLeave={scheduleCloseHover}
                                className="py-1.5 px-3 text-right tabular-nums bg-[#F4F6F4]/80"
                              >
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <span className="text-[#52605A]">
                                    {subPctMonth !== null ? `${subPctMonth.toFixed(0)}%` : '—'}
                                  </span>
                                  <OpexStatusDot
                                    realVal={sub.actMonth}
                                    baseVal={subBase.monthVal}
                                  />
                                </div>
                              </td>

                              <td className="py-1.5 px-3 text-right tabular-nums text-[#52605A] border-l border-[#E6EBE4]">
                                {formatMoney(subBase.ytdVal, unit)}
                              </td>
                              <td className="py-1.5 px-3 text-right tabular-nums text-[#1E3A32] font-medium">
                                {formatMoney(sub.actYtd, unit)}
                              </td>
                              <td
                                onMouseEnter={(e) =>
                                  openJustificationHover(e, {
                                    levelLabel: 'Sub Pacote (N4)',
                                    rowTitle: sub.subPacote,
                                    mode: 'ytd',
                                    bucket: subBucket,
                                  })
                                }
                                onMouseLeave={scheduleCloseHover}
                                className={`py-1.5 px-3 text-right tabular-nums font-medium bg-[#F4F6F4]/80 ${
                                  subDiffYtd <= 0 ? 'text-emerald-700' : 'text-rose-700'
                                } ${subHasYtdJust ? 'hover:bg-[#E4EFE9]' : ''}`}
                              >
                                <span
                                  className={`inline-flex items-center justify-end gap-1 ${
                                    subHasYtdJust
                                      ? 'underline decoration-dotted decoration-current/60 underline-offset-4'
                                      : ''
                                  }`}
                                >
                                  {subHasYtdJust && (
                                    <MessageSquareText className="w-2.5 h-2.5 opacity-60 shrink-0" />
                                  )}
                                  <span>{formatMoney(subDiffYtd, unit)}</span>
                                </span>
                              </td>
                              <td
                                onMouseEnter={(e) =>
                                  openJustificationHover(e, {
                                    levelLabel: 'Sub Pacote (N4)',
                                    rowTitle: sub.subPacote,
                                    mode: 'ytd',
                                    bucket: subBucket,
                                  })
                                }
                                onMouseLeave={scheduleCloseHover}
                                className="py-1.5 px-3 text-right tabular-nums bg-[#F4F6F4]/80"
                              >
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <span className="text-[#52605A]">
                                    {subPctYtd !== null ? `${subPctYtd.toFixed(0)}%` : '—'}
                                  </span>
                                  <OpexStatusDot
                                    realVal={sub.actYtd}
                                    baseVal={subBase.ytdVal}
                                  />
                                </div>
                              </td>
                            </tr>

                            {/* Nível 3: Classificação FP&A */}
                            {subExpanded &&
                              sub.classifications.map((cls) => {
                                const clsBase = pickTargetScenarioPair(cls, targetScenario);
                                const clsDiffMonth = cls.actMonth - clsBase.monthVal;
                                const clsPctMonth = calcVarPct(cls.actMonth, clsBase.monthVal);
                                const clsDiffYtd = cls.actYtd - clsBase.ytdVal;
                                const clsPctYtd = calcVarPct(cls.actYtd, clsBase.ytdVal);
                                const clsBucket = getClassifBucket(
                                  pkg.pacote,
                                  sub.subPacote,
                                  cls.classificacao
                                );
                                const clsHasMonthJust = (clsBucket?.monthItems.length || 0) > 0;
                                const clsHasYtdJust = (clsBucket?.ytdItems.length || 0) > 0;

                                return (
                                  <tr
                                    key={cls.key}
                                    className="bg-[#FAFBF9] hover:bg-[#F3F6F3] transition-colors text-[11px]"
                                  >
                                    <td className="py-1.5 pl-14 pr-3 text-[#52605A]">
                                      <div className="flex items-center gap-1.5">
                                        <span className="text-[#94A39D] select-none">└</span>
                                        <span
                                          className="truncate max-w-[220px]"
                                          title={cls.classificacao}
                                        >
                                          {cls.classificacao}
                                        </span>
                                      </div>
                                    </td>
                                    <td className="py-1.5 px-3 text-right tabular-nums text-[#68756E]">
                                      {formatMoney(clsBase.monthVal, unit)}
                                    </td>
                                    <td className="py-1.5 px-3 text-right tabular-nums text-[#374740]">
                                      {formatMoney(cls.actMonth, unit)}
                                    </td>
                                    <td
                                      onMouseEnter={(e) =>
                                        openJustificationHover(e, {
                                          levelLabel: 'Classificação FP&A',
                                          rowTitle: cls.classificacao,
                                          mode: 'month',
                                          bucket: clsBucket,
                                        })
                                      }
                                      onMouseLeave={scheduleCloseHover}
                                      className={`py-1.5 px-3 text-right tabular-nums ${
                                        clsDiffMonth <= 0 ? 'text-emerald-700' : 'text-rose-700'
                                      } ${clsHasMonthJust ? 'hover:bg-[#E4EFE9] cursor-help' : ''}`}
                                    >
                                      <span
                                        className={`inline-flex items-center justify-end gap-1 ${
                                          clsHasMonthJust
                                            ? 'underline decoration-dotted decoration-current/60 underline-offset-4'
                                            : ''
                                        }`}
                                      >
                                        {clsHasMonthJust && (
                                          <MessageSquareText className="w-2.5 h-2.5 opacity-60 shrink-0" />
                                        )}
                                        <span>{formatMoney(clsDiffMonth, unit)}</span>
                                      </span>
                                    </td>
                                    <td
                                      onMouseEnter={(e) =>
                                        openJustificationHover(e, {
                                          levelLabel: 'Classificação FP&A',
                                          rowTitle: cls.classificacao,
                                          mode: 'month',
                                          bucket: clsBucket,
                                        })
                                      }
                                      onMouseLeave={scheduleCloseHover}
                                      className={`py-1.5 px-3 text-right tabular-nums ${
                                        clsHasMonthJust ? 'cursor-help' : ''
                                      }`}
                                    >
                                      <div className="inline-flex items-center justify-end gap-1.5">
                                        <span className="text-[#68756E]">
                                          {clsPctMonth !== null ? `${clsPctMonth.toFixed(0)}%` : '—'}
                                        </span>
                                        <OpexStatusDot
                                          realVal={cls.actMonth}
                                          baseVal={clsBase.monthVal}
                                        />
                                      </div>
                                    </td>

                                    <td className="py-1.5 px-3 text-right tabular-nums text-[#68756E] border-l border-[#E6EBE4]">
                                      {formatMoney(clsBase.ytdVal, unit)}
                                    </td>
                                    <td className="py-1.5 px-3 text-right tabular-nums text-[#374740]">
                                      {formatMoney(cls.actYtd, unit)}
                                    </td>
                                    <td
                                      onMouseEnter={(e) =>
                                        openJustificationHover(e, {
                                          levelLabel: 'Classificação FP&A',
                                          rowTitle: cls.classificacao,
                                          mode: 'ytd',
                                          bucket: clsBucket,
                                        })
                                      }
                                      onMouseLeave={scheduleCloseHover}
                                      className={`py-1.5 px-3 text-right tabular-nums ${
                                        clsDiffYtd <= 0 ? 'text-emerald-700' : 'text-rose-700'
                                      } ${clsHasYtdJust ? 'hover:bg-[#E4EFE9] cursor-help' : ''}`}
                                    >
                                      <span
                                        className={`inline-flex items-center justify-end gap-1 ${
                                          clsHasYtdJust
                                            ? 'underline decoration-dotted decoration-current/60 underline-offset-4'
                                            : ''
                                        }`}
                                      >
                                        {clsHasYtdJust && (
                                          <MessageSquareText className="w-2.5 h-2.5 opacity-60 shrink-0" />
                                        )}
                                        <span>{formatMoney(clsDiffYtd, unit)}</span>
                                      </span>
                                    </td>
                                    <td
                                      onMouseEnter={(e) =>
                                        openJustificationHover(e, {
                                          levelLabel: 'Classificação FP&A',
                                          rowTitle: cls.classificacao,
                                          mode: 'ytd',
                                          bucket: clsBucket,
                                        })
                                      }
                                      onMouseLeave={scheduleCloseHover}
                                      className={`py-1.5 px-3 text-right tabular-nums ${
                                        clsHasYtdJust ? 'cursor-help' : ''
                                      }`}
                                    >
                                      <div className="inline-flex items-center justify-end gap-1.5">
                                        <span className="text-[#68756E]">
                                          {clsPctYtd !== null ? `${clsPctYtd.toFixed(0)}%` : '—'}
                                        </span>
                                        <OpexStatusDot
                                          realVal={cls.actYtd}
                                          baseVal={clsBase.ytdVal}
                                        />
                                      </div>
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
              <td className="py-2.5 px-3">Total</td>
              <td className="py-2.5 px-3 text-right">{formatMoney(totals.baseMonth, unit)}</td>
              <td className="py-2.5 px-3 text-right">{formatMoney(totals.realMonth, unit)}</td>
              <td
                onMouseEnter={(e) =>
                  openJustificationHover(e, {
                    levelLabel: 'Total OPEX · V.tal',
                    rowTitle: 'Consolidado OPEX',
                    mode: 'month',
                    bucket: totalBucket,
                  })
                }
                onMouseLeave={scheduleCloseHover}
                className={`py-2.5 px-3 text-right bg-[#27493F] ${
                  totalVarMonth <= 0 ? 'text-emerald-300' : 'text-rose-300'
                } ${totalBucket.monthItems.length > 0 ? 'cursor-help hover:bg-[#2E574B]' : ''}`}
              >
                <span
                  className={
                    totalBucket.monthItems.length > 0
                      ? 'underline decoration-dotted decoration-current/60 underline-offset-4'
                      : ''
                  }
                >
                  {formatMoney(totalVarMonth, unit)}
                </span>
              </td>
              <td
                onMouseEnter={(e) =>
                  openJustificationHover(e, {
                    levelLabel: 'Total OPEX · V.tal',
                    rowTitle: 'Consolidado OPEX',
                    mode: 'month',
                    bucket: totalBucket,
                  })
                }
                onMouseLeave={scheduleCloseHover}
                className="py-2.5 px-3 text-right bg-[#27493F]"
              >
                <div className="inline-flex items-center justify-end gap-1.5">
                  <span>{totalVarMonthPct !== null ? `${totalVarMonthPct.toFixed(0)}%` : '—'}</span>
                  <OpexStatusDot realVal={totals.realMonth} baseVal={totals.baseMonth} />
                </div>
              </td>

              <td className="py-2.5 px-3 text-right border-l border-white/15">
                {formatMoney(totals.baseYtd, unit)}
              </td>
              <td className="py-2.5 px-3 text-right">{formatMoney(totals.realYtd, unit)}</td>
              <td
                onMouseEnter={(e) =>
                  openJustificationHover(e, {
                    levelLabel: 'Total OPEX · V.tal',
                    rowTitle: 'Consolidado OPEX',
                    mode: 'ytd',
                    bucket: totalBucket,
                  })
                }
                onMouseLeave={scheduleCloseHover}
                className={`py-2.5 px-3 text-right bg-[#27493F] ${
                  totalVarYtd <= 0 ? 'text-emerald-300' : 'text-rose-300'
                } ${totalBucket.ytdItems.length > 0 ? 'cursor-help hover:bg-[#2E574B]' : ''}`}
              >
                <span
                  className={
                    totalBucket.ytdItems.length > 0
                      ? 'underline decoration-dotted decoration-current/60 underline-offset-4'
                      : ''
                  }
                >
                  {formatMoney(totalVarYtd, unit)}
                </span>
              </td>
              <td
                onMouseEnter={(e) =>
                  openJustificationHover(e, {
                    levelLabel: 'Total OPEX · V.tal',
                    rowTitle: 'Consolidado OPEX',
                    mode: 'ytd',
                    bucket: totalBucket,
                  })
                }
                onMouseLeave={scheduleCloseHover}
                className="py-2.5 px-3 text-right bg-[#27493F]"
              >
                <div className="inline-flex items-center justify-end gap-1.5">
                  <span>{totalVarYtdPct !== null ? `${totalVarYtdPct.toFixed(0)}%` : '—'}</span>
                  <OpexStatusDot realVal={totals.realYtd} baseVal={totals.baseYtd} />
                </div>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {activeHover && (
        <PlanFinJustificationPopover
          hover={activeHover}
          unit={unit}
          onMouseEnter={cancelCloseTimer}
          onMouseLeave={scheduleCloseHover}
        />
      )}
    </section>
  );
};
