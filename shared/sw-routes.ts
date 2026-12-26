/**
 * Rutas que el service worker nunca contesta con el panel guardado: siempre salen a la red.
 * `/cdn-cgi/` es de Cloudflare: Access termina el login en `/cdn-cgi/access/authorized`, que guarda la
 * sesión. Si el service worker la contesta, el login parece funcionar pero la sesión nunca queda.
 */
export const NETWORK_ONLY_ROUTES = [/^\/api\//, /^\/cdn-cgi\//];
