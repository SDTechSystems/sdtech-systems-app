import { useEffect, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { Toaster, toast } from "@/components/ui/sonner";
import { Button } from "@/components/ui/button";
import { ApiError, goToLogin } from "@/lib/api";
import { watchForUpdate } from "@/lib/app-update";
import { useMe } from "@/lib/session";
import Catalog from "@/pages/Catalog";
import ClientDetail from "@/pages/ClientDetail";
import Clients from "@/pages/Clients";
import Home from "@/pages/Home";
import NoAccess from "@/pages/NoAccess";
import ProjectDetail from "@/pages/ProjectDetail";
import Projects from "@/pages/Projects";
import QuoteDetail from "@/pages/QuoteDetail";
import QuoteEditor from "@/pages/QuoteEditor";
import Quotes from "@/pages/Quotes";
import Settings from "@/pages/Settings";
import Subscriptions from "@/pages/Subscriptions";
import Apps from "@/pages/Apps";
import AppDetail from "@/pages/AppDetail";
import AppReleases from "@/pages/AppReleases";
import AccessCodes from "@/pages/AccessCodes";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: (count, e) => !(e instanceof ApiError && e.status < 500) && count < 2, refetchOnWindowFocus: true },
  },
});

function OwnerOnly({ children }: { children: ReactNode }) {
  const { data: me, isLoading } = useMe();
  if (isLoading) return null;
  return me?.role === "owner" ? <>{children}</> : <NoAccess />;
}

const GATE_MESSAGES: Record<string, string> = {
  not_allowed: "Tu correo no tiene acceso a este panel.",
  unauthenticated: "Tu sesión venció. Inicia sesión para seguir. Si después de entrar sigue igual, revisa ACCESS_AUD y ACCESS_TEAM_DOMAIN en Cloudflare.",
  access_not_configured: "El panel todavía no está configurado: faltan los secretos de Cloudflare Access (ver README).",
};

/**
 * Sin usuario no se muestra el panel: las páginas también piden `me`, y montarlas tras un error lo volvía
 * a pedir, desmontaba todo y dejaba la pantalla vacía en un ciclo.
 */
function Gate({ children }: { children: ReactNode }) {
  const { data: me, error, isLoading, refetch } = useMe();
  if (me && !(error instanceof ApiError && error.code in GATE_MESSAGES)) return <>{children}</>;
  if (isLoading) return <div className="min-h-screen bg-[var(--sd-ink)]" />;
  const code = error instanceof ApiError ? error.code : "";
  return (
    <div className="min-h-screen grid place-items-center bg-[var(--sd-ink)] p-6 text-center text-[var(--sd-white)]">
      <div className="max-w-md space-y-4">
        <img src="/brand/logo-white.svg" alt="SD Tech Systems" className="mx-auto w-56" />
        <p>{GATE_MESSAGES[code] ?? "No se pudo abrir el panel. Revisa tu conexión a internet."}</p>
        {code === "unauthenticated" ? <Button onClick={goToLogin}>Iniciar sesión</Button> : <Button onClick={() => void refetch()}>Reintentar</Button>}
      </div>
    </div>
  );
}

function announceUpdate() {
  toast.info("Hay una versión nueva del panel", {
    id: "app-update",
    description: "Guarda lo que estés escribiendo antes de actualizar.",
    duration: Infinity,
    action: { label: "Actualizar", onClick: () => window.location.reload() },
  });
}

export default function App() {
  useEffect(() => watchForUpdate(announceUpdate, navigator.serviceWorker, document), []);
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Gate>
          <Routes>
            <Route element={<AppLayout />}>
              <Route index element={<Home />} />
              <Route path="clientes" element={<Clients />} />
              <Route path="clientes/:id" element={<ClientDetail />} />
              <Route path="cotizaciones" element={<OwnerOnly><Quotes /></OwnerOnly>} />
              <Route path="cotizaciones/nueva" element={<OwnerOnly><QuoteEditor /></OwnerOnly>} />
              <Route path="cotizaciones/:id" element={<OwnerOnly><QuoteDetail /></OwnerOnly>} />
              <Route path="cotizaciones/:id/editar" element={<OwnerOnly><QuoteEditor /></OwnerOnly>} />
              <Route path="proyectos" element={<Projects />} />
              <Route path="proyectos/:id" element={<ProjectDetail />} />
              <Route path="apps" element={<OwnerOnly><Apps /></OwnerOnly>} />
              <Route path="apps/novedades" element={<OwnerOnly><AppReleases /></OwnerOnly>} />
              <Route path="apps/codigos" element={<OwnerOnly><AccessCodes /></OwnerOnly>} />
              <Route path="apps/:id" element={<OwnerOnly><AppDetail /></OwnerOnly>} />
              <Route path="suscripciones" element={<OwnerOnly><Subscriptions /></OwnerOnly>} />
              <Route path="catalogo" element={<OwnerOnly><Catalog /></OwnerOnly>} />
              <Route path="ajustes" element={<OwnerOnly><Settings /></OwnerOnly>} />
              <Route path="*" element={<Home />} />
            </Route>
          </Routes>
        </Gate>
      </BrowserRouter>
      <Toaster position="top-center" richColors />
    </QueryClientProvider>
  );
}
