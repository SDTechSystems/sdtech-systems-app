import { Fragment, useState } from "react";
import { AppWindow, FileText, FolderKanban, Home, KeyRound, MoreHorizontal, Package, Repeat, Settings, Users } from "lucide-react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";
import { useMe } from "@/lib/session";

type NavItem = { to: string; label: string; short?: string; icon: typeof Home; owner: boolean; mobile: boolean; children?: { to: string; label: string; icon: typeof Home }[] };

const NAV: NavItem[] = [
  { to: "/", label: "Inicio", icon: Home, owner: false, mobile: true },
  { to: "/clientes", label: "Clientes", icon: Users, owner: false, mobile: true },
  { to: "/cotizaciones", label: "Cotizaciones", short: "Cotizar", icon: FileText, owner: true, mobile: true },
  { to: "/proyectos", label: "Proyectos", icon: FolderKanban, owner: false, mobile: true },
  {
    to: "/apps",
    label: "Apps",
    icon: AppWindow,
    owner: true,
    mobile: true,
    children: [{ to: "/apps/codigos", label: "Códigos", icon: KeyRound }],
  },
  { to: "/suscripciones", label: "Suscripciones", icon: Repeat, owner: true, mobile: false },
  { to: "/catalogo", label: "Catálogo", icon: Package, owner: true, mobile: false },
  { to: "/ajustes", label: "Ajustes", icon: Settings, owner: true, mobile: false },
];

const SIDE_ACTIVE = "border-[#3a5f95] bg-[var(--sd-navy)] text-[var(--sd-white)]";
const SIDE_IDLE = "border-transparent text-[var(--sd-muted)] hover:text-[var(--sd-cyan)]";
const TAB = "flex min-w-0 flex-col items-center justify-center gap-1 py-2.5 text-[9px] leading-tight min-[360px]:text-[10px] min-[420px]:text-[11px]";

export function AppLayout() {
  const { data: me } = useMe();
  const { pathname } = useLocation();
  const [more, setMore] = useState(false);
  const items = NAV.filter((n) => !n.owner || me?.role === "owner");
  const mobileMain = items.filter((n) => n.mobile);
  const mobileMore = items.filter((n) => !n.mobile);
  const moreActive = mobileMore.some((n) => pathname.startsWith(n.to));

  return (
    <div className="min-h-screen md:flex">
      <aside className="hidden md:fixed md:inset-y-0 md:flex md:w-64 md:flex-col md:border-r md:border-[var(--sd-line)] bg-[var(--sd-ink)]">
        <div className="px-6 pb-8 pt-7">
          <img src="/brand/logo-white.svg" alt="SD Tech Systems" className="w-44" />
          <p className="sd-mono mt-3 text-[10px] tracking-widest text-[var(--sd-muted)]">PANEL · CLIENTES Y PROYECTOS</p>
        </div>
        <nav className="flex-1 space-y-1 px-4">
          {items.map(({ to, label, icon: Icon, children }, i) => {
            // En una subpágina con entrada propia se resalta esa, no también la sección.
            const inChild = children?.some((c) => pathname.startsWith(c.to)) ?? false;
            return (
              <Fragment key={to}>
                <NavLink
                  to={to}
                  end={to === "/"}
                  className={({ isActive }) =>
                    cn(
                      "group flex items-center gap-3 rounded-full border px-4 py-2.5 text-sm transition-colors",
                      isActive && !inChild ? SIDE_ACTIVE : SIDE_IDLE,
                    )
                  }
                >
                  <Icon className="h-4 w-4" />
                  <span className="flex-1">{label}</span>
                  <span className="sd-mono text-[10px] text-[var(--sd-muted)] group-[.active]:text-[var(--sd-cyan)]">{String(i + 1).padStart(2, "0")}</span>
                </NavLink>
                {children?.map(({ to: childTo, label: childLabel, icon: ChildIcon }) => (
                  <NavLink
                    key={childTo}
                    to={childTo}
                    className={({ isActive }) =>
                      cn("ml-7 flex items-center gap-3 rounded-full border px-4 py-2 text-sm transition-colors", isActive ? SIDE_ACTIVE : SIDE_IDLE)
                    }
                  >
                    <ChildIcon className="h-4 w-4" />
                    <span className="flex-1">{childLabel}</span>
                  </NavLink>
                ))}
              </Fragment>
            );
          })}
        </nav>
        {me && (
          <div className="border-t border-[var(--sd-line)] px-6 py-4">
            <p className="sd-mono text-[10px] tracking-widest text-[var(--sd-muted)]">{me.role === "owner" ? "DUEÑO" : "COLABORADOR"}</p>
            <p className="truncate text-xs text-[var(--sd-white)]">{me.email}</p>
          </div>
        )}
      </aside>

      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[var(--sd-line)] bg-[var(--sd-ink)]/95 px-4 py-3 backdrop-blur md:hidden">
        <img src="/brand/logo-white.svg" alt="SD Tech Systems" className="h-8" />
      </header>

      <main className="min-w-0 flex-1 pb-24 md:ml-64 md:pb-10">
        <div key={pathname} className="sd-arrive mx-auto max-w-5xl px-4 py-6 md:px-10 md:py-10">
          <Outlet />
        </div>
      </main>

      {more && (
        <div className="fixed inset-0 z-30 md:hidden" onClick={() => setMore(false)}>
          <div className="sd-arrive absolute bottom-[calc(4.5rem+env(safe-area-inset-bottom))] right-3 w-52 rounded-2xl border border-[#2f4664] bg-[#0a1729f2] p-1.5 shadow-2xl backdrop-blur">
            {mobileMore.map(({ to, label, icon: Icon }) => (
              <NavLink key={to} to={to} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm hover:bg-[#12294a]">
                <Icon className="h-4 w-4 text-[var(--sd-cyan)]" /> {label}
              </NavLink>
            ))}
          </div>
        </div>
      )}

      <nav
        aria-label="Navegación principal"
        className="fixed inset-x-0 bottom-0 z-40 grid border-t border-[var(--sd-line)] bg-[var(--sd-ink)] px-1 pb-[env(safe-area-inset-bottom)] md:hidden"
        style={{ gridTemplateColumns: `repeat(${mobileMain.length + (mobileMore.length ? 1 : 0)}, minmax(0, 1fr))` }}
      >
        {mobileMain.map(({ to, label, short, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === "/"}
            aria-label={label}
            onClick={() => setMore(false)}
            className={({ isActive }) => cn(TAB, isActive ? "font-semibold text-[var(--sd-cyan)]" : "text-[var(--sd-muted)]")}
          >
            <Icon className="h-5 w-5 shrink-0" />
            <span className="max-w-full truncate">{short ?? label}</span>
          </NavLink>
        ))}
        {mobileMore.length > 0 && (
          <button
            type="button"
            aria-expanded={more}
            onClick={() => setMore(!more)}
            className={cn(TAB, moreActive || more ? "font-semibold text-[var(--sd-cyan)]" : "text-[var(--sd-muted)]")}
          >
            <MoreHorizontal className="h-5 w-5 shrink-0" />
            <span className="max-w-full truncate">Más</span>
          </button>
        )}
      </nav>
    </div>
  );
}
