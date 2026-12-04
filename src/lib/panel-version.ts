/**
 * El panel quedó viejo: una parte que se carga aparte (la librería de PDF) ya no existe en el
 * servidor porque se publicó una versión nueva y el navegador sigue con la anterior abierta.
 * Se arregla recargando, no revisando el internet.
 */
export class PanelOutdated extends Error {
  constructor(readonly reason: unknown) {
    super("panel_outdated");
    this.name = "PanelOutdated";
  }
}

/**
 * Carga una parte del panel que se baja aparte (`import()`). Si falla estando en línea, es porque
 * el panel abierto es de una versión anterior: rechaza con `PanelOutdated`. Sin internet, deja el
 * error de red tal cual.
 */
export async function loadPart<T>(load: () => Promise<T>, online: () => boolean = () => typeof navigator === "undefined" || navigator.onLine !== false): Promise<T> {
  try {
    return await load();
  } catch (e) {
    throw online() ? new PanelOutdated(e) : e;
  }
}

/** Recarga el panel para tomar la versión nueva. */
export const reloadPanel = () => window.location.reload();
