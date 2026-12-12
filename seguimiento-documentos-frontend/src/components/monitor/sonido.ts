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

export type ResultadoSonido = "sonado" | "omitido" | "bloqueado";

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
const MAXIMO_VOCES_EN_MEMORIA = 40;
const urlsVoz = new Map<number, string>();
let vozEnCurso: HTMLAudioElement | null = null;

const obtenerUrlVoz = async (codigo: number): Promise<string> => {
  const existente = urlsVoz.get(codigo);
  if (existente) return existente;
  const respuesta = await api.get(`/dashboard/monitor-llamadas/voz/${codigo}`, { responseType: "blob", timeout: 20000 });
  const url = URL.createObjectURL(respuesta.data as Blob);
  urlsVoz.set(codigo, url);
  if (urlsVoz.size > MAXIMO_VOCES_EN_MEMORIA) {
    const [primera, urlPrimera] = urlsVoz.entries().next().value as [number, string];
    URL.revokeObjectURL(urlPrimera);
    urlsVoz.delete(primera);
  }
  return url;
};

// Aviso de llamada nueva: con voz si está activada; si está apagada o falla, usa el tono de siempre.
export const avisarNuevaLlamada = async (codigo: number): Promise<ResultadoSonido> => {
  const prefs = leerPreferenciasSonido();
  if (!prefs.voz) return reproducir("nueva");
  if (!prefs.activo) return "omitido";
  if (prefs.silencioHasta && Date.now() < prefs.silencioHasta) return "omitido";
  if (!soyLider()) return "omitido";
  if (!contexto || contexto.state !== "running") return "bloqueado";
  const ahora = Date.now();
  if (ahora - ultimoSonido < ENFRIAMIENTO_MS) return "omitido";
  ultimoSonido = ahora;
  try {
    const url = await obtenerUrlVoz(codigo);
    vozEnCurso?.pause();
    vozEnCurso = new Audio(url);
    await vozEnCurso.play();
    return "sonado";
  } catch {
    ultimoSonido = 0;
    return reproducir("nueva");
  }
};

// Campana: aviso temporal del servidor. No respeta el enfriamiento de llamadas nuevas;
// si llega otra campana mientras suena una, la interrumpe.
const urlsCampana = new Map<number, string>();

export const avisarCampana = async (idAviso: number): Promise<ResultadoSonido> => {
  const prefs = leerPreferenciasSonido();
  if (!prefs.activo) return "omitido";
  if (prefs.silencioHasta && Date.now() < prefs.silencioHasta) return "omitido";
  if (!soyLider()) return "omitido";
  if (!contexto || contexto.state !== "running") return "bloqueado";
  if (!prefs.voz) return reproducir("nueva");
  try {
    let url = urlsCampana.get(idAviso);
    if (!url) {
      const respuesta = await api.get(`/dashboard/monitor-llamadas/avisos/${idAviso}/voz`, { responseType: "blob", timeout: 30000 });
      url = URL.createObjectURL(respuesta.data as Blob);
      urlsCampana.set(idAviso, url);
      if (urlsCampana.size > MAXIMO_VOCES_EN_MEMORIA) {
        const [primera, urlPrimera] = urlsCampana.entries().next().value as [number, string];
        URL.revokeObjectURL(urlPrimera);
        urlsCampana.delete(primera);
      }
    }
    vozEnCurso?.pause();
    vozEnCurso = new Audio(url);
    await vozEnCurso.play();
    ultimoSonido = Date.now();
    return "sonado";
  } catch {
    return reproducir("nueva");
  }
};

// Alerta de plazo con voz (vencida, vence hoy, próxima). Si la voz está apagada, suena el tono de esa alerta.
const urlsAlerta = new Map<number, string>();

export const avisarAlertaVoz = async (idLlamada: number, tipo: TipoSonido): Promise<ResultadoSonido> => {
  const prefs = leerPreferenciasSonido();
  if (!prefs.activo) return "omitido";
  if (prefs.silencioHasta && Date.now() < prefs.silencioHasta) return "omitido";
  if (!soyLider()) return "omitido";
  if (!contexto || contexto.state !== "running") return "bloqueado";
  if (!prefs.voz) return reproducir(tipo);
  try {
    let url = urlsAlerta.get(idLlamada);
    if (!url) {
      const respuesta = await api.get(`/dashboard/monitor-llamadas/alerta/${idLlamada}/voz`, { responseType: "blob", timeout: 30000 });
      url = URL.createObjectURL(respuesta.data as Blob);
      urlsAlerta.set(idLlamada, url);
      if (urlsAlerta.size > MAXIMO_VOCES_EN_MEMORIA) {
        const [primera, urlPrimera] = urlsAlerta.entries().next().value as [number, string];
        URL.revokeObjectURL(urlPrimera);
        urlsAlerta.delete(primera);
      }
    }
    vozEnCurso?.pause();
    vozEnCurso = new Audio(url);
    await vozEnCurso.play();
    ultimoSonido = Date.now();
    return "sonado";
  } catch {
    return reproducir(tipo);
  }
};
