import { requireRole, type Handler } from "../auth/session";
import { error, json, now, readJson } from "../http";
import { listReleases } from "../apps/repo";
import type { ReleaseAudience } from "../../shared/types";

const AUDIENCES: ReleaseAudience[] = ["all", "easydrink", "imports", "apps"];

/** Novedades que se muestran como ventana emergente en las apps de los clientes. */
export const handleAppReleases: Handler = async (request, env, session, path) => {
  const denied = requireRole(session, "owner");
  if (denied) return denied;
  const db = env.DB;
  const id = path[1] ? decodeURIComponent(path[1]) : null;

  if (request.method === "GET" && !id) return json({ releases: await listReleases(db) });

  if (request.method === "POST" && !id) {
    const body = await readJson<{ version?: string; title?: string; body?: string; audience?: ReleaseAudience; appIds?: string[] }>(request);
    if (body instanceof Response) return body;
    if (!body.title?.trim() || body.title.trim().length > 120) return error(400, "release_title_required");
    if (!body.body?.trim() || body.body.trim().length > 2000) return error(400, "release_body_required");
    if (!AUDIENCES.includes(body.audience as ReleaseAudience)) return error(400, "invalid_audience");
    const appIds = body.audience === "apps" ? (Array.isArray(body.appIds) ? body.appIds.filter((x) => typeof x === "string") : []) : [];
    if (body.audience === "apps" && appIds.length === 0) return error(400, "apps_required");
    const rid = crypto.randomUUID();
    const t = now();
    await db
      .prepare("INSERT INTO app_releases (id, version, title, body, audience, app_ids, published_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(rid, body.version?.trim() || "", body.title.trim(), body.body.trim(), body.audience, JSON.stringify(appIds), t, t)
      .run();
    return json({ releases: await listReleases(db) }, 201);
  }

  if (request.method === "DELETE" && id) {
    await db.prepare("DELETE FROM app_releases WHERE id = ?").bind(id).run();
    return json({ releases: await listReleases(db) });
  }

  return error(405, "method_not_allowed");
};
