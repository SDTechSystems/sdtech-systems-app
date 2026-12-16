import { dayOf, formatLongDate, meetingDayLabel, meetingTimeLabel } from "../../shared/dates";
import { formatMoney, signedMoney } from "../../shared/money";
import { waLink } from "../../shared/phone";
import type { ChangeRequest, Collection, Invoice, Meeting, PaymentSummary, Project, Quote, Settings, Subscription } from "../../shared/types";
import { brandLogo, esc, page } from "./html";

export interface PortalData {
  token: string;
  client: { id: string; name: string };
  quotes: Quote[];
  projects: Project[];
  payments: Record<string, PaymentSummary>;
  changes: Record<string, ChangeRequest[]>;
  meetings: Meeting[];
  invoices: Invoice[];
  subscriptions: Subscription[];
  /** Sin las anuladas. */
  collections: Collection[];
  settings: Settings;
}

const QUOTE_STATUS: Record<string, [string, string]> = {
  sent: ["Pendiente de aprobación", "pending"],
  approved: ["Aprobada", "ok"],
  rejected: ["No aprobada", "off"],
  expired: ["Vencida", "off"],
};
const PROJECT_STATUS: Record<string, string> = { active: "En curso", paused: "En pausa", delivered: "Entregado", cancelled: "Cancelado" };
const PHASE_ICON: Record<string, string> = { done: "✓", in_progress: "●", pending: "○" };

const CSS = `
header{position:sticky;top:0;z-index:5;background:rgba(7,17,31,.92);backdrop-filter:blur(12px);border-bottom:1px solid var(--line);padding:14px 18px;display:flex;align-items:center;justify-content:space-between;gap:12px}
header img{height:32px;width:auto;display:block}header span{font:.625rem "SD Mono",monospace;letter-spacing:.1em;color:var(--muted)}
main{max-width:760px;margin:0 auto;padding:34px 18px 56px}
h1{font-size:clamp(2.4rem,9vw,3.6rem);line-height:1.02;letter-spacing:-.045em;margin:14px 0 14px;font-weight:700}
h1 em{font-style:normal;color:var(--cyan)}
h2{font:.6875rem "SD Mono",monospace;letter-spacing:.12em;text-transform:uppercase;margin:40px 0 14px;color:var(--white)}
h2::before{content:attr(data-n) " / ";color:var(--cyan)}
.lead{color:var(--soft);margin:0;max-width:46ch}
.card{background:linear-gradient(180deg,rgba(12,32,58,.95),rgba(9,24,45,.95));border:1px solid #24406a;border-radius:18px;padding:18px;margin-bottom:14px;transition:transform .45s cubic-bezier(.2,.7,.2,1),border-color .25s}
@media(hover:hover) and (pointer:fine){.card:hover{transform:translateY(-3px);border-color:#3a5f95}}
.card strong{font-size:1.15rem;letter-spacing:-.02em}
.row{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap}
.muted{color:var(--soft);font-size:.9rem}
.badge{display:inline-flex;align-items:center;gap:6px;font:.625rem "SD Mono",monospace;letter-spacing:.04em;border-radius:999px;padding:6px 10px;background:#123647;color:var(--white);white-space:nowrap}
.badge::before{content:"";width:6px;height:6px;border-radius:50%;background:var(--cyan)}
.badge.pending{background:#3b3022}.badge.pending::before{background:#f4c174}
.badge.ok{background:#11362a}.badge.ok::before{background:#34d399}
.badge.off{background:#1b2a40}.badge.off::before{background:var(--muted)}
.amount{font-weight:700;font-size:1.35rem;letter-spacing:-.02em}
.bar{height:8px;background:#12294a;border-radius:99px;overflow:hidden;margin:14px 0 6px}.bar>span{display:block;height:100%;background:linear-gradient(90deg,var(--blue),var(--cyan));border-radius:99px;transform-origin:left;animation:grow 1s .3s cubic-bezier(.2,.7,.2,1) both}
@keyframes grow{from{transform:scaleX(0)}to{transform:none}}
ul.phases{list-style:none;padding:0;margin:14px 0 0}ul.phases li{padding:8px 0;border-top:1px solid var(--line)}
ul.phases li.done{color:var(--soft)}ul.phases li.in_progress{font-weight:700;color:var(--white)}
ul.phases li .ico{display:inline-block;width:1.5em;color:var(--cyan)}
ul.phases li.in_progress .ico{animation:caret 1.6s ease-in-out infinite}
ul.phases ul{list-style:none;padding-left:1.6em;margin:4px 0 0;font-weight:400}
.note{display:block;font-weight:400;color:var(--soft);font-size:.9rem;margin-left:1.5em}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;border:1px solid var(--line);border-radius:999px;padding:12px 20px;font:inherit;font-size:.9rem;cursor:pointer;text-decoration:none;color:var(--white);background:transparent;transition:border-color .2s,transform .25s cubic-bezier(.34,1.56,.64,1)}
.btn:hover{border-color:var(--white)}.btn:active{transform:scale(.98)}
.btn.primary{background:var(--navy);border-color:#3a5f95;font-weight:700}.btn.primary:hover{border-color:var(--cyan)}
.btn.ghost{border-color:transparent;color:var(--soft);text-decoration:underline;padding:12px 6px}
.btn.link{background:#0f2542}
form{margin-top:16px;border-top:1px solid var(--line);padding-top:16px}
label{display:block;font:.625rem "SD Mono",monospace;letter-spacing:.1em;text-transform:uppercase;color:var(--soft);margin:12px 0 6px}
input,textarea{width:100%;font:inherit;color:var(--white);border:1px solid var(--line);border-radius:12px;padding:12px;background:#0a1729}
input:focus,textarea:focus{border-color:var(--cyan);outline:none}
.actions{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:14px}
.msg{margin-top:8px;font-size:.9rem;color:#fb7185}
.quote-note{background:#0a1729;border:1px solid var(--line);border-radius:12px;padding:12px;margin-top:12px;font-size:.92rem;white-space:pre-wrap}
.pay{margin-top:16px;border-top:1px solid var(--line);padding-top:14px}
.pay h3{font:.625rem "SD Mono",monospace;letter-spacing:.1em;text-transform:uppercase;color:var(--soft);margin:0 0 10px;font-weight:400}
.sum{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;text-align:center}@media(max-width:359px){.sum{grid-template-columns:1fr}}
.sum div{background:#0a1729;border:1px solid var(--line);border-radius:12px;padding:10px 4px}.sum span{display:block;font:.6rem "SD Mono",monospace;letter-spacing:.08em;text-transform:uppercase;color:var(--soft)}.sum b{font-size:clamp(.8rem,3.4vw,.95rem);white-space:nowrap}
.plans{list-style:none;padding:0;margin:12px 0 0}.plans li{display:flex;justify-content:space-between;gap:8px;padding:8px 0;border-top:1px dashed var(--line);font-size:.92rem}.plans li:first-child{border-top:0}
.plans .st{font-size:.8rem;color:var(--soft)}.plans .overdue{color:#fb7185;font-weight:700}.plans .paid{color:#34d399}
.change{border:1px solid #3a5f95;border-radius:14px;padding:12px;margin-top:10px;background:rgba(37,99,235,.08)}.change form{border-top:0;padding-top:0}
.key{margin-top:12px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;border:1px solid var(--cyan);background:rgba(0,189,232,.08);border-radius:14px;padding:12px 14px;font-weight:700;color:var(--white)}
footer{text-align:center;color:var(--soft);font-size:.85rem;margin-top:48px;border-top:1px solid var(--line);padding-top:22px}
footer .wa{display:inline-flex;align-items:center;gap:8px;margin-bottom:12px;background:#0f5c34;border:1px solid #1b8a4c;color:#fff;border-radius:999px;padding:11px 18px;text-decoration:none}
`;

const SCRIPT = `
document.querySelectorAll("[data-copy]").forEach(function(b){
  b.addEventListener("click",function(){
    navigator.clipboard.writeText(b.dataset.copy).then(function(){b.textContent="¡Copiada!";setTimeout(function(){b.textContent="Copiar llave"},2000)});
  });
});
document.querySelectorAll("form[data-action]").forEach(function(f){
  f.addEventListener("submit",async function(e){
    e.preventDefault();
    var btn=e.submitter, action=btn&&btn.value||"approve", msg=f.querySelector(".msg");
    var data={};new FormData(f).forEach(function(v,k){data[k]=String(v)});
    if(action==="approve"&&(data.name||"").trim().length<2){msg.textContent="Escribe tu nombre para aprobar.";return}
    if(action==="adjustments"&&(data.text||"").trim().length<3){msg.textContent="Cuéntanos qué quieres ajustar.";return}
    if(action==="reject"&&!confirm("¿Seguro que no quieres aprobarlo?"))return;
    btn.disabled=true;msg.textContent="";
    try{
      var r=await fetch(f.dataset.action+"/"+action,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(data)});
      if(r.ok){location.reload();return}
      var j=await r.json().catch(function(){return{}});
      msg.textContent=j.error==="not_approvable"||j.error==="already_decided"?"Esto ya no se puede aprobar. Recarga la página o escríbenos por WhatsApp.":"No se pudo guardar. Intenta de nuevo.";
    }catch(err){msg.textContent="Sin conexión. Intenta de nuevo."}
    btn.disabled=false;
  });
});`;

function phaseList(p: Project): string {
  const top = p.phases.filter((f) => !f.parentId);
  return `<ul class="phases">${top
    .map((f) => {
      const rounds = p.phases.filter((r) => r.parentId === f.id);
      const roundsHtml = rounds.length
        ? `<ul>${rounds.map((r) => `<li class="${r.status}"><span class="ico">${PHASE_ICON[r.status]}</span>${esc(r.name)}${r.clientNote ? `<span class="note">${esc(r.clientNote)}</span>` : ""}</li>`).join("")}</ul>`
        : "";
      return `<li class="${f.status}"><span class="ico">${PHASE_ICON[f.status]}</span>${esc(f.name)}${f.dueDate && f.status !== "done" ? ` <span class="muted">· ${esc(formatLongDate(f.dueDate))}</span>` : ""}${f.clientNote ? `<span class="note">${esc(f.clientNote)}</span>` : ""}${roundsHtml}</li>`;
    })
    .join("")}</ul>`;
}

function paymentsBlock(pay: PaymentSummary, settings: Settings): string {
  const m = (n: number) => esc(formatMoney(n, pay.currency));
  const open = pay.plans.some((pl) => pl.status !== "paid");
  const plans = pay.plans
    .map((pl) => {
      const st =
        pl.status === "paid"
          ? `<span class="st paid">Pagado</span>`
          : pl.status === "overdue"
            ? `<span class="st overdue">Venció el ${esc(formatLongDate(pl.dueDate))}</span>`
            : `<span class="st">Vence el ${esc(formatLongDate(pl.dueDate))}</span>`;
      const partial = pl.status !== "paid" && pl.paidAmount > 0 ? ` <span class="st">(abonado ${m(pl.paidAmount)})</span>` : "";
      return `<li><span>${esc(pl.label)} · ${m(pl.amount)}${partial}</span>${st}</li>`;
    })
    .join("");
  const key =
    open && pay.currency === "COP"
      ? `<div class="key"><span>Llave Bre-B ${esc(settings.payment.brebKey)} · ${esc(settings.payment.bank)}</span><button class="btn link" type="button" data-copy="${esc(settings.payment.brebKey)}">Copiar llave</button></div>`
      : "";
  return `<div class="pay"><h3>Pagos</h3><div class="sum"><div><span>Total</span><b>${m(pay.total)}</b></div><div><span>Pagado</span><b>${m(pay.paid)}</b></div><div><span>Saldo</span><b>${m(Math.max(pay.balance, 0))}</b></div></div>${plans ? `<ul class="plans">${plans}</ul>` : ""}${key}</div>`;
}

function collectionStatus(c: Collection): [string, string] {
  if (c.status === "paid") return ["Pagada", "ok"];
  if (c.status === "partial") return [`Abonada · falta ${formatMoney(c.total - c.paid, c.currency)}`, "pending"];
  return ["Pendiente", "pending"];
}

const collectionUrl = (token: string, c: Collection) => `/c/${esc(token)}/cobro/${esc(c.number)}`;

function collectionCard(c: Collection, token: string): string {
  const [label, cls] = collectionStatus(c);
  const due = c.dueDate ? ` · Fecha acordada de pago: ${esc(formatLongDate(c.dueDate))}` : "";
  return `<div class="card"><div class="row"><div><strong>${esc(c.number)}</strong><div class="muted">${esc(c.projectTitle)} · Emitida el ${esc(formatLongDate(dayOf(c.issuedAt)))}${due}</div></div><span class="badge ${cls}">${esc(label)}</span></div>
<div class="row" style="margin-top:8px;align-items:center"><span class="amount">${esc(formatMoney(c.total, c.currency))}</span><a class="btn link" href="${collectionUrl(token, c)}">Ver cuenta de cobro</a></div></div>`;
}

/** Dentro del proyecto, solo las que faltan por pagar. */
function openCollectionsBlock(collections: Collection[], token: string): string {
  const open = collections.filter((c) => c.status === "pending" || c.status === "partial");
  if (!open.length) return "";
  return `<div class="pay"><h3>Cuentas de cobro</h3><ul class="plans">${open
    .map((c) => `<li><span>${esc(c.number)} · ${esc(formatMoney(c.total, c.currency))} <span class="st">${esc(collectionStatus(c)[0])}</span></span><a href="${collectionUrl(token, c)}">Ver</a></li>`)
    .join("")}</ul></div>`;
}

const ADJ_STATUS: Record<string, string> = { pending: "Recibido", resolved: "Hecho", converted: "Cotizado" };

function changesBlock(p: Project, changes: ChangeRequest[], token: string, currency: PaymentSummary["currency"]): string {
  const pending = changes.filter((c) => c.kind === "cost" && c.status === "pending");
  const approved = changes.filter((c) => c.kind === "cost" && c.status === "approved");
  const adjustments = changes.filter((c) => c.kind === "adjustment");
  const pendingHtml = pending
    .map(
      (c) => `<div class="change"><div class="row"><span>${esc(c.description)}</span><b>${esc(signedMoney(c.amount ?? 0, currency))}</b></div>
<form data-action="/api/portal/${esc(token)}/changes/${esc(c.id)}"><label for="cn-${esc(c.id)}">Tu nombre</label><input id="cn-${esc(c.id)}" name="name" autocomplete="name" maxlength="80">
<label for="cc-${esc(c.id)}">Comentario (opcional)</label><textarea id="cc-${esc(c.id)}" name="comment" rows="2" maxlength="1000"></textarea>
<div class="actions"><button class="btn primary" value="approve">Aprobar cambio</button><button class="btn ghost" value="reject" formnovalidate>No lo apruebo</button></div><div class="msg" role="alert"></div></form></div>`,
    )
    .join("");
  const approvedHtml = approved
    .map((c) => `<li><span>${esc(c.description)}</span><span><b>${esc(signedMoney(c.amount ?? 0, currency))}</b> <span class="st">${c.decidedBy === "client" && c.approvedName ? `aprobado por ${esc(c.approvedName)}` : "aprobado"}${c.decidedAt ? ` el ${esc(formatLongDate(dayOf(c.decidedAt)))}` : ""}</span></span></li>`)
    .join("");
  const adjHtml = adjustments.map((c) => `<li><span>${esc(c.description)}</span><span class="st">${ADJ_STATUS[c.status] ?? ""}</span></li>`).join("");
  return `${pending.length ? `<div class="pay"><h3>Cambios por aprobar</h3>${pendingHtml}</div>` : ""}
${approved.length ? `<div class="pay"><h3>Cambios aprobados</h3><ul class="plans">${approvedHtml}</ul></div>` : ""}
<div class="pay"><h3>Pedir un ajuste</h3>${adjHtml ? `<ul class="plans">${adjHtml}</ul>` : ""}
<form data-action="/api/portal/${esc(token)}/projects/${esc(p.id)}"><label for="adj-${esc(p.id)}">¿Qué te gustaría cambiar?</label><textarea id="adj-${esc(p.id)}" name="text" rows="2" maxlength="1000"></textarea>
<div class="actions"><button class="btn" value="adjustments">Enviar pedido</button></div><div class="msg" role="alert"></div></form></div>`;
}

function projectCard(p: Project, pay: PaymentSummary | undefined, settings: Settings, changes: ChangeRequest[] = [], token = "", collections: Collection[] = []): string {
  return `<div class="card"><div class="row"><div><strong>${esc(p.title)}</strong><div class="muted">${p.dueDate ? `Entrega estimada: ${esc(formatLongDate(p.dueDate))}` : "Fecha de entrega por definir"}</div></div><span class="badge${p.status === "delivered" ? " ok" : p.status === "active" ? "" : " off"}">${PROJECT_STATUS[p.status]}</span></div>
<div class="bar" role="progressbar" aria-valuenow="${p.progress}" aria-valuemin="0" aria-valuemax="100"><span style="width:${p.progress}%"></span></div><div class="muted">${p.progress}% completado</div>${phaseList(p)}${p.deliveryReleased && p.deliveryUrl ? `<div class="key"><span>Tu entrega está lista 🎉</span><a class="btn primary" href="${esc(p.deliveryUrl)}" target="_blank" rel="noopener">Descargar entrega</a></div>` : ""}${pay && pay.total > 0 ? paymentsBlock(pay, settings) : ""}${openCollectionsBlock(collections, token)}${p.status === "cancelled" ? "" : changesBlock(p, changes, token, pay?.currency ?? "COP")}</div>`;
}

function quoteCard(q: Quote, base: string): string {
  const [label, cls] = QUOTE_STATUS[q.status] ?? [q.status, ""];
  let extra = "";
  if (q.status === "sent") {
    extra = `<p class="muted">Válida hasta el ${esc(formatLongDate(q.validUntil!))}. Anticipo para iniciar (${q.advancePercent}%): <strong>${esc(formatMoney(q.advanceAmount, q.currency))}</strong></p>
<form data-action="/api/portal/${esc(base)}/quotes/${esc(q.id)}"><label for="n-${esc(q.id)}">Tu nombre</label><input id="n-${esc(q.id)}" name="name" autocomplete="name" maxlength="80" required>
<label for="c-${esc(q.id)}">Comentario (opcional)</label><textarea id="c-${esc(q.id)}" name="comment" rows="2" maxlength="1000"></textarea>
<div class="actions"><button class="btn primary" name="action" value="approve">Aprobar cotización</button><button class="btn ghost" name="action" value="reject" formnovalidate>No me interesa</button></div><div class="msg" role="alert"></div></form>`;
  } else if (q.status === "approved") {
    const who = q.approvedBy === "client" && q.approvedName ? ` por ${esc(q.approvedName)}` : "";
    extra = `<p class="muted">Aprobada${who} el ${esc(formatLongDate(dayOf(q.approvedAt!)))}.</p>${q.clientComment ? `<div class="quote-note">${esc(q.clientComment)}</div>` : ""}`;
  } else if (q.status === "expired") {
    extra = `<p class="muted">Venció el ${esc(formatLongDate(q.validUntil!))}. Escríbenos si quieres actualizarla.</p>`;
  } else if (q.clientComment) {
    extra = `<div class="quote-note">${esc(q.clientComment)}</div>`;
  }
  return `<div class="card"><div class="row"><div><strong>${esc(q.number)}</strong><div class="muted">${esc(q.items[0]?.title ?? "")}${q.items.length > 1 ? ` y ${q.items.length - 1} más` : ""}</div></div><span class="badge ${cls}">${label}</span></div>
<div class="row" style="margin-top:8px;align-items:center"><span class="amount">${esc(formatMoney(q.total, q.currency))}</span><a class="btn link" href="/c/${esc(base)}/cotizacion/${esc(q.number)}">Ver cotización</a></div>${extra}</div>`;
}

export function renderPortal(d: PortalData): Response {
  const first = d.client.name.split(" ")[0];
  const company = d.settings.company;
  const phoneDigits = company.phone.replace(/\D/g, "");
  const meetingsHtml = d.meetings
    .map(
      (m) =>
        `<div class="card"><div class="row"><div><strong>${esc(m.title)}</strong><div class="muted">${esc(meetingDayLabel(m.startAt))} · ${esc(meetingTimeLabel(m.startAt))} · ${m.durationMin} min</div></div><span class="badge">Agendada</span></div>${m.meetUrl ? `<div class="actions"><a class="btn primary" href="${esc(m.meetUrl)}" target="_blank" rel="noopener">Entrar a la reunión</a></div>` : ""}</div>`,
    )
    .join("");
  const sections = [
    d.meetings.length ? { title: "Próximas reuniones", html: meetingsHtml } : null,
    d.projects.length ? { title: "Tus proyectos", html: d.projects.map((p) => projectCard(p, d.payments[p.id], d.settings, d.changes[p.id], d.token, d.collections.filter((c) => c.projectId === p.id))).join("") } : null,
    d.collections.length ? { title: "Cuentas de cobro", html: d.collections.map((c) => collectionCard(c, d.token)).join("") } : null,
    d.subscriptions.length
      ? {
          title: "Tus servicios",
          html: `<div class="card"><ul class="plans" style="margin:0">${d.subscriptions
            .map((s) => `<li><span>${esc(s.name)} · ${esc(formatMoney(s.amount, s.currency))}${s.cycle === "mensual" ? "/mes" : "/año"} · próximo cobro el ${esc(formatLongDate(s.nextDue))}</span></li>`)
            .join("")}</ul></div>`,
        }
      : null,
    d.quotes.length ? { title: "Tus cotizaciones", html: d.quotes.map((q) => quoteCard(q, d.token)).join("") } : null,
    d.invoices.length
      ? {
          title: "Recibos de pago",
          html: d.invoices
            .map(
              (i) =>
                `<div class="card"><div class="row"><div><strong>${esc(i.number)}</strong><div class="muted">${esc(i.projectTitle)} · ${esc(formatLongDate(dayOf(i.issuedAt)))}</div></div><span class="badge${i.voided ? " off" : " ok"}">${i.voided ? "Anulado" : "Emitido"}</span></div><div class="row" style="margin-top:8px;align-items:center"><span class="amount">${esc(formatMoney(i.total, i.currency))}</span><a class="btn link" href="/c/${esc(d.token)}/recibo/${esc(i.number)}">Ver recibo</a></div></div>`,
            )
            .join(""),
        }
      : null,
  ].filter((s): s is { title: string; html: string } => !!s);
  const body = `<header>${brandLogo("white")}<span>SEGUIMIENTO</span></header><main class="arrive">
<p class="eyebrow">Tu página de seguimiento</p>
<h1>Hola, <em class="caret">${esc(first)}</em></h1><p class="lead">Aquí ves tus cotizaciones y el avance de tus proyectos con ${esc(company.name)}.</p>
${sections.map((s, i) => `<h2 data-n="${String(i + 1).padStart(2, "0")}">${s.title}</h2><div class="stagger">${s.html}</div>`).join("")}
${!d.projects.length && !d.quotes.length && !d.meetings.length && !d.subscriptions.length && !d.collections.length ? `<div class="card"><p class="lead">Todavía no hay nada por aquí. Te avisaremos cuando tengamos tu cotización.</p></div>` : ""}
<footer><a class="wa" href="${esc(waLink(phoneDigits, `Hola, soy ${d.client.name}. `))}">¿Dudas? Escríbenos por WhatsApp</a><br><a href="https://${esc(company.website)}">${esc(company.website)}</a><br><span>Este enlace es personal; no lo compartas.</span></footer>
</main>`;
  return page(`${company.name} · ${d.client.name}`, body, { css: CSS, script: SCRIPT });
}
