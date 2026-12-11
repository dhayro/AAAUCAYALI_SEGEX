import type { ItemAgenda } from "./tipos";
import { TarjetaEvento } from "./VistasCalendario";

interface Props {
  titulo: string;
  subtitulo?: string;
  items: ItemAgenda[] | null;
  aviso?: string;
  onVerDetalle: (id: number) => void;
  onCerrar: () => void;
}

// Lista lateral de atenciones de un día o de un grupo del resumen. En pantallas pequeñas ocupa toda la pantalla.
export default function PanelLista({ titulo, subtitulo, items, aviso, onVerDetalle, onCerrar }: Props) {
  const pendientes = (items ?? []).filter((i) => !i.respondido);
  const respondidas = (items ?? []).filter((i) => i.respondido);
  return (
    <aside
      aria-label={titulo}
      className="fixed inset-0 z-40 flex flex-col bg-white dark:bg-gray-900 lg:sticky lg:top-24 lg:z-0 lg:h-[calc(100vh-7rem)] lg:rounded-2xl lg:shadow-theme-sm lg:ring-1 lg:ring-gray-200 dark:lg:ring-gray-700"
    >
      <div className="flex items-start justify-between gap-3 border-b border-gray-200 p-4 dark:border-gray-700">
        <div className="min-w-0">
          <h2 className="truncate text-xl font-bold text-gray-900 dark:text-white">{titulo}</h2>
          {subtitulo && <p className="text-sm text-gray-500 dark:text-gray-400">{subtitulo}</p>}
        </div>
        <button
          type="button"
          onClick={onCerrar}
          className="min-h-12 shrink-0 rounded-xl px-4 text-base font-semibold text-gray-700 active:bg-gray-100 dark:text-gray-200"
        >
          Cerrar
        </button>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        {aviso && <p className="rounded-xl bg-warning-50 p-3 text-sm text-warning-800 dark:bg-warning-500/10 dark:text-warning-200">{aviso}</p>}
        {items === null && <p className="text-base text-gray-500">Cargando…</p>}
        {items !== null && items.length === 0 && <p className="text-base text-gray-500 dark:text-gray-400">No hay atenciones.</p>}
        {pendientes.length > 0 && (
          <section className="space-y-3">
            <h3 className="text-base font-semibold text-gray-700 dark:text-gray-200">Pendientes ({pendientes.length})</h3>
            {pendientes.map((i) => (
              <TarjetaEvento key={i.id} item={i} onClick={() => onVerDetalle(i.id)} />
            ))}
          </section>
        )}
        {respondidas.length > 0 && (
          <section className="space-y-3">
            <h3 className="text-base font-semibold text-gray-500 dark:text-gray-400">Respondidas ({respondidas.length})</h3>
            {respondidas.map((i) => (
              <TarjetaEvento key={i.id} item={i} onClick={() => onVerDetalle(i.id)} />
            ))}
          </section>
        )}
      </div>
    </aside>
  );
}
