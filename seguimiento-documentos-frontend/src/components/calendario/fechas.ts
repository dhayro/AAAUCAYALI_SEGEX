// Cálculo de rangos de fechas para las vistas del calendario. Todo en días calendario (YYYY-MM-DD), hora de Lima.
import { hoyYMD, sumarDias } from "@/components/atencion/plazo";

export type Vista = "mes" | "semana" | "dia";

export const MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];
export const DIAS_CORTOS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

export const hoy = () => hoyYMD();

// 0 = lunes ... 6 = domingo
const diaSemana = (ymd: string) => (new Date(`${ymd}T12:00:00Z`).getUTCDay() + 6) % 7;

export const lunesDe = (ymd: string) => sumarDias(ymd, -diaSemana(ymd));

const ultimoDiaMes = (ymd: string) => {
  const [y, m] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

export const rangoDeVista = (vista: Vista, ancla: string) => {
  if (vista === "dia") return { desde: ancla, hasta: ancla };
  if (vista === "semana") {
    const lunes = lunesDe(ancla);
    return { desde: lunes, hasta: sumarDias(lunes, 6) };
  }
  const primero = `${ancla.slice(0, 7)}-01`;
  const ultimo = ultimoDiaMes(ancla);
  return {
    desde: lunesDe(primero),
    hasta: sumarDias(ultimo, (7 - diaSemana(ultimo)) % 7),
  };
};

// Días de la cuadrícula mensual (incluye los de meses vecinos para completar semanas).
export const diasEntre = (desde: string, hasta: string) => {
  const dias: string[] = [];
  for (let d = desde; d <= hasta; d = sumarDias(d, 1)) dias.push(d);
  return dias;
};

export const mover = (vista: Vista, ancla: string, sentido: -1 | 1) => {
  if (vista === "dia") return sumarDias(ancla, sentido);
  if (vista === "semana") return sumarDias(ancla, 7 * sentido);
  const [y, m, d] = ancla.split("-").map(Number);
  const nuevo = new Date(Date.UTC(y, m - 1 + sentido, 1));
  const ultimo = new Date(Date.UTC(nuevo.getUTCFullYear(), nuevo.getUTCMonth() + 1, 0)).getUTCDate();
  return `${nuevo.getUTCFullYear()}-${String(nuevo.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(d, ultimo)).padStart(2, "0")}`;
};

export const etiquetaPeriodo = (vista: Vista, ancla: string) => {
  const { desde, hasta } = rangoDeVista(vista, ancla);
  const [y, m, d] = ancla.split("-").map(Number);
  if (vista === "dia") {
    return `${DIAS_CORTOS[diaSemana(ancla)]} ${d} de ${MESES[m - 1]} ${y}`;
  }
  if (vista === "semana") {
    const [, mi, di] = desde.split("-").map(Number);
    const [, mf, df] = hasta.split("-").map(Number);
    return `${di} ${MESES[mi - 1].slice(0, 3)} – ${df} ${MESES[mf - 1].slice(0, 3)} ${y}`;
  }
  return `${MESES[m - 1]} ${y}`;
};

export const esMismoMes = (ymd: string, ancla: string) => ymd.slice(0, 7) === ancla.slice(0, 7);

// "Miércoles 9 de diciembre"
export const tituloDia = (ymd: string) => {
  const [, m, d] = ymd.split("-").map(Number);
  return `${DIAS_CORTOS[diaSemana(ymd)]} ${d} de ${MESES[m - 1].toLowerCase()}`;
};
