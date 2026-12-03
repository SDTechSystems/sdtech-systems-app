import { describe, expect, it, vi } from "vitest";
import worker from "../worker/index";
import { handleApps } from "../worker/api/apps";
import { handleAppReleases } from "../worker/api/app-releases";
import { pingApps } from "../worker/apps/checkin";
import { CLOUD_GRACE_DAYS, addMonths, addYears, cloudStatus, compareVersions, licenseState, releasesForApp } from "../shared/apps";
import { addDays, todayBogota } from "../shared/dates";
import type { AppDevice, AppRelease, AppSummary } from "../shared/types";
import { jsonRequest, makeEnv } from "./helpers";
import { B, newClient, owner, socio, type TestEnv } from "./fixtures";

const call = (env: TestEnv, method: string, path: string[], body?: unknown, s = owner) => handleApps(jsonRequest(method, `${B}/${path.join("/")}`, body), env, s, path);
const releases = (env: TestEnv, method: string, path: string[], body?: unknown) => handleAppReleases(jsonRequest(method, `${B}/${path.join("/")}`, body), env, owner, path);
const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext;

async function newApp(env: TestEnv, extra: object = {}) {
  const c = await newClient(env, "Café Norte");
  const r = await call(env, "POST", ["apps"], { clientId: c.id, name: "Café Norte POS", kind: "easydrink", url: "cafenorte.sdtech.co", ...extra });
  expect(r.status).toBe(201);
  return ((await r.json()) as { app: AppSummary }).app;
}

const checkin = (env: TestEnv, key: string, body: object) =>
  worker.fetch(
    new Request("https://clientes.sdtechsystems.dev/api/apps/checkin", { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify(body) }),
    env,
    ctx,
  );

describe("version and license helpers", () => {
  it("compares versions number by number", () => {
    expect(compareVersions("2026.11.28.10", "2026.11.28.9")).toBeGreaterThan(0);
    expect(compareVersions("2026.11.28", "2026.11.28.0")).toBe(0);
  });
  it("moves a year and knows when updates expire", () => {
    expect(addYears("2024-02-29", 1)).toBe("2025-02-28");
    expect(licenseState("2026-12-20", "2026-11-28")).toBe("expiring");
    expect(licenseState("2027-06-01", "2026-11-28")).toBe("active");
    expect(licenseState("2026-11-27", "2026-11-28")).toBe("expired");
  });
  it("gives an app only its releases published while it had updates", () => {
    const r = (id: string, audience: AppRelease["audience"], publishedAt: string, appIds: string[] = []): AppRelease => ({ id, version: "", title: id, body: "", audience, appIds, publishedAt });
    const list = [r("all", "all", "2026-10-01T00:00:00Z"), r("imp", "imports", "2026-10-01T00:00:00Z"), r("mine", "apps", "2026-10-01T00:00:00Z", ["a1"]), r("late", "all", "2027-02-01T00:00:00Z")];
    expect(releasesForApp(list, { id: "a1", kind: "easydrink", updatesUntil: "2026-12-31", createdAt: "" }).map((x) => x.id)).toEqual(["all", "mine"]);
  });
});

describe("apps", () => {
  it("creates an app with a one-year license and a key", async () => {
    const env = await makeEnv();
    const app = await newApp(env);
    expect(app.url).toBe("https://cafenorte.sdtech.co");
    expect(app.updatesUntil).toBe(addYears(todayBogota(), 1));
    expect(app.appKey).toMatch(/^app_/);
    expect(app.licenseState).toBe("active");
  });

  it("is only for the owner", async () => {
    const env = await makeEnv();
    expect((await call(env, "GET", ["apps"], undefined, socio)).status).toBe(403);
  });

  it("renews from the due date, or from today when already expired", async () => {
    const env = await makeEnv();
    const app = await newApp(env, { licenseStart: "2025-01-10", updatesUntil: "2026-01-10" });
    expect(app.licenseState).toBe("expired");
    const r = await call(env, "POST", ["apps", app.id, "renew"], { years: 1, amount: 300000 });
    const body = (await r.json()) as { app: AppSummary; renewals: { to: string; amount: number }[] };
    expect(body.app.updatesUntil).toBe(addYears(todayBogota(), 1));
    expect(body.renewals[0]).toMatchObject({ amount: 300000, to: body.app.updatesUntil });
    const again = (await (await call(env, "POST", ["apps", app.id, "renew"], {})).json()) as { app: AppSummary };
    expect(again.app.updatesUntil).toBe(addYears(todayBogota(), 2));
  });
});

describe("check-in from client apps", () => {
  it("records the device and returns license and releases", async () => {
    const env = await makeEnv();
    const app = await newApp(env);
    await releases(env, "POST", ["app-releases"], { version: "2026.11.28", title: "Recibo a tu medida", body: "Sube tu logo.", audience: "easydrink" });
    await releases(env, "POST", ["app-releases"], { title: "Solo importaciones", body: "x", audience: "imports" });

    const res = await checkin(env, app.appKey, { deviceId: "dev-1", version: "2026.11.28.1", storeName: "Café Norte", lastCloudBackupAt: "2026-11-28T10:00:00Z" });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    const data = (await res.json()) as { license: { state: string }; releases: { title: string }[] };
    expect(data.license.state).toBe("active");
    expect(data.releases.map((r) => r.title)).toEqual(["Recibo a tu medida"]);

    await checkin(env, app.appKey, { deviceId: "dev-2", version: "2026.11.20.1" });
    const detail = (await (await call(env, "GET", ["apps", app.id])).json()) as { app: AppSummary; devices: AppDevice[] };
    expect(detail.app).toMatchObject({ devices: 2, devicesUpToDate: 1, latestVersion: "2026.11.28.1", lastCloudBackupAt: "2026-11-28T10:00:00.000Z" });
    expect(detail.devices.find((d) => d.deviceId === "dev-1")?.storeName).toBe("Café Norte");
  });

  it("rejects unknown keys and bad versions, and answers the CORS preflight", async () => {
    const env = await makeEnv();
    const app = await newApp(env);
    expect((await checkin(env, "app_nope", { deviceId: "d", version: "1" })).status).toBe(401);
    expect((await checkin(env, app.appKey, { deviceId: "d", version: "<script>" })).status).toBe(400);
    const pre = await worker.fetch(new Request("https://clientes.sdtechsystems.dev/api/apps/checkin", { method: "OPTIONS" }), env, ctx);
    expect(pre.status).toBe(204);
  });

  it("stops answering after the key is rotated", async () => {
    const env = await makeEnv();
    const app = await newApp(env);
    await call(env, "POST", ["apps", app.id, "rotate-key"]);
    expect((await checkin(env, app.appKey, { deviceId: "d", version: "1" })).status).toBe(401);
  });

  it("marks apps online or down", async () => {
    const env = await makeEnv();
    const app = await newApp(env);
    await pingApps(env, vi.fn(async () => new Response("", { status: 503 })) as unknown as typeof fetch);
    let d = (await (await call(env, "GET", ["apps", app.id])).json()) as { app: AppSummary };
    expect(d.app.lastPingOk).toBe(false);
    await pingApps(env, vi.fn(async () => new Response("ok")) as unknown as typeof fetch);
    d = (await (await call(env, "GET", ["apps", app.id])).json()) as { app: AppSummary };
    expect(d.app.lastPingOk).toBe(true);
  });
});

describe("devices behind", () => {
  it("compares against the newest version of the same kind of app", async () => {
    const env = await makeEnv();
    const a = await newApp(env);
    const c = await newClient(env, "Otra");
    const b = ((await (await call(env, "POST", ["apps"], { clientId: c.id, name: "Otra", kind: "easydrink" })).json()) as { app: AppSummary }).app;
    await checkin(env, a.appKey, { deviceId: "a", version: "2026.11.28.1" });
    await checkin(env, b.appKey, { deviceId: "b", version: "2026.11.20.1" });
    const list = ((await (await call(env, "GET", ["apps"])).json()) as { apps: AppSummary[] }).apps;
    expect(list.find((x) => x.id === b.id)).toMatchObject({ devices: 1, devicesUpToDate: 0, latestVersion: "2026.11.20.1" });
  });
});

describe("cloud backup per app", () => {
  it("knows each state: own, active, expiring, grace and off", () => {
    expect(addMonths("2026-11-30", 3)).toBe("2027-02-28");
    expect(cloudStatus("own", null, "2030-01-01")).toMatchObject({ state: "own", canUpload: true, canDownload: true });
    expect(cloudStatus("plan", "2027-03-01", "2026-12-01")).toMatchObject({ state: "active", canUpload: true, daysLeft: 90 });
    expect(cloudStatus("plan", "2026-12-10", "2026-12-01").state).toBe("expiring");
    expect(cloudStatus("plan", "2026-12-01", "2026-12-01")).toMatchObject({ state: "expiring", canUpload: true });
    const grace = cloudStatus("plan", "2026-11-30", "2026-12-01");
    expect(grace).toMatchObject({ state: "grace", canUpload: false, canDownload: true, accessUntil: addDays("2026-11-30", CLOUD_GRACE_DAYS) });
    expect(cloudStatus("plan", "2026-11-30", addDays("2026-11-30", CLOUD_GRACE_DAYS)).state).toBe("grace");
    expect(cloudStatus("plan", "2026-11-30", addDays("2026-11-30", CLOUD_GRACE_DAYS + 1))).toMatchObject({ state: "off", canDownload: false });
  });

  it("gives new apps three months included, and own apps no expiry", async () => {
    const env = await makeEnv();
    const app = await newApp(env);
    expect(app).toMatchObject({ cloudMode: "plan", cloudUntil: addMonths(todayBogota(), 3), cloudState: "active" });
    const c = await newClient(env, "Mamá");
    const own = (await (await call(env, "POST", ["apps"], { clientId: c.id, name: "Propia", kind: "otro", cloudMode: "own" })).json()) as { app: AppSummary };
    expect(own.app).toMatchObject({ cloudMode: "own", cloudUntil: null, cloudState: "own" });
  });

  it("activates, extends and deactivates, and the app sees it on check-in", async () => {
    const env = await makeEnv();
    const app = await newApp(env);
    const today = todayBogota();

    const off = (await (await call(env, "POST", ["apps", app.id, "cloud", "deactivate"])).json()) as { app: AppSummary };
    expect(off.app).toMatchObject({ cloudUntil: addDays(today, -1), cloudState: "grace" });
    let seen = (await (await checkin(env, app.appKey, { deviceId: "d", version: "1" })).json()) as { cloud: { state: string; canUpload: boolean; canDownload: boolean; graceDays: number } };
    expect(seen.cloud).toMatchObject({ state: "grace", canUpload: false, canDownload: true, graceDays: CLOUD_GRACE_DAYS });

    const on = (await (await call(env, "POST", ["apps", app.id, "cloud", "activate"], { years: 1, amount: 100000 })).json()) as { app: AppSummary; cloudHistory: { action: string; amount?: number }[] };
    expect(on.app).toMatchObject({ cloudUntil: addYears(today, 1), cloudState: "active" });
    expect(on.cloudHistory.map((h) => h.action)).toEqual(["app_cloud_activated", "app_cloud_deactivated"]);
    const more = (await (await call(env, "POST", ["apps", app.id, "cloud", "activate"], {})).json()) as { app: AppSummary };
    expect(more.app.cloudUntil).toBe(addYears(today, 2));
    seen = (await (await checkin(env, app.appKey, { deviceId: "d", version: "1" })).json()) as typeof seen;
    expect(seen.cloud).toMatchObject({ state: "active", canUpload: true });

    const fromWorker = await worker.fetch(new Request("https://clientes.sdtechsystems.dev/api/apps/cloud", { headers: { authorization: `Bearer ${app.appKey}` } }), env, ctx);
    expect(((await fromWorker.json()) as { cloud: { canUpload: boolean } }).cloud.canUpload).toBe(true);
    expect((await worker.fetch(new Request("https://clientes.sdtechsystems.dev/api/apps/cloud", { headers: { authorization: "Bearer app_nope" } }), env, ctx)).status).toBe(401);

    const edited = (await (await call(env, "PATCH", ["apps", app.id], { cloudMode: "own" })).json()) as { app: AppSummary };
    expect(edited.app).toMatchObject({ cloudMode: "own", cloudUntil: null, cloudState: "own" });
    expect((await call(env, "PATCH", ["apps", app.id], { cloudMode: "plan" })).status).toBe(400);
  });
});
