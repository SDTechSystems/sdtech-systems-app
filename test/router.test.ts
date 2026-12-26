import { describe, expect, it } from "vitest";
import worker from "../worker/index";
import { makeEnv } from "./helpers";

const ctx = {} as ExecutionContext;
const get = async (url: string) => worker.fetch(new Request(url), await makeEnv(), ctx);

describe("router", () => {
  it("never serves the admin API on the clients host", async () => {
    expect((await get("https://clientes.sdtechsystems.dev/api/admin/me")).status).toBe(404);
  });

  it("sends the bare clients host to the portfolio and 404s unknown links", async () => {
    expect((await get("https://clientes.sdtechsystems.dev/c/abc")).status).toBe(404);
    const r = await get("https://clientes.sdtechsystems.dev/");
    expect(r.status).toBe(302);
    expect(r.headers.get("location")).toBe("https://sdtechsystems.dev/es/");
  });

  it("serves brand images on the clients host, since the panel host sits behind Access", async () => {
    expect(await (await get("https://clientes.sdtechsystems.dev/brand/logo-white.svg")).text()).toBe("asset");
    const page = await (await get("https://clientes.sdtechsystems.dev/c/abc")).text();
    expect(page).not.toContain("panel.sdtechsystems.dev");
    expect(page).toContain('href="https://sdtechsystems.dev/es/"');
  });

  it("serves the PDF bundle, its fonts and the PNG logo on the clients host", async () => {
    for (const p of ["/pdf/portal.js", "/fonts/DejaVuSans.ttf", "/brand/logo-color.png"]) expect(await (await get(`https://clientes.sdtechsystems.dev${p}`)).text(), p).toBe("asset");
  });

  it("requires Access on the panel API", async () => {
    expect((await get("https://panel.sdtechsystems.dev/api/admin/me")).status).toBe(401);
  });

  it("serves the SPA assets for panel pages", async () => {
    expect(await (await get("https://panel.sdtechsystems.dev/clientes")).text()).toBe("asset");
  });

  it("returns to the requested panel page after the Access login, never to another site", async () => {
    const back = async (next: string) => (await get(`https://panel.sdtechsystems.dev/api/login?next=${encodeURIComponent(next)}`)).headers.get("location");
    expect(await back("/proyectos/1?tab=cobros")).toBe("https://panel.sdtechsystems.dev/proyectos/1?tab=cobros");
    for (const bad of ["https://evil.com/", "//evil.com", "/\\evil.com", "javascript:alert(1)", "http://", "/api/login?next=/"]) expect(await back(bad), bad).toBe("https://panel.sdtechsystems.dev/");
    const r = await get("https://panel.sdtechsystems.dev/api/login");
    expect([r.status, r.headers.get("location"), r.headers.get("cache-control")]).toEqual([302, "https://panel.sdtechsystems.dev/", "no-store"]);
    expect((await get("https://clientes.sdtechsystems.dev/api/login")).status).toBe(404);
  });

  it("does not expose data on other hosts without a token", async () => {
    expect((await get("https://x.workers.dev/api/admin/clients")).status).toBe(401);
  });
});
