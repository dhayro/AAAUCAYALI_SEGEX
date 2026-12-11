import { useEffect, useMemo, useState } from "react";
import api from "@/utils/api";
import { hoyYMD, sumarDias } from "@/components/atencion/plazo";
import Carrusel from "./Carrusel";

interface ItemCalendario {
  id: number;
  cut: string;
  nombre_llamante: string;
  tipo_atencion: "LLAMADA" | "PRESENCIAL";
  dia: string;
  situacion: "VENCIDA" | "POR_VENCER" | "EN_PLAZO" | "RESPONDIDA";
  respondido: boolean;
  responsable: string;
}

const DIAS_VENTANA = 14;
const MAX_NOMBRES_POR_DIA = 4;
const REFRESCO_MS = 60000;

const etiquetaDia = (ymd: string, hoy: string) => {
  const fecha = new Date(`${ymd}T12:00:00-05:00`);
  const dia = fecha.toLocaleDateString("es-PE", { weekday: "short", timeZone: "America/Lima" });
  const numero = ymd.slice(8, 10);
  const mes = fecha.toLocaleDateString("es-PE", { month: "short", timeZone: "America/Lima" });
  return { titulo: ymd === hoy ? "Hoy" : dia.charAt(0).toUpperCase() + dia.slice(1), numero, mes };
};

interface Props {
  autoAvanceMs: number;
  onAbrir: (id: number) => void;
  // Cambia cuando el monitor recibe datos nuevos, para refrescar el calendario sin esperar al temporizador.
  version: number;
}

// Próximos vencimientos agrupados por día. Usa el calendario existente: no crea endpoints nuevos.
export default function ProximosVencimientos({ autoAvanceMs, onAbrir, version }: Props) {
  const [items, setItems] = useState<ItemCalendario[]>([]);
  const [error, setError] = useState(false);
  const hoy = hoyYMD();
  const hasta = sumarDias(hoy, DIAS_VENTANA - 1);

  useEffect(() => {
    let vivo = true;
    const cargar = async () => {
      if (document.hidden) return;
      try {
        const res = await api.get<ItemCalendario[]>("/atenciones/calendario", {
          params: { desde: hoy, hasta, campo: "plazo" },
        });
        if (!vivo) return;
        setItems(res.data.filter((i) => !i.respondido));
        setError(false);
      } catch {
        if (vivo) setError(true);
      }
    };
    void cargar();
    const temporizador = window.setInterval(cargar, REFRESCO_MS);
    return () => {
      vivo = false;
      window.clearInterval(temporizador);
    };
  }, [hoy, hasta, version]);

  const dias = useMemo(() => {
    const porDia = new Map<string, ItemCalendario[]>();
    for (let i = 0; i < DIAS_VENTANA; i++) porDia.set(sumarDias(hoy, i), []);
    items.forEach((i) => porDia.get(String(i.dia).slice(0, 10))?.push(i));
    // Solo días con atenciones: no se muestran tarjetas vacías.
    return [...porDia.entries()].filter(([, lista]) => lista.length > 0);
  }, [items, hoy]);

  return (
    <Carrusel
      id="seccion-proximos"
      titulo="Próximos vencimientos"
      detalle={`Próximos ${DIAS_VENTANA} días, por fecha límite`}
      cantidad={dias.length}
      vacio={error ? "No se pudo cargar el calendario de vencimientos." : "No hay vencimientos en los próximos días."}
      autoAvanceMs={autoAvanceMs}
    >
      {dias.map(([ymd, lista]) => {
        const { titulo, numero, mes } = etiquetaDia(ymd, hoy);
        const esHoy = ymd === hoy;
        return (
          <article
            key={ymd}
            className={`flex w-[min(300px,80vw)] shrink-0 snap-start flex-col rounded-2xl bg-white p-4 shadow-theme-sm ring-1 dark:bg-gray-800 ${
              esHoy ? "ring-orange-400 dark:ring-orange-500" : "ring-gray-200 dark:ring-gray-700"
            }`}
          >
            <div className="flex items-baseline justify-between">
              <div>
                <div className="text-base font-semibold text-gray-600 dark:text-gray-300">{titulo}</div>
                <div className="text-3xl font-bold text-gray-900 dark:text-white">
                  {numero} <span className="text-lg font-medium text-gray-500 dark:text-gray-400">{mes}</span>
                </div>
              </div>
              <div className="text-end">
                <div className={`text-4xl font-bold tabular-nums ${esHoy ? "text-orange-600 dark:text-orange-400" : "text-brand-600 dark:text-brand-400"}`}>
                  {lista.length}
                </div>
                <div className="text-sm text-gray-500 dark:text-gray-400">{lista.length === 1 ? "atención" : "atenciones"}</div>
              </div>
            </div>
            <ul className="mt-3 flex-1 space-y-1">
              {lista.slice(0, MAX_NOMBRES_POR_DIA).map((i) => (
                <li key={i.id}>
                  <button
                    type="button"
                    onClick={() => onAbrir(i.id)}
                    className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-2 text-start active:bg-gray-100 dark:active:bg-gray-700"
                  >
                    <span className="truncate text-base text-gray-800 dark:text-gray-100">{i.nombre_llamante}</span>
                    <span className="shrink-0 text-sm font-semibold tabular-nums text-gray-500 dark:text-gray-400">{i.cut}</span>
                  </button>
                </li>
              ))}
            </ul>
            {lista.length > MAX_NOMBRES_POR_DIA && (
              <div className="mt-1 text-sm font-semibold text-gray-500 dark:text-gray-400">
                +{lista.length - MAX_NOMBRES_POR_DIA} más
              </div>
            )}
          </article>
        );
      })}
    </Carrusel>
  );
}
