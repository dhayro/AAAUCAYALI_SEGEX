import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import PageMeta from "@/components/common/PageMeta";
import DetalleLlamadaModal from "@/components/atencion/DetalleLlamadaModal";
import SearchableSelect from "@/components/form/SearchableSelect";
import { SearchIcon, ChevronLeftIcon } from "@/icons";
import api from "@/utils/api";
import { useAgenda, type FiltrosAgenda } from "@/components/calendario/useAgenda";
import VistasCalendario from "@/components/calendario/VistasCalendario";
import PanelLista from "@/components/calendario/PanelLista";
import { ESTILO_SITUACION, type ItemAgenda, type ItemVista, type ResumenCalendario, type Situacion } from "@/components/calendario/tipos";
import { diasEntre, etiquetaPeriodo, hoy, mover, rangoDeVista, tituloDia, type Vista } from "@/components/calendario/fechas";

interface UsuarioOpcion {
  id: number;
  nombre: string;
  usuario: string;
  cargo?: string | null;
}
const etiquetaUsuario = (u: UsuarioOpcion) => (u.cargo ? `${u.nombre} (${u.cargo})` : u.nombre);

const VISTAS: Array<{ valor: Vista; texto: string }> = [
  { valor: "mes", texto: "Mes" },
  { valor: "semana", texto: "Semana" },
  { valor: "dia", texto: "Día" },
];

const CAMPOS: Array<{ valor: "plazo" | "llamada"; texto: string }> = [
  { valor: "plazo", texto: "Por plazo" },
  { valor: "llamada", texto: "Por día de llamada" },
];

const LEYENDA: Situacion[] = ["VENCIDA", "VENCE_HOY", "PROXIMA", "EN_PLAZO", "SIN_PLAZO", "RESPONDIDA"];

const desdeVista = (l: ItemVista): ItemAgenda => ({
  id: l.id,
  cut: l.cut,
  nombre: l.nombre_llamante,
  tipo: l.tipo_atencion,
  situacion: l.situacion,
  respondido: l.respondido,
  dia: l.dia,
  fecha_respuesta: l.fecha_respuesta,
  dias: l.dias,
  responsable: l.responsable,
});

// Elemento del monitor (listas del resumen) con el mismo formato que la agenda.
const desdeMonitor = (l: {
  id: number;
  cut: string;
  nombre_llamante: string;
  tipo_atencion: "LLAMADA" | "PRESENCIAL";
  fecha_respuesta: string | null;
  dias: number | null;
  situacion: Situacion;
  responsable: { nombre: string; apellido: string } | null;
}): ItemAgenda => ({
  id: l.id,
  cut: l.cut,
  nombre: l.nombre_llamante,
  tipo: l.tipo_atencion,
  situacion: l.situacion,
  respondido: false,
  dia: l.fecha_respuesta,
  fecha_respuesta: l.fecha_respuesta,
  dias: l.dias,
  responsable: l.responsable ? `${l.responsable.nombre} ${l.responsable.apellido}` : "",
});

export default function CalendarioLlamadasPagina() {
  const [vista, setVista] = useState<Vista>("mes");
  const [ancla, setAncla] = useState(() => hoy());
  const [campo, setCampo] = useState<"plazo" | "llamada">("plazo");
  const [busqueda, setBusqueda] = useState("");
  const [q, setQ] = useState("");
  const [responsable, setResponsable] = useState<number | "">("");
  const [responsableNombre, setResponsableNombre] = useState("");
  const [tipo, setTipo] = useState<"" | "LLAMADA" | "PRESENCIAL">("");
  const [incluirRespondidas, setIncluirRespondidas] = useState(true);
  const [usuarios, setUsuarios] = useState<UsuarioOpcion[]>([]);
  const [diaSeleccionado, setDiaSeleccionado] = useState<string | null>(null);
  const [grupo, setGrupo] = useState<{ situacion: string; titulo: string; subtitulo: string } | null>(null);
  const [grupoItems, setGrupoItems] = useState<ItemAgenda[] | null>(null);
  const [grupoAviso, setGrupoAviso] = useState<string | undefined>(undefined);
  const [resumen, setResumen] = useState<ResumenCalendario | null>(null);
  const [detalleId, setDetalleId] = useState<number | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setQ(busqueda.trim()), 400);
    return () => window.clearTimeout(t);
  }, [busqueda]);

  const { desde, hasta } = rangoDeVista(vista, ancla);
  const dias = useMemo(() => diasEntre(desde, hasta), [desde, hasta]);
  const filtros = useMemo<FiltrosAgenda>(
    () => ({ desde, hasta, campo, responsable, tipo, q, incluirRespondidas }),
    [desde, hasta, campo, responsable, tipo, q, incluirRespondidas]
  );
  const agenda = useAgenda(filtros);
  const items = useMemo(() => agenda.items.map(desdeVista), [agenda.items]);
  const hoyLima = agenda.hoyServidor ?? hoy();

  // Resumen global de vencimientos: se pide al entrar y cada minuto (sin pedirlo con la pestaña oculta).
  useEffect(() => {
    let vivo = true;
    const cargar = () =>
      api
        .get<ResumenCalendario>("/atenciones/calendario/resumen")
        .then((res) => vivo && setResumen(res.data))
        .catch(() => vivo && setResumen(null));
    if (!document.hidden) void cargar();
    const t = window.setInterval(() => {
      if (!document.hidden) void cargar();
    }, 60000);
    return () => {
      vivo = false;
      window.clearInterval(t);
    };
  }, []);

  const cargarResumen = useCallback(() => {
    api
      .get<ResumenCalendario>("/atenciones/calendario/resumen")
      .then((res) => setResumen(res.data))
      .catch(() => setResumen(null));
  }, []);

  // Lista de un grupo del resumen (vencidas, vencen hoy, próximas). Se pide al monitor, que ya filtra por plazo.
  useEffect(() => {
    if (!grupo) return;
    let vivo = true;
    api
      .get("/dashboard/monitor-llamadas", { params: { situacion: grupo.situacion, limit: 100 } })
      .then((res) => {
        if (!vivo) return;
        setGrupoItems((res.data.llamadas as Parameters<typeof desdeMonitor>[0][]).map(desdeMonitor));
        const total = res.data.paginacion?.total_filtrado ?? 0;
        setGrupoAviso(total > 100 ? `Se muestran las primeras 100 de ${total}. Use la búsqueda o el calendario para acotar.` : undefined);
      })
      .catch(() => {
        if (vivo) setGrupoItems([]);
      });
    return () => {
      vivo = false;
    };
  }, [grupo]);

  useEffect(() => {
    let vivo = true;
    api
      .get("/usuarios/select", { params: { limit: 10 } })
      .then((res) => vivo && setUsuarios(Array.isArray(res.data) ? res.data : []))
      .catch(() => vivo && setUsuarios([]));
    return () => {
      vivo = false;
    };
  }, []);

  const buscarUsuarios = useCallback(async (termino = "") => {
    try {
      const params: Record<string, string | number> = { limit: 10 };
      if (termino) params.filtro = termino;
      const res = await api.get("/usuarios/select", { params });
      setUsuarios(Array.isArray(res.data) ? res.data : []);
    } catch {
      setUsuarios([]);
    }
  }, []);

  const panelDia = vista !== "dia" && diaSeleccionado !== null;
  const itemsDia = diaSeleccionado ? items.filter((i) => i.dia === diaSeleccionado) : [];

  const abrirGrupo = (situacion: string, titulo: string, subtitulo: string) => {
    setDiaSeleccionado(null);
    setGrupoItems(null);
    setGrupoAviso(undefined);
    setGrupo({ situacion, titulo, subtitulo });
  };

  const elegirDia = (ymd: string) => {
    setGrupo(null);
    if (vista === "dia") {
      setAncla(ymd);
      return;
    }
    setDiaSeleccionado((actual) => (actual === ymd ? null : ymd));
  };

  const tras = () => {
    void agenda.recargar();
    void cargarResumen();
  };

  const panelAbierto = grupo !== null || panelDia;

  return (
    <>
      <PageMeta title="Calendario de llamadas | Sistema de Seguimiento" description="Agenda de vencimientos de llamadas y atenciones" />
      <div className="min-h-screen bg-gray-100 p-4 dark:bg-gray-900 md:p-6 2xl:p-8">
        <header className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white md:text-3xl">Calendario de atenciones</h1>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              {campo === "plazo" ? "Cada atención aparece en el día de su fecha límite." : "Cada atención aparece en el día en que se registró."}
            </p>
          </div>
          <Link
            to="/monitor-llamadas"
            className="inline-flex min-h-12 items-center gap-2 self-start rounded-xl border border-gray-300 bg-white px-4 text-base font-semibold text-gray-700 active:bg-gray-100 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
          >
            <ChevronLeftIcon className="h-5 w-5" /> Volver al monitor
          </Link>
        </header>

        {/* Resumen superior */}
        <section className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3" aria-label="Resumen de vencimientos">
          {[
            { situacion: "VENCIDA", titulo: "Vencidas", valor: resumen?.vencidas ?? 0, sub: "Plazo ya cumplido", estilo: ESTILO_SITUACION.VENCIDA.barra },
            { situacion: "VENCE_HOY", titulo: "Vencen hoy", valor: resumen?.vencen_hoy ?? 0, sub: "Fecha límite: hoy", estilo: ESTILO_SITUACION.VENCE_HOY.barra },
            { situacion: "PROXIMA", titulo: "Próximos vencimientos", valor: resumen?.proximas ?? 0, sub: `Próximos ${resumen?.dias_proxima ?? 5} días`, estilo: ESTILO_SITUACION.PROXIMA.barra },
          ].map((t) => (
            <button
              key={t.situacion}
              type="button"
              onClick={() => abrirGrupo(t.situacion, t.titulo, t.sub)}
              className={`flex min-h-24 items-center justify-between gap-3 rounded-2xl border-s-[6px] bg-white p-4 text-start shadow-theme-xs ring-1 ring-gray-200 active:bg-gray-50 dark:bg-gray-800 dark:ring-gray-700 ${t.estilo}`}
            >
              <div>
                <div className="text-base font-semibold text-gray-700 dark:text-gray-200">{t.titulo}</div>
                <div className="text-sm text-gray-500 dark:text-gray-400">{t.sub}</div>
              </div>
              <div className="text-4xl font-bold tabular-nums text-gray-900 dark:text-white">{t.valor}</div>
            </button>
          ))}
        </section>

        {/* Barra de herramientas */}
        <section className="mb-4 space-y-3 rounded-2xl bg-white p-4 shadow-theme-xs ring-1 ring-gray-200 dark:bg-gray-800 dark:ring-gray-700">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAncla((a) => mover(vista, a, -1))}
              aria-label="Anterior"
              className="flex h-12 w-12 items-center justify-center rounded-xl border border-gray-300 bg-white text-gray-700 active:bg-gray-100 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
            >
              <ChevronLeftIcon className="h-6 w-6" />
            </button>
            <h2 className="min-w-56 px-2 text-center text-xl font-bold capitalize text-gray-900 dark:text-white">
              {etiquetaPeriodo(vista, ancla)}
            </h2>
            <button
              type="button"
              onClick={() => setAncla((a) => mover(vista, a, 1))}
              aria-label="Siguiente"
              className="flex h-12 w-12 rotate-180 items-center justify-center rounded-xl border border-gray-300 bg-white text-gray-700 active:bg-gray-100 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
            >
              <ChevronLeftIcon className="h-6 w-6" />
            </button>
            <button
              type="button"
              onClick={() => {
                setAncla(hoy());
                setDiaSeleccionado(null);
              }}
              className="min-h-12 rounded-xl bg-brand-600 px-5 text-base font-semibold text-white active:bg-brand-700"
            >
              Hoy
            </button>
            <div className="ms-auto flex flex-wrap gap-2">
              <div className="inline-flex rounded-xl border border-gray-300 bg-white p-1 dark:border-gray-600 dark:bg-gray-800" role="group" aria-label="Vista">
                {VISTAS.map((v) => (
                  <button
                    key={v.valor}
                    type="button"
                    aria-pressed={vista === v.valor}
                    onClick={() => {
                      setVista(v.valor);
                      setDiaSeleccionado(null);
                    }}
                    className={`min-h-12 rounded-lg px-4 text-base font-semibold ${vista === v.valor ? "bg-brand-600 text-white" : "text-gray-700 dark:text-gray-200"}`}
                  >
                    {v.texto}
                  </button>
                ))}
              </div>
              <div className="inline-flex rounded-xl border border-gray-300 bg-white p-1 dark:border-gray-600 dark:bg-gray-800" role="group" aria-label="Criterio de fecha">
                {CAMPOS.map((c) => (
                  <button
                    key={c.valor}
                    type="button"
                    aria-pressed={campo === c.valor}
                    onClick={() => setCampo(c.valor)}
                    className={`min-h-12 rounded-lg px-4 text-base font-semibold ${campo === c.valor ? "bg-brand-600 text-white" : "text-gray-700 dark:text-gray-200"}`}
                  >
                    {c.texto}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-center">
            <div className="relative min-w-0 flex-1 lg:min-w-80">
              <SearchIcon className="pointer-events-none absolute start-4 top-1/2 h-6 w-6 -translate-y-1/2 text-gray-400" />
              <input
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar por CUT o nombre"
                className="min-h-12 w-full rounded-xl border border-gray-300 bg-white ps-12 pe-4 text-base focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30 dark:border-gray-600 dark:bg-gray-900 dark:text-white"
              />
            </div>
            <div className="lg:w-80">
              <SearchableSelect
                value={responsable}
                onChange={(valor) => {
                  const id = Number(valor);
                  const u = usuarios.find((x) => x.id === id);
                  setResponsable(id);
                  setResponsableNombre(u ? etiquetaUsuario(u) : "");
                }}
                options={usuarios.map((u) => ({ id: u.id, nombre: etiquetaUsuario(u) }))}
                onSearch={(t) => buscarUsuarios(t)}
                placeholder="Responsable: todos"
                selectedLabel={responsableNombre}
              />
            </div>
            <div className="inline-flex rounded-xl border border-gray-300 bg-white p-1 dark:border-gray-600 dark:bg-gray-900" role="group" aria-label="Tipo de atención">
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
                  aria-pressed={tipo === valor}
                  onClick={() => setTipo(valor)}
                  className={`min-h-12 rounded-lg px-4 text-base font-semibold ${tipo === valor ? "bg-brand-600 text-white" : "text-gray-700 dark:text-gray-200"}`}
                >
                  {texto}
                </button>
              ))}
            </div>
            <label className="flex min-h-12 items-center gap-3 rounded-xl px-2 text-base text-gray-700 dark:text-gray-200">
              <input
                type="checkbox"
                checked={incluirRespondidas}
                onChange={(e) => setIncluirRespondidas(e.target.checked)}
                className="h-6 w-6 rounded border-gray-300 text-brand-600"
              />
              Mostrar respondidas
            </label>
          </div>

          <ul className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-gray-600 dark:text-gray-300" aria-label="Leyenda">
            {LEYENDA.map((s) => (
              <li key={s} className="flex items-center gap-2">
                <span className={`h-3 w-3 rounded-full ${ESTILO_SITUACION[s].punto}`} />
                {ESTILO_SITUACION[s].texto}
              </li>
            ))}
          </ul>
        </section>

        {agenda.truncado && (
          <p className="mb-3 rounded-xl bg-warning-50 p-3 text-sm text-warning-800 dark:bg-warning-500/10 dark:text-warning-200">
            Hay demasiadas atenciones en este rango. Se muestran las primeras; acote la búsqueda o cambie de vista.
          </p>
        )}
        {agenda.error && (
          <p role="alert" className="mb-3 rounded-xl bg-error-50 p-3 text-sm text-error-700 dark:bg-error-500/10 dark:text-error-300">
            No se pudo cargar el calendario. Se reintentará automáticamente.
          </p>
        )}

        <div className={panelAbierto ? "lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start lg:gap-4" : ""}>
          <div className="min-w-0">
            {agenda.cargando && items.length === 0 ? (
              <div className="rounded-2xl bg-white p-12 text-center text-lg text-gray-500 dark:bg-gray-800 dark:text-gray-400">Cargando calendario…</div>
            ) : (
              <VistasCalendario
                vista={vista}
                ancla={ancla}
                dias={dias}
                items={items}
                hoy={hoyLima}
                diaSeleccionado={diaSeleccionado}
                onVerDia={elegirDia}
                onVerDetalle={setDetalleId}
              />
            )}
          </div>

          {grupo && (
            <PanelLista
              titulo={grupo.titulo}
              subtitulo={grupo.subtitulo}
              items={grupoItems}
              aviso={grupoAviso}
              onVerDetalle={setDetalleId}
              onCerrar={() => setGrupo(null)}
            />
          )}
          {!grupo && panelDia && diaSeleccionado && (
            <PanelLista
              titulo={tituloDia(diaSeleccionado)}
              subtitulo={`${itemsDia.length} atención${itemsDia.length === 1 ? "" : "es"}`}
              items={itemsDia}
              onVerDetalle={setDetalleId}
              onCerrar={() => setDiaSeleccionado(null)}
            />
          )}
        </div>

        {detalleId !== null && (
          <DetalleLlamadaModal llamadaId={detalleId} soloLectura permitirMarcar onClose={() => setDetalleId(null)} onCambio={tras} />
        )}
      </div>
    </>
  );
}

