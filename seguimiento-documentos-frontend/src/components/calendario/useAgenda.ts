import { useCallback, useEffect, useRef, useState } from "react";
import api from "@/utils/api";
import type { ItemVista, RespuestaAgenda, Situacion } from "./tipos";

export interface FiltrosAgenda {
  desde: string;
  hasta: string;
  campo: "plazo" | "llamada";
  responsable: number | "";
  tipo: "" | "LLAMADA" | "PRESENCIAL";
  q: string;
  incluirRespondidas: boolean;
}

const REFRESCO_MS = 60000;

// Carga la agenda del rango visible. Cancela la consulta anterior si cambian filtros o fechas.
export function useAgenda(filtros: FiltrosAgenda) {
  const [items, setItems] = useState<ItemVista[]>([]);
  const [hoyServidor, setHoyServidor] = useState<string | null>(null);
  const [truncado, setTruncado] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const controlRef = useRef<AbortController | null>(null);
  const filtrosRef = useRef(filtros);

  useEffect(() => {
    filtrosRef.current = filtros;
  }, [filtros]);

  const cargar = useCallback(async () => {
    controlRef.current?.abort();
    const control = new AbortController();
    controlRef.current = control;
    const f = filtrosRef.current;
    const params: Record<string, string | number> = {
      desde: f.desde,
      hasta: f.hasta,
      campo: f.campo,
    };
    if (f.responsable !== "") params.responsable = f.responsable;
    if (f.tipo) params.tipo = f.tipo;
    if (f.q.trim()) params.q = f.q.trim();
    if (!f.incluirRespondidas) params.incluir_respondidas = "false";
    try {
      const res = await api.get<RespuestaAgenda>("/atenciones/calendario/vista", { params, signal: control.signal });
      if (controlRef.current !== control) return;
      setItems(res.data.llamadas);
      setHoyServidor(res.data.hoy);
      setTruncado(res.data.truncado);
      setError(false);
    } catch {
      if (control.signal.aborted) return;
      setError(true);
    } finally {
      if (controlRef.current === control) {
        controlRef.current = null;
        setCargando(false);
      }
    }
  }, []);

  // Cada cambio de filtros o de rango vuelve a consultar (la primera carga también).
  const firma = JSON.stringify(filtros);
  useEffect(() => {
    void cargar();
  }, [firma, cargar]);

  useEffect(() => {
    const t = window.setInterval(() => {
      if (!document.hidden) void cargar();
    }, REFRESCO_MS);
    return () => {
      window.clearInterval(t);
      controlRef.current?.abort();
    };
  }, [cargar]);

  return { items, hoyServidor, truncado, cargando, error, recargar: cargar };
}

export const situacionesPendientes: Situacion[] = ["VENCIDA", "VENCE_HOY", "PROXIMA", "EN_PLAZO", "SIN_PLAZO"];
