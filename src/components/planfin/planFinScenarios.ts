import {
  PlanFinScenarioKey,
  PlanFinScenarioMetrics,
  PlanFinSummary,
} from '../../types/planFin';

export type PlanFinTargetScenarioKey = Exclude<PlanFinScenarioKey, 'act'>;

export interface PlanFinTargetScenarioMeta {
  key: PlanFinTargetScenarioKey;
  label: string;
  shortHeader: string;
  fyLabel: string;
}

export const PLAN_FIN_TARGET_SCENARIOS: PlanFinTargetScenarioMeta[] = [
  { key: 'bgt', label: 'Orçado', shortHeader: 'ORÇ', fyLabel: 'BGT FY' },
  { key: 'fct84', label: 'Fcst 8+4', shortHeader: 'FCST 8+4', fyLabel: 'Fcst 8+4 FY' },
  { key: 'fct102', label: 'Fcst 10+2', shortHeader: 'FCST 10+2', fyLabel: 'Fcst 10+2 FY' },
  { key: 'fct111', label: 'Fcst 11+1', shortHeader: 'FCST 11+1', fyLabel: 'Fcst 11+1 FY' },
];

export const TARGET_SCENARIO_BY_KEY: Record<
  PlanFinTargetScenarioKey,
  PlanFinTargetScenarioMeta
> = {
  bgt: PLAN_FIN_TARGET_SCENARIOS[0],
  fct84: PLAN_FIN_TARGET_SCENARIOS[1],
  fct102: PLAN_FIN_TARGET_SCENARIOS[2],
  fct111: PLAN_FIN_TARGET_SCENARIOS[3],
};

export function pickTargetScenarioPair(
  m: PlanFinScenarioMetrics,
  key: PlanFinTargetScenarioKey
): { monthVal: number; ytdVal: number } {
  switch (key) {
    case 'fct84':
      return { monthVal: m.fct84Month, ytdVal: m.fct84Ytd };
    case 'fct102':
      return { monthVal: m.fct102Month, ytdVal: m.fct102Ytd };
    case 'fct111':
      return { monthVal: m.fct111Month, ytdVal: m.fct111Ytd };
    case 'bgt':
    default:
      return { monthVal: m.bgtMonth, ytdVal: m.bgtYtd };
  }
}

export function resolveFyForTarget(
  summary: PlanFinSummary,
  targetScenario: PlanFinTargetScenarioKey
): {
  projLabel: string;
  projVal: number;
  baseLabel: string;
  baseVal: number;
} {
  switch (targetScenario) {
    case 'fct84':
      return {
        projLabel: 'Fcst 8+4 FY',
        projVal: summary.fct84Fy,
        baseLabel: 'BGT FY',
        baseVal: summary.bgtFy,
      };
    case 'fct102':
      return {
        projLabel: 'Fcst 10+2 FY',
        projVal: summary.fct102Fy,
        baseLabel: 'BGT FY',
        baseVal: summary.bgtFy,
      };
    case 'fct111':
    case 'bgt':
    default:
      return {
        projLabel: 'Fcst 11+1 FY',
        projVal: summary.fct111Fy,
        baseLabel: 'BGT FY',
        baseVal: summary.bgtFy,
      };
  }
}
