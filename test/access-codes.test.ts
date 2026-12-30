import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../worker/index";
import { handleAccessCodes } from "../worker/api/access-codes";
import type { AccessCode } from "../shared/types";
import { B, owner, socio, type TestEnv } from "./fixtures";
import { jsonRequest, makeEnv } from "./helpers";

const DAY = 86_400_000;
const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext;
const phone = (n: number) => `${String(n).padStart(8, "0")}-1111-4111-8111-111111111111`;
const b64 = (b: ArrayBuffer) => Buffer.from(b).toString("base64");
const EC = { name: "ECDSA", namedCurve: "P-256" } as const;
let env: TestEnv, privateKey: string, publicKey: CryptoKey;

const admin = async (method: string, path: string[] = [], body?: unknown, s = owner) => {
  const r = await handleAccessCodes(jsonRequest(method, `${B}/access-codes/${path.join("/")}`, body), env, s, ["access-codes", ...path], ctx);
  return { status: r.status, ...((await r.json()) as { codes: AccessCode[]; ready: boolean; code: AccessCode; error?: string }) };
};
const create = async (extra: object = {}) => (await admin("POST", [], { name: "Ana", maxDevices: 1, ...extra })).code;
const post = (body: unknown) => worker.fetch(new Request("https://clientes.sdtechsystems.dev/api/apps/code", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }), env, ctx);
const use = async (code: unknown, deviceId: unknown, extra: object = {}) => {
  const r = await post({ code, deviceId, ...extra });
  return { status: r.status, ...((await r.json()) as { token: string; error?: string }) };
};
/** Comprueba la firma igual que la app (ficha-derechos.ts en sdtech-modules-base) y devuelve los datos. */
async function verify(token: string) {
  const [data, signature] = token.split(".");
  const bytes = (s: string) => Buffer.from(s, "base64url");
  expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, publicKey, bytes(signature), new TextEncoder().encode(data))).toBe(true);
  return JSON.parse(bytes(data).toString("utf-8")) as { usuario: string; derechos: string[]; equipo: string; emitido: string; validoHasta: string };
}

beforeAll(async () => {
  const pair = (await crypto.subtle.generateKey(EC, true, ["sign", "verify"])) as CryptoKeyPair;
  privateKey = b64((await crypto.subtle.exportKey("pkcs8", pair.privateKey)) as ArrayBuffer);
  publicKey = pair.publicKey;
});
beforeEach(async () => {
  vi.useRealTimers();
  env = await makeEnv({ CODES_PRIVATE_KEY: privateKey });
});

describe("using a code from the app", () => {
  it("opens every module and the logo, never Pro, only for that phone and for 14 days", async () => {
    const { code } = await create();
    const r = await use(code, phone(1));
    expect(r.status).toBe(200);
    const data = await verify(r.token);
    expect(data).toMatchObject({ derechos: ["todo", "logo"], equipo: phone(1) });
    expect(Date.parse(data.validoHasta) - Date.parse(data.emitido)).toBe(14 * DAY);
  });

  it("accepts lower case, spaces and no dashes", async () => {
    const { code } = await create();
    expect((await use(` ${code.toLowerCase().replaceAll("-", " ")} `, phone(1))).status).toBe(200);
  });

  it("counts phones: the same one can come back, one more than allowed cannot", async () => {
    const { code } = await create({ maxDevices: 2 });
    expect((await use(code, phone(1))).status).toBe(200);
    expect((await use(code, phone(1))).status).toBe(200);
    expect((await use(code, phone(2))).status).toBe(200);
    expect(await use(code, phone(3))).toMatchObject({ status: 409, error: "code_full" });
  });

  it("ten phones at once do not get past a limit of 3", async () => {
    const { code } = await create({ maxDevices: 3 });
    const all = await Promise.all(Array.from({ length: 10 }, (_, i) => use(code, phone(i))));
    expect(all.filter((r) => r.status === 200)).toHaveLength(3);
  });

  it("stops when turned off, also for phones already using it, and works again when turned on", async () => {
    const c = await create();
    await use(c.code, phone(1));
    await admin("PATCH", [c.id], { off: true });
    expect(await use(c.code, phone(1), { renew: true })).toMatchObject({ status: 403, error: "code_off" });
    await admin("PATCH", [c.id], { off: false });
    expect((await use(c.code, phone(1), { renew: true })).status).toBe(200);
  });

  it("lasts until the end of its last day in Colombia", async () => {
    const expiresOn = new Date(Date.now() + 3 * DAY).toISOString().slice(0, 10);
    const c = await create({ expiresOn });
    expect(Date.parse((await verify((await use(c.code, phone(1))).token)).validoHasta)).toBe(Date.parse(`${expiresOn}T23:59:59-05:00`));
    vi.useFakeTimers({ now: Date.now() + 5 * DAY, toFake: ["Date"] });
    expect(await use(c.code, phone(1), { renew: true })).toMatchObject({ status: 403, error: "code_expired" });
  });

  it("removing a phone stops its renewal and frees the place", async () => {
    const c = await create();
    await use(c.code, phone(1));
    const [{ devices }] = (await admin("GET")).codes;
    await admin("DELETE", [c.id, "devices", devices[0].id]);
    expect(await use(c.code, phone(1), { renew: true })).toMatchObject({ status: 403, error: "code_removed" });
    expect((await use(c.code, phone(2))).status).toBe(200);
  });

  it("gives nothing for unknown codes or odd data", async () => {
    expect(await use("AAAA-BBBB-CCCC", phone(1))).toMatchObject({ status: 404, error: "code_not_found" });
    for (const [c, d] of [[null, phone(1)], [{}, phone(1)], ["", phone(1)], ["AAAA", "x"], ["AAAA", null]]) expect((await use(c, d)).status).toBe(400);
    for (const raw of ["no json", "null", "[]", "3"]) expect((await post(raw)).status).toBe(400);
  });

  it("answers the app from any origin, also when it is slowed down", async () => {
    const pre = await worker.fetch(new Request("https://clientes.sdtechsystems.dev/api/apps/code", { method: "OPTIONS" }), env, ctx);
    expect([pre.status, pre.headers.get("access-control-allow-origin")]).toEqual([204, "*"]);
    env.PORTAL_LIMIT = { limit: async () => ({ success: false }) };
    const r = await post({ code: "AAAA-BBBB-CCCC", deviceId: phone(1) });
    expect([r.status, r.headers.get("access-control-allow-origin")]).toEqual([429, "*"]);
  });

  it("does not use up a place when the signing key is missing", async () => {
    const c = await create();
    env.CODES_PRIVATE_KEY = undefined;
    expect(await use(c.code, phone(1))).toMatchObject({ status: 503 });
    expect((await admin("GET"))).toMatchObject({ ready: false, codes: [{ devices: [] }] });
  });
});

describe("managing codes in the panel", () => {
  it("is only for the owner", async () => {
    for (const m of ["GET", "POST"]) expect((await admin(m, [], m === "POST" ? { name: "x", maxDevices: 1 } : undefined, socio)).status).toBe(403);
  });

  it("creates different codes, easy to dictate, and shows who uses them", async () => {
    const a = await create({ name: " Ana ", maxDevices: 2 });
    const b = await create({ name: "Luis" });
    expect(a.code).toMatch(/^[A-HJKMNP-Z2-9]{4}(-[A-HJKMNP-Z2-9]{4}){2}$/);
    expect(a.code).not.toBe(b.code);
    await use(a.code, phone(7), { version: "2026.12.30.1" });
    const { codes, ready } = await admin("GET");
    expect(ready).toBe(true);
    expect(codes.find((c) => c.id === a.id)).toMatchObject({ name: "Ana", maxDevices: 2, off: false, expiresOn: null, devices: [{ version: "2026.12.30.1" }] });
    expect(JSON.stringify(codes)).not.toContain(phone(7));
  });

  it("rejects codes without a name, without phones or already expired", async () => {
    for (const bad of [{ name: " " }, { maxDevices: 0 }, { maxDevices: 1.5 }, { maxDevices: 501 }, { expiresOn: "2020-01-01" }, { expiresOn: "mañana" }]) {
      expect((await admin("POST", [], { name: "Ana", maxDevices: 1, ...bad })).status).toBe(400);
    }
  });

  it("answers 404 for a code that does not exist", async () => {
    expect((await admin("PATCH", ["nope"], { off: true })).status).toBe(404);
  });
});
