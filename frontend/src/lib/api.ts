export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://127.0.0.1:8000";

const AUTH_TOKEN_KEY = "stemora_jwt_v1";
const GUEST_TOKEN_KEY = "stemora_guest_token_v1";
const USER_CACHE_KEY = "stemora_user_v1";

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  tier: "free" | "pro" | "studio";
  default_export_format: "wav" | "flac" | "mp3";
  default_sample_rate: number | null;
  created_at?: number;
  quota?: {
    used_today: number;
    daily_limit: number;
    max_file_size_mb: number;
    retention_hours: number;
  };
}

export interface TierSpec {
  id: string;
  name: string;
  tagline: string;
  billing_status: string;
  daily_jobs_limit: number;
  max_file_size_mb: number;
  max_duration_seconds: number;
  retention_hours: number;
  allowed_models: string[];
  allow_vocal_cascade: boolean;
  allowed_export_formats: string[];
  priority_queue: boolean;
  features: string[];
}

export interface ModelSpec {
  id: string;
  name: string;
  architecture: string;
  mode: "fast" | "detailed";
  native_stems: string[];
  computed_stems: string[];
  supports_vocal_cascade: boolean;
  recommended_hardware?: string;
  limitations_fr: string;
}

export interface PlatformConfig {
  models: Record<string, ModelSpec>;
  stems: Record<string, { label: string; icon: string; color: string }>;
  tiers: Record<string, TierSpec>;
  supported_input_formats: string[];
  supported_export_formats: string[];
  supported_sample_rates: number[];
  worker_mode: string;
  device: string;
  retention: {
    guest_hours: number;
    user_hours: number;
  };
}

export interface AudioInputMeta {
  filename: string;
  format: string;
  codec: string;
  duration_seconds: number;
  sample_rate: number;
  channels: number;
  bit_depth: number | null;
  size_bytes: number;
}

export interface JobStatus {
  id: string;
  title: string;
  original_filename: string;
  input_meta: AudioInputMeta;
  mode: "fast" | "detailed";
  model_name: string;
  enable_vocal_cascade: boolean;
  requested_stems: string[] | null;
  export_format: "wav" | "flac" | "mp3";
  output_sample_rate: number | null;
  bit_depth: number;
  preserve_stereo: boolean;
  status: "queued" | "processing" | "completed" | "failed" | "cancelled";
  progress: number;
  stage_message: string;
  error_code: string | null;
  error_message: string | null;
  created_at: number;
  completed_at: number | null;
  expires_at: number;
  stem_count: number;
  guest_token?: string;
}

export interface StemResult {
  id: string;
  name: string;
  icon: string;
  color: string;
  filename: string;
  format: string;
  sample_rate: number;
  channels: number;
  samples: number;
  duration_seconds: number;
  size_bytes: number;
  peak_dbfs: number;
  rms_dbfs: number;
  peaks: number[];
  stream_url: string;
  download_url: string;
}

export interface JobResultsPayload {
  job: JobStatus;
  results: {
    model_used: string;
    vocal_cascade_used: boolean;
    device: string;
    worker_mode: string;
    original_sample_rate: number;
    original_channels: number;
    output_sample_rate: number;
    duration_seconds: number;
    target_samples: number;
    stems: StemResult[];
    original_stream_url?: string;
    limitations_notice?: string;
  };
}

export function getStoredJwt(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(AUTH_TOKEN_KEY);
}

export function getStoredUser(): UserProfile | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(USER_CACHE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as UserProfile;
  } catch {
    return null;
  }
}

export function setAuthSession(token: string, user: UserProfile): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(AUTH_TOKEN_KEY, token);
  window.localStorage.setItem(USER_CACHE_KEY, JSON.stringify(user));
  window.dispatchEvent(new Event("stemora-auth-changed"));
}

export function clearAuthSession(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(AUTH_TOKEN_KEY);
  window.localStorage.removeItem(USER_CACHE_KEY);
  window.dispatchEvent(new Event("stemora-auth-changed"));
}

export function getStoredGuestToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(GUEST_TOKEN_KEY);
}

export function setStoredGuestToken(token: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(GUEST_TOKEN_KEY, token);
}

export async function ensureGuestSession(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  if (getStoredJwt()) return getStoredGuestToken();
  const existing = getStoredGuestToken();
  if (existing) return existing;
  try {
    const res = await fetch(`${API_BASE_URL}/api/auth/guest`, { method: "POST" });
    if (res.ok) {
      const data = await res.json();
      if (data.guest_token) {
        setStoredGuestToken(data.guest_token);
        return data.guest_token;
      }
    }
  } catch {
    // Offline or backend not booted yet
  }
  return null;
}

export function buildAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra || {}) };
  const jwt = getStoredJwt();
  const guest = getStoredGuestToken();
  if (jwt) {
    headers["Authorization"] = `Bearer ${jwt}`;
  }
  if (guest) {
    headers["X-Guest-Token"] = guest;
  }
  return headers;
}

export function resolveBackendUrl(pathOrUrl: string): string {
  if (!pathOrUrl) return "";
  if (pathOrUrl.startsWith("http://") || pathOrUrl.startsWith("https://")) {
    return pathOrUrl;
  }
  return `${API_BASE_URL}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`;
}

export function extractErrorMessage(errData: unknown, fallback = "Une erreur est survenue."): string {
  if (!errData || typeof errData !== "object") return fallback;
  const obj = errData as Record<string, unknown>;
  if (typeof obj.detail === "string") return obj.detail;
  if (obj.detail && typeof obj.detail === "object") {
    const det = obj.detail as Record<string, unknown>;
    if (typeof det.message === "string") return det.message;
  }
  if (typeof obj.message === "string") return obj.message;
  return fallback;
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  await ensureGuestSession();
  const headers = buildAuthHeaders(
    init?.headers ? (Object.fromEntries(new Headers(init.headers).entries())) : undefined
  );
  const res = await fetch(resolveBackendUrl(path), {
    ...init,
    headers,
  });

  const newGuest = res.headers.get("X-Guest-Token");
  if (newGuest) {
    setStoredGuestToken(newGuest);
  }

  if (!res.ok) {
    let payload: unknown = null;
    try {
      payload = await res.json();
    } catch {
      // non-json error
    }
    throw new Error(extractErrorMessage(payload, `Erreur HTTP ${res.status}`));
  }
  return (await res.json()) as T;
}

export function uploadWithProgress<T>(
  path: string,
  formData: FormData,
  onUploadProgress?: (percent: number) => void
): Promise<T> {
  return new Promise(async (resolve, reject) => {
    await ensureGuestSession();
    const xhr = new XMLHttpRequest();
    xhr.open("POST", resolveBackendUrl(path), true);

    const headers = buildAuthHeaders();
    Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onUploadProgress) {
        onUploadProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    };

    xhr.onload = () => {
      const guestHdr = xhr.getResponseHeader("X-Guest-Token");
      if (guestHdr) setStoredGuestToken(guestHdr);

      let parsed: unknown = null;
      try {
        parsed = JSON.parse(xhr.responseText || "{}");
      } catch {
        parsed = null;
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        if (
          parsed &&
          typeof parsed === "object" &&
          "guest_token" in parsed &&
          typeof (parsed as { guest_token?: string }).guest_token === "string"
        ) {
          setStoredGuestToken((parsed as { guest_token: string }).guest_token);
        }
        resolve(parsed as T);
      } else {
        reject(new Error(extractErrorMessage(parsed, `Erreur serveur (${xhr.status})`)));
      }
    };

    xhr.onerror = () => {
      reject(
        new Error(
          "Impossible de contacter le moteur audio STEMORA. Vérifiez que le backend FastAPI est démarré."
        )
      );
    };

    xhr.send(formData);
  });
}

export async function downloadAuthenticatedBlob(path: string, fallbackFilename: string): Promise<void> {
  await ensureGuestSession();
  const res = await fetch(resolveBackendUrl(path), {
    method: "GET",
    headers: buildAuthHeaders(),
  });
  if (!res.ok) {
    let payload: unknown = null;
    try {
      payload = await res.json();
    } catch {
      // ignore
    }
    throw new Error(extractErrorMessage(payload, `Échec du téléchargement (${res.status})`));
  }
  const blob = await res.blob();
  let filename = fallbackFilename;
  const cd = res.headers.get("Content-Disposition");
  if (cd) {
    const match = cd.match(/filename="?([^";]+)"?/i);
    if (match?.[1]) filename = match[1];
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatTimecodePrecise(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00.0";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths}`;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 Ko";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}
