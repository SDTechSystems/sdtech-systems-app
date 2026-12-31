/**
 * El panel abre desde la copia guardada en el equipo. Al publicar, el service worker nuevo toma el control
 * solo, pero la página abierta sigue siendo la vieja hasta recargar. Aquí se detecta ese cambio para avisar;
 * nunca se recarga solo, porque se perdería lo que se esté escribiendo.
 */

export const UPDATE_CHECK_MS = 60 * 60_000;

type Listens = Pick<EventTarget, "addEventListener" | "removeEventListener">;
/** Lo que se usa de `navigator.serviceWorker` y de `document` (las pruebas corren sin los tipos del navegador). */
export type UpdateSource = Listens & { readonly controller: unknown; readonly ready: Promise<{ update(): Promise<unknown> }> };
export type PageVisibility = Listens & { readonly visibilityState: string };

/** Llama a `onUpdate` cuando ya hay una versión nueva lista para la próxima recarga. Devuelve cómo dejar de mirar. */
export function watchForUpdate(
  onUpdate: () => void,
  container: UpdateSource | undefined,
  page: PageVisibility,
): () => void {
  if (!container) return () => {};
  // La primera instalación también toma el control, pero ahí la página ya es la nueva.
  let installed = container.controller !== null;
  const onChange = () => {
    if (installed) onUpdate();
    installed = true;
  };
  // Con el panel abierto por horas el navegador no busca versiones por su cuenta. Sin internet, se intenta después.
  const check = () => void container.ready.then((r) => r.update()).catch(() => {});
  const onVisible = () => {
    if (page.visibilityState === "visible") check();
  };
  container.addEventListener("controllerchange", onChange);
  page.addEventListener("visibilitychange", onVisible);
  const timer = setInterval(check, UPDATE_CHECK_MS);
  return () => {
    container.removeEventListener("controllerchange", onChange);
    page.removeEventListener("visibilitychange", onVisible);
    clearInterval(timer);
  };
}
