import React, { useMemo, useState } from 'react';
import {
  B2bAreaDreRow,
  B2bClassificationRow,
  B2bCostCenterRow,
  B2bFilterState,
  B2bTeamRow,
} from '../../types/b2b';
import { formatBrl } from './b2bFormatters';
import { formatAnomesSelectionLabel, parseAnomesMonthNums } from '../../utils/anomesRange';

type MatrixTab = 'times' | 'responsaveis' | 'classificacao' | 'area_dre';

interface B2bGovernanceMatrixProps {
  byTeam: B2bTeamRow[];
  byCostCenter: B2bCostCenterRow[];
  byClassification: B2bClassificationRow[];
  byAreaDre: B2bAreaDreRow[];
  refMonth: number;
  hasFct102: boolean;
  filters: B2bFilterState;
  onSelectFilter: (patch: Partial<B2bFilterState>) => void;
}

const MONTH_NAMES_PT = [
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

function formatMatrixMoney(value: number, unit: 'mm' | 'brl'): string {
  const safe = Number.isFinite(value) ? value : 0;
  if (unit === 'mm') {
    const mm = safe / 1_000_000;
    return new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(mm);
  }
  return formatBrl(safe, 0);
}

function calcVarPct(real: number, orc: number): number | null {
  if (!Number.isFinite(orc) || Math.abs(orc) < 1) return null;
  return (real / Math.abs(orc)) * 100;
}

function StatusDot({ disponivel, orc, real }: { disponivel: number; orc: number; real: number }) {
  let fill = '#94A39D';
  if (Math.abs(orc) >= 1 || Math.abs(real) >= 1) {
    fill = disponivel >= 0 ? '#16A34A' : '#DC2626';
  }
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" className="shrink-0" aria-hidden="true">
      <circle cx="5" cy="5" r="4" fill={fill} />
    </svg>
  );
}

export const B2bGovernanceMatrix: React.FC<B2bGovernanceMatrixProps> = ({
  byTeam,
  byCostCenter,
  byClassification,
  byAreaDre,
  refMonth,
  hasFct102,
  filters,
  onSelectFilter,
}) => {
  const [activeTab, setActiveTab] = useState<MatrixTab>('times');
  const [unit, setUnit] = useState<'mm' | 'brl'>('brl');
  const [expandedTeams, setExpandedTeams] = useState<Record<string, boolean>>({
    Ronald: true,
    Carlos: true,
    Daniel: true,
  });

  const selectedMonthNums = useMemo(
    () => parseAnomesMonthNums(filters.anomes),
    [filters.anomes]
  );

  const activeMonthNum =
    selectedMonthNums.length > 0
      ? selectedMonthNums[selectedMonthNums.length - 1]
      : refMonth;

  const monthIdx = Math.max(0, Math.min(11, activeMonthNum - 1));
  const refMonthLabel = MONTH_NAMES_PT[monthIdx] || 'Nov';
  const periodColHeader =
    selectedMonthNums.length > 1 ? `${selectedMonthNums.length}M` : refMonthLabel.toUpperCase();
  const periodRefText =
    selectedMonthNums.length > 1
      ? formatAnomesSelectionLabel(filters.anomes)
      : `${refMonthLabel}/26`;

  // Consolidação por Responsável / Gerente (agrega Thiago Bruno em Planejamento Comercial + MKT ex-Aline)
  const byManager = useMemo(() => {
    const map = new Map<
      string,
      {
        manager: string;
        team: string;
        roles: string[];
        ccs: B2bCostCenterRow[];
        bgtMonth: number;
        actMonth: number;
        disponivelMonth: number;
        bgtYtd: number;
        actYtd: number;
        disponivelYtd: number;
        bgtFy: number;
        actTotal: number;
        fct48Total: number;
        fct84Total: number;
        fct102Total: number;
      }
    >();

    for (const c of byCostCenter) {
      const existing = map.get(c.manager);
      if (!existing) {
        map.set(c.manager, {
          manager: c.manager,
          team: c.team,
          roles: [c.role],
          ccs: [c],
          bgtMonth: c.bgtMonth,
          actMonth: c.actMonth,
          disponivelMonth: c.disponivelMonth,
          bgtYtd: c.bgtYtd,
          actYtd: c.actYtd,
          disponivelYtd: c.disponivelYtd,
          bgtFy: c.bgtFy,
          actTotal: c.actTotal,
          fct48Total: c.fct48Total,
          fct84Total: c.fct84Total,
          fct102Total: c.fct102Total,
        });
      } else {
        existing.roles.push(c.role);
        existing.ccs.push(c);
        existing.bgtMonth += c.bgtMonth;
        existing.actMonth += c.actMonth;
        existing.disponivelMonth += c.disponivelMonth;
        existing.bgtYtd += c.bgtYtd;
        existing.actYtd += c.actYtd;
        existing.disponivelYtd += c.disponivelYtd;
        existing.bgtFy += c.bgtFy;
        existing.actTotal += c.actTotal;
        existing.fct48Total += c.fct48Total;
        existing.fct84Total += c.fct84Total;
        existing.fct102Total += c.fct102Total;
      }
    }

    return Array.from(map.values()).sort(
      (a, b) => Math.abs(b.bgtFy) + Math.abs(b.actTotal) - (Math.abs(a.bgtFy) + Math.abs(a.actTotal))
    );
  }, [byCostCenter]);

  const anyTeamExpanded = byTeam.some((t) => expandedTeams[t.team]);

  const toggleTeam = (team: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedTeams((prev) => ({ ...prev, [team]: !prev[team] }));
  };

  const toggleExpandAllTeams = () => {
    if (anyTeamExpanded) {
      setExpandedTeams({});
    } else {
      const next: Record<string, boolean> = {};
      byTeam.forEach((t) => {
        next[t.team] = true;
      });
      setExpandedTeams(next);
    }
  };

  const unitSuffix = unit === 'mm' ? 'R$ MM' : 'R$';

  const totals = useMemo(() => {
    return byTeam.reduce(
      (acc, t) => ({
        bgtMonth: acc.bgtMonth + t.bgtMonth,
        actMonth: acc.actMonth + t.actMonth,
        disponivelMonth: acc.disponivelMonth + t.disponivelMonth,
        bgtYtd: acc.bgtYtd + t.bgtYtd,
        actYtd: acc.actYtd + t.actYtd,
        disponivelYtd: acc.disponivelYtd + t.disponivelYtd,
        bgtFy: acc.bgtFy + t.bgtFy,
        actTotal: acc.actTotal + t.actTotal,
        fct48Total: acc.fct48Total + t.fct48Total,
        fct84Total: acc.fct84Total + t.fct84Total,
        fct102Total: acc.fct102Total + t.fct102Total,
      }),
      {
        bgtMonth: 0,
        actMonth: 0,
        disponivelMonth: 0,
        bgtYtd: 0,
        actYtd: 0,
        disponivelYtd: 0,
        bgtFy: 0,
        actTotal: 0,
        fct48Total: 0,
        fct84Total: 0,
        fct102Total: 0,
      }
    );
  }, [byTeam]);

  const totalYtdPct = calcVarPct(totals.actYtd, totals.bgtYtd);

  return (
    <section className="bg-white border border-[#D5DCD2] shadow-xs rounded-2xl p-4 sm:p-5 space-y-3.5">
      {/* Cabeçalho da estrutura sob Rui */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E6EBE4]">
        <div>
          <h2 className="text-base font-extrabold text-[#1E3A32] tracking-tight">
            Estrutura Organizacional &amp; Centros de Custo B2B
          </h2>
          <p className="text-xs text-[#52605A] mt-0.5">
            Executivo Head: <strong className="text-[#1E3A32]">Rui</strong> · Diretorias:{' '}
            <strong className="text-[#1E3A32]">Ronald</strong>,{' '}
            <strong className="text-[#1E3A32]">Carlos</strong>,{' '}
            <strong className="text-[#1E3A32]">Daniel (Baixa Latência)</strong> e{' '}
            <strong className="text-[#1E3A32]">Aristides</strong> (sem CC listado nesta carteira)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold text-[#52605A] whitespace-nowrap">
            Ref: {periodRefText} · YTD Jan–{refMonthLabel}
          </span>

          <div className="inline-flex items-center p-0.5 bg-[#F3F6F3] border border-[#D5DCD2] rounded-lg">
            <button
              type="button"
              onClick={() => setUnit('brl')}
              className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                unit === 'brl' ? 'bg-[#315F52] text-white' : 'text-[#52605A] hover:text-[#1E3A32]'
              }`}
            >
              R$ Exato
            </button>
            <button
              type="button"
              onClick={() => setUnit('mm')}
              className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                unit === 'mm' ? 'bg-[#315F52] text-white' : 'text-[#52605A] hover:text-[#1E3A32]'
              }`}
            >
              R$ MM
            </button>
          </div>
        </div>
      </div>

      {/* Tabs de visão */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center p-1 bg-[#F3F6F3] border border-[#D5DCD2] rounded-xl gap-0.5">
          <button
            type="button"
            onClick={() => setActiveTab('times')}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'times'
                ? 'bg-[#315F52] text-white'
                : 'text-[#52605A] hover:text-[#1E3A32]'
            }`}
          >
            Ronald / Carlos / Daniel ({byCostCenter.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('responsaveis')}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'responsaveis'
                ? 'bg-[#315F52] text-white'
                : 'text-[#52605A] hover:text-[#1E3A32]'
            }`}
          >
            Por Responsável ({byManager.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('classificacao')}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'classificacao'
                ? 'bg-[#315F52] text-white'
                : 'text-[#52605A] hover:text-[#1E3A32]'
            }`}
          >
            Classificação FP&amp;A ({byClassification.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('area_dre')}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'area_dre'
                ? 'bg-[#315F52] text-white'
                : 'text-[#52605A] hover:text-[#1E3A32]'
            }`}
          >
            Área DRE ({byAreaDre.length})
          </button>
        </div>

        {activeTab === 'times' && (
          <button
            type="button"
            onClick={toggleExpandAllTeams}
            className="px-2.5 py-1.5 text-[11px] font-bold text-[#1E3A32] bg-[#FAFBF9] hover:bg-[#F3F6F3] border border-[#D5DCD2] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            {anyTeamExpanded ? 'Recolher grupos' : 'Expandir grupos'}
          </button>
        )}
      </div>

      {/* Tabela Hierárquica Diretorias & CCs */}
      {activeTab === 'times' && (
        <div className="overflow-x-auto border border-[#D5DCD2] rounded-xl">
          <table className="w-full text-left border-collapse text-xs min-w-[1060px]">
            <thead>
              <tr className="bg-[#1E3A32] text-white text-[11px] font-bold tracking-tight uppercase whitespace-nowrap">
                <th className="py-2.5 px-3 min-w-[280px]">DIRETORIA (SOB RUI) ▸ CENTRO DE CUSTO / GESTOR</th>
                <th className="py-2 px-2.5 text-right">
                  <div>ORÇ {periodColHeader}</div>
                  <div className="text-[9px] font-medium text-white/70">({unitSuffix})</div>
                </th>
                <th className="py-2 px-2.5 text-right">
                  <div>REAL {periodColHeader}</div>
                  <div className="text-[9px] font-medium text-white/70">({unitSuffix})</div>
                </th>
                <th className="py-2 px-2.5 text-right border-l border-white/15">
                  <div>ORÇ YTD</div>
                  <div className="text-[9px] font-medium text-white/70">({unitSuffix})</div>
                </th>
                <th className="py-2 px-2.5 text-right">
                  <div>REAL YTD</div>
                  <div className="text-[9px] font-medium text-white/70">({unitSuffix})</div>
                </th>
                <th className="py-2 px-2.5 text-right">
                  <div>VAR. YTD</div>
                  <div className="text-[9px] font-medium text-white/70">({unitSuffix})</div>
                </th>
                <th className="py-2 px-2.5 text-right">
                  <div>CONS. %</div>
                  <div className="text-[9px] font-medium text-white/70">YTD</div>
                </th>
                <th className="py-2 px-2.5 text-right border-l border-white/15">
                  <div>BGT FY</div>
                  <div className="text-[9px] font-medium text-white/70">({unitSuffix})</div>
                </th>
                <th className="py-2 px-2.5 text-right">
                  <div>FCST 4+8</div>
                  <div className="text-[9px] font-medium text-white/70">({unitSuffix})</div>
                </th>
                <th className="py-2 px-2.5 text-right">
                  <div>FCST 8+4</div>
                  <div className="text-[9px] font-medium text-white/70">({unitSuffix})</div>
                </th>
                <th className="py-2 px-2.5 text-right">
                  <div>FCST 10+2</div>
                  <div className="text-[9px] font-medium text-white/70">({unitSuffix})</div>
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-[#E6EBE4]">
              {byTeam.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-8 text-center text-[#68756E]">
                    Nenhum Centro de Custo B2B encontrado para os filtros aplicados.
                  </td>
                </tr>
              ) : (
                byTeam.map((team) => {
                  const isExpanded = !!expandedTeams[team.team];
                  const isTeamSelected = filters.team === team.team;
                  const teamVarPct = calcVarPct(team.actYtd, team.bgtYtd);

                  return (
                    <React.Fragment key={team.team}>
                      <tr
                        onClick={() =>
                          onSelectFilter({
                            team: isTeamSelected ? 'ALL' : team.team,
                          })
                        }
                        className={`cursor-pointer transition-colors ${
                          isTeamSelected
                            ? 'bg-[#DCE8E1] font-bold'
                            : 'bg-[#F3F6F3] hover:bg-[#EBF2EE] font-bold'
                        }`}
                      >
                        <td className="py-2.5 px-3 text-[#1E3A32]">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={(e) => toggleTeam(team.team, e)}
                              aria-label={isExpanded ? `Recolher ${team.team}` : `Expandir ${team.team}`}
                              className="w-4 h-4 rounded-[3px] border border-[#B5C4B2] bg-white hover:bg-[#EBF2EE] text-[#315F52] flex items-center justify-center text-[11px] font-extrabold leading-none shrink-0 cursor-pointer"
                            >
                              {isExpanded ? '−' : '+'}
                            </button>
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold text-[#1E3A32]">
                                {team.team}{' '}
                                <span className="font-medium text-[#52605A]">
                                  · {team.teamDirector} ({team.ccCount} CCs)
                                </span>
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-2.5 text-right tabular-nums text-[#1E3A32]">
                          {formatMatrixMoney(team.bgtMonth, unit)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right tabular-nums text-[#1E3A32]">
                          {formatMatrixMoney(team.actMonth, unit)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right tabular-nums text-[#1E3A32] border-l border-[#D5DCD2]">
                          {formatMatrixMoney(team.bgtYtd, unit)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right tabular-nums text-[#1E3A32]">
                          {formatMatrixMoney(team.actYtd, unit)}
                        </td>
                        <td
                          className={`py-2.5 px-2.5 text-right tabular-nums ${
                            team.disponivelYtd >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {formatMatrixMoney(team.disponivelYtd, unit)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right tabular-nums">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <span>{teamVarPct !== null ? `${teamVarPct.toFixed(0)}%` : '—'}</span>
                            <StatusDot
                              disponivel={team.disponivelYtd}
                              orc={team.bgtYtd}
                              real={team.actYtd}
                            />
                          </div>
                        </td>
                        <td className="py-2.5 px-2.5 text-right tabular-nums text-[#1E3A32] border-l border-[#D5DCD2]">
                          {formatMatrixMoney(team.bgtFy, unit)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right tabular-nums text-[#52605A]">
                          {formatMatrixMoney(team.fct48Total, unit)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right tabular-nums text-[#52605A]">
                          {formatMatrixMoney(team.fct84Total, unit)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right tabular-nums text-[#1E3A32]">
                          {hasFct102 ? formatMatrixMoney(team.fct102Total, unit) : '—'}
                        </td>
                      </tr>

                      {isExpanded &&
                        team.children.map((cc) => {
                          const isCcSelected = filters.centroCusto === cc.cc;
                          const ccPct = calcVarPct(cc.actYtd, cc.bgtYtd);

                          return (
                            <tr
                              key={cc.cc}
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectFilter({
                                  centroCusto: isCcSelected ? 'ALL' : cc.cc,
                                });
                              }}
                              className={`cursor-pointer transition-colors text-[11px] ${
                                isCcSelected
                                  ? 'bg-[#EBF2EE] font-semibold'
                                  : !cc.isActive
                                    ? 'bg-[#FAFBF9] text-[#68756E] hover:bg-[#F3F6F3]'
                                    : 'bg-white hover:bg-[#FAFBF9]'
                              }`}
                            >
                              <td className="py-2 pl-9 pr-3">
                                <div className="flex items-start gap-1.5">
                                  <span className="text-[#94A39D] select-none mt-0.5">└</span>
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                      <span className="font-mono font-bold text-[#1E3A32]">
                                        {cc.cc}
                                      </span>
                                      <span className="font-semibold text-[#1E3A32]">
                                        {cc.manager}
                                      </span>
                                      {cc.status === 'Inativo' && (
                                        <span className="text-[10px] font-bold text-rose-700">
                                          · Inativo (Desligado)
                                        </span>
                                      )}
                                      {cc.status === 'MKT (c/ Thiago)' && (
                                        <span className="text-[10px] font-bold text-[#315F52]">
                                          · MKT c/ Thiago (ex-Aline)
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[10px] text-[#68756E] truncate max-w-[340px]" title={cc.note || cc.role}>
                                      {cc.role}
                                      {cc.note ? ` · ${cc.note}` : ''}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="py-2 px-2.5 text-right tabular-nums text-[#52605A]">
                                {formatMatrixMoney(cc.bgtMonth, unit)}
                              </td>
                              <td className="py-2 px-2.5 text-right tabular-nums text-[#1E3A32] font-medium">
                                {formatMatrixMoney(cc.actMonth, unit)}
                              </td>
                              <td className="py-2 px-2.5 text-right tabular-nums text-[#52605A] border-l border-[#E6EBE4]">
                                {formatMatrixMoney(cc.bgtYtd, unit)}
                              </td>
                              <td className="py-2 px-2.5 text-right tabular-nums text-[#1E3A32] font-medium">
                                {formatMatrixMoney(cc.actYtd, unit)}
                              </td>
                              <td
                                className={`py-2 px-2.5 text-right tabular-nums font-medium ${
                                  cc.disponivelYtd >= 0 ? 'text-emerald-700' : 'text-rose-700'
                                }`}
                              >
                                {formatMatrixMoney(cc.disponivelYtd, unit)}
                              </td>
                              <td className="py-2 px-2.5 text-right tabular-nums">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <span className="text-[#52605A]">
                                    {ccPct !== null ? `${ccPct.toFixed(0)}%` : '—'}
                                  </span>
                                  <StatusDot
                                    disponivel={cc.disponivelYtd}
                                    orc={cc.bgtYtd}
                                    real={cc.actYtd}
                                  />
                                </div>
                              </td>
                              <td className="py-2 px-2.5 text-right tabular-nums text-[#52605A] border-l border-[#E6EBE4]">
                                {formatMatrixMoney(cc.bgtFy, unit)}
                              </td>
                              <td className="py-2 px-2.5 text-right tabular-nums text-[#68756E]">
                                {formatMatrixMoney(cc.fct48Total, unit)}
                              </td>
                              <td className="py-2 px-2.5 text-right tabular-nums text-[#52605A]">
                                {formatMatrixMoney(cc.fct84Total, unit)}
                              </td>
                              <td className="py-2 px-2.5 text-right tabular-nums text-[#1E3A32] font-medium">
                                {hasFct102 ? formatMatrixMoney(cc.fct102Total, unit) : '—'}
                              </td>
                            </tr>
                          );
                        })}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>

            <tfoot>
              <tr className="bg-[#1E3A32] text-white font-extrabold tabular-nums text-xs">
                <td className="py-2.5 px-3">Total B2B ({byCostCenter.length} CCs)</td>
                <td className="py-2.5 px-2.5 text-right">{formatMatrixMoney(totals.bgtMonth, unit)}</td>
                <td className="py-2.5 px-2.5 text-right">{formatMatrixMoney(totals.actMonth, unit)}</td>
                <td className="py-2.5 px-2.5 text-right border-l border-white/15">
                  {formatMatrixMoney(totals.bgtYtd, unit)}
                </td>
                <td className="py-2.5 px-2.5 text-right">{formatMatrixMoney(totals.actYtd, unit)}</td>
                <td
                  className={`py-2.5 px-2.5 text-right ${
                    totals.disponivelYtd >= 0 ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                >
                  {formatMatrixMoney(totals.disponivelYtd, unit)}
                </td>
                <td className="py-2.5 px-2.5 text-right">
                  {totalYtdPct !== null ? `${totalYtdPct.toFixed(0)}%` : '—'}
                </td>
                <td className="py-2.5 px-2.5 text-right border-l border-white/15">
                  {formatMatrixMoney(totals.bgtFy, unit)}
                </td>
                <td className="py-2.5 px-2.5 text-right">{formatMatrixMoney(totals.fct48Total, unit)}</td>
                <td className="py-2.5 px-2.5 text-right">{formatMatrixMoney(totals.fct84Total, unit)}</td>
                <td className="py-2.5 px-2.5 text-right">
                  {hasFct102 ? formatMatrixMoney(totals.fct102Total, unit) : '—'}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* Visão por Responsável / Gerente */}
      {activeTab === 'responsaveis' && (
        <div className="overflow-x-auto border border-[#D5DCD2] rounded-xl">
          <table className="w-full text-left border-collapse text-xs min-w-[960px]">
            <thead>
              <tr className="bg-[#1E3A32] text-white text-[11px] font-bold uppercase whitespace-nowrap">
                <th className="py-2.5 px-3">Responsável / Gerente</th>
                <th className="py-2.5 px-3">Diretoria</th>
                <th className="py-2.5 px-3">CCs</th>
                <th className="py-2.5 px-2.5 text-right">ORÇ YTD ({unitSuffix})</th>
                <th className="py-2.5 px-2.5 text-right">REAL YTD ({unitSuffix})</th>
                <th className="py-2.5 px-2.5 text-right">VAR. YTD ({unitSuffix})</th>
                <th className="py-2.5 px-2.5 text-right">BGT FY ({unitSuffix})</th>
                <th className="py-2.5 px-2.5 text-right">FCST 4+8 ({unitSuffix})</th>
                <th className="py-2.5 px-2.5 text-right">FCST 8+4 ({unitSuffix})</th>
                <th className="py-2.5 px-2.5 text-right">FCST 10+2 ({unitSuffix})</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EBE4]">
              {byManager.map((m) => {
                const isSelected = filters.manager === m.manager;
                return (
                  <tr
                    key={m.manager}
                    onClick={() =>
                      onSelectFilter({
                        manager: isSelected ? 'ALL' : m.manager,
                      })
                    }
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-[#EBF2EE] font-bold' : 'hover:bg-[#FAFBF9]'
                    }`}
                  >
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-[#1E3A32]">{m.manager}</div>
                      <div className="text-[10px] text-[#68756E]">{m.roles.join(' + ')}</div>
                    </td>
                    <td className="py-2.5 px-3 text-[#52605A] whitespace-nowrap">{m.team}</td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-[#1E3A32] whitespace-nowrap">
                      {m.ccs.map((c) => c.cc).join(', ')}
                    </td>
                    <td className="py-2.5 px-2.5 text-right tabular-nums">
                      {formatMatrixMoney(m.bgtYtd, unit)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right tabular-nums font-semibold text-[#1E3A32]">
                      {formatMatrixMoney(m.actYtd, unit)}
                    </td>
                    <td
                      className={`py-2.5 px-2.5 text-right tabular-nums font-semibold ${
                        m.disponivelYtd >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {formatMatrixMoney(m.disponivelYtd, unit)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right tabular-nums">
                      {formatMatrixMoney(m.bgtFy, unit)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right tabular-nums text-[#52605A]">
                      {formatMatrixMoney(m.fct48Total, unit)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right tabular-nums text-[#52605A]">
                      {formatMatrixMoney(m.fct84Total, unit)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right tabular-nums font-semibold text-[#1E3A32]">
                      {hasFct102 ? formatMatrixMoney(m.fct102Total, unit) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Visão por Classificação FP&A */}
      {activeTab === 'classificacao' && (
        <div className="overflow-x-auto border border-[#D5DCD2] rounded-xl">
          <table className="w-full text-left border-collapse text-xs min-w-[880px]">
            <thead>
              <tr className="bg-[#1E3A32] text-white text-[11px] font-bold uppercase whitespace-nowrap">
                <th className="py-2.5 px-3">Classificação FP&amp;A</th>
                <th className="py-2.5 px-2.5 text-right">Lanç. ACT</th>
                <th className="py-2.5 px-2.5 text-right">ORÇ YTD ({unitSuffix})</th>
                <th className="py-2.5 px-2.5 text-right">REAL YTD ({unitSuffix})</th>
                <th className="py-2.5 px-2.5 text-right">VAR. YTD ({unitSuffix})</th>
                <th className="py-2.5 px-2.5 text-right">BGT FY ({unitSuffix})</th>
                <th className="py-2.5 px-2.5 text-right">FCST 4+8 ({unitSuffix})</th>
                <th className="py-2.5 px-2.5 text-right">FCST 8+4 ({unitSuffix})</th>
                <th className="py-2.5 px-2.5 text-right">FCST 10+2 ({unitSuffix})</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EBE4]">
              {byClassification.map((c) => {
                const filterVal =
                  c.classificacao === 'Sem Classificação' ? '__EMPTY__' : c.classificacao;
                const isSelected = filters.classificacao === filterVal;
                return (
                  <tr
                    key={c.classificacao}
                    onClick={() =>
                      onSelectFilter({
                        classificacao: isSelected ? 'ALL' : filterVal,
                      })
                    }
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-[#EBF2EE] font-bold' : 'hover:bg-[#FAFBF9]'
                    }`}
                  >
                    <td className="py-2.5 px-3 font-semibold text-[#1E3A32]">{c.classificacao}</td>
                    <td className="py-2.5 px-2.5 text-right tabular-nums text-[#68756E]">
                      {c.actRows}
                    </td>
                    <td className="py-2.5 px-2.5 text-right tabular-nums">
                      {formatMatrixMoney(c.bgtYtd, unit)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right tabular-nums font-semibold text-[#1E3A32]">
                      {formatMatrixMoney(c.actYtd, unit)}
                    </td>
                    <td
                      className={`py-2.5 px-2.5 text-right tabular-nums font-semibold ${
                        c.disponivelYtd >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {formatMatrixMoney(c.disponivelYtd, unit)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right tabular-nums">
                      {formatMatrixMoney(c.bgtFy, unit)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right tabular-nums text-[#52605A]">
                      {formatMatrixMoney(c.fct48Total, unit)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right tabular-nums text-[#52605A]">
                      {formatMatrixMoney(c.fct84Total, unit)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right tabular-nums font-semibold text-[#1E3A32]">
                      {hasFct102 ? formatMatrixMoney(c.fct102Total, unit) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Visão por Área DRE */}
      {activeTab === 'area_dre' && (
        <div className="overflow-x-auto border border-[#D5DCD2] rounded-xl">
          <table className="w-full text-left border-collapse text-xs min-w-[780px]">
            <thead>
              <tr className="bg-[#1E3A32] text-white text-[11px] font-bold uppercase whitespace-nowrap">
                <th className="py-2.5 px-3">Área DRE (nos 13 CCs B2B)</th>
                <th className="py-2.5 px-2.5 text-right">Lanç. ACT</th>
                <th className="py-2.5 px-2.5 text-right">ORÇ YTD ({unitSuffix})</th>
                <th className="py-2.5 px-2.5 text-right">REAL YTD ({unitSuffix})</th>
                <th className="py-2.5 px-2.5 text-right">VAR. YTD ({unitSuffix})</th>
                <th className="py-2.5 px-2.5 text-right">BGT FY ({unitSuffix})</th>
                <th className="py-2.5 px-2.5 text-right">FCST 4+8 ({unitSuffix})</th>
                <th className="py-2.5 px-2.5 text-right">FCST 8+4 ({unitSuffix})</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EBE4]">
              {byAreaDre.map((a) => {
                const filterVal = a.areaDre === 'Sem Área DRE' ? '__EMPTY__' : a.areaDre;
                const isSelected = filters.areaDre === filterVal;
                return (
                  <tr
                    key={a.areaDre}
                    onClick={() =>
                      onSelectFilter({
                        areaDre: isSelected ? 'ALL' : filterVal,
                      })
                    }
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-[#EBF2EE] font-bold' : 'hover:bg-[#FAFBF9]'
                    }`}
                  >
                    <td className="py-2.5 px-3 font-semibold text-[#1E3A32]">{a.areaDre}</td>
                    <td className="py-2.5 px-2.5 text-right tabular-nums text-[#68756E]">
                      {a.actRows}
                    </td>
                    <td className="py-2.5 px-2.5 text-right tabular-nums">
                      {formatMatrixMoney(a.bgtYtd, unit)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right tabular-nums font-semibold text-[#1E3A32]">
                      {formatMatrixMoney(a.actTotal, unit)}
                    </td>
                    <td
                      className={`py-2.5 px-2.5 text-right tabular-nums font-semibold ${
                        a.disponivelYtd >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {formatMatrixMoney(a.disponivelYtd, unit)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right tabular-nums">
                      {formatMatrixMoney(a.bgtFy, unit)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right tabular-nums text-[#52605A]">
                      {formatMatrixMoney(a.fct48Total, unit)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right tabular-nums text-[#52605A]">
                      {formatMatrixMoney(a.fct84Total, unit)}
                    </td>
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
