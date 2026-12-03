import { CLOUD_GRACE_DAYS, RENEWAL_NOTICE_DAYS, cloudStatus, daysBetween, licenseState, releasesForApp } from "../../shared/apps";
import { todayBogota } from "../../shared/dates";
import type { Env } from "../env";
import { now } from "../http";
import { getSettings } from "../settings";
import { findAppByKey, listReleases } from "./repo";

/** Las apps de los clientes viven en otros dominios: la API pública responde a cualquier origen (no usa cookies). */
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "authorization, content-type",
  "access-control-max-age": "86400",
};

const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...CORS, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

const text = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const iso = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
};

/**
 * POST /api/apps/checkin (clientes.sdtechsystems.dev), con `Authorization: Bearer <clave de la app>`.
 * La app reporta versión y fechas de copia; recibe su licencia, el estado de su copia en la nube
 * (la app deja de subir copias cuando `canUpload` es falso y cierra la nube cuando `canDownload` lo es)
 * y las novedades que le tocan.
 */
export async function handleAppCheckin(request: Request, env: Env): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (request.method !== "POST") return reply({ error: "method_not_allowed" }, 405);
  const key = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  const app = key ? await findAppByKey(env.DB, key) : null;
  if (!app || app.status === "archived") return reply({ error: "unknown_app" }, 401);

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return reply({ error: "invalid_json" }, 400);
  }
  const deviceId = text(body.deviceId, 80);
  const version = text(body.version, 40);
  if (!deviceId || !version || !/^[0-9][0-9.]*$/.test(version)) return reply({ error: "invalid_checkin" }, 400);

  const t = now();
  await env.DB.prepare(
    `INSERT INTO app_devices (app_id, device_id, version, store_name, first_seen_at, last_seen_at, last_backup_at, last_cloud_backup_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(app_id, device_id) DO UPDATE SET version = excluded.version, store_name = excluded.store_name, last_seen_at = excluded.last_seen_at, last_backup_at = excluded.last_backup_at, last_cloud_backup_at = excluded.last_cloud_backup_at`,
  )
    .bind(app.id, deviceId, version, text(body.storeName, 80), t, t, iso(body.lastBackupAt), iso(body.lastCloudBackupAt))
    .run();

  const today = todayBogota();
  const settings = await getSettings(env.DB);
  const releases = releasesForApp(await listReleases(env.DB, 30), app).map(({ id, version: v, title, body: text, publishedAt }) => ({ id, version: v, title, body: text, publishedAt }));
  return reply({
    app: { name: app.name },
    license: {
      plan: app.plan,
      updatesUntil: app.updatesUntil,
      state: licenseState(app.updatesUntil, today),
      daysLeft: daysBetween(today, app.updatesUntil),
      noticeDays: RENEWAL_NOTICE_DAYS,
    },
    cloud: { ...cloudStatus(app.cloudMode, app.cloudUntil, today), graceDays: CLOUD_GRACE_DAYS },
    releases,
    contact: { name: settings.company.name, phone: settings.company.phone, website: settings.company.website },
  });
}

/**
 * GET /api/apps/cloud (clientes.sdtechsystems.dev), con `Authorization: Bearer <clave de la app>`.
 * Lo consulta el Worker de copias de cada app antes de guardar o entregar una copia en la nube.
 * Solo responde el estado de la nube: no registra dispositivos.
 */
export async function handleAppCloud(request: Request, env: Env): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (request.method !== "GET") return reply({ error: "method_not_allowed" }, 405);
  const key = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  const app = key ? await findAppByKey(env.DB, key) : null;
  if (!app || app.status === "archived") return reply({ error: "unknown_app" }, 401);
  return reply({ cloud: { ...cloudStatus(app.cloudMode, app.cloudUntil, todayBogota()), graceDays: CLOUD_GRACE_DAYS } });
}

/** Revisa (cada hora, con el cron) que el enlace de cada app responda. */
export async function pingApps(env: Env, fetchImpl: typeof fetch = fetch): Promise<void> {
  const { results } = await env.DB.prepare("SELECT id, url FROM apps WHERE status = 'active' AND url IS NOT NULL").all<{ id: string; url: string }>();
  await Promise.all(
    results.map(async (a) => {
      let ok = false;
      try {
        const res = await fetchImpl(a.url, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(10_000) });
        ok = res.ok;
      } catch {
        ok = false;
      }
      await env.DB.prepare("UPDATE apps SET last_ping_at = ?, last_ping_ok = ? WHERE id = ?").bind(now(), ok ? 1 : 0, a.id).run();
    }),
  );
}
