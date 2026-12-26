export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
    this.name = "ApiError";
  }
}

const LOGIN_KEY = "sd:auth-login-at";
const LOGIN_WINDOW_MS = 60_000;

/**
 * Va al login de Access y vuelve a esta misma página. Recargar no sirve: el service worker contesta
 * las páginas desde el teléfono y Cloudflare nunca alcanza a pedir el login; `/api/` sí sale a la red.
 */
export function goToLogin(): void {
  const { pathname, search, hash } = globalThis.location;
  globalThis.location.replace(`/api/login?next=${encodeURIComponent(pathname + search + hash)}`);
}

/** El login automático: solo una vez por minuto, para no entrar en un ciclo si Access está mal configurado. */
function goToLoginOnce(): void {
  try {
    const last = Number(globalThis.sessionStorage.getItem(LOGIN_KEY) ?? 0);
    if (Date.now() - last < LOGIN_WINDOW_MS) return;
    globalThis.sessionStorage.setItem(LOGIN_KEY, String(Date.now()));
  } catch {
    return;
  }
  goToLogin();
}

/**
 * Una llamada a la API del panel que contesta JSON: con la sesión, yendo al login si Access venció y
 * con `ApiError` si falla. `fetchImpl` deja usar otro `fetch` (las pruebas de la subida a Drive).
 */
export async function apiFetch<T>(path: string, init: RequestInit, fetchImpl?: typeof fetch): Promise<T> {
  // La API nunca redirige: una redirección es Access mandando a su login (otro dominio) porque la sesión venció.
  const full: RequestInit = { credentials: "same-origin", redirect: "manual", ...init, headers: { accept: "application/json", ...(init.headers as Record<string, string> | undefined) } };
  const res = await (fetchImpl ? fetchImpl(path, full) : fetch(path, full));
  if (res.type === "opaqueredirect") {
    goToLoginOnce();
    throw new ApiError(401, "unauthenticated");
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (res.status === 401) goToLoginOnce();
  if (!res.ok) throw new ApiError(res.status, data.error ?? "unknown_error");
  return data as T;
}

/** `init` de una llamada con cuerpo JSON. */
export const jsonInit = (method: string, body?: unknown, signal?: AbortSignal): RequestInit =>
  body === undefined ? { method, signal } : { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal };

const request = <T>(method: string, path: string, body?: unknown): Promise<T> => apiFetch<T>(path, jsonInit(method, body));

export const apiGet = <T>(path: string): Promise<T> => request<T>("GET", path);

export const apiSend = <T>(method: "POST" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> => request<T>(method, path, body);
