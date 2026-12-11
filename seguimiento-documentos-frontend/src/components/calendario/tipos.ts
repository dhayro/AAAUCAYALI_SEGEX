export type Situacion = "VENCIDA" | "VENCE_HOY" | "PROXIMA" | "EN_PLAZO" | "SIN_PLAZO" | "RESPONDIDA";

// Elemento de agenda, igual para el calendario y las listas del resumen.
export interface ItemAgenda {
  id: number;
  cut: string;
  nombre: string;
  tipo: "LLAMADA" | "PRESENCIAL";
  situacion: Situacion;
  respondido: boolean;
  dia: string | null;
  fecha_respuesta: string | null;
  dias: number | null;
  responsable: string;
}

export interface RespuestaAgenda {
  hoy: string;
  truncado: boolean;
  total: number;
  llamadas: Array<{
    id: number;
    cut: string;
    nombre_llamante: string;
    tipo_atencion: "LLAMADA" | "PRESENCIAL";
    dia: string | null;
    fecha_respuesta: string | null;
    dias: number | null;
    situacion: Situacion;
    respondido: boolean;
    responsable: string;
  }>;
}

// Forma exacta que devuelve /atenciones/calendario/vista.
export type ItemVista = RespuestaAgenda["llamadas"][number];

export interface ResumenCalendario {
  hoy: string;
  vencidas: number;
  vencen_hoy: number;
  proximas: number;
  sin_plazo: number;
  dias_proxima: number;
}

// Estilos discretos: el color va en una barra lateral y en un punto; el fondo se mantiene neutro.
export const ESTILO_SITUACION: Record<Situacion, { barra: string; punto: string; chip: string; texto: string }> = {
  VENCIDA: {
    barra: "border-s-error-500",
    punto: "bg-error-500",
    chip: "bg-error-50 text-error-800 dark:bg-error-500/10 dark:text-error-200",
    texto: "Vencida",
  },
  VENCE_HOY: {
    barra: "border-s-orange-500",
    punto: "bg-orange-500",
    chip: "bg-orange-50 text-orange-800 dark:bg-orange-500/10 dark:text-orange-200",
    texto: "Vence hoy",
  },
  PROXIMA: {
    barra: "border-s-warning-500",
    punto: "bg-warning-500",
    chip: "bg-warning-50 text-warning-800 dark:bg-warning-500/10 dark:text-warning-200",
    texto: "Próxima a vencer",
  },
  EN_PLAZO: {
    barra: "border-s-success-500",
    punto: "bg-success-500",
    chip: "bg-success-50 text-success-800 dark:bg-success-500/10 dark:text-success-200",
    texto: "Dentro del plazo",
  },
  SIN_PLAZO: {
    barra: "border-s-gray-400",
    punto: "bg-gray-400",
    chip: "bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200",
    texto: "Sin plazo",
  },
  // Respondidas: neutras y con borde punteado, para no mezclarlas con las pendientes.
  RESPONDIDA: {
    barra: "border-s-gray-300",
    punto: "bg-gray-300",
    chip: "border border-dashed border-gray-300 bg-white text-gray-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-400",
    texto: "Respondida",
  },
};
