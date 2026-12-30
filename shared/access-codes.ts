/** Letras de un código: sin 0, O, 1, I ni L, para dictarlo sin confundirse. 12 letras = unas 8 × 10¹⁷ combinaciones. */
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const LENGTH = 12;

/** Teléfonos que puede permitir un código como máximo. */
export const MAX_CODE_DEVICES = 500;
/** La app renueva su acceso cada día; sin internet le dura esto. */
export const CODE_TOKEN_DAYS = 14;

const withDashes = (s: string): string => (s.match(/.{1,4}/g) ?? []).join("-");

export function newCode(): string {
  let out = "";
  while (out.length < LENGTH) {
    // Se descartan los bytes de 248 en adelante: harían unas letras más probables que otras.
    for (const b of crypto.getRandomValues(new Uint8Array(LENGTH * 2))) if (b < 248 && out.length < LENGTH) out += LETTERS[b % LETTERS.length];
  }
  return withDashes(out);
}

/** «abcd efgh jkmn» → «ABCD-EFGH-JKMN»; vacío si no es un texto que pueda ser un código. */
export const normalizeCode = (v: unknown): string => (typeof v === "string" && v.length <= 60 ? withDashes(v.toUpperCase().replace(/[^A-Z0-9]/g, "")) : "");

/** El código sirve hasta el final de ese día en Colombia. */
export const codeEnd = (expiresOn: string): number => Date.parse(`${expiresOn}T23:59:59-05:00`);
