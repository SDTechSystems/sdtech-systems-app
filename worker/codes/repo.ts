import type { AccessCode } from "../../shared/types";

interface CodeRow {
  id: string;
  code: string;
  name: string;
  max_devices: number;
  expires_on: string | null;
  turned_off: number;
  created_at: string;
}

interface DeviceRow {
  id: string;
  code_id: string;
  version: string | null;
  first_seen_at: string;
  last_seen_at: string;
}

const toCode = (r: CodeRow, devices: DeviceRow[] = []): AccessCode => ({
  id: r.id,
  code: r.code,
  name: r.name,
  maxDevices: r.max_devices,
  expiresOn: r.expires_on,
  off: r.turned_off === 1,
  createdAt: r.created_at,
  devices: devices.filter((d) => d.code_id === r.id).map((d) => ({ id: d.id, version: d.version, firstSeenAt: d.first_seen_at, lastSeenAt: d.last_seen_at })),
});

export async function listCodes(db: D1Database): Promise<AccessCode[]> {
  const [codes, devices] = await Promise.all([
    db.prepare("SELECT * FROM access_codes ORDER BY turned_off, created_at DESC").all<CodeRow>(),
    db.prepare("SELECT id, code_id, version, first_seen_at, last_seen_at FROM access_code_devices ORDER BY first_seen_at").all<DeviceRow>(),
  ]);
  return codes.results.map((r) => toCode(r, devices.results));
}

async function findCode(db: D1Database, column: "id" | "code", value: string): Promise<AccessCode | null> {
  const r = await db.prepare(`SELECT * FROM access_codes WHERE ${column} = ?`).bind(value).first<CodeRow>();
  return r ? toCode(r) : null;
}
export const loadCode = (db: D1Database, id: string) => findCode(db, "id", id);
export const findByCode = (db: D1Database, code: string) => findCode(db, "code", code);

/** El teléfono ya usaba el código: anota que sigue ahí. `false` si no estaba. */
export async function touchDevice(db: D1Database, codeId: string, deviceId: string, version: string | null, at: string): Promise<boolean> {
  const r = await db.prepare("UPDATE access_code_devices SET last_seen_at = ?, version = ? WHERE code_id = ? AND device_id = ?").bind(at, version, codeId, deviceId).run();
  return r.meta.changes > 0;
}

/**
 * Agrega el teléfono si queda cupo; `false` si está lleno. Contar y guardar van en una sola sentencia:
 * dos teléfonos a la vez no se cuelan por el último cupo.
 */
export async function addDevice(db: D1Database, codeId: string, deviceId: string, version: string | null, at: string): Promise<boolean> {
  const r = await db
    .prepare(
      `INSERT INTO access_code_devices (id, code_id, device_id, version, first_seen_at, last_seen_at)
       SELECT ?, c.id, ?, ?, ?, ? FROM access_codes c
       WHERE c.id = ? AND c.turned_off = 0 AND (SELECT COUNT(*) FROM access_code_devices d WHERE d.code_id = c.id) < c.max_devices`,
    )
    .bind(crypto.randomUUID(), deviceId, version, at, at, codeId)
    .run();
  return r.meta.changes > 0;
}
