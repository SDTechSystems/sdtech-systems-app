import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, CalendarPlus, Cloud, CloudOff, Copy, ExternalLink, KeyRound, MessageCircle, Pencil, Trash2 } from "lucide-react";
import { CLOUD_GRACE_DAYS, addYears } from "../../shared/apps";
import { todayBogota } from "../../shared/dates";
import { formatMoney, parseMoneyInput } from "../../shared/money";
import { PORTAL_HOST } from "../../shared/docs/model";
import type { AppDevice, AppSummary } from "../../shared/types";
import { AppDialog } from "@/components/AppDialog";
import { Pill } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { apiGet, apiSend } from "@/lib/api";
import { APP_KIND_LABEL, BACKUP_ALERT_DAYS, CLOUD_LABEL, CLOUD_TONE, LICENSE_LABEL, LICENSE_TONE, ago, daysSince } from "@/lib/apps";
import { errorMessage, formatDate, formatDateTime } from "@/lib/labels";
import { openWhatsApp } from "@/lib/whatsapp";
import { AppAvatar, OnlinePill } from "@/pages/Apps";
import { compareVersions } from "../../shared/apps";

interface Renewal {
  at: string;
  from: string;
  to: string;
  years: number;
  amount: number | null;
  paidOn: string;
}
interface CloudEntry {
  at: string;
  action: "app_cloud_activated" | "app_cloud_deactivated";
  to: string;
  years?: number;
  amount?: number | null;
}
type Detail = { app: AppSummary; devices: AppDevice[]; renewals: Renewal[]; cloudHistory: CloudEntry[] };

const CHECKIN_URL = `https://${PORTAL_HOST}/api/apps/checkin`;

function RenewDialog({ app, open, onOpenChange }: { app: AppSummary; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [years, setYears] = useState("1");
  const [amount, setAmount] = useState("");
  const base = app.updatesUntil < todayBogota() ? todayBogota() : app.updatesUntil;
  const renew = useMutation({
    mutationFn: () => apiSend("POST", `/api/admin/apps/${app.id}/renew`, { years: Number(years), amount: amount.trim() ? parseMoneyInput(amount, "COP") : null }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["apps"] });
      toast.success("Actualizaciones renovadas");
      onOpenChange(false);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Renovar actualizaciones</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Tiempo</Label>
            <Select value={years} onValueChange={setYears}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[1, 2, 3].map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y === 1 ? "1 año" : `${y} años`} · hasta {formatDate(addYears(base, y))}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="renew-amount">Valor cobrado (opcional)</Label>
            <Input id="renew-amount" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={app.price ? String(app.price) : "$ 0"} inputMode="numeric" />
          </div>
          <p className="text-xs text-muted-foreground">
            {app.licenseState === "expired" ? "Ya venció: el nuevo año cuenta desde hoy." : `Se suma desde el vencimiento actual (${formatDate(app.updatesUntil)}).`}
          </p>
          <Button className="w-full" onClick={() => renew.mutate()} disabled={renew.isPending}>
            Renovar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function CloudDialog({ app, open, onOpenChange }: { app: AppSummary; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [years, setYears] = useState("1");
  const [amount, setAmount] = useState("");
  const today = todayBogota();
  const running = app.cloudMode === "plan" && app.cloudUntil && app.cloudUntil >= today;
  const base = running ? app.cloudUntil! : today;
  const activate = useMutation({
    mutationFn: () => apiSend("POST", `/api/admin/apps/${app.id}/cloud/activate`, { years: Number(years), amount: amount.trim() ? parseMoneyInput(amount, "COP") : null }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["apps"] });
      toast.success("Nube activada");
      onOpenChange(false);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Activar la copia en la nube</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Tiempo</Label>
            <Select value={years} onValueChange={setYears}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[1, 2, 3].map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y === 1 ? "1 año" : `${y} años`} · hasta {formatDate(addYears(base, y))}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cloud-amount">Valor cobrado (opcional)</Label>
            <Input id="cloud-amount" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="$ 0" inputMode="numeric" />
          </div>
          <p className="text-xs text-muted-foreground">
            {running ? `Se suma desde el vencimiento actual (${formatDate(app.cloudUntil!)}).` : "Cuenta desde hoy."} La app lo ve la próxima vez que se abra con internet.
          </p>
          <Button className="w-full" onClick={() => activate.mutate()} disabled={activate.isPending}>
            Activar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="mt-0.5 text-sm text-[var(--sd-white)]">{children}</div>
    </div>
  );
}

export default function AppDetail() {
  const { id = "" } = useParams();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [renewing, setRenewing] = useState(false);
  const [activatingCloud, setActivatingCloud] = useState(false);
  const { data, isLoading } = useQuery({ queryKey: ["apps", "detail", id], queryFn: () => apiGet<Detail>(`/api/admin/apps/${id}`), refetchInterval: 60_000 });

  const rotate = useMutation({
    mutationFn: () => apiSend("POST", `/api/admin/apps/${id}/rotate-key`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["apps"] });
      toast.success("Clave cambiada: actualiza la app del cliente con la nueva");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const forget = useMutation({
    mutationFn: (deviceId: string) => apiSend("DELETE", `/api/admin/apps/${id}/devices/${encodeURIComponent(deviceId)}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["apps"] }),
    onError: (e) => toast.error(errorMessage(e)),
  });

  const deactivateCloud = useMutation({
    mutationFn: () => apiSend("POST", `/api/admin/apps/${id}/cloud/deactivate`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["apps"] });
      toast.success(`Nube desactivada: puede descargar sus copias durante ${CLOUD_GRACE_DAYS} días`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (isLoading || !data) return <Skeleton className="h-96 w-full" />;
  const { app, devices, renewals, cloudHistory = [] } = data;

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${what} copiado`);
    } catch {
      toast.error("No se pudo copiar");
    }
  };

  const remind = () => {
    const text =
      app.licenseState === "expired"
        ? `Hola ${app.clientName}, las actualizaciones de tu app ${app.name} vencieron el ${formatDate(app.updatesUntil)}. Tu app sigue funcionando normal; si quieres seguir recibiendo mejoras, te cuento cómo renovar.`
        : `Hola ${app.clientName}, las actualizaciones de tu app ${app.name} vencen el ${formatDate(app.updatesUntil)}. Si quieres seguir recibiendo mejoras, te cuento cómo renovar por un año más.`;
    if (!openWhatsApp(app.clientPhone, text)) toast.error("El cliente no tiene teléfono");
  };

  return (
    <div className="space-y-5">
      <Link to="/apps" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-[var(--sd-cyan)]">
        <ArrowLeft className="h-4 w-4" /> Apps
      </Link>

      <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <AppAvatar app={app} size="lg" />
        <div className="min-w-0 flex-1 basis-48">
          <h1 className="sd-title text-2xl leading-tight sm:text-4xl">{app.name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {APP_KIND_LABEL[app.kind]} ·{" "}
            <Link to={`/clientes/${app.clientId}`} className="hover:text-[var(--sd-cyan)]">
              {app.clientName}
            </Link>
          </p>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          {app.url && (
            <Button variant="outline" size="sm" asChild>
              <a href={app.url} target="_blank" rel="noreferrer">
                <ExternalLink className="h-4 w-4" /> Abrir
              </a>
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
            <Pencil className="h-4 w-4" /> Editar
          </Button>
        </div>
      </header>

      <div className="flex flex-wrap gap-1.5">
        <OnlinePill app={app} />
        <Pill tone={LICENSE_TONE[app.licenseState]}>Actualizaciones: {LICENSE_LABEL[app.licenseState].toLowerCase()}</Pill>
        <Pill tone={CLOUD_TONE[app.cloudState]}>Nube: {CLOUD_LABEL[app.cloudState].toLowerCase()}</Pill>
        {app.latestVersion && <Pill tone="cyan">v{app.latestVersion}</Pill>}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-4 p-5">
          <h2 className="sd-eyebrow">Licencia</h2>
          <div className="grid grid-cols-2 gap-4">
            <Stat label="Plan">{app.plan || "—"}</Stat>
            <Stat label="Valor">{app.price != null ? formatMoney(app.price, "COP") : "—"}</Stat>
            <Stat label="Desde">{formatDate(app.licenseStart)}</Stat>
            <Stat label="Actualizaciones hasta">
              <span className={app.licenseState === "active" ? "" : app.licenseState === "expiring" ? "text-amber-300" : "text-rose-400"}>{formatDate(app.updatesUntil)}</span>
            </Stat>
          </div>
          <p className="text-xs text-muted-foreground">
            {app.licenseState === "expired"
              ? `Vencieron hace ${-app.daysLeft} días. La app sigue funcionando, pero ya no ve las novedades nuevas.`
              : `Quedan ${app.daysLeft} días. El cliente ve un aviso para renovar 30 días antes.`}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setRenewing(true)}>
              <CalendarPlus className="h-4 w-4" /> Renovar
            </Button>
            {app.licenseState !== "active" && (
              <Button size="sm" variant="outline" onClick={remind}>
                <MessageCircle className="h-4 w-4" /> Recordar por WhatsApp
              </Button>
            )}
          </div>
        </Card>

        <Card className="space-y-4 p-5">
          <h2 className="sd-eyebrow">Copia en la nube</h2>
          <div className="grid grid-cols-2 gap-4">
            <Stat label="Estado">
              <Pill tone={CLOUD_TONE[app.cloudState]}>{CLOUD_LABEL[app.cloudState]}</Pill>
            </Stat>
            <Stat label="Activa hasta">
              {app.cloudMode === "own" ? "Sin vencimiento" : app.cloudUntil ? <span className={app.cloudState === "active" ? "" : app.cloudState === "expiring" ? "text-amber-300" : "text-rose-400"}>{formatDate(app.cloudUntil)}</span> : "—"}
            </Stat>
          </div>
          <p className="text-xs text-muted-foreground">
            {app.cloudState === "own" && "App propia: la nube no vence. Cámbialo en Editar."}
            {app.cloudState === "active" && `Quedan ${app.cloudDaysLeft} días. La app ofrece renovar una sola vez, 15 días antes.`}
            {app.cloudState === "expiring" && (app.cloudDaysLeft === 0 ? "Vence hoy." : `Vence en ${app.cloudDaysLeft} días. La app ya le ofreció renovar.`)}
            {app.cloudState === "grace" && `Ya no sube copias nuevas. Puede ver y descargar las que tiene hasta el ${formatDate(app.cloudAccessUntil!)}.`}
            {app.cloudState === "off" && "Cerrada: la app no sube ni descarga copias. Sus datos en el teléfono siguen intactos."}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setActivatingCloud(true)}>
              <Cloud className="h-4 w-4" /> {app.cloudState === "active" || app.cloudState === "expiring" ? "Renovar nube" : "Activar nube"}
            </Button>
            {(app.cloudState === "active" || app.cloudState === "expiring" || app.cloudState === "own") && (
              <Button
                size="sm"
                variant="outline"
                disabled={deactivateCloud.isPending}
                onClick={() => {
                  if (window.confirm(`¿Desactivar la nube de ${app.name}? Deja de subir copias desde hoy y tiene ${CLOUD_GRACE_DAYS} días para descargar las que tiene.`)) deactivateCloud.mutate();
                }}
              >
                <CloudOff className="h-4 w-4" /> Desactivar
              </Button>
            )}
          </div>
        </Card>

        <Card className="space-y-4 p-5">
          <h2 className="sd-eyebrow">Estado</h2>
          <div className="grid grid-cols-2 gap-4">
            <Stat label="Última revisión del enlace">{app.lastPingAt ? ago(app.lastPingAt) : "—"}</Stat>
            <Stat label="Última vez abierta">{ago(app.lastSeenAt)}</Stat>
            <Stat label="Copia en la nube">
              {(() => {
                const d = daysSince(app.lastCloudBackupAt);
                return <span className={app.devices > 0 && (d === null || d >= BACKUP_ALERT_DAYS) ? "text-rose-400" : ""}>{ago(app.lastCloudBackupAt)}</span>;
              })()}
            </Stat>
            <Stat label="Dispositivos al día">{app.devices ? `${app.devicesUpToDate} de ${app.devices}` : "—"}</Stat>
          </div>
          {app.notes && <p className="whitespace-pre-line border-t border-[var(--sd-line)] pt-3 text-sm text-muted-foreground">{app.notes}</p>}
        </Card>
      </div>

      <section className="space-y-2">
        <h2 className="sd-eyebrow">Dispositivos ({devices.length})</h2>
        <Card className="divide-y divide-[var(--sd-line)] overflow-hidden">
          {devices.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">Ningún dispositivo se ha reportado. Aparecen aquí cuando la app, ya conectada con la clave, se abre con internet.</p>
          ) : (
            devices.map((d) => {
              const behind = app.kindLatestVersion && compareVersions(d.version, app.kindLatestVersion) < 0;
              return (
                <div key={d.deviceId} className="flex flex-wrap items-center gap-x-6 gap-y-2 p-4">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[var(--sd-white)]">{d.storeName ?? "Dispositivo"}</p>
                    <p className="sd-mono truncate text-[11px] text-muted-foreground">{d.deviceId}</p>
                  </div>
                  <div className="text-sm">
                    <span className="sd-mono">{d.version}</span> {behind ? <Pill tone="amber">Anterior</Pill> : <Pill tone="green">Al día</Pill>}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Abierta: {ago(d.lastSeenAt)}
                    <br />
                    Copia: {ago(d.lastCloudBackupAt)}
                  </div>
                  <Button variant="ghost" size="icon" aria-label="Olvidar dispositivo" title="Olvidar dispositivo" onClick={() => forget.mutate(d.deviceId)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              );
            })
          )}
        </Card>
      </section>

      <section className="space-y-2">
        <h2 className="sd-eyebrow">Conectar la app</h2>
        <Card className="space-y-3 p-5 text-sm">
          <p className="text-muted-foreground">
            Al publicar la app de este cliente en Cloudflare, agrega estas dos variables de compilación. Con eso la app se reporta aquí y muestra tus novedades.
          </p>
          {[
            ["VITE_PANEL_URL", CHECKIN_URL],
            ["VITE_PANEL_KEY", app.appKey],
          ].map(([k, v]) => (
            <div key={k} className="flex items-center gap-2 rounded-xl border border-[var(--sd-line)] bg-[#081426] p-2 pl-3">
              <div className="min-w-0 flex-1">
                <p className="sd-mono text-[10px] tracking-widest text-[var(--sd-cyan)]">{k}</p>
                <p className="sd-mono truncate text-xs">{v}</p>
              </div>
              <Button variant="ghost" size="icon" aria-label={`Copiar ${k}`} onClick={() => copy(v, k)}>
                <Copy className="h-4 w-4" />
              </Button>
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => rotate.mutate()} disabled={rotate.isPending}>
            <KeyRound className="h-4 w-4" /> Cambiar clave
          </Button>
        </Card>
      </section>

      {renewals.length > 0 && (
        <section className="space-y-2">
          <h2 className="sd-eyebrow">Renovaciones</h2>
          <Card className="divide-y divide-[var(--sd-line)]">
            {renewals.map((r) => (
              <div key={r.at} className="flex flex-wrap justify-between gap-2 p-4 text-sm">
                <span>
                  {r.years === 1 ? "1 año" : `${r.years} años`} · hasta {formatDate(r.to)}
                </span>
                <span className="text-muted-foreground">
                  {r.amount != null ? `${formatMoney(r.amount, "COP")} · ` : ""}
                  {formatDateTime(r.at)}
                </span>
              </div>
            ))}
          </Card>
        </section>
      )}

      {cloudHistory.length > 0 && (
        <section className="space-y-2">
          <h2 className="sd-eyebrow">Historial de la nube</h2>
          <Card className="divide-y divide-[var(--sd-line)]">
            {cloudHistory.map((r) => (
              <div key={r.at} className="flex flex-wrap justify-between gap-2 p-4 text-sm">
                <span>{r.action === "app_cloud_activated" ? `Activada ${r.years === 1 ? "1 año" : `${r.years} años`} · hasta ${formatDate(r.to)}` : `Desactivada · vencida el ${formatDate(r.to)}`}</span>
                <span className="text-muted-foreground">
                  {r.amount != null ? `${formatMoney(r.amount, "COP")} · ` : ""}
                  {formatDateTime(r.at)}
                </span>
              </div>
            ))}
          </Card>
        </section>
      )}

      {editing && <AppDialog open={editing} onOpenChange={setEditing} app={app} />}
      {renewing && <RenewDialog app={app} open={renewing} onOpenChange={setRenewing} />}
      {activatingCloud && <CloudDialog app={app} open={activatingCloud} onOpenChange={setActivatingCloud} />}
    </div>
  );
}
