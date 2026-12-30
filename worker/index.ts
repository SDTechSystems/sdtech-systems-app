import { handleCatalog } from "./api/catalog";
import { handleClients } from "./api/clients";
import { handleGoogleAdmin, handleGoogleCallback, handleGoogleConnect } from "./api/google";
import { handleMe } from "./api/me";
import { handleExport } from "./api/export";
import { handleInvoices } from "./api/invoices";
import { renderVerify } from "./portal/verify";
import { handleSubscriptions } from "./api/subscriptions";
import { handleChanges } from "./api/changes";
import { handleCollections } from "./api/collections";
import { handleDrive } from "./api/drive";
import { handleMeetings } from "./api/meetings";
import { handlePending } from "./api/pending";
import { handleReminders } from "./api/reminders";
import { handlePaymentPlans, handlePayments } from "./api/payments";
import { handlePhases, handleProjects } from "./api/projects";
import { handleQuotes } from "./api/quotes";
import { handleSettings } from "./api/settings";
import { handleUsers } from "./api/users";
import { handleApps } from "./api/apps";
import { handleAppReleases } from "./api/app-releases";
import { handleAccessCodes } from "./api/access-codes";
import { handleAppCheckin, handleAppCloud, pingApps } from "./apps/checkin";
import { authenticate, type Handler } from "./auth/session";
import { handleUseCode } from "./codes/use";
import { ensureSchema } from "./db/migrate";
import type { Env } from "./env";
import { error } from "./http";
import { syncCalendar } from "./google/sync";
import { handlePortalApi, handlePortalPage } from "./portal/api";
import { homePage } from "./portal/html";
import { PORTAL_HOST, VERIFY_PATH } from "../shared/docs/model";

const ADMIN: Record<string, Handler> = {
  me: handleMe,
  users: handleUsers,
  clients: handleClients,
  catalog: handleCatalog,
  settings: handleSettings,
  quotes: handleQuotes,
  projects: handleProjects,
  phases: handlePhases,
  "payment-plans": handlePaymentPlans,
  payments: handlePayments,
  reminders: handleReminders,
  pending: handlePending,
  google: handleGoogleAdmin,
  meetings: handleMeetings,
  changes: handleChanges,
  subscriptions: handleSubscriptions,
  invoices: handleInvoices,
  collections: handleCollections,
  drive: handleDrive,
  export: handleExport,
  apps: handleApps,
  "app-releases": handleAppReleases,
  "access-codes": handleAccessCodes,
};

/** Cambios del panel que mueven fechas del calendario (anular una cuenta de cobro puede borrar su promesa). */
const CALENDAR_SOURCES = new Set(["projects", "phases", "payment-plans", "payments", "quotes", "changes", "subscriptions", "collections"]);

export default {
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      (async () => {
        await ensureSchema(env.DB);
        await Promise.all([syncCalendar(env).catch(() => undefined), pingApps(env).catch(() => undefined)]);
      })().catch(() => undefined),
    );
  },

  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.hostname === PORTAL_HOST) return handlePortalHost(request, env, url, ctx);

    if (url.pathname.startsWith("/api/admin/")) {
      await ensureSchema(env.DB);
      const session = await authenticate(request, env);
      if (session instanceof Response) return session;
      const path = url.pathname.slice("/api/admin/".length).split("/").filter(Boolean);
      const handler = ADMIN[path[0] ?? ""];
      if (!handler) return error(404, "not_found");
      const response = await handler(request, env, session, path, ctx);
      if (request.method !== "GET" && response.ok && CALENDAR_SOURCES.has(path[0])) ctx.waitUntil?.(syncCalendar(env).catch(() => undefined));
      return response;
    }

    if (url.pathname === "/api/google/connect" || url.pathname === "/api/google/callback") {
      await ensureSchema(env.DB);
      const session = await authenticate(request, env);
      if (session instanceof Response) return session;
      const handler = url.pathname.endsWith("connect") ? handleGoogleConnect : handleGoogleCallback;
      return handler(request, env, session, []);
    }

    if (url.pathname === "/api/login") return backToPanel(url);
    if (url.pathname.startsWith("/api/")) return error(404, "not_found");
    return env.ASSETS.fetch(request);
  },
};

/**
 * Aquí solo se llega con la sesión de Access iniciada (Access pide el login antes), así que basta con
 * volver a la página de donde se vino. Va bajo `/api/` porque el service worker no contesta esas rutas.
 */
function backToPanel(url: URL): Response {
  let next = new URL("/", url);
  try {
    const wanted = new URL(url.searchParams.get("next") ?? "/", url);
    if (wanted.origin === url.origin && !wanted.pathname.startsWith("/api/")) next = wanted;
  } catch {
    // `next` no es una dirección: al inicio.
  }
  return new Response(null, { status: 302, headers: { location: next.toString(), "cache-control": "no-store" } });
}

async function handlePortalHost(request: Request, env: Env, url: URL, ctx: ExecutionContext): Promise<Response> {
  const p = url.pathname;
  // Logo, fuentes y el PDF (/pdf/portal.js, que arma el mismo PDF del panel) salen de los archivos estáticos.
  if (p.startsWith("/brand/") || p.startsWith("/fonts/") || p.startsWith("/pdf/") || p === "/favicon.ico") return env.ASSETS.fetch(request);
  // API pública para las apps de los clientes (EasyDrink, SD Tech Imports…).
  if (p === "/api/apps/checkin" || p === "/api/apps/cloud") {
    if (env.PORTAL_LIMIT && request.method !== "OPTIONS") {
      const { success } = await env.PORTAL_LIMIT.limit({ key: request.headers.get("cf-connecting-ip") ?? "unknown" });
      if (!success) return error(429, "too_many_requests");
    }
    await ensureSchema(env.DB);
    return p === "/api/apps/cloud" ? handleAppCloud(request, env) : handleAppCheckin(request, env);
  }
  if (p === "/api/apps/code") {
    await ensureSchema(env.DB);
    return handleUseCode(request, env);
  }
  const isPortal = p.startsWith("/c/") || p.startsWith("/api/portal/") || p.startsWith(`/${VERIFY_PATH}/`);
  if (!isPortal) return p.startsWith("/api/") ? error(404, "not_found") : homePage();

  if (env.PORTAL_LIMIT) {
    const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
    const { success } = await env.PORTAL_LIMIT.limit({ key: ip });
    if (!success) return error(429, "too_many_requests");
  }
  await ensureSchema(env.DB);
  const parts = p.split("/").filter(Boolean);
  if (parts[0] === VERIFY_PATH) return request.method === "GET" ? renderVerify(env.DB, (parts[1] ?? "").toUpperCase()) : error(405, "method_not_allowed");
  if (parts[0] === "api") {
    const response = await handlePortalApi(request, env, parts.slice(2), ctx);
    if (response.ok) ctx.waitUntil?.(syncCalendar(env).catch(() => undefined));
    return response;
  }
  if (request.method !== "GET") return error(405, "method_not_allowed");
  return handlePortalPage(env, parts[1] ?? "", parts.slice(2));
}
