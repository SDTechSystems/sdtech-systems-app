import { CODE_TOKEN_DAYS, codeEnd, normalizeCode } from "../../shared/access-codes";
import type { Env } from "../env";
import { addDevice, findByCode, touchDevice } from "./repo";
import { signToken } from "./token";

/** La app de Android abre en https://localhost: responde a cualquier origen (no usa cookies). */
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "content-type",
  "access-control-max-age": "86400",
};
const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...CORS, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

const DEVICE_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/**
 * POST /api/apps/code (clientes.sdtechsystems.dev): AuditorTech canjea un código de verificador.
 * `{ code, deviceId, version?, renew? }` → `{ token }`: todos los módulos y el logo propio, solo para ese
 * teléfono. La app lo renueva cada día con `renew`, que nunca ocupa un cupo nuevo: así, apagar el código
 * o quitar el teléfono cierra el acceso.
 */
export async function handleUseCode(request: Request, env: Env): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (request.method !== "POST") return reply({ error: "method_not_allowed" }, 405);
  if (env.PORTAL_LIMIT) {
    const { success } = await env.PORTAL_LIMIT.limit({ key: `code:${request.headers.get("cf-connecting-ip") ?? "unknown"}` });
    if (!success) return reply({ error: "too_many_requests" }, 429);
  }
  const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const code = normalizeCode(body.code);
  const { deviceId } = body;
  if (!code || typeof deviceId !== "string" || !DEVICE_ID.test(deviceId)) return reply({ error: "invalid_request" }, 400);
  if (!env.CODES_PRIVATE_KEY) return reply({ error: "codes_not_configured" }, 503);

  const c = await findByCode(env.DB, code);
  if (!c) return reply({ error: "code_not_found" }, 404);
  if (c.off) return reply({ error: "code_off" }, 403);
  const at = Date.now();
  const end = c.expiresOn ? codeEnd(c.expiresOn) : Infinity;
  if (end < at) return reply({ error: "code_expired" }, 403);

  const issued = new Date(at).toISOString();
  const version = typeof body.version === "string" ? body.version.slice(0, 40) : null;
  if (!(await touchDevice(env.DB, c.id, deviceId, version, issued))) {
    if (body.renew === true) return reply({ error: "code_removed" }, 403);
    if (!(await addDevice(env.DB, c.id, deviceId, version, issued))) return reply({ error: "code_full" }, 409);
  }
  const until = new Date(Math.min(at + CODE_TOKEN_DAYS * 86_400_000, end)).toISOString();
  const token = await signToken({ usuario: `codigo:${c.id}`, derechos: ["todo", "logo"], equipo: deviceId, emitido: issued, validoHasta: until }, env.CODES_PRIVATE_KEY);
  return reply({ token });
}
