import type { AppKind, AppSummary, CloudState, LicenseState } from "../../shared/types";

export const APP_KIND_LABEL: Record<AppKind, string> = { easydrink: "EasyDrink", imports: "Importaciones", otro: "Otra" };
export const LICENSE_LABEL: Record<LicenseState, string> = { active: "Al día", expiring: "Por vencer", expired: "Vencida" };
export const LICENSE_TONE: Record<LicenseState, "green" | "amber" | "red"> = { active: "green", expiring: "amber", expired: "red" };

export const CLOUD_LABEL: Record<CloudState, string> = { own: "Sin vencimiento", active: "Activa", expiring: "Por vencer", grace: "Vencida · solo descargar", off: "Desactivada" };
export const CLOUD_TONE: Record<CloudState, "green" | "amber" | "red" | "cyan"> = { own: "cyan", active: "green", expiring: "amber", grace: "amber", off: "red" };

/** Días sin copia en la nube a partir de los cuales se avisa. */
export const BACKUP_ALERT_DAYS = 3;
/** Días sin que ningún dispositivo abra la app. */
export const SILENT_ALERT_DAYS = 7;

const DAY = 86_400_000;
export const daysSince = (iso: string | null, now = Date.now()): number | null => (iso ? Math.floor((now - Date.parse(iso)) / DAY) : null);

/** «hace 5 min», «hace 3 h», «ayer», «hace 6 días». */
export function ago(iso: string | null, now = Date.now()): string {
  if (!iso) return "Nunca";
  const min = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (min < 1) return "Ahora";
  if (min < 60) return `Hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `Hace ${h} h`;
  const d = Math.floor(min / 1440);
  return d === 1 ? "Ayer" : `Hace ${d} días`;
}

export type AlertLevel = "red" | "amber";
export interface AppAlert {
  appId: string;
  level: AlertLevel;
  title: string;
  detail: string;
}

/** Lo que hay que revisar de cada app, lo más grave primero. */
export function appAlerts(apps: AppSummary[], now = Date.now()): AppAlert[] {
  const out: AppAlert[] = [];
  for (const a of apps) {
    if (a.status !== "active") continue;
    if (a.lastPingOk === false) out.push({ appId: a.id, level: "red", title: `${a.name} no responde`, detail: "El enlace de la app no abrió en la última revisión" });
    const backup = daysSince(a.lastCloudBackupAt, now);
    // Sin nube contratada no se esperan copias: no es una alerta.
    const cloudOn = a.cloudState === "own" || a.cloudState === "active" || a.cloudState === "expiring";
    if (cloudOn && a.devices > 0 && (backup === null || backup >= BACKUP_ALERT_DAYS))
      out.push({ appId: a.id, level: "red", title: `${a.name} sin copia en la nube`, detail: backup === null ? "Nunca ha subido una copia" : `Última copia hace ${backup} días` });
    if (a.licenseState === "expired") out.push({ appId: a.id, level: "amber", title: `Actualizaciones de ${a.name} vencidas`, detail: `Vencieron hace ${-a.daysLeft} días · la app sigue funcionando` });
    else if (a.licenseState === "expiring") out.push({ appId: a.id, level: "amber", title: `Actualizaciones de ${a.name} por vencer`, detail: a.daysLeft === 0 ? "Vencen hoy" : `Vencen en ${a.daysLeft} días` });
    if (a.cloudState === "expiring") out.push({ appId: a.id, level: "amber", title: `Nube de ${a.name} por vencer`, detail: a.cloudDaysLeft === 0 ? "Vence hoy" : `Vence en ${a.cloudDaysLeft} días` });
    else if (a.cloudState === "grace") out.push({ appId: a.id, level: "amber", title: `Nube de ${a.name} vencida`, detail: `Ya no sube copias · puede descargarlas hasta el ${a.cloudAccessUntil}` });
    const silent = daysSince(a.lastSeenAt, now);
    if (a.devices === 0) out.push({ appId: a.id, level: "amber", title: `${a.name} sin conectar`, detail: "Ningún dispositivo se ha reportado todavía" });
    else if (silent !== null && silent >= SILENT_ALERT_DAYS) out.push({ appId: a.id, level: "amber", title: `${a.name} sin uso`, detail: `Nadie la abre hace ${silent} días` });
    const behind = a.devices - a.devicesUpToDate;
    if (behind > 0) out.push({ appId: a.id, level: "amber", title: `${a.name}: ${behind} ${behind === 1 ? "dispositivo" : "dispositivos"} con versión anterior`, detail: "Se actualizan al abrir la app con internet" });
  }
  return out.sort((x, y) => (x.level === y.level ? 0 : x.level === "red" ? -1 : 1));
}

/** Iniciales para el avatar: «Café Norte» → «CN». */
export const initials = (name: string): string =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
