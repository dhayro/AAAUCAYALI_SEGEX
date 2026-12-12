import type { LlamadaBase } from "./tipos";
import { nombreResponsable, tipoTexto } from "./presentacion";

export interface AvisoNueva {
  clave: string;
  llamada: LlamadaBase & { fecha_registro?: string };
  // Título de la tarjeta. Por defecto "Nueva llamada registrada"; los recordatorios de campana usan "Recordatorio".
  encabezado?: string;
}

interface Props {
  avisos: AvisoNueva[];
  onAbrir: (id: number) => void;
  onCerrar: (clave: string) => void;
}

// Avisos temporales de llamadas nuevas. Se cierran solos; no bloquean la pantalla.
export default function AvisosNuevas({ avisos, onAbrir, onCerrar }: Props) {
  if (avisos.length === 0) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-3 px-3" aria-live="polite">
      {avisos.map(({ clave, llamada: l, encabezado }) => (
        <div
          key={clave}
          className="pointer-events-auto w-full max-w-xl rounded-2xl border-s-[10px] border-blue-light-500 bg-white p-5 shadow-theme-xl ring-1 ring-gray-200 dark:bg-gray-800 dark:ring-gray-700"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-bold uppercase tracking-wide text-blue-light-600 dark:text-blue-light-400">
                {encabezado ?? "Nueva llamada registrada"} · {tipoTexto(l.tipo_atencion)}
              </div>
              <div className="truncate text-2xl font-bold text-gray-900 dark:text-white">{l.nombre_llamante}</div>
              <div className="text-lg text-gray-700 dark:text-gray-300">
                CUT <span className="font-semibold tabular-nums">{l.cut}</span> · {nombreResponsable(l.responsable)}
              </div>
              {l.fecha_registro && (
                <div className="text-sm text-gray-500 dark:text-gray-400">Registrada: {l.fecha_registro}</div>
              )}
            </div>
            <button
              type="button"
              onClick={() => onCerrar(clave)}
              aria-label="Cerrar aviso"
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-2xl text-gray-500 active:bg-gray-100 dark:text-gray-400"
            >
              ×
            </button>
          </div>
          <button
            type="button"
            onClick={() => onAbrir(l.id)}
            className="mt-4 min-h-12 w-full rounded-xl bg-brand-600 px-4 py-3 text-lg font-semibold text-white active:bg-brand-700"
          >
            Ver detalle
          </button>
        </div>
      ))}
    </div>
  );
}
