export const UNIDENTIFIED_USER_LABEL = 'Usuário não identificado';
export const MISSING_IDENTITY_SAVE_MESSAGE =
  'Identifique-se com seu e-mail corporativo ou nome antes de salvar a justificativa.';

export interface StructuredUserIdentity {
  name?: string;
  email?: string;
}

export interface ResolvedClientIdentity {
  isIdentified: boolean;
  requestUserPayload: StructuredUserIdentity | string | null;
  auditIdentifier: string;
  name?: string;
  email?: string;
}

const MAX_IDENTITY_TEXT_LEN = 120;
const MAX_VISITOR_ID_LEN = 64;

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

export function sanitizeClientIdentityText(value: unknown, maxLen = MAX_IDENTITY_TEXT_LEN): string {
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

export function sanitizeClientVisitorId(value: unknown): string {
  if (value === null || value === undefined || typeof value === 'object') {
    return '';
  }
  const cleaned = String(value)
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, '')
    .trim()
    .replace(/[^A-Za-z0-9_.:@-]/g, '')
    .slice(0, MAX_VISITOR_ID_LEN);

  if (!cleaned || REJECTED_IDENTITY_LITERALS.has(cleaned.toLowerCase())) {
    return '';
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

export function parseClientUserIdentity(rawIdentity: unknown): ResolvedClientIdentity {
  let objCandidate: Record<string, unknown> | null = null;

  if (rawIdentity && typeof rawIdentity === 'object' && !Array.isArray(rawIdentity)) {
    objCandidate = rawIdentity as Record<string, unknown>;
  } else if (typeof rawIdentity === 'string') {
    objCandidate = tryParseJsonObject(rawIdentity);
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
      const cleaned = sanitizeClientIdentityText(candidate, MAX_IDENTITY_TEXT_LEN);
      if (cleaned) {
        email = cleaned;
        break;
      }
    }

    const fallbackUser = sanitizeClientIdentityText(
      objCandidate.user ?? objCandidate.identifier ?? objCandidate.auditId,
      MAX_IDENTITY_TEXT_LEN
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
      const cleaned = sanitizeClientIdentityText(candidate, MAX_IDENTITY_TEXT_LEN);
      if (cleaned && cleaned.toLowerCase() !== email.toLowerCase()) {
        name = cleaned;
        break;
      }
    }
    if (!name && fallbackUser && fallbackUser.toLowerCase() !== email.toLowerCase()) {
      name = fallbackUser;
    }

    const auditIdentifier = email || name;
    if (!auditIdentifier) {
      return {
        isIdentified: false,
        requestUserPayload: null,
        auditIdentifier: '',
      };
    }

    const structured: StructuredUserIdentity = {};
    if (name) structured.name = name;
    if (email) structured.email = email;

    return {
      isIdentified: true,
      requestUserPayload: structured,
      auditIdentifier,
      ...(name ? { name } : {}),
      ...(email ? { email } : {}),
    };
  }

  const text = sanitizeClientIdentityText(rawIdentity, MAX_IDENTITY_TEXT_LEN);
  if (!text) {
    return {
      isIdentified: false,
      requestUserPayload: null,
      auditIdentifier: '',
    };
  }

  const nameEmailMatch = text.match(/^([^<>]{1,100})<\s*([^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)\s*>$/);
  if (nameEmailMatch) {
    const parsedName = sanitizeClientIdentityText(nameEmailMatch[1], MAX_IDENTITY_TEXT_LEN);
    const parsedEmail = sanitizeClientIdentityText(nameEmailMatch[2], MAX_IDENTITY_TEXT_LEN);
    if (parsedEmail) {
      const structured: StructuredUserIdentity = { email: parsedEmail };
      if (parsedName) structured.name = parsedName;
      return {
        isIdentified: true,
        requestUserPayload: structured,
        auditIdentifier: parsedEmail,
        ...(parsedName ? { name: parsedName } : {}),
        email: parsedEmail,
      };
    }
  }

  if (looksLikeEmail(text)) {
    return {
      isIdentified: true,
      requestUserPayload: text,
      auditIdentifier: text,
      email: text,
    };
  }

  return {
    isIdentified: true,
    requestUserPayload: text,
    auditIdentifier: text,
    name: text,
  };
}

export type BuildSaveRequestResult =
  | {
      ok: true;
      identity: ResolvedClientIdentity;
      body: {
        companyId: string;
        period: string;
        row: unknown;
        justifications: unknown;
        user: StructuredUserIdentity | string;
        visitorId: string;
      };
    }
  | {
      ok: false;
      errorMessage: string;
    };

export function buildJustificationSaveRequestBody(params: {
  companyId: string;
  period: string;
  row: unknown;
  justifications: unknown;
  rawUserIdentity: unknown;
  visitorId: unknown;
}): BuildSaveRequestResult {
  const identity = parseClientUserIdentity(params.rawUserIdentity);
  if (!identity.isIdentified || !identity.requestUserPayload) {
    return {
      ok: false,
      errorMessage: MISSING_IDENTITY_SAVE_MESSAGE,
    };
  }

  const cleanVisitorId = sanitizeClientVisitorId(params.visitorId) || 'pv_ephemeral';

  return {
    ok: true,
    identity,
    body: {
      companyId: params.companyId,
      period: params.period,
      row: params.row,
      justifications: params.justifications,
      user: identity.requestUserPayload,
      visitorId: cleanVisitorId,
    },
  };
}
