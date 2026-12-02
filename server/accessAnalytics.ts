import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Request } from 'express';
import type { Storage } from '@google-cloud/storage';

export type IdentitySource = 'sso' | 'self_declared' | 'anonymous';

export interface AccessEventRecord {
  id: string;
  timestamp: string;
  userKey: string;
  userLabel: string;
  identitySource: IdentitySource;
  visitorId: string;
  pageId: string;
  pageLabel: string;
  companyId?: string;
  ip: string;
  userAgentSummary: string;
}

interface PersistedAdminAuthConfig {
  salt: string;
  hash: string;
  createdAt: string;
  updatedAt: string;
}

interface PersistedAccessLogsPayload {
  version: number;
  updatedAt: string;
  events: AccessEventRecord[];
}

export interface AccessPageCount {
  pageId: string;
  pageLabel: string;
  count: number;
  lastAccessAt: string;
}

export interface AccessUserSummary {
  userKey: string;
  userLabel: string;
  identitySource: IdentitySource;
  totalAccesses: number;
  uniquePagesCount: number;
  pagesBreakdown: AccessPageCount[];
  firstAccessAt: string;
  lastAccessAt: string;
  lastBrowser: string;
  lastIp: string;
}

export interface AccessPageSummary {
  pageId: string;
  pageLabel: string;
  totalAccesses: number;
  uniqueUsersCount: number;
  sharePercent: number;
  lastAccessAt: string;
}

export interface AccessDailyPoint {
  date: string;
  label: string;
  accesses: number;
  uniqueUsers: number;
}

export interface AccessAnalyticsSummary {
  totals: {
    totalAccesses: number;
    uniqueUsers: number;
    identifiedUsers: number;
    anonymousVisitors: number;
    uniquePages: number;
    accessesToday: number;
    accessesLast7Days: number;
    mostVisitedPage: { pageId: string; pageLabel: string; count: number } | null;
  };
  users: AccessUserSummary[];
  pages: AccessPageSummary[];
  dailyTrend: AccessDailyPoint[];
  recentEvents: AccessEventRecord[];
  storageInfo: {
    persistentGcs: boolean;
    totalStoredEvents: number;
    envManagedAuth: boolean;
  };
}

export interface StorageProvider {
  getStorage: () => Storage;
  getBucketName: () => string;
}

const MAX_RETAINED_EVENTS = 25_000;
const TOKEN_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
const DEDUPE_WINDOW_MS = 3_000;
const AUTH_RATE_WINDOW_MS = 5 * 60 * 1000;
const AUTH_MAX_FAILED_ATTEMPTS = 10;

const GCS_EVENTS_OBJECT = 'analytics/portal_access_events.json';
const GCS_AUTH_OBJECT = 'analytics/admin_auth_config.json';

const localCacheDir = path.join(process.cwd(), 'server', 'bucket_cache');
const localEventsPath = path.join(localCacheDir, 'portal_access_events.json');
const localAuthPath = path.join(localCacheDir, 'admin_auth_config.json');

// Fallback in-memory session secret when ADMIN_SESSION_SECRET is not set
const runtimeSessionSecret =
  process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SESSION_SECRET.trim().length >= 16
    ? process.env.ADMIN_SESSION_SECRET.trim()
    : randomBytes(32).toString('hex');

let storageProvider: StorageProvider | null = null;
let initialized = false;
let initPromise: Promise<void> | null = null;
let eventsStore: AccessEventRecord[] = [];
let persistedAdminConfig: PersistedAdminAuthConfig | null = null;
let lastGcsSyncSucceeded = false;
let hasLoadedInitialGcsEvents = false;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
const recentDedupeMap = new Map<string, number>();
const failedAuthAttempts = new Map<string, number[]>();

function ensureLocalDir() {
  if (!fs.existsSync(localCacheDir)) {
    fs.mkdirSync(localCacheDir, { recursive: true });
  }
}

function getEnvAdminPassword(): string {
  return (process.env.ADMIN_ACCESS_PASSWORD || '').trim();
}

export function isEnvManagedAdminAuth(): boolean {
  return getEnvAdminPassword().length > 0;
}

function hashPasswordScrypt(password: string, saltHex: string): Buffer {
  return scryptSync(password, saltHex, 64);
}

function constantTimeEqualsString(a: string, b: string): boolean {
  const digestA = createHash('sha256').update(a).digest();
  const digestB = createHash('sha256').update(b).digest();
  return timingSafeEqual(digestA, digestB);
}

export function getAdminAuthStatus() {
  const envManaged = isEnvManagedAdminAuth();
  const hasStoredHash = Boolean(persistedAdminConfig?.salt && persistedAdminConfig?.hash);
  return {
    configured: envManaged || hasStoredHash,
    envManaged,
    needsInitialSetup: !envManaged && !hasStoredHash,
  };
}

export function extractClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  const raw = Array.isArray(xff) ? xff[0] : typeof xff === 'string' ? xff.split(',')[0] : req.ip || '';
  const cleaned = String(raw || '').trim().replace(/^::ffff:/, '');
  return cleaned.slice(0, 64) || 'desconhecido';
}

export function checkAndRecordAuthRateLimit(ip: string, isFailure = false): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const list = (failedAuthAttempts.get(ip) || []).filter((ts) => now - ts < AUTH_RATE_WINDOW_MS);

  if (list.length >= AUTH_MAX_FAILED_ATTEMPTS) {
    const oldest = list[0];
    const retryAfterSec = Math.max(1, Math.ceil((AUTH_RATE_WINDOW_MS - (now - oldest)) / 1000));
    failedAuthAttempts.set(ip, list);
    return { allowed: false, retryAfterSec };
  }

  if (isFailure) {
    list.push(now);
    failedAuthAttempts.set(ip, list);
  } else {
    failedAuthAttempts.set(ip, list);
  }

  return { allowed: true, retryAfterSec: 0 };
}

export function clearAuthRateLimit(ip: string) {
  failedAuthAttempts.delete(ip);
}

async function saveAdminConfig(config: PersistedAdminAuthConfig): Promise<void> {
  persistedAdminConfig = config;
  const serialized = JSON.stringify(config, null, 2);

  try {
    ensureLocalDir();
    fs.writeFileSync(localAuthPath, serialized, 'utf-8');
  } catch (err) {
    console.warn('[AccessAnalytics] Falha ao gravar config admin localmente:', (err as Error).message);
  }

  if (storageProvider) {
    try {
      const storage = storageProvider.getStorage();
      const bucket = storage.bucket(storageProvider.getBucketName());
      await bucket.file(GCS_AUTH_OBJECT).save(serialized, {
        contentType: 'application/json',
      });
    } catch (err) {
      console.warn('[AccessAnalytics] Falha ao gravar config admin no GCS:', (err as Error).message);
    }
  }
}

export async function setupInitialAdminPassword(password: string): Promise<{ token: string; expiresAt: string }> {
  await ensureInitialized();
  const status = getAdminAuthStatus();
  if (!status.needsInitialSetup) {
    const error = new Error('A senha de Administrador já está configurada.');
    (error as Error & { statusCode?: number }).statusCode = 409;
    throw error;
  }

  const trimmed = String(password || '').trim();
  if (trimmed.length < 6 || trimmed.length > 128) {
    const error = new Error('A senha deve ter entre 6 e 128 caracteres.');
    (error as Error & { statusCode?: number }).statusCode = 400;
    throw error;
  }

  const salt = randomBytes(16).toString('hex');
  const hash = hashPasswordScrypt(trimmed, salt).toString('hex');
  const now = new Date().toISOString();

  await saveAdminConfig({
    salt,
    hash,
    createdAt: now,
    updatedAt: now,
  });

  return issueAdminToken();
}

export async function verifyAdminPassword(password: string): Promise<boolean> {
  await ensureInitialized();
  const candidate = String(password || '');
  if (!candidate) return false;

  const envPassword = getEnvAdminPassword();
  if (envPassword) {
    return constantTimeEqualsString(candidate, envPassword);
  }

  if (!persistedAdminConfig?.salt || !persistedAdminConfig?.hash) {
    return false;
  }

  try {
    const expectedBuf = Buffer.from(persistedAdminConfig.hash, 'hex');
    const actualBuf = hashPasswordScrypt(candidate, persistedAdminConfig.salt);
    if (expectedBuf.length !== actualBuf.length) return false;
    return timingSafeEqual(expectedBuf, actualBuf);
  } catch {
    return false;
  }
}

export async function changeAdminPassword(currentPassword: string, newPassword: string): Promise<void> {
  await ensureInitialized();
  if (isEnvManagedAdminAuth()) {
    const error = new Error('A senha está gerenciada pela variável ADMIN_ACCESS_PASSWORD no servidor.');
    (error as Error & { statusCode?: number }).statusCode = 400;
    throw error;
  }

  const validCurrent = await verifyAdminPassword(currentPassword);
  if (!validCurrent) {
    const error = new Error('Senha atual incorreta.');
    (error as Error & { statusCode?: number }).statusCode = 401;
    throw error;
  }

  const trimmed = String(newPassword || '').trim();
  if (trimmed.length < 6 || trimmed.length > 128) {
    const error = new Error('A nova senha deve ter entre 6 e 128 caracteres.');
    (error as Error & { statusCode?: number }).statusCode = 400;
    throw error;
  }

  const salt = randomBytes(16).toString('hex');
  const hash = hashPasswordScrypt(trimmed, salt).toString('hex');
  const now = new Date().toISOString();

  await saveAdminConfig({
    salt,
    hash,
    createdAt: persistedAdminConfig?.createdAt || now,
    updatedAt: now,
  });
}

export function issueAdminToken(): { token: string; expiresAt: string } {
  const now = Date.now();
  const exp = now + TOKEN_TTL_MS;
  const payload = {
    sub: 'portal-admin',
    role: 'admin',
    iat: now,
    exp,
    jti: randomBytes(12).toString('hex'),
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const signature = createHmac('sha256', runtimeSessionSecret).update(encodedPayload).digest('base64url');
  return {
    token: `${encodedPayload}.${signature}`,
    expiresAt: new Date(exp).toISOString(),
  };
}

export function verifyAdminBearerToken(authHeader: string | undefined): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 2) return false;

  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) return false;

  try {
    const expectedSig = createHmac('sha256', runtimeSessionSecret).update(encodedPayload).digest('base64url');
    const sigBuf = Buffer.from(signature, 'utf-8');
    const expBuf = Buffer.from(expectedSig, 'utf-8');
    if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
      return false;
    }

    const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf-8')) as {
      role?: string;
      exp?: number;
    };
    if (parsed.role !== 'admin') return false;
    if (typeof parsed.exp !== 'number' || Date.now() > parsed.exp) return false;
    return true;
  } catch {
    return false;
  }
}

function summarizeUserAgent(rawUa: string | undefined): string {
  const ua = String(rawUa || '').trim();
  if (!ua) return 'Desconhecido';

  let browser = 'Navegador';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  let os = '';
  if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iOS/i.test(ua)) os = 'iOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return os ? `${browser} · ${os}` : browser;
}

function extractSsoUser(req: Request): string | null {
  const headerNames = [
    'x-goog-authenticated-user-email',
    'x-forwarded-email',
    'x-auth-request-email',
    'x-forwarded-user',
    'x-user-email',
  ];

  for (const headerName of headerNames) {
    const raw = req.headers[headerName];
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (typeof value === 'string' && value.trim()) {
      const cleaned = value.trim().replace(/^accounts\.google\.com:/i, '').slice(0, 120);
      if (cleaned) return cleaned;
    }
  }
  return null;
}

function sanitizeText(value: unknown, maxLen: number): string {
  return String(value ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function formatSaoPauloDayKey(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value || '2026';
  const month = parts.find((p) => p.type === 'month')?.value || '01';
  const day = parts.find((p) => p.type === 'day')?.value || '01';
  return `${year}-${month}-${day}`;
}

function formatDayLabelPt(dayKey: string): string {
  const [, month, day] = dayKey.split('-');
  return `${day}/${month}`;
}

async function flushEventsToStorage(): Promise<void> {
  if (storageProvider && !hasLoadedInitialGcsEvents) {
    try {
      const storage = storageProvider.getStorage();
      const bucket = storage.bucket(storageProvider.getBucketName());
      const [eventsExists] = await bucket.file(GCS_EVENTS_OBJECT).exists();
      if (eventsExists) {
        const [contents] = await bucket.file(GCS_EVENTS_OBJECT).download();
        const parsed = JSON.parse(contents.toString('utf-8')) as PersistedAccessLogsPayload;
        if (Array.isArray(parsed?.events)) {
          const localIds = new Set(eventsStore.map((e) => e.id));
          const merged = [...eventsStore];
          for (const gcsEvt of parsed.events) {
            if (!localIds.has(gcsEvt.id)) {
              merged.push(gcsEvt);
            }
          }
          merged.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
          eventsStore = merged.slice(-MAX_RETAINED_EVENTS);
        }
      }
      hasLoadedInitialGcsEvents = true;
    } catch (err) {
      console.warn('[AccessAnalytics] Aguardando leitura inicial GCS antes de gravar:', (err as Error).message);
    }
  }

  const payload: PersistedAccessLogsPayload = {
    version: 1,
    updatedAt: new Date().toISOString(),
    events: eventsStore,
  };
  const serialized = JSON.stringify(payload);

  try {
    ensureLocalDir();
    fs.writeFileSync(localEventsPath, serialized, 'utf-8');
  } catch (err) {
    console.warn('[AccessAnalytics] Erro ao salvar eventos em disco:', (err as Error).message);
  }

  if (storageProvider && hasLoadedInitialGcsEvents) {
    try {
      const storage = storageProvider.getStorage();
      const bucket = storage.bucket(storageProvider.getBucketName());
      await bucket.file(GCS_EVENTS_OBJECT).save(serialized, {
        contentType: 'application/json',
      });
      lastGcsSyncSucceeded = true;
    } catch (err) {
      lastGcsSyncSucceeded = false;
      console.warn('[AccessAnalytics] Erro ao salvar eventos no GCS:', (err as Error).message);
    }
  }
}

function scheduleFlush(immediate = false) {
  if (immediate) {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    void flushEventsToStorage();
    return;
  }
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushEventsToStorage().catch(() => {});
  }, 500);
}

export async function flushAccessAnalyticsNow(): Promise<void> {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  await flushEventsToStorage();
}

export async function initAccessAnalytics(provider: StorageProvider): Promise<void> {
  storageProvider = provider;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    // 1. Load local cache first for immediate availability
    try {
      if (fs.existsSync(localEventsPath)) {
        const parsed = JSON.parse(fs.readFileSync(localEventsPath, 'utf-8')) as PersistedAccessLogsPayload;
        if (Array.isArray(parsed?.events)) {
          eventsStore = parsed.events.slice(-MAX_RETAINED_EVENTS);
        }
      }
    } catch {}

    try {
      if (fs.existsSync(localAuthPath)) {
        const parsed = JSON.parse(fs.readFileSync(localAuthPath, 'utf-8')) as PersistedAdminAuthConfig;
        if (parsed?.salt && parsed?.hash) {
          persistedAdminConfig = parsed;
        }
      }
    } catch {}

    // 2. Sync from GCS if available (GCS is authoritative across deploys/restarts)
    if (storageProvider) {
      try {
        const storage = storageProvider.getStorage();
        const bucket = storage.bucket(storageProvider.getBucketName());

        const [eventsExists] = await bucket.file(GCS_EVENTS_OBJECT).exists();
        if (eventsExists) {
          const [contents] = await bucket.file(GCS_EVENTS_OBJECT).download();
          const parsed = JSON.parse(contents.toString('utf-8')) as PersistedAccessLogsPayload;
          if (Array.isArray(parsed?.events)) {
            const gcsIds = new Set(parsed.events.map((e) => e.id));
            const merged = [...parsed.events];
            for (const localEvt of eventsStore) {
              if (!gcsIds.has(localEvt.id)) {
                merged.push(localEvt);
              }
            }
            merged.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
            eventsStore = merged.slice(-MAX_RETAINED_EVENTS);
            ensureLocalDir();
            fs.writeFileSync(
              localEventsPath,
              JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), events: eventsStore }),
              'utf-8'
            );
          }
        }
        hasLoadedInitialGcsEvents = true;
        lastGcsSyncSucceeded = true;
      } catch (err) {
        console.warn('[AccessAnalytics] Sincronização inicial GCS (eventos):', (err as Error).message);
      }

      try {
        const storage = storageProvider.getStorage();
        const bucket = storage.bucket(storageProvider.getBucketName());
        const [authExists] = await bucket.file(GCS_AUTH_OBJECT).exists();
        if (authExists) {
          const [contents] = await bucket.file(GCS_AUTH_OBJECT).download();
          const parsed = JSON.parse(contents.toString('utf-8')) as PersistedAdminAuthConfig;
          if (parsed?.salt && parsed?.hash) {
            persistedAdminConfig = parsed;
            ensureLocalDir();
            fs.writeFileSync(localAuthPath, JSON.stringify(parsed, null, 2), 'utf-8');
          }
        }
      } catch (err) {
        console.warn('[AccessAnalytics] Sincronização inicial GCS (auth):', (err as Error).message);
      }
    }

    initialized = true;
  })();

  return initPromise;
}

async function ensureInitialized(): Promise<void> {
  if (initialized) return;
  if (initPromise) {
    await initPromise;
    return;
  }
  await initAccessAnalytics(
    storageProvider || {
      getStorage: () => {
        throw new Error('Storage não configurado');
      },
      getBucketName: () => 'vtal-bucket-financeiro-prd',
    }
  );
}

export async function recordAccessEvent(
  req: Request,
  body: Record<string, unknown>
): Promise<{ recorded: boolean; deduplicated?: boolean; event?: AccessEventRecord }> {
  await ensureInitialized();

  const pageId = sanitizeText(body.pageId, 80);
  const pageLabel = sanitizeText(body.pageLabel, 120);
  if (!pageId || !pageLabel) {
    return { recorded: false };
  }

  const companyId = sanitizeText(body.companyId, 32) || undefined;
  const rawVisitorId = sanitizeText(body.visitorId, 64);
  const clientIdentity = sanitizeText(body.userIdentifier, 120);
  const ip = extractClientIp(req);
  const userAgentSummary = summarizeUserAgent(req.headers['user-agent']);
  const ssoUser = extractSsoUser(req);

  const fallbackVisitorSeed = rawVisitorId || createHash('sha256').update(`${ip}|${userAgentSummary}`).digest('hex').slice(0, 12);
  const shortAnonTag = createHash('sha256').update(fallbackVisitorSeed).digest('hex').slice(0, 5).toUpperCase();

  let identitySource: IdentitySource = 'anonymous';
  let userKey = `anon:${shortAnonTag}`;
  let userLabel = `Visitante #${shortAnonTag}`;

  if (ssoUser) {
    identitySource = 'sso';
    userKey = `sso:${ssoUser.toLowerCase()}`;
    userLabel = ssoUser;
  } else if (clientIdentity) {
    identitySource = 'self_declared';
    userKey = `user:${clientIdentity.toLowerCase()}`;
    userLabel = clientIdentity;
  }

  const dedupeKey = `${userKey}|${fallbackVisitorSeed}|${pageId}`;
  const nowMs = Date.now();
  const prevMs = recentDedupeMap.get(dedupeKey);
  if (prevMs && nowMs - prevMs < DEDUPE_WINDOW_MS) {
    return { recorded: false, deduplicated: true };
  }
  recentDedupeMap.set(dedupeKey, nowMs);

  // Clean stale dedupe keys occasionally
  if (recentDedupeMap.size > 2000) {
    for (const [k, ts] of recentDedupeMap.entries()) {
      if (nowMs - ts > DEDUPE_WINDOW_MS * 4) {
        recentDedupeMap.delete(k);
      }
    }
  }

  const event: AccessEventRecord = {
    id: `${nowMs}-${randomBytes(4).toString('hex')}`,
    timestamp: new Date(nowMs).toISOString(),
    userKey,
    userLabel,
    identitySource,
    visitorId: fallbackVisitorSeed,
    pageId,
    pageLabel,
    ...(companyId ? { companyId } : {}),
    ip,
    userAgentSummary,
  };

  eventsStore.push(event);
  if (eventsStore.length > MAX_RETAINED_EVENTS) {
    eventsStore = eventsStore.slice(-MAX_RETAINED_EVENTS);
  }

  scheduleFlush();
  return { recorded: true, event };
}

export async function getAccessAnalyticsSummary(options?: {
  days?: number;
  search?: string;
}): Promise<AccessAnalyticsSummary> {
  await ensureInitialized();

  const daysFilter = options?.days && options.days > 0 ? options.days : 0;
  const searchTerm = (options?.search || '').trim().toLowerCase();
  const now = new Date();
  const cutoffMs = daysFilter > 0 ? now.getTime() - daysFilter * 24 * 60 * 60 * 1000 : 0;
  const todayKey = formatSaoPauloDayKey(now);
  const last7DaysCutoffMs = now.getTime() - 7 * 24 * 60 * 60 * 1000;

  const filteredByPeriod = eventsStore.filter((evt) => {
    const evtMs = Date.parse(evt.timestamp);
    if (!Number.isFinite(evtMs)) return false;
    if (cutoffMs > 0 && evtMs < cutoffMs) return false;
    return true;
  });

  const matchingEvents = searchTerm
    ? filteredByPeriod.filter(
        (evt) =>
          evt.userLabel.toLowerCase().includes(searchTerm) ||
          evt.pageLabel.toLowerCase().includes(searchTerm) ||
          evt.pageId.toLowerCase().includes(searchTerm) ||
          evt.ip.toLowerCase().includes(searchTerm)
      )
    : filteredByPeriod;

  const userMap = new Map<
    string,
    {
      userKey: string;
      userLabel: string;
      identitySource: IdentitySource;
      totalAccesses: number;
      pagesMap: Map<string, AccessPageCount>;
      firstAccessAt: string;
      lastAccessAt: string;
      lastBrowser: string;
      lastIp: string;
    }
  >();

  const pageMap = new Map<
    string,
    {
      pageId: string;
      pageLabel: string;
      totalAccesses: number;
      usersSet: Set<string>;
      lastAccessAt: string;
    }
  >();

  const dailyMap = new Map<string, { accesses: number; usersSet: Set<string> }>();
  let accessesToday = 0;
  let accessesLast7Days = 0;

  for (const evt of matchingEvents) {
    const evtDate = new Date(evt.timestamp);
    const evtMs = evtDate.getTime();
    const dayKey = formatSaoPauloDayKey(evtDate);

    if (dayKey === todayKey) accessesToday += 1;
    if (evtMs >= last7DaysCutoffMs) accessesLast7Days += 1;

    // Aggregate per user
    let userEntry = userMap.get(evt.userKey);
    if (!userEntry) {
      userEntry = {
        userKey: evt.userKey,
        userLabel: evt.userLabel,
        identitySource: evt.identitySource,
        totalAccesses: 0,
        pagesMap: new Map(),
        firstAccessAt: evt.timestamp,
        lastAccessAt: evt.timestamp,
        lastBrowser: evt.userAgentSummary,
        lastIp: evt.ip,
      };
      userMap.set(evt.userKey, userEntry);
    }

    userEntry.totalAccesses += 1;
    if (evt.timestamp < userEntry.firstAccessAt) {
      userEntry.firstAccessAt = evt.timestamp;
    }
    if (evt.timestamp >= userEntry.lastAccessAt) {
      userEntry.lastAccessAt = evt.timestamp;
      userEntry.lastBrowser = evt.userAgentSummary;
      userEntry.lastIp = evt.ip;
      userEntry.userLabel = evt.userLabel;
      userEntry.identitySource = evt.identitySource;
    }

    const userPage = userEntry.pagesMap.get(evt.pageId);
    if (!userPage) {
      userEntry.pagesMap.set(evt.pageId, {
        pageId: evt.pageId,
        pageLabel: evt.pageLabel,
        count: 1,
        lastAccessAt: evt.timestamp,
      });
    } else {
      userPage.count += 1;
      if (evt.timestamp > userPage.lastAccessAt) {
        userPage.lastAccessAt = evt.timestamp;
        userPage.pageLabel = evt.pageLabel;
      }
    }

    // Aggregate per page
    let pageEntry = pageMap.get(evt.pageId);
    if (!pageEntry) {
      pageEntry = {
        pageId: evt.pageId,
        pageLabel: evt.pageLabel,
        totalAccesses: 0,
        usersSet: new Set(),
        lastAccessAt: evt.timestamp,
      };
      pageMap.set(evt.pageId, pageEntry);
    }
    pageEntry.totalAccesses += 1;
    pageEntry.usersSet.add(evt.userKey);
    if (evt.timestamp > pageEntry.lastAccessAt) {
      pageEntry.lastAccessAt = evt.timestamp;
      pageEntry.pageLabel = evt.pageLabel;
    }

    // Aggregate daily trend
    let dayEntry = dailyMap.get(dayKey);
    if (!dayEntry) {
      dayEntry = { accesses: 0, usersSet: new Set() };
      dailyMap.set(dayKey, dayEntry);
    }
    dayEntry.accesses += 1;
    dayEntry.usersSet.add(evt.userKey);
  }

  const totalAccesses = matchingEvents.length;

  const users: AccessUserSummary[] = Array.from(userMap.values())
    .map((u) => ({
      userKey: u.userKey,
      userLabel: u.userLabel,
      identitySource: u.identitySource,
      totalAccesses: u.totalAccesses,
      uniquePagesCount: u.pagesMap.size,
      pagesBreakdown: Array.from(u.pagesMap.values()).sort((a, b) => b.count - a.count),
      firstAccessAt: u.firstAccessAt,
      lastAccessAt: u.lastAccessAt,
      lastBrowser: u.lastBrowser,
      lastIp: u.lastIp,
    }))
    .sort((a, b) => b.totalAccesses - a.totalAccesses || b.lastAccessAt.localeCompare(a.lastAccessAt));

  const pages: AccessPageSummary[] = Array.from(pageMap.values())
    .map((p) => ({
      pageId: p.pageId,
      pageLabel: p.pageLabel,
      totalAccesses: p.totalAccesses,
      uniqueUsersCount: p.usersSet.size,
      sharePercent: totalAccesses > 0 ? Number(((p.totalAccesses / totalAccesses) * 100).toFixed(1)) : 0,
      lastAccessAt: p.lastAccessAt,
    }))
    .sort((a, b) => b.totalAccesses - a.totalAccesses);

  const dailyTrend: AccessDailyPoint[] = Array.from(dailyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-21)
    .map(([date, stats]) => ({
      date,
      label: formatDayLabelPt(date),
      accesses: stats.accesses,
      uniqueUsers: stats.usersSet.size,
    }));

  const identifiedUsers = users.filter((u) => u.identitySource !== 'anonymous').length;
  const anonymousVisitors = users.filter((u) => u.identitySource === 'anonymous').length;

  const recentEvents = [...matchingEvents].reverse().slice(0, 150);

  return {
    totals: {
      totalAccesses,
      uniqueUsers: users.length,
      identifiedUsers,
      anonymousVisitors,
      uniquePages: pages.length,
      accessesToday,
      accessesLast7Days,
      mostVisitedPage: pages[0]
        ? { pageId: pages[0].pageId, pageLabel: pages[0].pageLabel, count: pages[0].totalAccesses }
        : null,
    },
    users,
    pages,
    dailyTrend,
    recentEvents,
    storageInfo: {
      persistentGcs: lastGcsSyncSucceeded,
      totalStoredEvents: eventsStore.length,
      envManagedAuth: isEnvManagedAdminAuth(),
    },
  };
}

export async function getWhoAmI(req: Request, visitorId?: string): Promise<{
  ssoUser: string | null;
  knownUser: string | null;
}> {
  await ensureInitialized();
  const ssoUser = extractSsoUser(req);
  if (ssoUser) {
    return { ssoUser, knownUser: ssoUser };
  }

  const cleanVisitor = sanitizeText(visitorId, 64);
  if (cleanVisitor) {
    for (let i = eventsStore.length - 1; i >= 0; i -= 1) {
      const evt = eventsStore[i];
      if (evt.visitorId === cleanVisitor && evt.identitySource !== 'anonymous' && evt.userLabel) {
        return { ssoUser: null, knownUser: evt.userLabel };
      }
    }
  }

  return { ssoUser: null, knownUser: null };
}

export async function identifyVisitorByVisitorId(params: {
  visitorId: string;
  userIdentifier: string;
}): Promise<{ updatedEvents: number; userLabel: string }> {
  await ensureInitialized();
  const cleanVisitor = sanitizeText(params.visitorId, 64);
  const cleanIdentity = sanitizeText(params.userIdentifier, 120);
  if (!cleanVisitor || !cleanIdentity) {
    return { updatedEvents: 0, userLabel: '' };
  }

  const userKey = `user:${cleanIdentity.toLowerCase()}`;
  let updatedEvents = 0;

  for (const evt of eventsStore) {
    if (evt.visitorId === cleanVisitor && evt.identitySource === 'anonymous') {
      evt.identitySource = 'self_declared';
      evt.userKey = userKey;
      evt.userLabel = cleanIdentity;
      updatedEvents += 1;
    }
  }

  if (updatedEvents > 0) {
    scheduleFlush(true);
  }

  return { updatedEvents, userLabel: cleanIdentity };
}

function escapeCsvCell(value: string): string {
  const safe = value.replace(/"/g, '""');
  return `"${safe}"`;
}

export async function buildAccessLogsCsv(options?: { days?: number; search?: string }): Promise<string> {
  const summary = await getAccessAnalyticsSummary(options);
  const cutoffMs = options?.days && options.days > 0 ? Date.now() - options.days * 24 * 60 * 60 * 1000 : 0;
  const searchTerm = (options?.search || '').trim().toLowerCase();

  const rows = eventsStore
    .filter((evt) => {
      const evtMs = Date.parse(evt.timestamp);
      if (cutoffMs > 0 && (!Number.isFinite(evtMs) || evtMs < cutoffMs)) return false;
      if (!searchTerm) return true;
      return (
        evt.userLabel.toLowerCase().includes(searchTerm) ||
        evt.pageLabel.toLowerCase().includes(searchTerm) ||
        evt.pageId.toLowerCase().includes(searchTerm) ||
        evt.ip.toLowerCase().includes(searchTerm)
      );
    })
    .reverse();

  const header = ['Data/Hora (UTC)', 'Usuário / Visitante', 'Origem Identidade', 'Página', 'ID Página', 'Empresa', 'Navegador/SO', 'IP'].join(';');
  const lines = rows.map((r) =>
    [
      escapeCsvCell(r.timestamp),
      escapeCsvCell(r.userLabel),
      escapeCsvCell(r.identitySource),
      escapeCsvCell(r.pageLabel),
      escapeCsvCell(r.pageId),
      escapeCsvCell(r.companyId || ''),
      escapeCsvCell(r.userAgentSummary),
      escapeCsvCell(r.ip),
    ].join(';')
  );

  void summary;
  return '\uFEFF' + [header, ...lines].join('\n');
}
