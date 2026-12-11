import type { ResumenMonitor } from "./tipos";

interface Props {
  resumen: ResumenMonitor | null;
  nuevasSesion: number;
  situacionActiva: string;
  onFiltrar: (situacion: string) => void;
  onVerNuevas: () => void;
}

const TONOS = {
  error: { borde: "border-t-error-500", numero: "text-error-600 dark:text-error-400" },
  orange: { borde: "border-t-orange-500", numero: "text-orange-600 dark:text-orange-400" },
  warning: { borde: "border-t-warning-500", numero: "text-warning-600 dark:text-warning-400" },
  gray: { borde: "border-t-gray-400", numero: "text-gray-700 dark:text-gray-200" },
  brand: { borde: "border-t-brand-500", numero: "text-brand-600 dark:text-brand-400" },
  blue: { borde: "border-t-blue-light-500", numero: "text-blue-light-600 dark:text-blue-light-400" },
} as const;

// Seis tarjetas de indicador. Pulsar una aplica su filtro (la misma pulsación vuelve a quitarlo).
export default function Indicadores({ resumen, nuevasSesion, situacionActiva, onFiltrar, onVerNuevas }: Props) {
  const tiles: Array<{
    clave: string;
    titulo: string;
    valor: number;
    tono: keyof typeof TONOS;
    accion: () => void;
  }> = [
    { clave: "VENCIDA", titulo: "Vencidas", valor: resumen?.vencidas ?? 0, tono: "error", accion: () => onFiltrar("VENCIDA") },
    { clave: "VENCE_HOY", titulo: "Vencen hoy", valor: resumen?.vencen_hoy ?? 0, tono: "orange", accion: () => onFiltrar("VENCE_HOY") },
    { clave: "PROXIMA", titulo: "Próximas a vencer", valor: resumen?.proximas ?? 0, tono: "warning", accion: () => onFiltrar("PROXIMA") },
    { clave: "SIN_PLAZO", titulo: "Sin plazo", valor: resumen?.sin_plazo ?? 0, tono: "gray", accion: () => onFiltrar("SIN_PLAZO") },
    { clave: "", titulo: "Total pendientes", valor: resumen?.total ?? 0, tono: "brand", accion: () => onFiltrar("") },
    { clave: "NUEVAS", titulo: "Nuevas registradas", valor: nuevasSesion, tono: "blue", accion: onVerNuevas },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {tiles.map((t) => {
        const activa = t.clave !== "" && t.clave !== "NUEVAS" && situacionActiva === t.clave;
        const sinFiltroActivo = t.clave === "" && situacionActiva === "";
        return (
          <button
            key={t.titulo}
            type="button"
            onClick={t.accion}
            aria-pressed={activa || sinFiltroActivo}
            className={`min-h-28 rounded-2xl border-t-4 bg-white p-4 text-start shadow-theme-xs ring-1 transition active:scale-[0.99] dark:bg-gray-800 ${TONOS[t.tono].borde} ${
              activa || sinFiltroActivo
                ? "ring-2 ring-brand-500 dark:ring-brand-400"
                : "ring-gray-200 dark:ring-gray-700"
            }`}
          >
            <div className="text-sm font-semibold text-gray-600 dark:text-gray-300 md:text-base">{t.titulo}</div>
            <div className={`mt-1 text-4xl font-bold tabular-nums md:text-5xl ${TONOS[t.tono].numero}`}>{t.valor}</div>
          </button>
        );
      })}
    </div>
  );
}
