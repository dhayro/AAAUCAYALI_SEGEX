// Textos, tonos y formatos del monitor. El estado del plazo llega calculado desde el backend; aquí solo se muestra.
import type { LlamadaBase, Responsable, Situacion } from "./tipos";

export const TONO_SITUACION: Record<Situacion, { borde: string; texto: string; fondo: string; etiqueta: string }> = {
  VENCIDA: {
    borde: "border-error-500",
    texto: "text-error-600 dark:text-error-400",
    fondo: "bg-error-50 dark:bg-error-500/10",
    etiqueta: "Vencida",
  },
  VENCE_HOY: {
    borde: "border-orange-500",
    texto: "text-orange-600 dark:text-orange-400",
    fondo: "bg-orange-50 dark:bg-orange-500/10",
    etiqueta: "Vence hoy",
  },
  PROXIMA: {
    borde: "border-warning-500",
    texto: "text-warning-600 dark:text-warning-400",
    fondo: "bg-warning-50 dark:bg-warning-500/10",
    etiqueta: "Próxima a vencer",
  },
  EN_PLAZO: {
    borde: "border-success-500",
    texto: "text-success-600 dark:text-success-400",
    fondo: "bg-success-50 dark:bg-success-500/10",
    etiqueta: "Dentro del plazo",
  },
  SIN_PLAZO: {
    borde: "border-gray-400",
    texto: "text-gray-600 dark:text-gray-300",
    fondo: "bg-gray-100 dark:bg-gray-700/40",
    etiqueta: "Sin plazo",
  },
};

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export const textoPlazo = (l: Pick<LlamadaBase, "situacion" | "dias">): string => {
  const dias = l.dias ?? 0;
  switch (l.situacion) {
    case "VENCIDA":
      return `Vencida hace ${plural(-dias, "día", "días")}`;
    case "VENCE_HOY":
      return "Vence hoy";
    case "PROXIMA":
      return `Vence en ${plural(dias, "día", "días")}`;
    case "EN_PLAZO":
      return `Quedan ${plural(dias, "día", "días")}`;
    default:
      return "Sin plazo definido";
  }
};

export const tipoTexto = (t: LlamadaBase["tipo_atencion"]) => (t === "PRESENCIAL" ? "Presencial" : "Telefónica");

export const nombreResponsable = (r: Responsable | null) => (r ? `${r.nombre} ${r.apellido}` : "Sin responsable");

// "YYYY-MM-DD" -> "DD/MM/YYYY"
export const fechaCorta = (ymd: string | null | undefined) =>
  ymd ? `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}/${ymd.slice(0, 4)}` : "Sin plazo";

export const horaLima = (fecha: Date, conSegundos = false) =>
  fecha.toLocaleTimeString("es-PE", {
    hour: "2-digit",
    minute: "2-digit",
    second: conSegundos ? "2-digit" : undefined,
    timeZone: "America/Lima",
  });

// Clave estable para recordar una alerta ya tratada: cambia si cambia la situación o la fecha límite.
export const claveAlerta = (l: Pick<LlamadaBase, "id" | "fecha_respuesta">, situacion: Situacion) =>
  `${l.id}|${situacion}|${l.fecha_respuesta ?? ""}`;
