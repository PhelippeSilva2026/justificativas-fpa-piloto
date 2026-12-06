export const GCP_CREDENTIALS_UPDATED_EVENT = 'gcp-credentials-updated';
const BQ_CONFIG_STORAGE_KEY = 'nio_gcp_bq_config';
const DEDICATED_CREDS_STORAGE_KEY = 'nio_gcp_service_account_json_v1';

export function isCredentialErrorMessage(msg?: string | null): boolean {
  if (!msg) return false;
  return /service account|chave|651648292546|gcp_service_account_key|credencial|unauthorized|unauthenticated|invalid_grant|private_key/i.test(
    msg
  );
}

function saveCredentialsToLocalStorage(parsed: Record<string, unknown>) {
  try {
    localStorage.setItem(DEDICATED_CREDS_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignora erro de quota ou modo privado
  }
}

export async function uploadServiceAccountJson(
  rawTextOrObj: string | Record<string, unknown>
): Promise<{ serviceAccountEmail?: string; projectId?: string }> {
  let parsed: Record<string, unknown>;
  if (typeof rawTextOrObj === 'string') {
    try {
      parsed = JSON.parse(rawTextOrObj) as Record<string, unknown>;
    } catch {
      throw new Error('O arquivo selecionado não é um JSON válido.');
    }
  } else {
    parsed = rawTextOrObj;
  }

  if (!parsed || typeof parsed !== 'object' || !parsed.private_key || !parsed.client_email) {
    throw new Error(
      'JSON inválido para Service Account GCP (campos "client_email" e "private_key" são obrigatórios).'
    );
  }

  const res = await fetch('/api/gcp/credentials', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credentials: parsed }),
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json?.success) {
    throw new Error(json?.message || 'Não foi possível validar a Service Account no BigQuery.');
  }

  saveCredentialsToLocalStorage(parsed);
  window.dispatchEvent(new CustomEvent(GCP_CREDENTIALS_UPDATED_EVENT));

  return {
    serviceAccountEmail: json.serviceAccountEmail,
    projectId: json.projectId,
  };
}

let syncPromise: Promise<boolean> | null = null;

export async function syncStoredCredentialsIfNeeded(force = false): Promise<boolean> {
  if (syncPromise) return syncPromise;

  syncPromise = (async () => {
    try {
      if (!force) {
        const statusRes = await fetch('/api/gcp/default-config');
        if (statusRes.ok) {
          const statusJson = await statusRes.json().catch(() => null);
          if (statusJson?.hasDefaultCredentials) {
            return false;
          }
        }
      }

      const dedicatedRaw = localStorage.getItem(DEDICATED_CREDS_STORAGE_KEY);
      if (dedicatedRaw && dedicatedRaw.trim()) {
        await uploadServiceAccountJson(dedicatedRaw);
        return true;
      }

      const savedRaw = localStorage.getItem(BQ_CONFIG_STORAGE_KEY);
      if (!savedRaw) return false;
      const saved = JSON.parse(savedRaw) as { credentialsJson?: string; credentials?: Record<string, unknown> };
      const credsSource = saved?.credentialsJson?.trim()
        ? saved.credentialsJson
        : saved?.credentials;
      if (!credsSource) return false;

      await uploadServiceAccountJson(credsSource);
      return true;
    } catch {
      return false;
    } finally {
      syncPromise = null;
    }
  })();

  return syncPromise;
}

export async function fetchWithAutoCredSync(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const res = await fetch(input, init);
  if (res.status >= 400 && !init?.signal?.aborted) {
    try {
      const cloned = res.clone();
      const json = (await cloned.json().catch(() => null)) as { message?: string } | null;
      if (isCredentialErrorMessage(json?.message)) {
        const synced = await syncStoredCredentialsIfNeeded(true);
        if (synced && !init?.signal?.aborted) {
          return fetch(input, init);
        }
      }
    } catch {
      // Ignora erro ao inspecionar resposta
    }
  }
  return res;
}
