// Preferencias y memoria de alertas en el navegador. Son por navegador/equipo, no por cuenta de usuario.

const CLAVE_PREFS = "segex-monitor-sonido";
const CLAVE_NOTIFICADAS = "segex-monitor-notificadas";
const CLAVE_VISTAS = "segex-monitor-vistas";
const CLAVE_CARRUSEL = "segex-monitor-carrusel";
const MAXIMO_RECUERDOS = 800;

export interface PreferenciasSonido {
  activo: boolean;
  silencioHasta: number | null;
  // Voz neuronal del servidor (Piper) para avisos de llamada nueva. Activada por defecto; no suena hasta que el usuario active el sonido con un clic.
  voz: boolean;
}

const leerJSON = <T>(clave: string, por_defecto: T): T => {
  try {
    const valor = localStorage.getItem(clave);
    return valor === null ? por_defecto : (JSON.parse(valor) as T);
  } catch {
    return por_defecto;
  }
};

export const leerPreferenciasSonido = (): PreferenciasSonido => {
  const prefs = leerJSON<Partial<PreferenciasSonido>>(CLAVE_PREFS, {});
  return { activo: prefs.activo ?? true, silencioHasta: prefs.silencioHasta ?? null, voz: prefs.voz ?? true };
};

export const guardarPreferenciasSonido = (prefs: PreferenciasSonido) =>
  localStorage.setItem(CLAVE_PREFS, JSON.stringify(prefs));

// Avance automático del carrusel en milisegundos (0 = apagado).
export const leerAvanceCarrusel = (): number => leerJSON<number>(CLAVE_CARRUSEL, 12000);
export const guardarAvanceCarrusel = (ms: number) => localStorage.setItem(CLAVE_CARRUSEL, JSON.stringify(ms));

const leerLista = (clave: string) => new Set(leerJSON<string[]>(clave, []));
const guardarLista = (clave: string, valores: Set<string>) =>
  localStorage.setItem(clave, JSON.stringify([...valores].slice(-MAXIMO_RECUERDOS)));

// Alertas ya avisadas con sonido/aviso. Evita repetir el mismo aviso al refrescar o en otras pestañas.
export const leerNotificadas = () => leerLista(CLAVE_NOTIFICADAS);
export const guardarNotificadas = (valores: Set<string>) => guardarLista(CLAVE_NOTIFICADAS, valores);
export const hayNotificadasGuardadas = () => leerJSON<string[]>(CLAVE_NOTIFICADAS, []).length > 0;

// Alertas marcadas como vistas por la persona en el panel. No cambia el estado de la llamada.
export const leerVistas = () => leerLista(CLAVE_VISTAS);
export const guardarVistas = (valores: Set<string>) => guardarLista(CLAVE_VISTAS, valores);
