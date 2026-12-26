import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiGet, apiSend } from "../src/lib/api";

afterEach(() => vi.unstubAllGlobals());

describe("panel API client", () => {
  it("sends JSON mutations with the JSON content type", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ client: { id: "1" } }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const out = await apiSend<{ client: { id: string } }>("POST", "/api/admin/clients", { name: "Ana" });
    expect(out.client.id).toBe("1");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/admin/clients");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("content-type")).toBe("application/json");
    expect(init.body).toBe(JSON.stringify({ name: "Ana" }));
  });

  it("throws ApiError with the server's error code", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "name_required" }), { status: 400 })));
    const err = await apiSend("POST", "/api/admin/clients", { name: "" }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 400, code: "name_required" });
  });

  const memoryStorage = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  };

  const stubPage = (fetchMock: typeof fetch) => {
    const replace = vi.fn();
    vi.stubGlobal("location", { replace, pathname: "/proyectos/1", search: "?tab=cobros", hash: "" });
    vi.stubGlobal("sessionStorage", memoryStorage());
    vi.stubGlobal("fetch", vi.fn(fetchMock));
    return replace;
  };
  const LOGIN = "/api/login?next=%2Fproyectos%2F1%3Ftab%3Dcobros";
  const rejected = async () => new Response(JSON.stringify({ error: "unauthenticated" }), { status: 401 });

  it("goes to the login route when the Access session expired", async () => {
    // Con la sesión vencida, Access contesta un 302 a su login en otro dominio: con redirect "manual" llega como opaqueredirect.
    const replace = stubPage(async () => ({ type: "opaqueredirect", status: 0, ok: false, json: async () => Promise.reject(new Error("opaque")) }) as unknown as Response);
    const err = await apiGet("/api/admin/me").catch((e) => e);
    expect((vi.mocked(fetch).mock.calls[0][1] as RequestInit).redirect).toBe("manual");
    expect(replace).toHaveBeenCalledWith(LOGIN);
    expect(err).toMatchObject({ status: 401, code: "unauthenticated" });
  });

  it("goes to the login route when the server rejects the token", async () => {
    const replace = stubPage(rejected);
    await apiGet("/api/admin/me").catch(() => undefined);
    expect(replace).toHaveBeenCalledWith(LOGIN);
  });

  it("does not go to the login in a loop when Access keeps rejecting the token", async () => {
    const replace = stubPage(rejected);
    await apiGet("/api/admin/me").catch(() => undefined);
    const err = await apiGet("/api/admin/me").catch((e) => e);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(err).toMatchObject({ status: 401, code: "unauthenticated" });
  });
});
