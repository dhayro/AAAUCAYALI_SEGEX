import { useMemo, useState } from "react";
import { Link } from "react-router";
import { BellAltIcon } from "@/icons";
import type { BloqueAlerta, LlamadaBase, RespuestaMonitor, Situacion } from "./tipos";
import { TONO_SITUACION, claveAlerta, fechaCorta, nombreResponsable, textoPlazo, tipoTexto } from "./presentacion";

type Alertas = RespuestaMonitor["alertas"];

interface Props {
  alertas: Alertas | null;
  vistas: Set<string>;
  abierto: boolean;
  onAlternar: () => void;
  onMarcarVista: (clave: string) => void;
  onAbrir: (id: number) => void;
}

const SECCIONES: Array<{ clave: keyof Alertas; situacion: Situacion; titulo: string }> = [
  { clave: "vencidas", situacion: "VENCIDA", titulo: "Vencidas" },
  { clave: "vencen_hoy", situacion: "VENCE_HOY", titulo: "Vencen hoy" },
  { clave: "proximas", situacion: "PROXIMA", titulo: "Próximas a vencer" },
];

// Campana flotante con contador y panel lateral. El panel no bloquea la pantalla.
export default function PanelAlertas({ alertas, vistas, abierto, onAlternar, onMarcarVista, onAbrir }: Props) {
  const [filtroResponsable, setFiltroResponsable] = useState<number | "">("");
  const [filtroTipo, setFiltroTipo] = useState<"" | "LLAMADA" | "PRESENCIAL">("");

  const pendientes = useMemo(() => {
    if (!alertas) return 0;
    const contar = (bloque: BloqueAlerta, situacion: Situacion) =>
      bloque.items.filter((l) => !vistas.has(claveAlerta(l, situacion))).length;
    return contar(alertas.vencidas, "VENCIDA") + contar(alertas.vencen_hoy, "VENCE_HOY");
  }, [alertas, vistas]);

  const responsables = useMemo(() => {
    const mapa = new Map<number, string>();
    if (alertas)
      SECCIONES.forEach(({ clave }) =>
        alertas[clave].items.forEach((l) => l.responsable && mapa.set(l.responsable.id, nombreResponsable(l.responsable)))
      );
    return [...mapa.entries()].sort((a, b) => a[1].localeCompare(b[1], "es"));
  }, [alertas]);

  const filtrar = (items: LlamadaBase[]) =>
    items.filter(
      (l) =>
        (filtroResponsable === "" || l.responsable?.id === filtroResponsable) &&
        (filtroTipo === "" || l.tipo_atencion === filtroTipo)
    );

  return (
    <>
      <button
        type="button"
        onClick={onAlternar}
        aria-expanded={abierto}
        aria-label={`Alertas: ${pendientes} sin revisar`}
        className="fixed bottom-6 end-6 z-50 flex h-20 w-20 items-center justify-center rounded-full bg-brand-600 text-white shadow-theme-xl active:bg-brand-700"
      >
        <BellAltIcon className="h-9 w-9" />
        {pendientes > 0 && (
          <span className="absolute -end-1 -top-1 flex h-8 min-w-8 items-center justify-center rounded-full bg-error-600 px-2 text-base font-bold text-white ring-2 ring-white">
            {pendientes}
          </span>
        )}
      </button>

      {abierto && (
        <aside
          aria-label="Panel de alertas"
          className="fixed inset-y-0 end-0 z-50 flex w-full max-w-md flex-col border-s border-gray-200 bg-white shadow-theme-xl dark:border-gray-700 dark:bg-gray-900"
        >
          <div className="flex items-center justify-between border-b border-gray-200 p-4 dark:border-gray-700">
            <h2 className="text-xl font-bold text-gray-900 dark:text-white">Alertas y vencimientos</h2>
            <button
              type="button"
              onClick={onAlternar}
              className="rounded-xl px-4 py-2 text-base font-semibold text-gray-700 active:bg-gray-100 dark:text-gray-200"
            >
              Cerrar
            </button>
          </div>

          <div className="space-y-3 border-b border-gray-200 p-4 dark:border-gray-700">
            <select
              value={filtroResponsable}
              onChange={(e) => setFiltroResponsable(e.target.value === "" ? "" : Number(e.target.value))}
              aria-label="Filtrar por responsable"
              className="min-h-12 w-full rounded-xl border border-gray-300 bg-white px-3 text-base dark:border-gray-600 dark:bg-gray-800 dark:text-white"
            >
              <option value="">Todos los responsables</option>
              {responsables.map(([id, nombre]) => (
                <option key={id} value={id}>
                  {nombre}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="Filtrar por tipo">
              {(
                [
                  ["", "Todas"],
                  ["LLAMADA", "Telefónicas"],
                  ["PRESENCIAL", "Presenciales"],
                ] as const
              ).map(([valor, texto]) => (
                <button
                  key={valor || "todas"}
                  type="button"
                  onClick={() => setFiltroTipo(valor)}
                  aria-pressed={filtroTipo === valor}
                  className={`min-h-12 rounded-xl px-2 text-base font-semibold ${
                    filtroTipo === valor
                      ? "bg-brand-600 text-white"
                      : "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200"
                  }`}
                >
                  {texto}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 space-y-6 overflow-y-auto p-4">
            {!alertas && <p className="text-base text-gray-500">Cargando alertas…</p>}
            {alertas &&
              SECCIONES.map(({ clave, situacion, titulo }) => {
                const bloque = alertas[clave];
                const items = filtrar(bloque.items);
                const tono = TONO_SITUACION[situacion];
                return (
                  <section key={clave} aria-label={titulo}>
                    <h3 className={`mb-2 text-lg font-bold ${tono.texto}`}>
                      {titulo} <span className="tabular-nums">({bloque.total})</span>
                    </h3>
                    {bloque.total > bloque.items.length && (
                      <p className="mb-2 text-sm text-gray-500 dark:text-gray-400">
                        Se muestran las {bloque.items.length} más próximas. Total: {bloque.total}.
                      </p>
                    )}
                    {items.length === 0 ? (
                      <p className="text-base text-gray-500 dark:text-gray-400">Sin registros.</p>
                    ) : (
                      <ul className="space-y-2">
                        {items.map((l) => {
                          const clavePanel = claveAlerta(l, situacion);
                          const vista = vistas.has(clavePanel);
                          return (
                            <li
                              key={clavePanel}
                              className={`rounded-xl border-s-[8px] bg-white p-3 ring-1 ring-gray-200 dark:bg-gray-800 dark:ring-gray-700 ${tono.borde} ${
                                vista ? "opacity-60" : ""
                              }`}
                            >
                              <button type="button" onClick={() => onAbrir(l.id)} className="w-full text-start">
                                <div className="flex items-baseline justify-between gap-2">
                                  <span className="truncate text-lg font-semibold text-gray-900 dark:text-white">
                                    {l.nombre_llamante}
                                  </span>
                                  <span className="shrink-0 font-bold tabular-nums text-gray-700 dark:text-gray-200">
                                    {l.cut}
                                  </span>
                                </div>
                                <div className="text-base text-gray-600 dark:text-gray-300">
                                  {nombreResponsable(l.responsable)} · {tipoTexto(l.tipo_atencion)}
                                </div>
                                <div className={`mt-1 text-base font-semibold ${tono.texto}`}>
                                  {textoPlazo(l)} · límite {fechaCorta(l.fecha_respuesta)}
                                </div>
                              </button>
                              {situacion !== "PROXIMA" && (
                                <button
                                  type="button"
                                  onClick={() => onMarcarVista(clavePanel)}
                                  disabled={vista}
                                  className="mt-2 min-h-11 rounded-lg bg-gray-100 px-3 text-sm font-semibold text-gray-700 disabled:opacity-60 dark:bg-gray-700 dark:text-gray-200"
                                >
                                  {vista ? "Vista" : "Marcar como vista"}
                                </button>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                );
              })}
          </div>

          <div className="border-t border-gray-200 p-4 dark:border-gray-700">
            <Link
              to="/calendario-llamadas"
              className="flex min-h-12 w-full items-center justify-center rounded-xl border border-gray-300 bg-white text-base font-semibold text-gray-700 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
            >
              Ver calendario de vencimientos
            </Link>
          </div>
        </aside>
      )}
    </>
  );
}
