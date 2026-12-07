import { createHash } from 'crypto';
import type { Request } from 'express';
import { OAuth2Client } from 'google-auth-library';

export const UNIDENTIFIED_USER_LABEL = 'Usuário não identificado';
export const MAX_AUDIT_IDENTITY_LEN = 120;
export const MAX_VISITOR_ID_LEN = 64;

const REJECTED_IDENTITY_LITERALS = new Set([
  '[object object]',
  'undefined',
  'null',
  'nan',
  'usuário da aplicação',
  'usuario da aplicacao',
  'usuário não identificado',
  'usuario nao identificado',
]);

// Cabeçalhos comuns que podem ser livremente forjados pelo navegador NUNCA são aceitos.
const UNTRUSTED_COMMON_IDENTITY_HEADERS = [
  'x-user-email',
  'x-forwarded-email',
  'x-forwarded-user',
  'x-auth-request-email',
  'x-auth-request-user',
  'x-user',
  'x-email',
  'remote-user',
  'x-authenticated-user',
  'x-proxy-user',
];

export type JustificationIdentitySource = 'iap_jwt' | 'iap_header' | 'app_login' | 'unidentified';

export interface ParsedIdentityFields {
  auditIdentifier: string;
  name?: string;
  email?: string;
}

export interface ResolvedJustificationAuditContext {
  updatedBy: string;
  updatedByName?: string;
  updatedByEmail?: string;
  visitorId?: string;
  identitySource: JustificationIdentitySource;
}

export type IapJwtVerifier = (
  jwtAssertion: string,
  expectedAudience?: string
) => Promise<{ email?: string; name?: string } | null>;

const iapOAuthClient = new OAuth2Client();
let cachedIapPubkeys: { expiresAt: number; keys: Record<string, string> } | null = null;

async function defaultVerifyIapJwt(
  jwtAssertion: string,
  expectedAudience?: string
): Promise<{ email?: string; name?: string } | null> {
  const now = Date.now();
  if (!cachedIapPubkeys || cachedIapPubkeys.expiresAt <= now) {
    const response = await iapOAuthClient.getIapPublicKeysAsync();
    cachedIapPubkeys = {
      expiresAt: now + 60 * 60 * 1000,
      keys: response.pubkeys,
    };
  }
  const ticket = await iapOAuthClient.verifySignedJwtWithCertsAsync(
    jwtAssertion,
    cachedIapPubkeys.keys,
    expectedAudience && expectedAudience.trim() ? expectedAudience.trim() : undefined,
    ['https://cloud.google.com/iap']
  );
  const payload = ticket.getPayload();
  if (!payload) return null;
  return {
    email: typeof payload.email === 'string' ? payload.email : undefined,
    name: typeof payload.name === 'string' ? payload.name : undefined,
  };
}

export function sanitizeAuditText(value: unknown, maxLen = MAX_AUDIT_IDENTITY_LEN): string {
  if (value === null || value === undefined || typeof value === 'object') {
    return '';
  }
  const cleaned = String(value)
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);

  if (!cleaned) return '';
  if (REJECTED_IDENTITY_LITERALS.has(cleaned.toLowerCase())) {
    return '';
  }
  return cleaned;
}

export function sanitizeVisitorId(value: unknown): string | undefined {
  if (value === null || value === undefined || typeof value === 'object') {
    return undefined;
  }
  const cleaned = String(value)
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, '')
    .trim()
    .replace(/[^A-Za-z0-9_.:@-]/g, '')
    .slice(0, MAX_VISITOR_ID_LEN);

  if (!cleaned || REJECTED_IDENTITY_LITERALS.has(cleaned.toLowerCase())) {
    return undefined;
  }
  return cleaned;
}

function looksLikeEmail(value: string): boolean {
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value);
}

function tryParseJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) {
    return null;
  }
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    return null;
  }
  return null;
}

export function parseIncomingUserIdentity(rawUser: unknown): ParsedIdentityFields | null {
  let objCandidate: Record<string, unknown> | null = null;

  if (rawUser && typeof rawUser === 'object' && !Array.isArray(rawUser)) {
    objCandidate = rawUser as Record<string, unknown>;
  } else if (typeof rawUser === 'string') {
    objCandidate = tryParseJsonObject(rawUser);
  }

  if (objCandidate) {
    const emailCandidates = [
      objCandidate.email,
      objCandidate.userEmail,
      objCandidate.mail,
      objCandidate.upn,
      objCandidate.userPrincipalName,
    ];
    let email = '';
    for (const candidate of emailCandidates) {
      const cleaned = sanitizeAuditText(candidate, MAX_AUDIT_IDENTITY_LEN);
      if (cleaned) {
        email = cleaned;
        break;
      }
    }

    const fallbackUser = sanitizeAuditText(
      objCandidate.user ?? objCandidate.identifier ?? objCandidate.auditId,
      MAX_AUDIT_IDENTITY_LEN
    );
    if (!email && fallbackUser && looksLikeEmail(fallbackUser)) {
      email = fallbackUser;
    }

    const nameCandidates = [
      objCandidate.name,
      objCandidate.nome,
      objCandidate.displayName,
      objCandidate.fullName,
      objCandidate.userName,
      objCandidate.label,
    ];
    let name = '';
    for (const candidate of nameCandidates) {
      const cleaned = sanitizeAuditText(candidate, MAX_AUDIT_IDENTITY_LEN);
      if (cleaned && cleaned.toLowerCase() !== email.toLowerCase()) {
        name = cleaned;
        break;
      }
    }
    if (!name && fallbackUser && fallbackUser.toLowerCase() !== email.toLowerCase()) {
      name = fallbackUser;
    }

    const auditIdentifier = email || name;
    if (!auditIdentifier) return null;

    return {
      auditIdentifier,
      ...(name ? { name } : {}),
      ...(email ? { email } : {}),
    };
  }

  const text = sanitizeAuditText(rawUser, MAX_AUDIT_IDENTITY_LEN);
  if (!text) return null;

  const nameEmailMatch = text.match(/^([^<>]{1,100})<\s*([^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)\s*>$/);
  if (nameEmailMatch) {
    const parsedName = sanitizeAuditText(nameEmailMatch[1], MAX_AUDIT_IDENTITY_LEN);
    const parsedEmail = sanitizeAuditText(nameEmailMatch[2], MAX_AUDIT_IDENTITY_LEN);
    if (parsedEmail) {
      return {
        auditIdentifier: parsedEmail,
        ...(parsedName ? { name: parsedName } : {}),
        email: parsedEmail,
      };
    }
  }

  if (looksLikeEmail(text)) {
    return {
      auditIdentifier: text,
      email: text,
    };
  }

  return {
    auditIdentifier: text,
    name: text,
  };
}

function getHeaderSingleValue(
  headers: Record<string, string | string[] | undefined>,
  name: string
): string {
  const direct = headers[name] ?? headers[name.toLowerCase()];
  if (Array.isArray(direct)) {
    return typeof direct[0] === 'string' ? direct[0] : '';
  }
  return typeof direct === 'string' ? direct : '';
}

export async function resolveTrustedIapIdentity(params: {
  headers: Record<string, string | string[] | undefined>;
  trustIapHeaders?: boolean;
  iapAudience?: string;
  verifyIapJwt?: IapJwtVerifier;
}): Promise<{ source: 'iap_jwt' | 'iap_header'; identity: ParsedIdentityFields } | null> {
  // Referência explícita: cabeçalhos comuns nunca são aceitos como identidade confiável.
  void UNTRUSTED_COMMON_IDENTITY_HEADERS;

  const rawJwt = getHeaderSingleValue(params.headers, 'x-goog-iap-jwt-assertion').trim();
  const iapAudience = params.iapAudience ?? process.env.IAP_AUDIENCE;
  const verifier = params.verifyIapJwt ?? defaultVerifyIapJwt;

  if (rawJwt) {
    try {
      const claims = await verifier(rawJwt, iapAudience);
      if (claims) {
        const parsed = parseIncomingUserIdentity(claims);
        if (parsed) {
          return { source: 'iap_jwt', identity: parsed };
        }
      }
    } catch (err) {
      console.warn('[Justificativas Auth] JWT IAP inválido ou não verificado:', (err as Error).message);
    }
  }

  const trustIapEmailHeader =
    params.trustIapHeaders === true || process.env.TRUST_IAP_HEADERS === 'true';

  if (trustIapEmailHeader) {
    const rawIapEmail = getHeaderSingleValue(params.headers, 'x-goog-authenticated-user-email');
    if (rawIapEmail) {
      const stripped = rawIapEmail.trim().replace(/^accounts\.google\.com:/i, '');
      const parsed = parseIncomingUserIdentity(stripped);
      if (parsed && parsed.email) {
        return { source: 'iap_header', identity: parsed };
      }
    }
  }

  return null;
}

export async function resolveJustificationAuditContext(params: {
  req: Pick<Request, 'headers'>;
  bodyUser: unknown;
  bodyVisitorId: unknown;
  trustIapHeaders?: boolean;
  iapAudience?: string;
  verifyIapJwt?: IapJwtVerifier;
}): Promise<ResolvedJustificationAuditContext> {
  const visitorId = sanitizeVisitorId(params.bodyVisitorId);

  const trustedIap = await resolveTrustedIapIdentity({
    headers: params.req.headers as Record<string, string | string[] | undefined>,
    trustIapHeaders: params.trustIapHeaders,
    iapAudience: params.iapAudience,
    verifyIapJwt: params.verifyIapJwt,
  });

  if (trustedIap) {
    return {
      updatedBy: trustedIap.identity.auditIdentifier,
      ...(trustedIap.identity.name ? { updatedByName: trustedIap.identity.name } : {}),
      ...(trustedIap.identity.email ? { updatedByEmail: trustedIap.identity.email } : {}),
      ...(visitorId ? { visitorId } : {}),
      identitySource: trustedIap.source,
    };
  }

  const appLoginIdentity = parseIncomingUserIdentity(params.bodyUser);
  if (appLoginIdentity) {
    return {
      updatedBy: appLoginIdentity.auditIdentifier,
      ...(appLoginIdentity.name ? { updatedByName: appLoginIdentity.name } : {}),
      ...(appLoginIdentity.email ? { updatedByEmail: appLoginIdentity.email } : {}),
      ...(visitorId ? { visitorId } : {}),
      identitySource: 'app_login',
    };
  }

  return {
    updatedBy: UNIDENTIFIED_USER_LABEL,
    ...(visitorId ? { visitorId } : {}),
    identitySource: 'unidentified',
  };
}

export function normalizedCompanyName(companyId: string): string {
  const company = companyId.toLowerCase();
  if (company === 'nio') return 'NIO';
  if (company === 'vtal') return 'V.tal';
  if (company === 'tecto') return 'Tecto';
  return companyId;
}

export function periodToBigQueryDate(period: string): string | null {
  const match = period.match(/^(\d{4})[\/-](\d{1,2})$/);
  if (!match) return null;
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return `${match[1]}-${String(month).padStart(2, '0')}-01`;
}

export function extractSafeAuditUpdatedBy(raw: unknown): string {
  const parsed = parseIncomingUserIdentity(raw);
  return parsed ? parsed.auditIdentifier : '';
}

type StoredImpact = {
  id?: unknown;
  name?: unknown;
  value?: unknown;
  justification?: unknown;
};

export function flattenJustificationSnapshot(
  companyId: string,
  objectPath: string,
  payload: Record<string, unknown>,
  period: string
): Array<Record<string, unknown>> {
  const periodDate = periodToBigQueryDate(period);
  if (!periodDate) throw new Error(`Período inválido para sincronização: ${period}`);

  const row = payload.row && typeof payload.row === 'object' ? (payload.row as Record<string, unknown>) : {};
  const periods =
    payload.periods && typeof payload.periods === 'object'
      ? (payload.periods as Record<string, unknown>)
      : {};
  const periodData =
    periods[period] && typeof periods[period] === 'object'
      ? (periods[period] as Record<string, unknown>)
      : {};
  const metadataByPeriod =
    payload.periodMetadata && typeof payload.periodMetadata === 'object'
      ? (payload.periodMetadata as Record<string, unknown>)
      : {};
  const periodMetadata =
    metadataByPeriod[period] && typeof metadataByPeriod[period] === 'object'
      ? (metadataByPeriod[period] as Record<string, unknown>)
      : {};

  const updatedAt = String(periodMetadata.updatedAt || payload.updatedAt || new Date().toISOString());
  const updatedBy =
    extractSafeAuditUpdatedBy(periodMetadata.updatedBy) ||
    extractSafeAuditUpdatedBy(payload.updatedBy) ||
    UNIDENTIFIED_USER_LABEL;

  const snapshotId = createHash('sha256')
    .update(`${companyId}|${payload.rowId}|${period}|${updatedAt}`)
    .digest('hex');

  const groups = [
    { key: 'momImpacts', comparison: 'MOM_VS_MES_ANTERIOR' },
    { key: 'vsOrcadoImpacts', comparison: 'MES_VS_ORCADO' },
    { key: 'ytdImpacts', comparison: 'YTD_VS_ORCADO' },
  ];
  const rows: Array<Record<string, unknown>> = [];

  for (const group of groups) {
    const impacts = Array.isArray(periodData[group.key]) ? (periodData[group.key] as StoredImpact[]) : [];
    for (const impact of impacts) {
      const numericValue = Number(impact.value);
      rows.push({
        SNAPSHOT_ID: snapshotId,
        COMPANY_ID: companyId.toLowerCase(),
        EMPRESA: normalizedCompanyName(companyId),
        ROW_ID: String(payload.rowId || ''),
        CLASSIFICACAO_FPA: String(payload.classification || row.n3 || ''),
        DIRETORIA: String(row.diretoria || '-'),
        AREA: String(row.area || '-'),
        NIVEL_2: String(row.nivel2 || '-'),
        NIVEL_3: String(row.nivel3 || '-'),
        NIVEL_4: String(row.nivel4 || '-'),
        ANOMES: periodDate,
        PERIODO: period,
        TIPO_COMPARACAO: group.comparison,
        IMPACT_ID: String(impact.id || ''),
        IMPACTO: String(impact.name || ''),
        VALOR: Number.isFinite(numericValue) ? numericValue : 0,
        JUSTIFICATIVA: String(impact.justification || ''),
        UPDATED_AT: updatedAt,
        UPDATED_BY: updatedBy,
        OBJECT_PATH: objectPath,
        IS_EMPTY_SNAPSHOT: false,
      });
    }
  }

  if (rows.length === 0) {
    rows.push({
      SNAPSHOT_ID: snapshotId,
      COMPANY_ID: companyId.toLowerCase(),
      EMPRESA: normalizedCompanyName(companyId),
      ROW_ID: String(payload.rowId || ''),
      CLASSIFICACAO_FPA: String(payload.classification || row.n3 || ''),
      DIRETORIA: String(row.diretoria || '-'),
      AREA: String(row.area || '-'),
      NIVEL_2: String(row.nivel2 || '-'),
      NIVEL_3: String(row.nivel3 || '-'),
      NIVEL_4: String(row.nivel4 || '-'),
      ANOMES: periodDate,
      PERIODO: period,
      TIPO_COMPARACAO: 'SEM_IMPACTOS',
      IMPACT_ID: '',
      IMPACTO: '',
      VALOR: 0,
      JUSTIFICATIVA: '',
      UPDATED_AT: updatedAt,
      UPDATED_BY: updatedBy,
      OBJECT_PATH: objectPath,
      IS_EMPTY_SNAPSHOT: true,
    });
  }

  return rows;
}

export function buildUpdatedJustificationPayload(params: {
  existingPayload: Record<string, unknown>;
  cleanCompany: string;
  period: string;
  row: Record<string, unknown>;
  justifications: unknown;
  updatedAt: string;
  audit: ResolvedJustificationAuditContext;
}): Record<string, unknown> {
  const { existingPayload, cleanCompany, period, row, justifications, updatedAt, audit } = params;

  const currentPeriods =
    existingPayload.periods && typeof existingPayload.periods === 'object'
      ? ({ ...(existingPayload.periods as Record<string, unknown>) })
      : {};

  // Compatibilidade com algum arquivo criado no formato anterior (sem `periods`).
  if (
    existingPayload.period &&
    existingPayload.justifications &&
    !currentPeriods[String(existingPayload.period)]
  ) {
    currentPeriods[String(existingPayload.period)] = existingPayload.justifications;
  }

  const periodMetadata =
    existingPayload.periodMetadata && typeof existingPayload.periodMetadata === 'object'
      ? ({ ...(existingPayload.periodMetadata as Record<string, unknown>) })
      : {};

  currentPeriods[period] = justifications;
  periodMetadata[period] = {
    updatedAt,
    updatedBy: audit.updatedBy,
    ...(audit.updatedByName ? { updatedByName: audit.updatedByName } : {}),
    ...(audit.updatedByEmail ? { updatedByEmail: audit.updatedByEmail } : {}),
    ...(audit.visitorId ? { visitorId: audit.visitorId } : {}),
    identitySource: audit.identitySource,
  };

  return {
    schemaVersion: 2,
    companyId: cleanCompany,
    rowId: row.id,
    classification: row.n3,
    row: {
      diretoria: row.diretoria || '-',
      area: row.area || '-',
      nivel2: row.n2 || '-',
      nivel3: row.n1 || '-',
      nivel4: row.responsavel || '-',
      n3: row.n3 || '-',
    },
    periods: currentPeriods,
    periodMetadata,
    updatedAt,
    updatedBy: audit.updatedBy,
    ...(audit.updatedByName ? { updatedByName: audit.updatedByName } : {}),
    ...(audit.updatedByEmail ? { updatedByEmail: audit.updatedByEmail } : {}),
    ...(audit.visitorId ? { visitorId: audit.visitorId } : {}),
    auditMetadata: {
      updatedAt,
      updatedBy: audit.updatedBy,
      ...(audit.updatedByName ? { name: audit.updatedByName } : {}),
      ...(audit.updatedByEmail ? { email: audit.updatedByEmail } : {}),
      ...(audit.visitorId ? { visitorId: audit.visitorId } : {}),
      identitySource: audit.identitySource,
    },
  };
}
