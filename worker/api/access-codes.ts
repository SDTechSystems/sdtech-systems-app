import { MAX_CODE_DEVICES, codeEnd, newCode } from "../../shared/access-codes";
import { isDate } from "../../shared/dates";
import { logActivity } from "../activity";
import { requireRole, type Handler } from "../auth/session";
import { listCodes, loadCode } from "../codes/repo";
import { error, json, now, readJson } from "../http";

/** Códigos de verificadores de AuditorTech (Apps › Códigos). La app los canjea en worker/codes/use.ts. */
export const handleAccessCodes: Handler = async (request, env, session, path) => {
  const denied = requireRole(session, "owner");
  if (denied) return denied;
  const db = env.DB;
  const [, id, sub, deviceId] = path;
  // `ready`: sin la llave de firma los códigos se pueden crear, pero la app aún no los acepta.
  const all = async () => ({ codes: await listCodes(db), ready: !!env.CODES_PRIVATE_KEY });

  if (!id) {
    if (request.method === "GET") return json(await all());
    if (request.method !== "POST") return error(405, "method_not_allowed");
    const body = await readJson<{ name?: unknown; maxDevices?: unknown; expiresOn?: unknown }>(request);
    if (body instanceof Response) return body;
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name || name.length > 80) return error(400, "code_name_required");
    const max = body.maxDevices;
    if (typeof max !== "number" || !Number.isInteger(max) || max < 1 || max > MAX_CODE_DEVICES) return error(400, "invalid_max_devices");
    const expiresOn = body.expiresOn || null;
    if (expiresOn !== null && (!isDate(expiresOn) || codeEnd(expiresOn) < Date.now())) return error(400, "invalid_code_date");
    const newId = crypto.randomUUID();
    await db.batch([
      db.prepare("INSERT INTO access_codes (id, code, name, max_devices, expires_on, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(newId, newCode(), name, max, expiresOn, now()),
      logActivity(db, session.email, "access_code", newId, "access_code_created", { name, maxDevices: max }),
    ]);
    return json({ ...(await all()), code: await loadCode(db, newId) }, 201);
  }

  const code = await loadCode(db, id);
  if (!code) return error(404, "not_found");

  if (request.method === "PATCH" && !sub) {
    const body = await readJson<{ off?: unknown }>(request);
    if (body instanceof Response) return body;
    if (typeof body.off !== "boolean") return error(400, "invalid_request");
    await db.batch([
      db.prepare("UPDATE access_codes SET turned_off = ? WHERE id = ?").bind(body.off ? 1 : 0, id),
      logActivity(db, session.email, "access_code", id, body.off ? "access_code_off" : "access_code_on", { name: code.name }),
    ]);
    return json(await all());
  }

  if (request.method === "DELETE" && sub === "devices" && deviceId) {
    await db.batch([
      db.prepare("DELETE FROM access_code_devices WHERE id = ? AND code_id = ?").bind(deviceId, id),
      logActivity(db, session.email, "access_code", id, "access_code_device_removed", { name: code.name }),
    ]);
    return json(await all());
  }

  return error(405, "method_not_allowed");
};
