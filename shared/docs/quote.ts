import { dayOf, formatLongDate } from "../dates";
import { formatMoney } from "../money";
import type { Quote, Settings } from "../types";
import { docCompany, docParty, type DocClient, type DocModel } from "./model";

/** Va en toda cotización, aunque Juan edite o borre las condiciones. */
export const QUOTE_SMALL_PRINT = "Los costos de terceros (dominio, hosting, plataformas) pueden variar según el proveedor y la tasa de cambio.";

const ADVANCE_LINE = /anticipo del\s*\d+(?:[.,]\d+)?\s*%/i;
const NO_ADVANCE = "No se requiere anticipo. El pago se realiza según lo acordado en esta cotización.";

/**
 * Ajusta las condiciones al anticipo real de la cotización: el texto viene de los
 * ajustes (p. ej. «anticipo del 50%») y no debe contradecir el porcentaje elegido.
 */
export function quoteConditions(conditions: string, advancePercent: number): string[] {
  return conditions
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      if (ADVANCE_LINE.test(l)) return advancePercent > 0 ? l.replace(ADVANCE_LINE, `anticipo del ${advancePercent}%`) : NO_ADVANCE;
      if (advancePercent <= 0) return l.replace(/(cuentan desde )el pago del anticipo y /i, "$1la aprobación de la cotización y ");
      return l;
    });
}

export function quoteDocModel(q: Quote, client: DocClient, settings: Settings, portalUrl: string): DocModel {
  const s = settings.payment;
  const payItem =
    q.currency === "USD"
      ? { name: s.usdText || "Datos de pago en dólares: te los enviamos por chat.", detail: "" }
      : { name: "Llave Bre-B", detail: `${s.brebKey} · ${s.bank}` };
  const facts = [{ label: "Válida hasta", value: q.validUntil ? formatLongDate(q.validUntil) : "—" }];
  if (q.advancePercent > 0) facts.push({ label: `Anticipo requerido (${q.advancePercent}%)`, value: formatMoney(q.advanceAmount, q.currency) });
  return {
    kind: "quote",
    title: "COTIZACIÓN",
    number: q.number,
    issuedOn: q.issuedAt ? dayOf(q.issuedAt) : "",
    currency: q.currency,
    voided: false,
    company: docCompany(settings),
    party: docParty(client),
    from: null,
    intro: null,
    lines: q.items.map((i) => ({ title: i.title, detail: i.detail, quantity: i.quantity, unitPrice: i.unitPrice, total: i.quantity * i.unitPrice })),
    totals: [{ label: "Total", amount: q.total, tone: "grand" }],
    facts,
    payment: { title: "Pago", items: [payItem] },
    links: [],
    note: q.notes.trim() || null,
    conditions: quoteConditions(q.conditions, q.advancePercent),
    thanks: null,
    smallPrint: QUOTE_SMALL_PRINT,
    footer: {
      qrUrl: portalUrl,
      qrCaption: "Escanea el código o entra a tu página de seguimiento para aprobar esta cotización y ver el avance de tu proyecto.",
      verifyCode: null,
      verifyUrl: null,
    },
  };
}
