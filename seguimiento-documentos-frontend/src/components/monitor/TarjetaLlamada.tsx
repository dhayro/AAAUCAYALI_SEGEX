import type { LlamadaBase } from "./tipos";
import { TONO_SITUACION, fechaCorta, nombreResponsable, textoPlazo, tipoTexto } from "./presentacion";

interface Props {
  llamada: LlamadaBase;
  onAbrir: () => void;
  nueva?: boolean;
  vista?: boolean;
  className?: string;
}

// Tarjeta grande y completa para pantalla táctil: toda la superficie es el botón de apertura.
export default function TarjetaLlamada({ llamada: l, onAbrir, nueva = false, vista = false, className = "" }: Props) {
  const tono = TONO_SITUACION[l.situacion];
  return (
    <button
      type="button"
      onClick={onAbrir}
      className={`flex min-h-48 w-full flex-col justify-between gap-3 rounded-2xl border-s-[10px] bg-white p-5 text-start shadow-theme-sm ring-1 ring-gray-200 transition active:scale-[0.99] dark:bg-gray-800 dark:ring-gray-700 ${tono.borde} ${
        vista ? "opacity-60" : ""
      } ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">CUT</div>
          <div className="truncate text-3xl font-bold tabular-nums text-gray-900 dark:text-white">{l.cut}</div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="rounded-full bg-gray-100 px-3 py-1 text-sm font-semibold text-gray-700 dark:bg-gray-700 dark:text-gray-200">
            {tipoTexto(l.tipo_atencion)}
          </span>
          {nueva && (
            <span className="rounded-full bg-blue-light-500 px-3 py-1 text-sm font-bold text-white">Nueva</span>
          )}
        </div>
      </div>

      <div className="min-w-0">
        <div className="truncate text-xl font-semibold text-gray-900 dark:text-white">{l.nombre_llamante}</div>
        <div className="truncate text-base text-gray-600 dark:text-gray-300">
          Responsable: {nombreResponsable(l.responsable)}
        </div>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="text-xs text-gray-500 dark:text-gray-400">Fecha límite</div>
          <div className="text-lg font-semibold text-gray-900 dark:text-white">{fechaCorta(l.fecha_respuesta)}</div>
        </div>
        <span className={`rounded-full px-3 py-1.5 text-base font-bold ${tono.fondo} ${tono.texto}`}>
          {textoPlazo(l)}
        </span>
      </div>
    </button>
  );
}
