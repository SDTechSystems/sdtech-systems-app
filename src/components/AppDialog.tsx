import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { CLOUD_INCLUDED_MONTHS, addMonths, addYears } from "../../shared/apps";
import { todayBogota } from "../../shared/dates";
import { parseMoneyInput } from "../../shared/money";
import type { AppKind, AppStatus, AppSummary, Client, CloudMode } from "../../shared/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { apiGet, apiSend } from "@/lib/api";
import { APP_KIND_LABEL } from "@/lib/apps";
import { errorMessage } from "@/lib/labels";
import { priceText } from "@/lib/money-input";

/** Crear o editar la app instalada a un cliente. */
export function AppDialog({ open, onOpenChange, app }: { open: boolean; onOpenChange: (o: boolean) => void; app?: AppSummary }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [clientId, setClientId] = useState(app?.clientId ?? "");
  const [name, setName] = useState(app?.name ?? "");
  const [kind, setKind] = useState<AppKind>(app?.kind ?? "easydrink");
  const [url, setUrl] = useState(app?.url ?? "");
  const [color, setColor] = useState(app?.color ?? "#00BDE8");
  const [plan, setPlan] = useState(app?.plan ?? "Actualizaciones por 1 año");
  const [price, setPrice] = useState(app?.price != null ? priceText(app.price, "COP") : "");
  const [licenseStart, setLicenseStart] = useState(app?.licenseStart ?? todayBogota());
  const [updatesUntil, setUpdatesUntil] = useState(app?.updatesUntil ?? addYears(todayBogota(), 1));
  const [cloudMode, setCloudMode] = useState<CloudMode>(app?.cloudMode ?? "plan");
  const [cloudUntil, setCloudUntil] = useState(app?.cloudUntil ?? addMonths(app?.licenseStart ?? todayBogota(), CLOUD_INCLUDED_MONTHS));
  const [status, setStatus] = useState<AppStatus>(app?.status ?? "active");
  const [notes, setNotes] = useState(app?.notes ?? "");
  const clients = useQuery({ queryKey: ["clients", "", false], queryFn: () => apiGet<{ clients: Client[] }>("/api/admin/clients?q=&archived=0"), enabled: open && !app });

  const save = useMutation({
    mutationFn: () => {
      const body = { clientId, name, kind, url, color, plan, price: price.trim() ? parseMoneyInput(price, "COP") : null, licenseStart, updatesUntil, cloudMode, cloudUntil: cloudMode === "own" ? null : cloudUntil, status, notes };
      return app ? apiSend<{ app: AppSummary }>("PATCH", `/api/admin/apps/${app.id}`, body) : apiSend<{ app: AppSummary }>("POST", "/api/admin/apps", body);
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["apps"] });
      toast.success(app ? "App guardada" : "App registrada");
      onOpenChange(false);
      if (!app) navigate(`/apps/${r.app.id}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{app ? "Editar app" : "Nueva app de cliente"}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          {!app && (
            <div className="space-y-1.5">
              <Label>Cliente</Label>
              <Select value={clientId} onValueChange={(v) => {
                setClientId(v);
                if (!name) setName(clients.data?.clients.find((c) => c.id === v)?.name ?? "");
              }}>
                <SelectTrigger>
                  <SelectValue placeholder="Escoge un cliente" />
                </SelectTrigger>
                <SelectContent>
                  {clients.data?.clients.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="app-name">Nombre de la app</Label>
              <Input id="app-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Café Norte" required />
            </div>
            <div className="space-y-1.5">
              <Label>Tipo</Label>
              <Select value={kind} onValueChange={(v) => setKind(v as AppKind)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(APP_KIND_LABEL) as AppKind[]).map((k) => (
                    <SelectItem key={k} value={k}>
                      {APP_KIND_LABEL[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
            <div className="space-y-1.5">
              <Label htmlFor="app-url">Enlace de la app</Label>
              <Input id="app-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="cafenorte.sdtechsystems.dev" inputMode="url" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="app-color">Color</Label>
              <div className="flex items-center gap-2">
                <input id="app-color" type="color" value={color} onChange={(e) => setColor(e.target.value.toUpperCase())} className="h-10 w-12 cursor-pointer rounded-md border border-input bg-transparent" />
                <Input value={color} onChange={(e) => setColor(e.target.value)} className="w-28 font-mono uppercase" maxLength={7} />
              </div>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="app-plan">Plan</Label>
              <Input id="app-plan" value={plan} onChange={(e) => setPlan(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="app-price">Valor de la licencia (opcional)</Label>
              <Input id="app-price" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="$ 0" inputMode="numeric" />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="app-start">Inicio</Label>
              <Input id="app-start" type="date" value={licenseStart} onChange={(e) => {
                setLicenseStart(e.target.value);
                if (!app && e.target.value) {
                  setUpdatesUntil(addYears(e.target.value, 1));
                  setCloudUntil(addMonths(e.target.value, CLOUD_INCLUDED_MONTHS));
                }
              }} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="app-until">Actualizaciones hasta</Label>
              <Input id="app-until" type="date" value={updatesUntil} onChange={(e) => setUpdatesUntil(e.target.value)} />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Copia en la nube</Label>
              <Select value={cloudMode} onValueChange={(v) => setCloudMode(v as CloudMode)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="plan">Con vencimiento</SelectItem>
                  <SelectItem value="own">Sin vencimiento (app propia)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {cloudMode === "plan" && (
              <div className="space-y-1.5">
                <Label htmlFor="app-cloud-until">Nube hasta</Label>
                <Input id="app-cloud-until" type="date" value={cloudUntil} onChange={(e) => setCloudUntil(e.target.value)} />
              </div>
            )}
          </div>
          {app && (
            <div className="space-y-1.5">
              <Label>Estado</Label>
              <Select value={status} onValueChange={(v) => setStatus(v as AppStatus)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Activa</SelectItem>
                  <SelectItem value="paused">En pausa (no se revisa ni avisa)</SelectItem>
                  <SelectItem value="archived">Archivada (deja de reportarse)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="app-notes">Notas</Label>
            <Textarea id="app-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Módulos, impresora, a quién llamar…" />
          </div>
          <Button type="submit" className="w-full" disabled={save.isPending || (!app && !clientId)}>
            {app ? "Guardar" : "Registrar app"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
