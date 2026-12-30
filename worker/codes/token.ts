/**
 * Ficha de acceso que entiende AuditorTech (`nucleo/lib/ficha-derechos.ts` en sdtech-modules-base):
 * base64url(JSON) + "." + base64url(firma ECDSA P-256 con SHA-256 sobre la primera parte).
 * Los nombres de los campos y los derechos son los de la app: no traducirlos ni cambiarlos solo aquí.
 */
export interface TokenData {
  usuario: string;
  derechos: ("todo" | "logo")[];
  equipo: string;
  emitido: string;
  validoHasta: string;
}

const toBase64url = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** `privateKey`: PKCS8 en base64 (secreto CODES_PRIVATE_KEY). */
export async function signToken(data: TokenData, privateKey: string): Promise<string> {
  const der = Uint8Array.from(atob(privateKey.trim()), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const body = toBase64url(new TextEncoder().encode(JSON.stringify(data)));
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(body));
  return `${body}.${toBase64url(new Uint8Array(signature))}`;
}
