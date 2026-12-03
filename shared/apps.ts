import { addDays } from "./dates";
import type { AppRelease, ClientApp, CloudMode, CloudState, LicenseState } from "./types";

/** Compara versiones tipo "2026.11.28.3" número por número. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

export const newestVersion = (versions: string[]): string | null =>
  versions.reduce<string | null>((max, v) => (!max || compareVersions(v, max) > 0 ? v : max), null);

const DAY = 86_400_000;

/** Días de `today` a `until` (ambos AAAA-MM-DD). */
export const daysBetween = (today: string, until: string): number =>
  Math.round((Date.parse(`${until}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / DAY);

/** Aviso de renovación desde 30 días antes del vencimiento. */
export const RENEWAL_NOTICE_DAYS = 30;

export function licenseState(updatesUntil: string, today: string): LicenseState {
  const left = daysBetween(today, updatesUntil);
  if (left < 0) return "expired";
  return left <= RENEWAL_NOTICE_DAYS ? "expiring" : "active";
}

/** Suma años a una fecha AAAA-MM-DD (29 de febrero pasa al 28). */
export function addYears(date: string, years: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const last = new Date(Date.UTC(y + years, m, 0)).getUTCDate();
  return `${y + years}-${String(m).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

/**
 * Novedades que le corresponden a una app: las de su tipo o dirigidas a ella, publicadas
 * mientras tenía actualizaciones vigentes (una app vencida no ve lo que salió después).
 */
export function releasesForApp(releases: AppRelease[], app: Pick<ClientApp, "id" | "kind" | "updatesUntil" | "createdAt">): AppRelease[] {
  return releases.filter((r) => {
    const forApp = r.audience === "all" || (r.audience === "apps" ? r.appIds.includes(app.id) : r.audience === app.kind);
    if (!forApp) return false;
    return r.publishedAt.slice(0, 10) <= app.updatesUntil;
  });
}

/** Suma meses a una fecha AAAA-MM-DD (31 de enero + 1 mes → 28 o 29 de febrero). */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

/** Meses de copia en la nube incluidos al registrar una app nueva. */
export const CLOUD_INCLUDED_MONTHS = 3;
/** Días después del vencimiento en que la app aún puede ver y descargar sus copias (sin subir nuevas). */
export const CLOUD_GRACE_DAYS = 60;
/** La app ofrece renovar la nube desde estos días antes del vencimiento. */
export const CLOUD_NOTICE_DAYS = 15;

export interface CloudStatus {
  mode: CloudMode;
  state: CloudState;
  until: string | null;
  daysLeft: number | null;
  accessUntil: string | null;
  canUpload: boolean;
  canDownload: boolean;
}

/** Estado de la copia en la nube de una app en la fecha `today`. */
export function cloudStatus(mode: CloudMode, until: string | null, today: string): CloudStatus {
  if (mode === "own") return { mode, state: "own", until: null, daysLeft: null, accessUntil: null, canUpload: true, canDownload: true };
  if (!until) return { mode, state: "off", until: null, daysLeft: null, accessUntil: null, canUpload: false, canDownload: false };
  const daysLeft = daysBetween(today, until);
  const accessUntil = addDays(until, CLOUD_GRACE_DAYS);
  let state: CloudState;
  if (daysLeft < 0) state = today <= accessUntil ? "grace" : "off";
  else state = daysLeft <= CLOUD_NOTICE_DAYS ? "expiring" : "active";
  return { mode, state, until, daysLeft, accessUntil, canUpload: state === "active" || state === "expiring", canDownload: state !== "off" };
}
