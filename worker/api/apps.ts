import { CLOUD_INCLUDED_MONTHS, addMonths, addYears } from "../../shared/apps";
import { addDays, isDate, todayBogota } from "../../shared/dates";
import type { AppKind, AppStatus, ClientApp, CloudMode } from "../../shared/types";
import { logActivity } from "../activity";
import { latestForKind, listApps, listDevices, loadApp, newAppKey, summarize } from "../apps/repo";
import { requireRole, type Handler } from "../auth/session";
import { error, json, now, readJson } from "../http";

const KINDS: AppKind[] = ["easydrink", "imports", "otro"];
const STATUSES: AppStatus[] = ["active", "paused", "archived"];
const CLOUD_MODES: CloudMode[] = ["own", "plan"];

type Input = Partial<Pick<ClientApp, "clientId" | "name" | "kind" | "url" | "color" | "plan" | "price" | "licenseStart" | "updatesUntil" | "cloudMode" | "cloudUntil" | "status" | "notes">>;

const cleanUrl = (u: string | null | undefined): string | null => {
  const t = u?.trim().replace(/\/+$/, "");
  if (!t) return null;
  return /^https?:\/\//i.test(t) ? t : `https://${t}`;
};

function validate(body: Input, creating: boolean): Response | null {
  if ((creating || "name" in body) && !body.name?.trim()) return error(400, "name_required");
  if ((creating || "kind" in body) && !KINDS.includes(body.kind as AppKind)) return error(400, "invalid_kind");
  if ("licenseStart" in body && !isDate(body.licenseStart)) return error(400, "invalid_date");
  if ("updatesUntil" in body && !isDate(body.updatesUntil)) return error(400, "invalid_date");
  if ("cloudMode" in body && !CLOUD_MODES.includes(body.cloudMode as CloudMode)) return error(400, "invalid_cloud_mode");
  if ("cloudUntil" in body && body.cloudUntil !== null && !isDate(body.cloudUntil)) return error(400, "invalid_date");
  if ("status" in body && !STATUSES.includes(body.status as AppStatus)) return error(400, "invalid_status");
  if ("price" in body && body.price !== null && !(Number.isInteger(body.price) && (body.price as number) >= 0)) return error(400, "invalid_amount");
  if ("url" in body && body.url) {
    try {
      new URL(cleanUrl(body.url)!);
    } catch {
      return error(400, "invalid_app_url");
    }
  }
  if ("color" in body && body.color && !/^#[0-9a-f]{6}$/i.test(body.color)) return error(400, "invalid_color");
  return null;
}

export const handleApps: Handler = async (request, env, session, path) => {
  const denied = requireRole(session, "owner");
  if (denied) return denied;
  const db = env.DB;
  const id = path[1] ? decodeURIComponent(path[1]) : null;

  if (request.method === "GET" && !id) {
    const all = new URL(request.url).searchParams.get("status") === "all";
    return json({ apps: await listApps(db, all), today: todayBogota() });
  }

  if (request.method === "POST" && !id) {
    const body = await readJson<Input>(request);
    if (body instanceof Response) return body;
    const client = body.clientId ? await db.prepare("SELECT id FROM clients WHERE id = ?").bind(body.clientId).first() : null;
    if (!client) return error(400, "invalid_client");
    const bad = validate(body, true);
    if (bad) return bad;
    const start = body.licenseStart ?? todayBogota();
    const until = body.updatesUntil ?? addYears(start, 1);
    if (!isDate(until)) return error(400, "invalid_date");
    // Las apps nuevas traen la nube incluida unos meses; las propias se marcan «own» (sin vencimiento).
    const cloudMode = body.cloudMode ?? "plan";
    const cloudUntil = cloudMode === "own" ? null : (body.cloudUntil ?? addMonths(start, CLOUD_INCLUDED_MONTHS));
    const aid = crypto.randomUUID();
    const t = now();
    await db.batch([
      db
        .prepare("INSERT INTO apps (id, client_id, name, kind, url, color, plan, price, license_start, updates_until, cloud_mode, cloud_until, status, notes, app_key, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)")
        .bind(aid, body.clientId, body.name!.trim(), body.kind, cleanUrl(body.url), body.color || null, body.plan?.trim() || "Actualizaciones por 1 año", body.price ?? null, start, until, cloudMode, cloudUntil, body.notes?.trim() || null, newAppKey(), t, t),
      logActivity(db, session.email, "client", body.clientId!, "app_created", { appId: aid, name: body.name, updatesUntil: until }),
    ]);
    return json(await detail(db, aid), 201);
  }

  if (!id) return error(405, "method_not_allowed");
  const app = await loadApp(db, id);
  if (!app) return error(404, "not_found");

  if (request.method === "GET" && !path[2]) return json(await detail(db, id));

  if (request.method === "PATCH" && !path[2]) {
    const body = await readJson<Input>(request);
    if (body instanceof Response) return body;
    const bad = validate(body, false);
    if (bad) return bad;
    const n = { ...app, ...body, url: "url" in body ? cleanUrl(body.url) : app.url };
    if (n.cloudMode === "own") n.cloudUntil = null;
    else if (!n.cloudUntil) return error(400, "cloud_until_required");
    await db.batch([
      db
        .prepare("UPDATE apps SET name = ?, kind = ?, url = ?, color = ?, plan = ?, price = ?, license_start = ?, updates_until = ?, cloud_mode = ?, cloud_until = ?, status = ?, notes = ?, updated_at = ? WHERE id = ?")
        .bind(n.name.trim(), n.kind, n.url, n.color || null, n.plan.trim(), n.price ?? null, n.licenseStart, n.updatesUntil, n.cloudMode, n.cloudUntil, n.status, n.notes?.trim() || null, now(), id),
      logActivity(db, session.email, "client", app.clientId, "app_updated", { appId: id, fields: Object.keys(body) }),
    ]);
    return json(await detail(db, id));
  }

  // Renovar: suma años desde el vencimiento (o desde hoy si ya venció).
  if (request.method === "POST" && path[2] === "renew") {
    const body = await readJson<{ years?: number; amount?: number | null; paidOn?: string }>(request);
    if (body instanceof Response) return body;
    const years = body.years ?? 1;
    if (!Number.isInteger(years) || years < 1 || years > 5) return error(400, "invalid_years");
    if (body.amount != null && !(Number.isInteger(body.amount) && body.amount >= 0)) return error(400, "invalid_amount");
    const today = todayBogota();
    const base = app.updatesUntil < today ? today : app.updatesUntil;
    const until = addYears(base, years);
    await db.batch([
      db.prepare("UPDATE apps SET updates_until = ?, updated_at = ? WHERE id = ?").bind(until, now(), id),
      logActivity(db, session.email, "client", app.clientId, "app_renewed", { appId: id, name: app.name, from: app.updatesUntil, to: until, years, amount: body.amount ?? null, paidOn: body.paidOn ?? today }),
    ]);
    return json(await detail(db, id));
  }

  // Nube: activar suma años desde el vencimiento (o desde hoy si ya venció); desactivar la vence ayer,
  // así la app deja de subir copias y le quedan los días de gracia para ver y descargar las que tiene.
  if (request.method === "POST" && path[2] === "cloud" && path[3] === "activate") {
    const body = await readJson<{ years?: number; amount?: number | null; paidOn?: string }>(request);
    if (body instanceof Response) return body;
    const years = body.years ?? 1;
    if (!Number.isInteger(years) || years < 1 || years > 5) return error(400, "invalid_years");
    if (body.amount != null && !(Number.isInteger(body.amount) && body.amount >= 0)) return error(400, "invalid_amount");
    const today = todayBogota();
    const base = app.cloudMode === "plan" && app.cloudUntil && app.cloudUntil >= today ? app.cloudUntil : today;
    const until = addYears(base, years);
    await db.batch([
      db.prepare("UPDATE apps SET cloud_mode = 'plan', cloud_until = ?, updated_at = ? WHERE id = ?").bind(until, now(), id),
      logActivity(db, session.email, "client", app.clientId, "app_cloud_activated", { appId: id, name: app.name, from: app.cloudUntil, to: until, years, amount: body.amount ?? null, paidOn: body.paidOn ?? today }),
    ]);
    return json(await detail(db, id));
  }

  if (request.method === "POST" && path[2] === "cloud" && path[3] === "deactivate") {
    const until = addDays(todayBogota(), -1);
    await db.batch([
      db.prepare("UPDATE apps SET cloud_mode = 'plan', cloud_until = ?, updated_at = ? WHERE id = ?").bind(until, now(), id),
      logActivity(db, session.email, "client", app.clientId, "app_cloud_deactivated", { appId: id, name: app.name, from: app.cloudUntil, to: until }),
    ]);
    return json(await detail(db, id));
  }

  if (request.method === "POST" && path[2] === "rotate-key") {
    await db.batch([
      db.prepare("UPDATE apps SET app_key = ?, updated_at = ? WHERE id = ?").bind(newAppKey(), now(), id),
      logActivity(db, session.email, "client", app.clientId, "app_key_rotated", { appId: id }),
    ]);
    return json(await detail(db, id));
  }

  if (request.method === "DELETE" && path[2] === "devices" && path[3]) {
    await db.prepare("DELETE FROM app_devices WHERE app_id = ? AND device_id = ?").bind(id, decodeURIComponent(path[3])).run();
    return json(await detail(db, id));
  }

  return error(405, "method_not_allowed");
};

async function detail(db: D1Database, id: string) {
  const app = (await loadApp(db, id))!;
  const devices = await listDevices(db, id);
  const { results } = await db
    .prepare("SELECT at, action, detail FROM activity_log WHERE entity_type = 'client' AND entity_id = ? AND action IN ('app_renewed', 'app_cloud_activated', 'app_cloud_deactivated') ORDER BY at DESC")
    .bind(app.clientId)
    .all<{ at: string; action: string; detail: string }>();
  type Entry = { at: string; action: string; appId: string; from: string | null; to: string; years?: number; amount?: number | null; paidOn?: string };
  const entries = results.map((r) => ({ at: r.at, action: r.action, ...(JSON.parse(r.detail) as Omit<Entry, "at" | "action">) })).filter((r) => r.appId === id);
  const renewals = entries.filter((r) => r.action === "app_renewed");
  const cloudHistory = entries.filter((r) => r.action !== "app_renewed");
  return { app: summarize(app, devices, await latestForKind(db, app.kind)), devices, renewals, cloudHistory };
}
