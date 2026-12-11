import { useMemo } from "react";
import { DIAS_CORTOS, esMismoMes, type Vista } from "./fechas";
import { ESTILO_SITUACION, type ItemAgenda, type Situacion } from "./tipos";
import { fechaCorta } from "@/components/monitor/presentacion";

const ORDEN: Situacion[] = ["VENCIDA", "VENCE_HOY", "PROXIMA", "EN_PLAZO", "SIN_PLAZO", "RESPONDIDA"];
const MAX_TARJETAS_SEMANA = 5;
// Mes: 2 llamadas por día hasta xl (1280 px) y 3 desde xl (la tercera se oculta solo con CSS).
const MAX_CHIPS_MOVIL = 2;
const MAX_CHIPS_ESCRITORIO = 3;
const masTexto = (n: number) => `+${n} llamada${n === 1 ? "" : "s"} más`;

interface Props {
  vista: Vista;
  ancla: string;
  dias: string[];
  items: ItemAgenda[];
  hoy: string;
  diaSeleccionado: string | null;
  onVerDia: (ymd: string) => void;
  onVerDetalle: (id: number) => void;
}

const ordenar = (lista: ItemAgenda[]) =>
  [...lista].sort(
    (a, b) => ORDEN.indexOf(a.situacion) - ORDEN.indexOf(b.situacion) || (a.dias ?? 0) - (b.dias ?? 0) || a.id - b.id
  );

// Tarjeta amplia (semana, día y paneles): muestra todos los datos clave.
export function TarjetaEvento({ item, onClick }: { item: ItemAgenda; onClick: () => void }) {
  const estilo = ESTILO_SITUACION[item.situacion];
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-h-24 w-full flex-col gap-1 rounded-xl border-s-[6px] p-3 text-start transition active:scale-[0.99] ${estilo.barra} ${estilo.chip}`}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-lg font-bold tabular-nums">{item.cut}</span>
        <span className="shrink-0 text-xs font-semibold uppercase tracking-wide opacity-80">
          {item.tipo === "PRESENCIAL" ? "Presencial" : "Telefónica"}
        </span>
      </div>
      <div className="truncate text-base font-medium">{item.nombre}</div>
      <div className="truncate text-sm opacity-90">{item.responsable || "Sin responsable"}</div>
      <div className="mt-auto flex items-center justify-between gap-2 text-sm font-semibold">
        <span>{estilo.texto}</span>
        <span className="tabular-nums">Límite {fechaCorta(item.fecha_respuesta)}</span>
      </div>
    </button>
  );
}

// Chip compacto para la cuadrícula mensual: CUT siempre, nombre solo si cabe.
function ChipCompacto({ item, onClick, className = "" }: { item: ItemAgenda; onClick: () => void; className?: string }) {
  const estilo = ESTILO_SITUACION[item.situacion];
  return (
    <button
      type="button"
      onClick={onClick}
      title={`${item.cut} · ${item.nombre}`}
      aria-label={`${item.cut}, ${item.nombre}, ${estilo.texto}`}
      className={`min-h-9 w-full items-center gap-1.5 rounded-md border-s-4 px-1.5 py-0.5 text-start text-sm ${estilo.barra} ${estilo.chip} ${className || "flex"}`}
    >
      <span className="shrink-0 font-bold tabular-nums">{item.cut}</span>
      <span className="hidden truncate 2xl:inline">{item.nombre}</span>
    </button>
  );
}

// Puntos de color por situación, para leer la celda sin texto.
function Puntos({ items }: { items: ItemAgenda[] }) {
  const presentes = ORDEN.filter((s) => items.some((i) => i.situacion === s));
  return (
    <span className="flex items-center gap-1" aria-hidden="true">
      {presentes.map((s) => (
        <span key={s} className={`h-2.5 w-2.5 rounded-full ${ESTILO_SITUACION[s].punto}`} />
      ))}
    </span>
  );
}

function VistaMes({ ancla, dias, items, hoy, diaSeleccionado, onVerDia, onVerDetalle }: Props) {
  const porDia = useMemo(() => {
    const mapa = new Map<string, ItemAgenda[]>();
    items.forEach((i) => i.dia && mapa.set(i.dia, [...(mapa.get(i.dia) ?? []), i]));
    return mapa;
  }, [items]);
  const nombres = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

  return (
    <div className="overflow-hidden rounded-2xl bg-white shadow-theme-xs ring-1 ring-gray-200 dark:bg-gray-800 dark:ring-gray-700">
      <div className="grid grid-cols-7 border-b border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-900/40">
        {DIAS_CORTOS.map((d, i) => (
          <div key={d} className="py-2 text-center text-sm font-semibold text-gray-600 dark:text-gray-300" aria-label={nombres[i]}>
            <span className="md:hidden">{d.slice(0, 1)}</span>
            <span className="hidden md:inline">{d}</span>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {dias.map((ymd) => {
          const lista = ordenar(porDia.get(ymd) ?? []);
          const pendientes = lista.filter((i) => !i.respondido).length;
          const esHoy = ymd === hoy;
          const enMes = esMismoMes(ymd, ancla);
          const seleccionado = ymd === diaSeleccionado;
          const restoMovil = lista.length - MAX_CHIPS_MOVIL;
          const restoEscritorio = lista.length - MAX_CHIPS_ESCRITORIO;
          return (
            <div
              key={ymd}
              className={`flex min-h-28 flex-col gap-1 overflow-hidden border-b border-e border-gray-200 p-1.5 md:min-h-36 md:p-2 dark:border-gray-700 ${
                enMes ? "" : "bg-gray-50/70 dark:bg-gray-900/30"
              } ${seleccionado ? "bg-brand-50/60 ring-2 ring-inset ring-brand-500 dark:bg-brand-500/10" : ""}`}
            >
              <button
                type="button"
                onClick={() => onVerDia(ymd)}
                aria-label={`Día ${Number(ymd.slice(8))}, ${lista.length} atenciones`}
                className="flex min-h-10 w-full items-center justify-between gap-1 rounded-lg text-start"
              >
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-full text-lg font-bold tabular-nums ${
                    esHoy ? "bg-brand-600 text-white" : enMes ? "text-gray-900 dark:text-white" : "text-gray-400 dark:text-gray-500"
                  }`}
                >
                  {Number(ymd.slice(8))}
                </span>
                {lista.length > 0 && (
                  <span className="flex items-center gap-1.5">
                    <Puntos items={lista} />
                    <span className="rounded-full bg-gray-100 px-2 py-0.5 text-sm font-bold tabular-nums text-gray-700 dark:bg-gray-700 dark:text-gray-200">
                      {pendientes > 0 ? pendientes : lista.length}
                    </span>
                  </span>
                )}
              </button>
              <div className="flex min-w-0 flex-col gap-1">
                {lista.slice(0, MAX_CHIPS_ESCRITORIO).map((i, idx) => (
                  <ChipCompacto
                    key={i.id}
                    item={i}
                    onClick={() => onVerDetalle(i.id)}
                    className={idx >= MAX_CHIPS_MOVIL ? "hidden xl:flex" : "flex"}
                  />
                ))}
                {restoMovil > 0 && (
                  <button
                    type="button"
                    onClick={() => onVerDia(ymd)}
                    className={`min-h-9 whitespace-nowrap rounded-md px-1 text-start text-sm font-semibold text-brand-700 active:bg-brand-50 dark:text-brand-300 ${
                      restoEscritorio > 0 ? "" : "xl:hidden"
                    }`}
                  >
                    <span className="xl:hidden">+{restoMovil} más</span>
                    {restoEscritorio > 0 && <span className="hidden xl:inline">{masTexto(restoEscritorio)}</span>}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function VistaSemana({ dias, items, hoy, onVerDia, onVerDetalle }: Props) {
  const porDia = useMemo(() => {
    const mapa = new Map<string, ItemAgenda[]>();
    items.forEach((i) => i.dia && mapa.set(i.dia, [...(mapa.get(i.dia) ?? []), i]));
    return mapa;
  }, [items]);

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-4 xl:grid-cols-7">
      {dias.map((ymd) => {
        const lista = ordenar(porDia.get(ymd) ?? []);
        const esHoy = ymd === hoy;
        const visibles = lista.slice(0, MAX_TARJETAS_SEMANA);
        return (
          <section
            key={ymd}
            aria-label={`Día ${ymd}`}
            className={`flex min-h-64 flex-col gap-2 rounded-2xl bg-white p-3 shadow-theme-xs ring-1 dark:bg-gray-800 ${
              esHoy ? "ring-brand-500" : "ring-gray-200 dark:ring-gray-700"
            }`}
          >
            <button type="button" onClick={() => onVerDia(ymd)} className="flex items-baseline justify-between gap-2 text-start">
              <span className="text-base font-semibold text-gray-600 dark:text-gray-300">
                {DIAS_CORTOS[(new Date(`${ymd}T12:00:00Z`).getUTCDay() + 6) % 7]}
              </span>
              <span className={`text-3xl font-bold tabular-nums ${esHoy ? "text-brand-600 dark:text-brand-400" : "text-gray-900 dark:text-white"}`}>
                {Number(ymd.slice(8))}
              </span>
              <span className="text-sm font-semibold text-gray-500 dark:text-gray-400">{lista.length}</span>
            </button>
            {visibles.map((i) => (
              <TarjetaEvento key={i.id} item={i} onClick={() => onVerDetalle(i.id)} />
            ))}
            {lista.length > MAX_TARJETAS_SEMANA && (
              <button
                type="button"
                onClick={() => onVerDia(ymd)}
                className="min-h-12 rounded-xl bg-gray-100 px-3 text-base font-semibold text-gray-800 active:bg-gray-200 dark:bg-gray-700 dark:text-gray-100"
              >
                Ver todas ({lista.length})
              </button>
            )}
            {lista.length === 0 && <p className="text-sm text-gray-400 dark:text-gray-500">Sin atenciones</p>}
          </section>
        );
      })}
    </div>
  );
}

function VistaDia({ dias, items, onVerDetalle }: Props) {
  const ymd = dias[0];
  const lista = ordenar(items.filter((i) => i.dia === ymd));
  const pendientes = lista.filter((i) => !i.respondido);
  const respondidas = lista.filter((i) => i.respondido);

  if (lista.length === 0) {
    return (
      <div className="rounded-2xl bg-white p-12 text-center text-lg text-gray-500 shadow-theme-xs dark:bg-gray-800 dark:text-gray-400">
        No hay atenciones para este día.
      </div>
    );
  }
  return (
    <div className="space-y-6">
      <section>
        <h3 className="mb-3 text-lg font-semibold text-gray-900 dark:text-white">Pendientes ({pendientes.length})</h3>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {pendientes.map((i) => (
            <TarjetaEvento key={i.id} item={i} onClick={() => onVerDetalle(i.id)} />
          ))}
        </div>
      </section>
      {respondidas.length > 0 && (
        <section>
          <h3 className="mb-3 text-lg font-semibold text-gray-500 dark:text-gray-400">Respondidas ({respondidas.length})</h3>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
            {respondidas.map((i) => (
              <TarjetaEvento key={i.id} item={i} onClick={() => onVerDetalle(i.id)} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export default function VistasCalendario(props: Props) {
  if (props.vista === "mes") return <VistaMes {...props} />;
  if (props.vista === "semana") return <VistaSemana {...props} />;
  return <VistaDia {...props} />;
}
