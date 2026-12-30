import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ChevronRight, KeyRound, Megaphone, Plus } from "lucide-react";
import type { AppSummary } from "../../shared/types";
import { AppDialog } from "@/components/AppDialog";
import { PageHeader } from "@/components/PageHeader";
import { Pill } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { apiGet } from "@/lib/api";
import { APP_KIND_LABEL, BACKUP_ALERT_DAYS, LICENSE_LABEL, LICENSE_TONE, ago, appAlerts, daysSince, initials } from "@/lib/apps";
import { formatDate } from "@/lib/labels";
import { cn } from "@/lib/utils";

export function AppAvatar({ app, size = "md" }: { app: Pick<AppSummary, "name" | "color">; size?: "md" | "lg" }) {
  return (
    <span
      className={cn("grid shrink-0 place-items-center rounded-xl font-bold text-white shadow-inner", size === "lg" ? "h-14 w-14 text-lg" : "h-10 w-10 text-sm")}
      style={{ background: app.color ?? "var(--sd-blue)" }}
    >
      {initials(app.name)}
    </span>
  );
}

export function OnlinePill({ app }: { app: AppSummary }) {
  if (app.status === "paused") return <Pill tone="slate">En pausa</Pill>;
  if (app.status === "archived") return <Pill tone="slate">Archivada</Pill>;
  if (app.lastPingOk === false) return <Pill tone="red">Caída</Pill>;
  if (app.lastPingOk === true) return <Pill tone="green">En línea</Pill>;
  return <Pill tone="slate">{app.url ? "Sin revisar" : "Sin enlace"}</Pill>;
}

export function VersionCell({ app }: { app: AppSummary }) {
  const pct = app.devices ? Math.round((app.devicesUpToDate / app.devices) * 100) : 0;
  return (
    <div className="min-w-0">
      <p className="sd-mono text-sm text-[var(--sd-white)]">{app.latestVersion ?? "—"}</p>
      <p className="text-xs text-muted-foreground">
        {app.devices ? `${app.devicesUpToDate} de ${app.devices} ${app.devices === 1 ? "dispositivo" : "dispositivos"}` : "Sin dispositivos"}
      </p>
      {app.devices > 0 && (
        <div className="mt-1.5 h-1.5 w-24 overflow-hidden rounded-full bg-[#12294a]">
          <div className="h-full rounded-full" style={{ width: `${Math.max(pct, 4)}%`, background: pct === 100 ? "#34d399" : "#f4c174" }} />
        </div>
      )}
    </div>
  );
}

function BackupText({ app }: { app: AppSummary }) {
  const d = daysSince(app.lastCloudBackupAt);
  const late = app.devices > 0 && (d === null || d >= BACKUP_ALERT_DAYS);
  return late ? <Pill tone="red">{app.lastCloudBackupAt ? ago(app.lastCloudBackupAt) : "Sin copia"}</Pill> : <span className="text-sm text-muted-foreground">{ago(app.lastCloudBackupAt)}</span>;
}

export function LicenseCell({ app }: { app: AppSummary }) {
  if (app.licenseState === "active") return <span className="text-sm text-muted-foreground">Hasta {formatDate(app.updatesUntil)}</span>;
  return <Pill tone={LICENSE_TONE[app.licenseState]}>{app.licenseState === "expired" ? "Vencida" : `Vence en ${app.daysLeft} días`}</Pill>;
}

function Kpi({ label, value, note, tone }: { label: string; value: string; note: string; tone: "green" | "amber" | "red" | "muted" }) {
  const color = { green: "text-emerald-400", amber: "text-amber-300", red: "text-rose-400", muted: "text-muted-foreground" }[tone];
  return (
    <Card className="p-4 sm:p-5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1.5 text-2xl font-bold tracking-tight text-[var(--sd-white)] sm:text-3xl">{value}</p>
      <p className={cn("mt-0.5 text-xs", color)}>{note}</p>
    </Card>
  );
}

export default function Apps() {
  const [all, setAll] = useState(false);
  const [creating, setCreating] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ["apps", "list", all],
    queryFn: () => apiGet<{ apps: AppSummary[] }>(`/api/admin/apps${all ? "?status=all" : ""}`),
    refetchInterval: 60_000,
  });
  const apps = data?.apps ?? [];
  const active = apps.filter((a) => a.status === "active");
  const alerts = appAlerts(apps);
  const online = active.filter((a) => a.lastPingOk !== false).length;
  const devices = active.reduce((s, a) => s + a.devices, 0);
  const upToDate = active.reduce((s, a) => s + a.devicesUpToDate, 0);
  const withBackup = active.filter((a) => {
    const d = daysSince(a.lastCloudBackupAt);
    return d !== null && d < BACKUP_ALERT_DAYS;
  }).length;
  const expiring = active.filter((a) => a.licenseState !== "active").length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Panel / Apps"
        title="Apps"
        subtitle={apps.length ? `${active.length} ${active.length === 1 ? "app activa" : "apps activas"} · se actualiza cada minuto` : "Las apps que instalaste a tus clientes"}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to="/apps/novedades">
                <Megaphone className="h-4 w-4" /> Novedades
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/apps/codigos">
                <KeyRound className="h-4 w-4" /> Códigos
              </Link>
            </Button>
            <Button onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" /> Nueva app
            </Button>
          </>
        }
      />

      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : apps.length === 0 ? (
        <Card className="p-8 text-center text-muted-foreground">
          Registra la primera app de un cliente para ver su estado, su versión y hasta cuándo tiene actualizaciones.
        </Card>
      ) : (
        <>
          <div className="sd-stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Apps en línea" value={`${online} / ${active.length}`} note={online === active.length ? "Todas responden" : `${active.length - online} sin responder`} tone={online === active.length ? "green" : "red"} />
            <Kpi label="Dispositivos al día" value={`${upToDate} / ${devices}`} note={devices === upToDate ? "Todos actualizados" : `${devices - upToDate} con versión anterior`} tone={devices === upToDate ? "green" : "amber"} />
            <Kpi label="Copias en la nube" value={`${withBackup} / ${active.length}`} note={withBackup === active.length ? "Todas recientes" : `${active.length - withBackup} sin copia reciente`} tone={withBackup === active.length ? "green" : "red"} />
            <Kpi label="Licencias por vencer" value={String(expiring)} note={expiring ? "Vencidas o en 30 días" : "Ninguna pronto"} tone={expiring ? "amber" : "muted"} />
          </div>

          <section className="space-y-2">
            <h2 className="sd-eyebrow">Alertas ({alerts.length})</h2>
            <Card className="grid divide-y divide-[var(--sd-line)] overflow-hidden md:grid-cols-2 md:divide-y-0 md:[&>*]:border-b md:[&>*]:border-[var(--sd-line)] md:[&>*:nth-child(odd)]:border-r">
              {alerts.length === 0 ? (
                <p className="p-4 text-sm text-muted-foreground">Todo en orden. Nada que revisar.</p>
              ) : (
                alerts.map((al, i) => (
                  <Link key={i} to={`/apps/${al.appId}`} className="flex gap-3 p-4 transition-colors hover:bg-[#0f2440]">
                    <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", al.level === "red" ? "bg-rose-400" : "bg-amber-300")} />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-[var(--sd-white)]">{al.title}</span>
                      <span className="block text-xs text-muted-foreground">{al.detail}</span>
                    </span>
                  </Link>
                ))
              )}
            </Card>
          </section>

          <div>
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="sd-eyebrow">Apps de clientes</h2>
                <div className="flex items-center gap-2">
                  <Switch id="apps-all" checked={all} onCheckedChange={setAll} />
                  <Label htmlFor="apps-all" className="text-xs text-muted-foreground">Ver archivadas</Label>
                </div>
              </div>

              {/* Computador ancho: tabla */}
              <Card className="hidden overflow-x-auto xl:block">
                <table className="w-full text-left">
                  <thead>
                    <tr className="sd-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                      <th className="px-4 py-3 font-normal">Cliente</th>
                      <th className="px-3 py-3 font-normal">Estado</th>
                      <th className="px-3 py-3 font-normal">Versión</th>
                      <th className="px-3 py-3 font-normal">Última copia</th>
                      <th className="px-3 py-3 font-normal">Licencia</th>
                    </tr>
                  </thead>
                  <tbody>
                    {apps.map((a) => (
                      <tr key={a.id} className="border-t border-[var(--sd-line)] transition-colors hover:bg-[#0f2440]">
                        <td className="px-4 py-3">
                          <Link to={`/apps/${a.id}`} className="flex items-center gap-3">
                            <AppAvatar app={a} />
                            <span className="min-w-0">
                              <span className="block truncate font-semibold text-[var(--sd-white)]">{a.name}</span>
                              <span className="block truncate text-xs text-muted-foreground">
                                {APP_KIND_LABEL[a.kind]} · {a.url?.replace(/^https?:\/\//, "") ?? a.clientName}
                              </span>
                            </span>
                          </Link>
                        </td>
                        <td className="px-3 py-3"><OnlinePill app={a} /></td>
                        <td className="px-3 py-3"><VersionCell app={a} /></td>
                        <td className="px-3 py-3"><BackupText app={a} /></td>
                        <td className="px-3 py-3"><LicenseCell app={a} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>

              {/* Celular y tableta: tarjetas */}
              <div className="sd-stagger grid gap-2.5 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2 xl:hidden">
                {apps.map((a) => (
                  <Link key={a.id} to={`/apps/${a.id}`} className="block min-w-0">
                    <Card className="space-y-3 p-4 active:bg-[#0f2440]">
                      <div className="flex items-center gap-3">
                        <AppAvatar app={a} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold text-[var(--sd-white)]">{a.name}</p>
                          <p className="truncate text-xs text-muted-foreground">{APP_KIND_LABEL[a.kind]} · {a.clientName}</p>
                        </div>
                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <OnlinePill app={a} />
                        <Pill tone={LICENSE_TONE[a.licenseState]}>{a.licenseState === "expiring" ? `Vence en ${a.daysLeft} d` : LICENSE_LABEL[a.licenseState]}</Pill>
                      </div>
                      <div className="grid grid-cols-2 gap-3 border-t border-[var(--sd-line)] pt-3">
                        <VersionCell app={a} />
                        <div>
                          <p className="text-xs text-muted-foreground">Última copia</p>
                          <div className="mt-0.5"><BackupText app={a} /></div>
                        </div>
                      </div>
                    </Card>
                  </Link>
                ))}
              </div>
            </section>

          </div>
        </>
      )}
      {creating && <AppDialog open={creating} onOpenChange={setCreating} />}
    </div>
  );
}
