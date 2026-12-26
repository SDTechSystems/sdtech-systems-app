import { describe, expect, it } from "vitest";
import { NETWORK_ONLY_ROUTES } from "../shared/sw-routes";

const goesToNetwork = (path: string) => NETWORK_ONLY_ROUTES.some((r) => r.test(path));

describe("service worker routes", () => {
  it("lets the whole Access login reach the network", () => {
    for (const p of ["/api/login?next=%2F", "/cdn-cgi/access/authorized?nonce=1", "/cdn-cgi/access/logout"]) expect(goesToNetwork(p), p).toBe(true);
  });

  it("keeps panel pages available from the device", () => {
    for (const p of ["/", "/clientes", "/proyectos/1?tab=cobros"]) expect(goesToNetwork(p), p).toBe(false);
  });
});
