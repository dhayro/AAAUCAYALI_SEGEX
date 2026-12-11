// Contratos de datos del Centro de Monitoreo. Reflejan la respuesta de GET /dashboard/monitor-llamadas.

export type Situacion = "VENCIDA" | "VENCE_HOY" | "PROXIMA" | "EN_PLAZO" | "SIN_PLAZO";

export interface Responsable {
  id: number;
  nombre: string;
  apellido: string;
}

// Campos mínimos que comparten la lista, las alertas y las nuevas registraciones.
export interface LlamadaBase {
  id: number;
  cut: string;
  nombre_llamante: string;
  tipo_atencion: "LLAMADA" | "PRESENCIAL";
  fecha_llamada: string;
  fecha_respuesta: string | null;
  dias: number | null;
  situacion: Situacion;
  responsable: Responsable | null;
}

export interface LlamadaMonitor extends LlamadaBase {
  telefono: string | null;
  motivo: string;
  acciones_pendientes: number;
  total_del_cut: number;
  presenciales_del_cut: number;
}

export interface BloqueAlerta {
  total: number;
  items: LlamadaBase[];
}

export interface ResumenMonitor {
  total: number;
  vencidas: number;
  vencen_hoy: number;
  proximas: number;
  por_vencer: number;
  en_plazo: number;
  sin_plazo: number;
}

export interface RespuestaMonitor {
  resumen: ResumenMonitor;
  llamadas: LlamadaMonitor[];
  paginacion: {
    pagina: number;
    tamanio: number;
    total_filtrado: number;
    total_paginas: number;
  };
  alertas: {
    vencidas: BloqueAlerta;
    vencen_hoy: BloqueAlerta;
    proximas: BloqueAlerta;
  };
  nuevas: (LlamadaBase & { fecha_registro?: string })[];
  max_id: number;
  generado_en: string;
}
