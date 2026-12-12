// Motor de sonido del monitor.
// - El navegador solo deja reproducir tras un gesto del usuario: desbloquearAudio() se llama desde un toque o tecla.
// - Solo suena una pestaña a la vez (liderazgo por localStorage con latido), para no duplicar avisos.
// - Un enfriamiento corto evita ráfagas; las alertas de vencida tienen prioridad sobre ese enfriamiento.

import { leerPreferenciasSonido } from "./persistencia";
import api from "@/utils/api";

export type TipoSonido = "nueva" | "vencida" | "venceHoy" | "proxima";

const ENFRIAMIENTO_MS = 4000;
const LATIDO_MS = 3000;
const CADUCIDAD_LIDER_MS = 9000;
const CLAVE_LIDER = "segex-monitor-lider";

// [frecuencia Hz, inicio en segundos]
const PATRONES: Record<TipoSonido, Array<[number, number]>> = {
  nueva: [
    [880, 0],
    [1175, 0.22],
  ],
  vencida: [
    [660, 0],
    [660, 0.25],
    [660, 0.5],
  ],
  venceHoy: [
    [740, 0],
    [932, 0.2],
  ],
  proxima: [[600, 0]],
};

let contexto: AudioContext | null = null;
let ultimoSonido = 0;

// Llamar desde un gesto del usuario (toque, clic o tecla). Devuelve true si el audio quedó activo.
export const desbloquearAudio = async (): Promise<boolean> => {
  try {
    if (!contexto || contexto.state === "closed") contexto = new AudioContext();
    await contexto.resume();
    return contexto.state === "running";
  } catch {
    return false;
  }
};

export const cerrarAudio = () => {
  contexto?.close();
  contexto = null;
};

// Liderazgo entre pestañas.
const miId = Math.random().toString(36).slice(2);

const leerLider = (): { id: string; t: number } | null => {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_LIDER) || "null");
  } catch {
    return null;
  }
};

export const latirLiderazgo = () => {
  const lider = leerLider();
  const vacio = !lider || Date.now() - lider.t > CADUCIDAD_LIDER_MS;
  if (vacio || lider.id === miId) localStorage.setItem(CLAVE_LIDER, JSON.stringify({ id: miId, t: Date.now() }));
};

export const reclamarLiderazgo = () => localStorage.setItem(CLAVE_LIDER, JSON.stringify({ id: miId, t: Date.now() }));

export const soyLider = () => {
  const lider = leerLider();
  return !lider || lider.id === miId || Date.now() - lider.t > CADUCIDAD_LIDER_MS;
};

export const intervaloLatido = LATIDO_MS;

// "sonado": se oyó el aviso completo. "respaldo": la voz falló y sonó solo el tono (no se leyó el aviso).
export type ResultadoSonido = "sonado" | "omitido" | "bloqueado" | "respaldo";

export const reproducir = (tipo: TipoSonido): ResultadoSonido => {
  const prefs = leerPreferenciasSonido();
  if (!prefs.activo) return "omitido";
  if (prefs.silencioHasta && Date.now() < prefs.silencioHasta) return "omitido";
  if (!soyLider()) return "omitido";
  if (!contexto || contexto.state !== "running") return "bloqueado";

  const ahora = Date.now();
  if (tipo !== "vencida" && ahora - ultimoSonido < ENFRIAMIENTO_MS) return "omitido";
  ultimoSonido = ahora;

  PATRONES[tipo].forEach(([frecuencia, inicio]) => {
    const oscilador = contexto!.createOscillator();
    const ganancia = contexto!.createGain();
    const t0 = contexto!.currentTime + inicio;
    oscilador.type = "sine";
    oscilador.frequency.value = frecuencia;
    ganancia.gain.setValueAtTime(0.0001, t0);
    ganancia.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02);
    ganancia.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.3);
    oscilador.connect(ganancia).connect(contexto!.destination);
    oscilador.start(t0);
    oscilador.stop(t0 + 0.32);
  });
  return "sonado";
};

// --- Voz neuronal del servidor (Piper) ---
// Solo se piden frases predefinidas con un código numérico; el audio se guarda en memoria del navegador.
// Cada aviso de voz (llamada nueva, campana, alerta) entra en una cola: suena uno a la vez, en orden,
// y no interrumpe al que está sonando. Su promesa se resuelve cuando el audio termina de sonar.
const MAXIMO_VOCES_EN_MEMORIA = 40;
const urlsVoz = new Map<number, string>();
const urlsAlerta = new Map<number, string>();
let colaVoz: Promise<unknown> = Promise.resolve();

const encolarVoz = <T>(tarea: () => Promise<T>): Promise<T> => {
  const turno = colaVoz.then(tarea);
  colaVoz = turno.catch(() => undefined);
  return turno;
};

const obtenerUrlCacheada = async (cache: Map<number, string>, id: number, ruta: string): Promise<string> => {
  const existente = cache.get(id);
  if (existente) return existente;
  const respuesta = await api.get(ruta, { responseType: "blob", timeout: 30000 });
  const url = URL.createObjectURL(respuesta.data as Blob);
  cache.set(id, url);
  if (cache.size > MAXIMO_VOCES_EN_MEMORIA) {
    const [primera, urlPrimera] = cache.entries().next().value as [number, string];
    URL.revokeObjectURL(urlPrimera);
    cache.delete(primera);
  }
  return url;
};

// Reproduce el audio hasta el final. Rechaza si el navegador no lo deja sonar.
const sonarHastaTerminar = (url: string): Promise<void> =>
  new Promise<void>((resolver, rechazar) => {
    const audio = new Audio(url);
    audio.onended = () => resolver();
    audio.onerror = () => rechazar(new Error("audio"));
    audio.play().catch(rechazar);
  });

// Si la voz falla, suena el tono de respaldo de ese tipo de aviso.
const sonarVoz = (obtenerUrl: () => Promise<string>, tipoRespaldo: TipoSonido): Promise<ResultadoSonido> =>
  encolarVoz(async (): Promise<ResultadoSonido> => {
    try {
      const url = await obtenerUrl();
      await sonarHastaTerminar(url);
      return "sonado";
    } catch {
      const tono = reproducir(tipoRespaldo);
      return tono === "sonado" ? "respaldo" : tono;
    }
  });

// Comprobaciones previas a encolar. Devuelve null si se puede sonar.
const bloqueoSonido = (): ResultadoSonido | null => {
  const prefs = leerPreferenciasSonido();
  if (!prefs.activo) return "omitido";
  if (prefs.silencioHasta && Date.now() < prefs.silencioHasta) return "omitido";
  if (!soyLider()) return "omitido";
  if (!contexto || contexto.state !== "running") return "bloqueado";
  return null;
};

// Aviso de llamada nueva: con voz si está activada; si está apagada o falla, usa el tono de siempre.
export const avisarNuevaLlamada = async (codigo: number): Promise<ResultadoSonido> => {
  if (!leerPreferenciasSonido().voz) return reproducir("nueva");
  const bloqueo = bloqueoSonido();
  if (bloqueo) return bloqueo;
  return sonarVoz(() => obtenerUrlCacheada(urlsVoz, codigo, `/dashboard/monitor-llamadas/voz/${codigo}`), "nueva");
};

// Recordatorio de campana: misma cola y mismo formato de tarjeta; la voz dice "Recordatorio" y no "Nueva llamada".
const urlsRecordatorio = new Map<number, string>();

export const avisarRecordatorio = async (idLlamada: number): Promise<ResultadoSonido> => {
  if (!leerPreferenciasSonido().voz) return reproducir("nueva");
  const bloqueo = bloqueoSonido();
  if (bloqueo) return bloqueo;
  return sonarVoz(
    () => obtenerUrlCacheada(urlsRecordatorio, idLlamada, `/dashboard/monitor-llamadas/recordatorio/${idLlamada}/voz`),
    "nueva",
  );
};

// Alerta de plazo con voz (vencida, vence hoy, próxima). Si la voz está apagada, suena el tono de esa alerta.
export const avisarAlertaVoz = async (idLlamada: number, tipo: TipoSonido): Promise<ResultadoSonido> => {
  if (!leerPreferenciasSonido().voz) return reproducir(tipo);
  const bloqueo = bloqueoSonido();
  if (bloqueo) return bloqueo;
  return sonarVoz(
    () => obtenerUrlCacheada(urlsAlerta, idLlamada, `/dashboard/monitor-llamadas/alerta/${idLlamada}/voz`),
    tipo,
  );
};
