import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, Send, Trash2 } from "lucide-react";
import type { AppRelease, AppSummary, ReleaseAudience } from "../../shared/types";
import { PageHeader } from "@/components/PageHeader";
import { Pill } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { apiGet, apiSend } from "@/lib/api";
import { errorMessage, formatDateTime } from "@/lib/labels";
import { cn } from "@/lib/utils";

const AUDIENCE_LABEL: Record<ReleaseAudience, string> = { all: "Todas", easydrink: "EasyDrink", imports: "Importaciones", apps: "Elegir apps" };

export default function AppReleases() {
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [version, setVersion] = useState("");
  const [audience, setAudience] = useState<ReleaseAudience>("all");
  const [picked, setPicked] = useState<string[]>([]);
  const releases = useQuery({ queryKey: ["apps", "releases"], queryFn: () => apiGet<{ releases: AppRelease[] }>("/api/admin/app-releases") });
  const apps = useQuery({ queryKey: ["apps", "list", false], queryFn: () => apiGet<{ apps: AppSummary[] }>("/api/admin/apps") });
  const list = apps.data?.apps ?? [];
  const reach = (a: ReleaseAudience) =>
    list.filter((x) => x.licenseState !== "expired" && (a === "all" || (a === "apps" ? picked.includes(x.id) : x.kind === a))).length;

  const publish = useMutation({
    mutationFn: () => apiSend("POST", "/api/admin/app-releases", { title, body, version, audience, appIds: picked }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["apps", "releases"] });
      toast.success("Novedad publicada: aparece la próxima vez que abran la app");
      setTitle("");
      setBody("");
      setVersion("");
      setPicked([]);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiSend("DELETE", `/api/admin/app-releases/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["apps", "releases"] }),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const appName = (id: string) => list.find((a) => a.id === id)?.name ?? "App";

  return (
    <div className="space-y-6">
      <Link to="/apps" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-[var(--sd-cyan)]">
        <ArrowLeft className="h-4 w-4" /> Apps
      </Link>
      <PageHeader eyebrow="Panel / Apps / Novedades" title="Novedades" subtitle="Lo que publiques aquí aparece como ventana emergente en las apps de tus clientes con actualizaciones vigentes." />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card className="space-y-4 p-5">
          <h2 className="sd-eyebrow">Publicar novedad</h2>
          <div className="space-y-1.5">
            <Label htmlFor="rel-title">Título</Label>
            <Input id="rel-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="Tu logo, tu color y un recibo a tu medida" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rel-body">Mensaje para el cliente</Label>
            <Textarea id="rel-body" value={body} onChange={(e) => setBody(e.target.value)} rows={5} maxLength={2000} placeholder="En Ajustes → Recibo ya puedes subir tu logo completo…" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rel-version">Versión (opcional)</Label>
            <Input id="rel-version" value={version} onChange={(e) => setVersion(e.target.value)} placeholder="2026.11.28" className="sd-mono" />
          </div>
          <div className="space-y-2">
            <Label>Enviar a</Label>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(AUDIENCE_LABEL) as ReleaseAudience[]).map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => setAudience(a)}
                  className={cn(
                    "rounded-full border px-3.5 py-1.5 text-sm transition-colors",
                    audience === a ? "border-[var(--sd-cyan)] bg-[#123647] text-[var(--sd-cyan)]" : "border-[var(--sd-line)] text-muted-foreground hover:text-[var(--sd-white)]",
                  )}
                >
                  {AUDIENCE_LABEL[a]}
                  {a !== "apps" && ` (${reach(a)})`}
                </button>
              ))}
            </div>
            {audience === "apps" && (
              <div className="flex flex-wrap gap-2 rounded-xl border border-[var(--sd-line)] p-3">
                {list.map((a) => {
                  const on = picked.includes(a.id);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => setPicked(on ? picked.filter((x) => x !== a.id) : [...picked, a.id])}
                      className={cn("rounded-full border px-3 py-1 text-xs", on ? "border-[var(--sd-cyan)] text-[var(--sd-cyan)]" : "border-[var(--sd-line)] text-muted-foreground")}
                    >
                      {a.name}
                    </button>
                  );
                })}
              </div>
            )}
            <p className="text-xs text-muted-foreground">Las apps con actualizaciones vencidas no la ven.</p>
          </div>
          <Button className="w-full" onClick={() => publish.mutate()} disabled={publish.isPending || !title.trim() || !body.trim()}>
            <Send className="h-4 w-4" /> Publicar en las apps
          </Button>
        </Card>

        <section className="space-y-2">
          <h2 className="sd-eyebrow">Publicadas ({releases.data?.releases.length ?? 0})</h2>
          <div className="sd-stagger space-y-2.5">
            {releases.data?.releases.length ? (
              releases.data.releases.map((r) => (
                <Card key={r.id} className="space-y-2 p-4">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-[var(--sd-white)]">{r.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatDateTime(r.publishedAt)}
                        {r.version && ` · v${r.version}`}
                      </p>
                    </div>
                    <Button variant="ghost" size="icon" aria-label="Borrar novedad" onClick={() => remove.mutate(r.id)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                  <p className="whitespace-pre-line text-sm text-muted-foreground">{r.body}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {r.audience === "apps" ? r.appIds.map((id) => <Pill key={id} tone="slate">{appName(id)}</Pill>) : <Pill tone="cyan">{AUDIENCE_LABEL[r.audience]}</Pill>}
                  </div>
                </Card>
              ))
            ) : (
              <Card className="p-6 text-center text-sm text-muted-foreground">Todavía no has publicado novedades.</Card>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
