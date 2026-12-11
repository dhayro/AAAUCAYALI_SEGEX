import { useCallback, useEffect, useRef, useState } from "react";
import api from "@/utils/api";
import type { RespuestaMonitor } from "./tipos";

export type EstadoConexion = "conectando" | "en_linea" | "reconectando" | "sin_conexion";

export interface FiltrosMonitor {
  q: string;
  responsable: number | "";
  tipo: "" | "LLAMADA" | "PRESENCIAL";
  situacion: string;
  pagina: number;
  tamanio: number;
}

const INTERVALO_MS = 10000;
const ESPERA_MAXIMA_MS = 60000;
const TAMANIO_NUEVAS_BACKEND = 20;

// Consulta el monitor cada 10 s. Se pausa con la pestaña oculta y se reanuda al volver.
// Si falla, espera más en cada intento (hasta 1 min). Una consulta nueva cancela la anterior.
export function useMonitorLlamadas(filtros: FiltrosMonitor, alRecibir: (r: RespuestaMonitor) => void) {
  const [datos, setDatos] = useState<RespuestaMonitor | null>(null);
  const [estado, setEstado] = useState<EstadoConexion>("conectando");
  const [actualizado, setActualizado] = useState<Date | null>(null);
  const [cargando, setCargando] = useState(false);

  const filtrosRef = useRef(filtros);
  const alRecibirRef = useRef(alRecibir);
  const marcadorRef = useRef<number | null>(null);
  const controlRef = useRef<AbortController | null>(null);
  const fallosRef = useRef(0);
  const timerRef = useRef<number | undefined>(undefined);
  const firmaRef = useRef<string | null>(null);

  useEffect(() => {
    filtrosRef.current = filtros;
    alRecibirRef.current = alRecibir;
  }, [filtros, alRecibir]);

  const consultar = useCallback(async (forzar = false) => {
    if (controlRef.current && !forzar) return;
    controlRef.current?.abort();
    const control = new AbortController();
    controlRef.current = control;
    setCargando(true);

    const f = filtrosRef.current;
    const params: Record<string, string | number> = { page: f.pagina, limit: f.tamanio };
    if (f.q.trim()) params.q = f.q.trim();
    if (f.responsable !== "") params.responsable = f.responsable;
    if (f.tipo) params.tipo = f.tipo;
    if (f.situacion) params.situacion = f.situacion;
    if (marcadorRef.current !== null) params.desde_id = marcadorRef.current;

    try {
      const res = await api.get<RespuestaMonitor>("/dashboard/monitor-llamadas", { params, signal: control.signal });
      if (controlRef.current !== control) return;
      const r = res.data;
      // Si llegaron más nuevas que el tope del backend, el marcador avanza solo hasta la última recibida.
      marcadorRef.current =
        r.nuevas.length >= TAMANIO_NUEVAS_BACKEND ? Math.max(...r.nuevas.map((n) => n.id)) : r.max_id;
      fallosRef.current = 0;
      setDatos(r);
      setEstado("en_linea");
      setActualizado(new Date());
      alRecibirRef.current(r);
    } catch {
      if (control.signal.aborted) return;
      fallosRef.current += 1;
      setEstado(fallosRef.current >= 3 ? "sin_conexion" : "reconectando");
    } finally {
      if (controlRef.current === control) {
        controlRef.current = null;
        setCargando(false);
      }
    }
  }, []);

  // Ciclo de consulta periódica con una sola cadena de temporizadores.
  useEffect(() => {
    let vivo = true;

    const ciclo = async () => {
      if (!vivo || document.hidden) return;
      await consultar();
      if (!vivo) return;
      const espera = fallosRef.current
        ? Math.min(INTERVALO_MS * 2 ** (fallosRef.current - 1), ESPERA_MAXIMA_MS)
        : INTERVALO_MS;
      window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(ciclo, espera);
    };

    const alVolver = () => {
      if (document.hidden || controlRef.current) return;
      window.clearTimeout(timerRef.current);
      void ciclo();
    };

    void ciclo();
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("online", alVolver);
    return () => {
      vivo = false;
      window.clearTimeout(timerRef.current);
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("online", alVolver);
      controlRef.current?.abort();
      controlRef.current = null;
    };
  }, [consultar]);

  // Cambio de filtros: consulta inmediata (no al montar, para no duplicar la primera carga).
  const firma = JSON.stringify(filtros);
  useEffect(() => {
    if (firmaRef.current === null) {
      firmaRef.current = firma;
      return;
    }
    if (firmaRef.current !== firma) {
      firmaRef.current = firma;
      void consultar(true);
    }
  }, [firma, consultar]);

  const refrescar = useCallback(() => consultar(true), [consultar]);

  return { datos, estado, actualizado, cargando, refrescar };
}
