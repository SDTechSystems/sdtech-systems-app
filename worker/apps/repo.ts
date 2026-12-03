import { cloudStatus, compareVersions, daysBetween, licenseState, newestVersion } from "../../shared/apps";
import { todayBogota } from "../../shared/dates";
import type { AppDevice, AppKind, AppRelease, AppStatus, AppSummary, ClientApp, CloudMode, ReleaseAudience } from "../../shared/types";

interface AppRow {
  id: string;
  client_id: string;
  client_name: string;
  client_phone: string | null;
  name: string;
  kind: AppKind;
  url: string | null;
  color: string | null;
  plan: string;
  price: number | null;
  license_start: string;
  updates_until: string;
  cloud_mode: CloudMode;
  cloud_until: string | null;
  status: AppStatus;
  notes: string | null;
  app_key: string;
  last_ping_at: string | null;
  last_ping_ok: number | null;
  created_at: string;
}

const SELECT = `SELECT a.*, c.name AS client_name, c.phone AS client_phone FROM apps a JOIN clients c ON c.id = a.client_id`;

const toApp = (r: AppRow): ClientApp => ({
  id: r.id,
  clientId: r.client_id,
  clientName: r.client_name,
  clientPhone: r.client_phone,
  name: r.name,
  kind: r.kind,
  url: r.url,
  color: r.color,
  plan: r.plan,
  price: r.price,
  licenseStart: r.license_start,
  updatesUntil: r.updates_until,
  cloudMode: r.cloud_mode,
  cloudUntil: r.cloud_until,
  status: r.status,
  notes: r.notes,
  appKey: r.app_key,
  lastPingAt: r.last_ping_at,
  lastPingOk: r.last_ping_ok === null ? null : r.last_ping_ok === 1,
  createdAt: r.created_at,
});

interface DeviceRow {
  app_id: string;
  device_id: string;
  version: string;
  store_name: string | null;
  first_seen_at: string;
  last_seen_at: string;
  last_backup_at: string | null;
  last_cloud_backup_at: string | null;
}

const toDevice = (r: DeviceRow): AppDevice => ({
  deviceId: r.device_id,
  version: r.version,
  storeName: r.store_name,
  firstSeenAt: r.first_seen_at,
  lastSeenAt: r.last_seen_at,
  lastBackupAt: r.last_backup_at,
  lastCloudBackupAt: r.last_cloud_backup_at,
});

const maxIso = (values: (string | null)[]): string | null => values.reduce<string | null>((m, v) => (v && (!m || v > m) ? v : m), null);

/**
 * `kindLatest` es la versión más nueva que reporta cualquier app del mismo tipo: así un cliente
 * con un solo dispositivo atrasado también aparece desactualizado.
 */
export function summarize(app: ClientApp, devices: AppDevice[], kindLatest: string | null = null, today = todayBogota()): AppSummary {
  const latest = newestVersion([...devices.map((d) => d.version), ...(kindLatest ? [kindLatest] : [])]);
  const cloud = cloudStatus(app.cloudMode, app.cloudUntil, today);
  return {
    ...app,
    cloudState: cloud.state,
    cloudDaysLeft: cloud.daysLeft,
    cloudAccessUntil: cloud.accessUntil,
    licenseState: licenseState(app.updatesUntil, today),
    daysLeft: daysBetween(today, app.updatesUntil),
    devices: devices.length,
    devicesUpToDate: latest ? devices.filter((d) => compareVersions(d.version, latest) >= 0).length : 0,
    latestVersion: newestVersion(devices.map((d) => d.version)),
    kindLatestVersion: latest,
    lastSeenAt: maxIso(devices.map((d) => d.lastSeenAt)),
    lastCloudBackupAt: maxIso(devices.map((d) => d.lastCloudBackupAt)),
  };
}

export async function listApps(db: D1Database, includeArchived = false): Promise<AppSummary[]> {
  const { results } = await db.prepare(`${SELECT} ${includeArchived ? "" : "WHERE a.status != 'archived'"} ORDER BY c.name, a.name`).all<AppRow>();
  const { results: devices } = await db.prepare("SELECT * FROM app_devices").all<DeviceRow>();
  const byApp = new Map<string, AppDevice[]>();
  for (const d of devices) byApp.set(d.app_id, [...(byApp.get(d.app_id) ?? []), toDevice(d)]);
  const kinds = new Map<string, string[]>();
  for (const r of results) kinds.set(r.kind, [...(kinds.get(r.kind) ?? []), ...(byApp.get(r.id) ?? []).map((d) => d.version)]);
  return results.map((r) => summarize(toApp(r), byApp.get(r.id) ?? [], newestVersion(kinds.get(r.kind) ?? [])));
}

export async function loadApp(db: D1Database, id: string): Promise<ClientApp | null> {
  const r = await db.prepare(`${SELECT} WHERE a.id = ?`).bind(id).first<AppRow>();
  return r ? toApp(r) : null;
}

export async function findAppByKey(db: D1Database, key: string): Promise<ClientApp | null> {
  const r = await db.prepare(`${SELECT} WHERE a.app_key = ?`).bind(key).first<AppRow>();
  return r ? toApp(r) : null;
}

export async function listDevices(db: D1Database, appId: string): Promise<AppDevice[]> {
  const { results } = await db.prepare("SELECT * FROM app_devices WHERE app_id = ? ORDER BY last_seen_at DESC").bind(appId).all<DeviceRow>();
  return results.map(toDevice);
}

interface ReleaseRow {
  id: string;
  version: string;
  title: string;
  body: string;
  audience: ReleaseAudience;
  app_ids: string;
  published_at: string;
}

const toRelease = (r: ReleaseRow): AppRelease => ({
  id: r.id,
  version: r.version,
  title: r.title,
  body: r.body,
  audience: r.audience,
  appIds: JSON.parse(r.app_ids) as string[],
  publishedAt: r.published_at,
});

export async function listReleases(db: D1Database, limit = 100): Promise<AppRelease[]> {
  const { results } = await db.prepare("SELECT * FROM app_releases ORDER BY published_at DESC LIMIT ?").bind(limit).all<ReleaseRow>();
  return results.map(toRelease);
}

/** Clave que la app del cliente usa para reportarse. No da acceso a nada más del panel. */
export function newAppKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return `app_${btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
}

/** Versión más nueva que reporta cualquier app de ese tipo. */
export async function latestForKind(db: D1Database, kind: AppKind): Promise<string | null> {
  const { results } = await db.prepare("SELECT DISTINCT d.version FROM app_devices d JOIN apps a ON a.id = d.app_id WHERE a.kind = ?").bind(kind).all<{ version: string }>();
  return newestVersion(results.map((r) => r.version));
}
