import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeftIcon } from "@/icons";

interface Props {
  id?: string;
  titulo: string;
  detalle?: string;
  cantidad: number;
  vacio: string;
  autoAvanceMs: number;
  children: ReactNode;
}

// Tiempo sin interacción tras el que el avance automático vuelve a funcionar.
const PAUSA_TRAS_INTERACCION_MS = 30000;

// Carrusel horizontal táctil: desliza con el dedo, con flechas grandes y puntos de posición.
// Se detiene mientras la persona toca o desliza, y retoma el avance automático tras un rato sin actividad.
export default function Carrusel({ id, titulo, detalle, cantidad, vacio, autoAvanceMs, children }: Props) {
  const pistaRef = useRef<HTMLDivElement>(null);
  const indiceRef = useRef(0);
  const pausadoHastaRef = useRef(0);
  const [indice, setIndice] = useState(0);

  const posiciones = useCallback(() => {
    const pista = pistaRef.current;
    if (!pista) return [] as number[];
    return Array.from(pista.children).map((hijo) => (hijo as HTMLElement).offsetLeft - pista.offsetLeft);
  }, []);

  const irA = useCallback(
    (i: number) => {
      const pista = pistaRef.current;
      const pos = posiciones()[i];
      if (!pista || pos === undefined) return;
      pista.scrollTo({ left: pos, behavior: "smooth" });
    },
    [posiciones]
  );

  const alDesplazar = () => {
    const pista = pistaRef.current;
    if (!pista) return;
    const pos = posiciones();
    let mejor = 0;
    pos.forEach((p, i) => {
      if (Math.abs(p - pista.scrollLeft) < Math.abs(pos[mejor] - pista.scrollLeft)) mejor = i;
    });
    indiceRef.current = mejor;
    setIndice(mejor);
  };

  const pausar = () => {
    pausadoHastaRef.current = Date.now() + PAUSA_TRAS_INTERACCION_MS;
  };

  useEffect(() => {
    if (!autoAvanceMs || cantidad < 2) return;
    const temporizador = window.setInterval(() => {
      if (document.hidden || Date.now() < pausadoHastaRef.current) return;
      const siguiente = indiceRef.current + 1 >= cantidad ? 0 : indiceRef.current + 1;
      irA(siguiente);
    }, autoAvanceMs);
    return () => window.clearInterval(temporizador);
  }, [autoAvanceMs, cantidad, irA]);

  // No se reinicia la posición al cambiar el número de tarjetas: así no salta la pantalla al llegar una llamada.
  const anterior = () => {
    pausar();
    const total = cantidad;
    irA(indiceRef.current === 0 ? total - 1 : indiceRef.current - 1);
  };
  const siguiente = () => {
    pausar();
    irA(indiceRef.current + 1 >= cantidad ? 0 : indiceRef.current + 1);
  };

  return (
    <section id={id} className="scroll-mt-4" aria-label={titulo}>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-gray-900 dark:text-white md:text-2xl">
            {titulo} <span className="ms-2 text-base font-medium text-gray-500 dark:text-gray-400">({cantidad})</span>
          </h2>
          {detalle && <p className="text-sm text-gray-500 dark:text-gray-400">{detalle}</p>}
        </div>
        {cantidad > 1 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={anterior}
              aria-label="Anterior"
              className="flex h-14 w-14 items-center justify-center rounded-full border border-gray-300 bg-white text-gray-700 shadow-theme-xs active:bg-gray-100 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
            >
              <ChevronLeftIcon className="h-6 w-6" />
            </button>
            <button
              type="button"
              onClick={siguiente}
              aria-label="Siguiente"
              className="flex h-14 w-14 items-center justify-center rounded-full border border-gray-300 bg-white text-gray-700 shadow-theme-xs active:bg-gray-100 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
            >
              <ChevronLeftIcon className="h-6 w-6 rotate-180" />
            </button>
          </div>
        )}
      </div>

      {cantidad === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white/60 p-8 text-center text-base text-gray-500 dark:border-gray-600 dark:bg-gray-800/60 dark:text-gray-400">
          {vacio}
        </div>
      ) : (
        <>
          <div
            ref={pistaRef}
            onScroll={alDesplazar}
            onPointerDown={pausar}
            onTouchStart={pausar}
            onWheel={pausar}
            onFocus={pausar}
            className="flex snap-x snap-mandatory gap-4 overflow-x-auto overscroll-x-contain pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {children}
          </div>
          {cantidad > 1 && (
            <div className="mt-2 flex justify-center gap-1" role="group" aria-label="Posición en el carrusel">
              {Array.from({ length: cantidad }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    pausar();
                    irA(i);
                  }}
                  aria-label={`Ir al elemento ${i + 1}`}
                  aria-current={i === indice}
                  className="flex h-9 w-6 items-center justify-center"
                >
                  <span
                    className={`block h-2.5 rounded-full transition-all ${
                      i === indice ? "w-7 bg-brand-600" : "w-2.5 bg-gray-300 dark:bg-gray-600"
                    }`}
                  />
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
