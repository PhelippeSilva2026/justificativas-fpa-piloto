const VISITOR_STORAGE_KEY = 'portal_visitor_id_v1';
const USER_IDENTITY_KEY = 'portal_user_identity_v1';
export const IDENTITY_UPDATED_EVENT = 'portal-identity-updated';

let lastTrackedSignature = '';
let lastTrackedAt = 0;

function generateVisitorId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `pv_${crypto.randomUUID()}`;
    }
  } catch {}
  return `pv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function getOrCreateVisitorId(): string {
  try {
    const existing = localStorage.getItem(VISITOR_STORAGE_KEY);
    if (existing && existing.trim()) {
      return existing.trim();
    }
    const created = generateVisitorId();
    localStorage.setItem(VISITOR_STORAGE_KEY, created);
    return created;
  } catch {
    return 'pv_ephemeral';
  }
}

export function getSavedUserIdentity(): string {
  try {
    return (localStorage.getItem(USER_IDENTITY_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function setSavedUserIdentity(identity: string): string {
  const cleaned = identity.trim().slice(0, 120);
  try {
    if (cleaned) {
      localStorage.setItem(USER_IDENTITY_KEY, cleaned);
    } else {
      localStorage.removeItem(USER_IDENTITY_KEY);
    }
    window.dispatchEvent(new CustomEvent(IDENTITY_UPDATED_EVENT, { detail: cleaned }));
  } catch {}
  return cleaned;
}

/**
 * Lê identificação vinda da URL (?user=, ?email=, ?upn=, ?userPrincipalName=, ?usuario=, ?nome=),
 * útil quando o Power BI embute o portal passando USERPRINCIPALNAME() na URL.
 */
export function extractIdentityFromUrl(): string {
  try {
    const candidateKeys = ['user', 'email', 'userEmail', 'upn', 'userPrincipalName', 'usuario', 'nome'];
    const searchParams = new URLSearchParams(window.location.search);
    for (const key of candidateKeys) {
      const val = searchParams.get(key);
      if (val && val.trim().length >= 2) {
        return val.trim().slice(0, 120);
      }
    }

    if (window.location.hash && window.location.hash.includes('=')) {
      const hashQuery = window.location.hash.replace(/^#/, '').split('?').pop() || '';
      const hashParams = new URLSearchParams(hashQuery);
      for (const key of candidateKeys) {
        const val = hashParams.get(key);
        if (val && val.trim().length >= 2) {
          return val.trim().slice(0, 120);
        }
      }
    }
  } catch {}
  return '';
}

export async function syncVisitorIdentityToServer(userIdentifier: string): Promise<void> {
  const cleaned = setSavedUserIdentity(userIdentifier);
  if (!cleaned) return;
  try {
    await fetch('/api/analytics/identify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        visitorId: getOrCreateVisitorId(),
        userIdentifier: cleaned,
      }),
    });
  } catch {}
}

export async function resolveInitialUserIdentity(): Promise<{
  identity: string;
  source: 'sso' | 'url' | 'saved' | 'none';
}> {
  const fromUrl = extractIdentityFromUrl();
  if (fromUrl) {
    await syncVisitorIdentityToServer(fromUrl);
    return { identity: fromUrl, source: 'url' };
  }

  const saved = getSavedUserIdentity();
  if (saved) {
    return { identity: saved, source: 'saved' };
  }

  try {
    const visitorId = getOrCreateVisitorId();
    const resp = await fetch(`/api/analytics/whoami?visitorId=${encodeURIComponent(visitorId)}`);
    if (resp.ok) {
      const data = (await resp.json()) as { ssoUser?: string | null; knownUser?: string | null };
      if (data.ssoUser) {
        setSavedUserIdentity(data.ssoUser);
        return { identity: data.ssoUser, source: 'sso' };
      }
      if (data.knownUser) {
        setSavedUserIdentity(data.knownUser);
        return { identity: data.knownUser, source: 'saved' };
      }
    }
  } catch {}

  return { identity: '', source: 'none' };
}

export async function trackPageAccess(params: {
  pageId: string;
  pageLabel: string;
  companyId?: string | null;
}): Promise<void> {
  const urlIdentity = extractIdentityFromUrl();
  if (urlIdentity && !getSavedUserIdentity()) {
    setSavedUserIdentity(urlIdentity);
  }

  const activeIdentity = urlIdentity || getSavedUserIdentity();
  const signature = `${params.pageId}|${params.companyId || ''}|${activeIdentity}`;
  const now = Date.now();
  if (signature === lastTrackedSignature && now - lastTrackedAt < 2500) {
    return;
  }
  lastTrackedSignature = signature;
  lastTrackedAt = now;

  try {
    await fetch('/api/analytics/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        pageId: params.pageId,
        pageLabel: params.pageLabel,
        companyId: params.companyId || undefined,
        visitorId: getOrCreateVisitorId(),
        userIdentifier: activeIdentity || undefined,
      }),
    });
  } catch {
    // Rastreamento silencioso nunca interrompe a navegação
  }
}
