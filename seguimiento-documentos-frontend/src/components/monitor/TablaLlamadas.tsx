import type { LlamadaMonitor, RespuestaMonitor } from "./tipos";
import { TONO_SITUACION, fechaCorta, nombreResponsable, textoPlazo, tipoTexto } from "./presentacion";

type Paginacion = RespuestaMonitor["paginacion"];

interface Props {
  llamadas: LlamadaMonitor[];
  paginacion: Paginacion | null;
  onPagina: (pagina: number) => void;
  onAbrir: (id: number) => void;
  vacio: string;
}

// Vista compacta. Muestra cuántos registros hay y cuántos se ven; la paginación la resuelve el servidor.
export default function TablaLlamadas({ llamadas, paginacion, onPagina, onAbrir, vacio }: Props) {
  const total = paginacion?.total_filtrado ?? 0;
  const desde = total === 0 || !paginacion ? 0 : (paginacion.pagina - 1) * paginacion.tamanio + 1;
  const hasta = paginacion ? desde + llamadas.length - 1 : 0;

  return (
    <div className="rounded-2xl bg-white shadow-theme-xs ring-1 ring-gray-200 dark:bg-gray-800 dark:ring-gray-700">
      <div className="overflow-x-auto">
        <table className="min-w-full text-start text-base">
          <thead className="bg-gray-50 text-sm font-semibold uppercase tracking-wide text-gray-500 dark:bg-gray-900/40 dark:text-gray-400">
            <tr>
              <th className="px-4 py-3 text-start">CUT</th>
              <th className="px-4 py-3 text-start">Administrado</th>
              <th className="px-4 py-3 text-start">Tipo</th>
              <th className="px-4 py-3 text-start">Responsable</th>
              <th className="px-4 py-3 text-start">Fecha límite</th>
              <th className="px-4 py-3 text-start">Estado del plazo</th>
              <th className="px-4 py-3 text-end">Acciones pend.</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
            {llamadas.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-gray-500 dark:text-gray-400">
                  {vacio}
                </td>
              </tr>
            )}
            {llamadas.map((l) => {
              const tono = TONO_SITUACION[l.situacion];
              return (
                <tr
                  key={l.id}
                  tabIndex={0}
                  onClick={() => onAbrir(l.id)}
                  onKeyDown={(e) => e.key === "Enter" && onAbrir(l.id)}
                  className="cursor-pointer active:bg-gray-50 dark:active:bg-gray-700/50"
                >
                  <td className="px-4 py-3 font-bold tabular-nums text-gray-900 dark:text-white">{l.cut}</td>
                  <td className="max-w-xs truncate px-4 py-3 text-gray-900 dark:text-white">{l.nombre_llamante}</td>
                  <td className="px-4 py-3 text-gray-700 dark:text-gray-300">{tipoTexto(l.tipo_atencion)}</td>
                  <td className="px-4 py-3 text-gray-700 dark:text-gray-300">{nombreResponsable(l.responsable)}</td>
                  <td className="px-4 py-3 tabular-nums text-gray-700 dark:text-gray-300">{fechaCorta(l.fecha_respuesta)}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-3 py-1 text-sm font-bold ${tono.fondo} ${tono.texto}`}>
                      {textoPlazo(l)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-end tabular-nums text-gray-700 dark:text-gray-300">
                    {l.acciones_pendientes}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {paginacion && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 p-4 dark:border-gray-700">
          <div className="text-base text-gray-700 dark:text-gray-300">
            {total === 0 ? (
              "Sin registros"
            ) : (
              <>
                Mostrando <strong className="tabular-nums">{desde}–{hasta}</strong> de{" "}
                <strong className="tabular-nums">{total}</strong> · página {paginacion.pagina} de{" "}
                {paginacion.total_paginas}
              </>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onPagina(paginacion.pagina - 1)}
              disabled={paginacion.pagina <= 1}
              className="min-h-14 min-w-32 rounded-xl border border-gray-300 bg-white px-5 text-base font-semibold text-gray-700 disabled:opacity-40 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
            >
              Anterior
            </button>
            <button
              type="button"
              onClick={() => onPagina(paginacion.pagina + 1)}
              disabled={paginacion.pagina >= paginacion.total_paginas}
              className="min-h-14 min-w-32 rounded-xl border border-gray-300 bg-white px-5 text-base font-semibold text-gray-700 disabled:opacity-40 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
            >
              Siguiente
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
