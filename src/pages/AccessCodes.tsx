import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, Copy, KeyRound, Smartphone, Trash2 } from "lucide-react";
import { MAX_CODE_DEVICES, codeEnd } from "../../shared/access-codes";
import { todayBogota } from "../../shared/dates";
import type { AccessCode } from "../../shared/types";
import { PageHeader } from "@/components/PageHeader";
import { Pill } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { apiGet, apiSend } from "@/lib/api";
import { ago } from "@/lib/apps";
import { errorMessage, formatDate } from "@/lib/labels";
import { cn } from "@/lib/utils";

const PATH = "/api/admin/access-codes";
const KEY = ["apps", "access-codes"];
type Data = { codes: AccessCode[]; ready: boolean };

async function copy(code: string) {
  try {
    await navigator.clipboard.writeText(code);
    toast.success(`Código copiado: ${code}`);
  } catch {
    toast.info(`Copia el código a mano: ${code}`);
  }
}

function CodeCard({ code, busy, onSend }: { code: AccessCode; busy: boolean; onSend: (v: { method: "PATCH" | "DELETE"; path: string; body?: unknown; done: string }) => void }) {
  const expired = code.expiresOn !== null && codeEnd(code.expiresOn) < Date.now();
  const full = code.devices.length >= code.maxDevices;
  return (
    <Card className={cn("space-y-3 p-4", (code.off || expired) && "opacity-70")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words font-semibold text-[var(--sd-white)]">{code.name}</p>
          <p className="text-xs text-muted-foreground">
            {code.devices.length} de {code.maxDevices} {code.maxDevices === 1 ? "teléfono" : "teléfonos"}
            {code.expiresOn ? ` · ${expired ? "Venció" : "Vence"} el ${formatDate(code.expiresOn)}` : " · Sin vencimiento"}
          </p>
        </div>
        {code.off ? <Pill tone="slate">Apagado</Pill> : expired ? <Pill tone="red">Vencido</Pill> : full ? <Pill tone="green">En uso</Pill> : <Pill tone="cyan">Con cupo</Pill>}
      </div>
      <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--sd-line)] py-1 pl-3 pr-1">
        <span className="sd-mono text-sm tracking-wider text-[var(--sd-white)] sm:text-base">{code.code}</span>
        <Button variant="ghost" size="icon" aria-label={`Copiar el código de ${code.name}`} onClick={() => void copy(code.code)}>
          <Copy className="h-4 w-4" />
        </Button>
      </div>
      {code.devices.map((d, i) => (
        <div key={d.id} className="flex items-center gap-2 text-xs text-muted-foreground">
          <Smartphone className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1">
            Teléfono {i + 1}
            {d.version && ` · v${d.version}`} · {ago(d.lastSeenAt)}
          </span>
          <Button
            variant="ghost"
            size="icon"
            disabled={busy}
            aria-label={`Quitar el teléfono ${i + 1} de ${code.name}`}
            onClick={() =>
              confirm("¿Quitar este teléfono? Su lugar queda libre, por ejemplo si cambió de teléfono. Quien tenga el código puede volver a usarlo: para cerrarle el acceso, apaga el código.") &&
              onSend({ method: "DELETE", path: `${PATH}/${code.id}/devices/${d.id}`, done: "Teléfono quitado" })
            }
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ))}
      {!expired && (
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() =>
            code.off
              ? onSend({ method: "PATCH", path: `${PATH}/${code.id}`, body: { off: false }, done: "Código encendido" })
              : confirm(`¿Apagar el código de ${code.name}? Pierde el acceso la próxima vez que abra la app con internet, o a los 14 días si no se conecta.`) &&
                onSend({ method: "PATCH", path: `${PATH}/${code.id}`, body: { off: true }, done: "Código apagado" })
          }
        >
          {code.off ? "Encender" : "Apagar código"}
        </Button>
      )}
    </Card>
  );
}

export default function AccessCodes() {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [maxDevices, setMaxDevices] = useState("1");
  const [expiresOn, setExpiresOn] = useState("");
  const { data, isLoading, error } = useQuery({ queryKey: KEY, queryFn: () => apiGet<Data>(PATH) });

  const create = useMutation({
    mutationFn: () => apiSend<Data & { code: AccessCode }>("POST", PATH, { name, maxDevices: Number(maxDevices), expiresOn: expiresOn || null }),
    onSuccess: ({ code, ...all }) => {
      qc.setQueryData<Data>(KEY, all);
      setName("");
      setMaxDevices("1");
      setExpiresOn("");
      void copy(code.code);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const send = useMutation({
    mutationFn: ({ method, path, body }: { method: "PATCH" | "DELETE"; path: string; body?: unknown; done: string }) => apiSend<Data>(method, path, body),
    onSuccess: (all, { done }) => {
      qc.setQueryData<Data>(KEY, all);
      toast.success(done);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };

  return (
    <div className="space-y-6">
      <Link to="/apps" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-[var(--sd-cyan)]">
        <ArrowLeft className="h-4 w-4" /> Apps
      </Link>
      <PageHeader eyebrow="Panel / Apps / Códigos" title="Códigos" subtitle="Para tus verificadores de AuditorTech: abren todos los módulos y el logo propio. Pro no está incluido." />

      {data && !data.ready && (
        <Card className="border-amber-300/40 p-4 text-sm text-amber-200">Falta poner la llave de los códigos en Cloudflare (ver README). Puedes crear códigos, pero la app todavía no los acepta.</Card>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card className="self-start p-5">
          <form className="space-y-4" onSubmit={submit}>
            <h2 className="sd-eyebrow">Nuevo código</h2>
            <div className="space-y-1.5">
              <Label htmlFor="code-name">¿Para quién es?</Label>
              <Input id="code-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required placeholder="Nombre de la persona" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="code-max">Teléfonos</Label>
                <Input id="code-max" type="number" inputMode="numeric" min={1} max={MAX_CODE_DEVICES} value={maxDevices} onChange={(e) => setMaxDevices(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="code-expires">Vence (opcional)</Label>
                <Input id="code-expires" type="date" min={todayBogota()} value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">Lo más seguro es un código por persona, para un solo teléfono: si se filtra, sabes de quién es y apagas solo ese.</p>
            <Button type="submit" className="w-full" disabled={create.isPending || !name.trim()}>
              <KeyRound className="h-4 w-4" /> Crear y copiar
            </Button>
          </form>
        </Card>

        <section className="space-y-2">
          <h2 className="sd-eyebrow">Tus códigos ({data?.codes.length ?? 0})</h2>
          {isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : error ? (
            <Card className="p-6 text-center text-sm text-rose-300">{errorMessage(error)}</Card>
          ) : data?.codes.length ? (
            <div className="sd-stagger space-y-2.5">
              {data.codes.map((c) => (
                <CodeCard key={c.id} code={c} busy={send.isPending} onSend={send.mutate} />
              ))}
            </div>
          ) : (
            <Card className="p-6 text-center text-sm text-muted-foreground">Todavía no has creado códigos.</Card>
          )}
        </section>
      </div>
    </div>
  );
}
