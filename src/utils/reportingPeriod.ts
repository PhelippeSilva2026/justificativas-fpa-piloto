// Competência de fechamento: independente da data do calendário e de cargas futuras.
export const EDITABLE_JUSTIFICATION_PERIOD = '2026/11';
export const REPORT_MONTH = '2026-11';
export const AVAILABLE_REPORT_PERIODS = Array.from({ length: 11 }, (_, i) => `2026/${i + 1}`);
export const JUSTIFICATIONS_CACHE_VERSION = 'v5';

export function previousReportPeriod(period: string): string {
  const [year, month] = period.split('/').map(Number);
  return month === 1 ? `${year - 1}/12` : `${year}/${month - 1}`;
}

const EDITABLE_PERIODS_BY_COMPANY: Record<string, readonly string[]> = {
  nio: [EDITABLE_JUSTIFICATION_PERIOD],
  vtal: ['2026/10', EDITABLE_JUSTIFICATION_PERIOD],
  tecto: ['2026/10', EDITABLE_JUSTIFICATION_PERIOD],
};

export function getEditableJustificationPeriods(companyId?: string | null): readonly string[] {
  const key = String(companyId || 'nio').trim().toLowerCase();
  return EDITABLE_PERIODS_BY_COMPANY[key] || [EDITABLE_JUSTIFICATION_PERIOD];
}

export function isPeriodEditableForCompany(period: string, companyId?: string | null): boolean {
  const normalized = String(period || '').trim();
  return getEditableJustificationPeriods(companyId).includes(normalized);
}

export function formatEditablePeriodsLabel(companyId?: string | null): string {
  return getEditableJustificationPeriods(companyId).join(' e ');
}

// Marco permanente: novos ciclos não herdam textos nem impactos de outro mês.
export function requiresExactJustifications(period: string): boolean {
  const [year, month] = period.split('/').map(Number);
  return year * 12 + month >= 2026 * 12 + 10;
}

export function exactPeriodJustifications<T extends {
  momImpacts?: unknown[]; vsOrcadoImpacts?: unknown[]; ytdImpacts?: unknown[];
}>(exact?: T) {
  return {
    momImpacts: [...(exact?.momImpacts || [])],
    vsOrcadoImpacts: [...(exact?.vsOrcadoImpacts || [])],
    ytdImpacts: [...(exact?.ytdImpacts || [])],
    suppressHistorical: true,
  };
}
