import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import PageMeta from "@/components/common/PageMeta";
import DetalleLlamadaModal from "@/components/atencion/DetalleLlamadaModal";
import SearchableSelect from "@/components/form/SearchableSelect";
import { SearchIcon } from "@/icons";
import api from "@/utils/api";
import Carrusel from "@/components/monitor/Carrusel";
import TarjetaLlamada from "@/components/monitor/TarjetaLlamada";
import Indicadores from "@/components/monitor/Indicadores";
import PanelAlertas from "@/components/monitor/PanelAlertas";
import ProximosVencimientos from "@/components/monitor/ProximosVencimientos";
import TablaLlamadas from "@/components/monitor/TablaLlamadas";
import AvisosNuevas, { type AvisoNueva } from "@/components/monitor/AvisosNuevas";
import { useMonitorLlamadas, type FiltrosMonitor } from "@/components/monitor/useMonitorLlamadas";
import type { LlamadaBase, RespuestaMonitor } from "@/components/monitor/tipos";
import { claveAlerta, horaLima } from "@/components/monitor/presentacion";
import {
  desbloquearAudio,
  cerrarAudio,
  latirLiderazgo,
  reclamarLiderazgo,
  avisarNuevaLlamada,
  avisarCampana,
  avisarAlertaVoz,
  intervaloLatido,
  type ResultadoSonido,
} from "@/components/monitor/sonido";
import {
  guardarAvanceCarrusel,
  guardarNotificadas,
  guardarPreferenciasSonido,
  guardarVistas,
  hayNotificadasGuardadas,
  leerAvanceCarrusel,
  leerNotificadas,
  leerPreferenciasSonido,
  leerVistas,
  type PreferenciasSonido,
} from "@/components/monitor/persistencia";

interface UsuarioOpcion {
  id: number;
  nombre: string;
  usuario: string;
  cargo?: string | null;
}

const etiquetaUsuario = (u: UsuarioOpcion) => (u.cargo ? `${u.nombre} (${u.cargo})` : u.nombre);

const TAMANIO_TARJETAS = 12;
const TAMANIO_TABLA = 25;
const TOPE_NUEVAS_SESION = 20;
const DURACION_AVISO_MS = 12000;
const MAXIMO_AVISOS_SIMULTANEOS = 3;
const MINUTOS_SILENCIO = 15;
const AVANCES_MS = [0, 8000, 15000];

const ETIQUETA_CONEXION = {
  conectando: { texto: "Conectando…", clases: "bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-200" },
  en_linea: { texto: "En línea", clases: "bg-success-100 text-success-700 dark:bg-success-500/20 dark:text-success-300" },
  reconectando: { texto: "Reconectando…", clases: "bg-warning-100 text-warning-700 dark:bg-warning-500/20 dark:text-warning-300" },
  sin_conexion: { texto: "Sin conexión", clases: "bg-error-100 text-error-700 dark:bg-error-500/20 dark:text-error-300" },
} as const;

// Reloj propio: se actualiza cada segundo sin volver a dibujar toda la página.
function Reloj() {
  const [ahora, setAhora] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setAhora(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const fecha = ahora.toLocaleDateString("es-PE", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "America/Lima",
  });
  return (
    <div className="text-end">
      <div className="text-4xl font-bold tabular-nums text-gray-900 dark:text-white md:text-5xl">
        {horaLima(ahora, true)}
      </div>
      <div className="text-sm capitalize text-gray-600 dark:text-gray-400">{fecha} · Lima, Perú</div>
    </div>
  );
}

export default function MonitorLlamadas() {
  // Filtros
  const [busqueda, setBusqueda] = useState("");
  const [q, setQ] = useState("");
  const [responsable, setResponsable] = useState<number | "">("");
  const [responsableNombre, setResponsableNombre] = useState("");
  const [tipo, setTipo] = useState<"" | "LLAMADA" | "PRESENCIAL">("");
  const [situacion, setSituacion] = useState("");
  const [pagina, setPagina] = useState(1);
  const [usuarios, setUsuarios] = useState<UsuarioOpcion[]>([]);

  // Vista
  const [vista, setVista] = useState<"tarjetas" | "tabla">("tarjetas");
  const [modoMonitor, setModoMonitor] = useState(false);
  const [pantallaCompleta, setPantallaCompleta] = useState(false);
  const [avance, setAvance] = useState(leerAvanceCarrusel);

  // Avisos y alertas
  const [avisos, setAvisos] = useState<AvisoNueva[]>([]);
  const [nuevasSesion, setNuevasSesion] = useState<AvisoNueva["llamada"][]>([]);
  const [contadorNuevas, setContadorNuevas] = useState(0);
  const [panelAbierto, setPanelAbierto] = useState(false);
  const [vistas, setVistas] = useState<Set<string>>(() => leerVistas());
  const [version, setVersion] = useState(0);
  const [detalleId, setDetalleId] = useState<number | null>(null);

  // Sonido
  const [prefs, setPrefs] = useState<PreferenciasSonido>(leerPreferenciasSonido);
  const [audioActivo, setAudioActivo] = useState(false);
  const [audioBloqueado, setAudioBloqueado] = useState(false);

  const vistasNuevasRef = useRef<Set<number>>(new Set());
  const notificadasRef = useRef<Set<string> | null>(null);
  const primeraRespuestaRef = useRef(true);

  const tamanio = vista === "tarjetas" ? TAMANIO_TARJETAS : TAMANIO_TABLA;

  // Búsqueda con retardo: no consulta mientras la persona escribe.
  useEffect(() => {
    const t = window.setTimeout(() => {
      setQ(busqueda.trim());
      setPagina(1);
    }, 400);
    return () => window.clearTimeout(t);
  }, [busqueda]);

  const filtros = useMemo<FiltrosMonitor>(
    () => ({ q, responsable, tipo, situacion, pagina, tamanio }),
    [q, responsable, tipo, situacion, pagina, tamanio]
  );

  const registrarSonido = useCallback((resultado: ResultadoSonido) => {
    if (resultado === "bloqueado") setAudioBloqueado(true);
  }, []);

  const procesar = useCallback(
    (r: RespuestaMonitor) => {
      setVersion((v) => v + 1);

      // 1) Llamadas nuevas registradas (cualquier usuario con sesión, sin importar los filtros).
      const nuevas = r.nuevas.filter((n) => !vistasNuevasRef.current.has(n.id));
      if (nuevas.length > 0) {
        nuevas.forEach((n) => vistasNuevasRef.current.add(n.id));
        setContadorNuevas((c) => c + nuevas.length);
        setNuevasSesion((previas) => [...[...nuevas].reverse(), ...previas].slice(0, TOPE_NUEVAS_SESION));
        const recientes = nuevas.slice(-MAXIMO_AVISOS_SIMULTANEOS).map((n) => ({
          clave: `nueva-${n.id}-${Date.now()}`,
          llamada: n,
        }));
        setAvisos((previos) => [...previos, ...recientes].slice(-MAXIMO_AVISOS_SIMULTANEOS));
        recientes.forEach((a) =>
          window.setTimeout(() => setAvisos((previos) => previos.filter((x) => x.clave !== a.clave)), DURACION_AVISO_MS)
        );
        // Con voz activada se anuncia la llamada más reciente de este lote; si no, suena el tono.
        avisarNuevaLlamada(nuevas[nuevas.length - 1].id).then(registrarSonido);
      }

      // 2) Alertas de vencimiento: cada situación de cada llamada se avisa una sola vez por navegador.
      if (notificadasRef.current === null) notificadasRef.current = leerNotificadas();
      const notificadas = notificadasRef.current;
      const primera = primeraRespuestaRef.current;
      primeraRespuestaRef.current = false;
      // En un navegador nuevo, lo que ya estaba vencido se registra sin sonar ni avisar.
      const semilla = primera && !hayNotificadasGuardadas();

      const nuevasVencidas: LlamadaBase[] = [];
      const nuevasHoy: LlamadaBase[] = [];
      const nuevasProximas: LlamadaBase[] = [];
      const revisar = (items: LlamadaBase[], sit: "VENCIDA" | "VENCE_HOY" | "PROXIMA", destino: LlamadaBase[]) =>
        items.forEach((l) => {
          const clave = claveAlerta(l, sit);
          if (!notificadas.has(clave)) {
            notificadas.add(clave);
            destino.push(l);
          }
        });
      revisar(r.alertas.vencidas.items, "VENCIDA", nuevasVencidas);
      revisar(r.alertas.vencen_hoy.items, "VENCE_HOY", nuevasHoy);
      revisar(r.alertas.proximas.items, "PROXIMA", nuevasProximas);
      guardarNotificadas(notificadas);

      const total = nuevasVencidas.length + nuevasHoy.length + nuevasProximas.length;
      if (total > 0 && !semilla) {
        const partes: string[] = [];
        if (nuevasVencidas.length) partes.push(`${nuevasVencidas.length} vencida${nuevasVencidas.length === 1 ? "" : "s"}`);
        if (nuevasHoy.length) partes.push(`${nuevasHoy.length} vence${nuevasHoy.length === 1 ? "" : "n"} hoy`);
        if (nuevasProximas.length) partes.push(`${nuevasProximas.length} próxima${nuevasProximas.length === 1 ? "" : "s"}`);
        const texto = `Alertas de plazo: ${partes.join(", ")}`;
        if (nuevasVencidas.length) toast.error(texto, { duration: 10000 });
        else toast.warning(texto, { duration: 8000 });
        // La voz anuncia la alerta más urgente del lote (la primera de vencidas, luego vence hoy, luego próximas).
        const alertaPrincipal = nuevasVencidas[0] ?? nuevasHoy[0] ?? nuevasProximas[0];
        const tipoPrincipal = nuevasVencidas.length ? "vencida" : nuevasHoy.length ? "venceHoy" : "proxima";
        if (alertaPrincipal) avisarAlertaVoz(alertaPrincipal.id, tipoPrincipal).then(registrarSonido);
      }
    },
    [registrarSonido]
  );

  const { datos, estado, actualizado, cargando, refrescar } = useMonitorLlamadas(filtros, procesar);

  // Usuarios para el selector de responsable.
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

  // Reloj del silencio temporal: se refresca cada 15 s para que el botón cambie a tiempo.
  const [ahoraMs, setAhoraMs] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setAhoraMs(Date.now()), 15000);
    return () => window.clearInterval(t);
  }, []);

  // Campanas: avisos temporales enviados desde /llamadas. Se consultan cada 5 s.
  const [campanas, setCampanas] = useState<{ id: number; texto: string }[]>([]);
  const ultimaCampanaRef = useRef(0);
  const campanasInicializadasRef = useRef(false);
  useEffect(() => {
    let vivo = true;
    const consultar = async () => {
      try {
        const { data } = await api.get<{ avisos: { id: number; texto: string }[] }>("/dashboard/monitor-llamadas/avisos", {
          params: { desde: ultimaCampanaRef.current },
        });
        if (!vivo) return;
        const nuevos = data.avisos;
        const primera = !campanasInicializadasRef.current;
        campanasInicializadasRef.current = true;
        if (nuevos.length === 0) return;
        ultimaCampanaRef.current = nuevos[nuevos.length - 1].id;
        // Al abrir la página no se repiten campanas que ya estaban pendientes.
        if (primera) return;
        setCampanas((previos) => [...[...nuevos].reverse(), ...previos].slice(0, 5));
        avisarCampana(nuevos[nuevos.length - 1].id).then(registrarSonido);
      } catch {
        // Se reintenta en el siguiente ciclo.
      }
    };
    consultar();
    const t = window.setInterval(consultar, 5000);
    return () => {
      vivo = false;
      window.clearInterval(t);
    };
  }, [registrarSonido]);

  // Liderazgo de sonido entre pestañas.
  useEffect(() => {
    latirLiderazgo();
    const t = window.setInterval(latirLiderazgo, intervaloLatido);
    const alVolver = () => {
      if (!document.hidden) reclamarLiderazgo();
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, []);

  // Desbloqueo del audio con el primer gesto de la persona (el navegador lo exige).
  useEffect(() => {
    const desbloquear = async (evento: Event) => {
      // Los eventos del propio botón de sonido los gestiona el botón (evita que el desbloqueo global alterne el sonido dos veces).
      const origen = evento.target as HTMLElement | null;
      if (origen?.closest?.("[data-sonido-control]")) return;
      const ok = await desbloquearAudio();
      setAudioActivo(ok);
      if (ok) setAudioBloqueado(false);
    };
    window.addEventListener("pointerdown", desbloquear);
    window.addEventListener("keydown", desbloquear);
    return () => {
      window.removeEventListener("pointerdown", desbloquear);
      window.removeEventListener("keydown", desbloquear);
      cerrarAudio();
    };
  }, []);

  // Pantalla completa: sincroniza el botón con el estado real del navegador.
  useEffect(() => {
    const alCambiar = () => setPantallaCompleta(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", alCambiar);
    return () => document.removeEventListener("fullscreenchange", alCambiar);
  }, []);

  const alternarPantallaCompleta = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      toast.error("El navegador no permitió la pantalla completa");
    }
  };

  const cerrarAviso = useCallback((clave: string) => {
    setAvisos((previos) => previos.filter((a) => a.clave !== clave));
  }, []);

  const guardarPrefs = (nuevas: PreferenciasSonido) => {
    guardarPreferenciasSonido(nuevas);
    setPrefs(nuevas);
  };

  const silenciadoTemporal = prefs.silencioHasta !== null && ahoraMs < prefs.silencioHasta;
  const silenciado = !prefs.activo || silenciadoTemporal;
  const estadoSonido: "activo" | "silenciado" | "bloqueado" =
    audioBloqueado || !audioActivo ? "bloqueado" : silenciado ? "silenciado" : "activo";

  const alternarVoz = () => guardarPrefs({ ...prefs, voz: !prefs.voz });

  const alternarSonido = async () => {
    if (estadoSonido === "bloqueado") {
      const ok = await desbloquearAudio();
      setAudioActivo(ok);
      setAudioBloqueado(!ok);
      if (ok) guardarPrefs({ ...prefs, activo: true, silencioHasta: null });
      return;
    }
    guardarPrefs({ ...prefs, activo: !prefs.activo, silencioHasta: null });
  };

  const silenciarTemporal = () => {
    const activo = prefs.silencioHasta !== null && Date.now() < prefs.silencioHasta;
    guardarPrefs({ ...prefs, silencioHasta: activo ? null : Date.now() + MINUTOS_SILENCIO * 60000 });
  };

  const marcarVista = (clave: string) => {
    setVistas((previas) => {
      const nuevo = new Set(previas);
      nuevo.add(clave);
      guardarVistas(nuevo);
      return nuevo;
    });
  };

  const seleccionarResponsable = (valor: string | number) => {
    const id = Number(valor);
    const u = usuarios.find((x) => x.id === id);
    setResponsable(id);
    setResponsableNombre(u ? etiquetaUsuario(u) : "");
    setPagina(1);
  };

  const cambiarSituacion = (valor: string) => {
    setSituacion(valor);
    setPagina(1);
  };

  const cambiarAvance = () => {
    const i = AVANCES_MS.indexOf(avance);
    const siguiente = AVANCES_MS[(i + 1) % AVANCES_MS.length];
    setAvance(siguiente);
    guardarAvanceCarrusel(siguiente);
  };

  const filtrando = q !== "" || responsable !== "" || tipo !== "" || situacion !== "";
  const resumen = datos?.resumen ?? null;
  const alertas = datos?.alertas ?? null;
  const prioritarias = useMemo(() => {
    if (!alertas) return [] as LlamadaBase[];
    return [...alertas.vencidas.items, ...alertas.vencen_hoy.items, ...alertas.proximas.items];
  }, [alertas]);
  const conexion = ETIQUETA_CONEXION[estado];
  const paginacion = datos?.paginacion ?? null;
  const llamadas = datos?.llamadas ?? [];

  const verNuevas = () => document.getElementById("seccion-nuevas")?.scrollIntoView({ behavior: "smooth", block: "start" });
  const abrirDetalle = (id: number) => setDetalleId(id);

  return (
    <>
      <PageMeta title="Centro de monitoreo | Sistema de Seguimiento" description="Monitor de llamadas y atenciones pendientes" />
      <div className={`min-h-screen bg-gray-100 dark:bg-gray-900 ${modoMonitor ? "p-4 md:p-6" : "p-4 md:p-6 2xl:p-8"}`}>
        {/* Cabecera */}
        <header className="sticky top-0 z-30 -mx-4 mb-4 bg-gray-100/95 px-4 pb-3 pt-1 shadow-theme-xs backdrop-blur dark:bg-gray-900/95 md:-mx-6 md:px-6 2xl:-mx-8 2xl:px-8">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-bold tracking-wide text-gray-900 dark:text-white md:text-3xl 2xl:text-4xl">
                CENTRO DE MONITOREO DE ATENCIONES
              </h1>
              <span className={`rounded-full px-4 py-1.5 text-base font-bold ${conexion.clases}`} role="status">
                {conexion.texto}
              </span>
            </div>
            <Reloj />
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-sonido-control
              onClick={alternarVoz}
              aria-pressed={prefs.voz}
              title="Anuncia con voz las llamadas nuevas (requiere sonido activado)"
              className={`min-h-12 rounded-xl px-4 text-base font-semibold ${
                prefs.voz
                  ? "bg-brand-600 text-white"
                  : "bg-gray-200 text-gray-800 dark:bg-gray-700 dark:text-gray-100"
              }`}
            >
              {prefs.voz ? "Voz activada" : "Voz desactivada"}
            </button>
            <button
              type="button"
              data-sonido-control
              onClick={alternarSonido}
              aria-pressed={estadoSonido === "activo"}
              className={`min-h-12 rounded-xl px-4 text-base font-semibold ${
                estadoSonido === "activo"
                  ? "bg-brand-600 text-white"
                  : estadoSonido === "bloqueado"
                    ? "bg-warning-500 text-white"
                    : "bg-gray-200 text-gray-800 dark:bg-gray-700 dark:text-gray-100"
              }`}
            >
              {estadoSonido === "activo" && "Sonido activado"}
              {estadoSonido === "silenciado" && "Sonido silenciado"}
              {estadoSonido === "bloqueado" && "Activar sonido"}
            </button>
            {estadoSonido !== "bloqueado" && (
              <button
                type="button"
                onClick={silenciarTemporal}
                className="min-h-12 rounded-xl border border-gray-300 bg-white px-4 text-base font-semibold text-gray-700 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
              >
                {silenciadoTemporal
                  ? "Quitar silencio temporal"
                  : `Silenciar ${MINUTOS_SILENCIO} min`}
              </button>
            )}
            <button
              type="button"
              onClick={cambiarAvance}
              className="min-h-12 rounded-xl border border-gray-300 bg-white px-4 text-base font-semibold text-gray-700 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
            >
              {avance === 0 ? "Carrusel: manual" : `Carrusel: cada ${avance / 1000} s`}
            </button>
            <button
              type="button"
              onClick={refrescar}
              className="min-h-12 rounded-xl bg-brand-600 px-4 text-base font-semibold text-white active:bg-brand-700"
            >
              {cargando ? "Actualizando…" : "Actualizar"}
            </button>
            <button
              type="button"
              onClick={alternarPantallaCompleta}
              className="min-h-12 rounded-xl border border-gray-300 bg-white px-4 text-base font-semibold text-gray-700 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
            >
              {pantallaCompleta ? "Salir de pantalla completa" : "Pantalla completa"}
            </button>
            <button
              type="button"
              onClick={() => setModoMonitor((m) => !m)}
              aria-pressed={modoMonitor}
              className={`min-h-12 rounded-xl px-4 text-base font-semibold ${
                modoMonitor ? "bg-gray-900 text-white dark:bg-white dark:text-gray-900" : "border border-gray-300 bg-white text-gray-700 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
              }`}
            >
              {modoMonitor ? "Salir del modo monitor" : "Modo monitor"}
            </button>
            {!modoMonitor && (
              <>
                <Link
                  to="/calendario-llamadas"
                  className="flex min-h-12 items-center rounded-xl border border-gray-300 bg-white px-4 text-base font-semibold text-gray-700 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
                >
                  Calendario
                </Link>
                <Link
                  to="/llamadas"
                  className="flex min-h-12 items-center rounded-xl border border-gray-300 bg-white px-4 text-base font-semibold text-gray-700 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
                >
                  Control de llamadas
                </Link>
              </>
            )}
            <span className="ms-auto text-sm text-gray-600 dark:text-gray-400">
              {actualizado ? `Actualizado ${horaLima(actualizado, true)}` : "Sin datos todavía"}
            </span>
          </div>
        </header>

        {estado === "sin_conexion" && (
          <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-error-50 p-4 text-base text-error-700 ring-1 ring-error-200 dark:bg-error-500/10 dark:text-error-300 dark:ring-error-500/30">
            <span>Sin conexión con el servidor. Se reintentará automáticamente; los datos mostrados pueden estar desactualizados.</span>
            <button type="button" onClick={refrescar} className="min-h-12 rounded-xl bg-error-600 px-4 font-semibold text-white">
              Reintentar ahora
            </button>
          </div>
        )}

        {!datos && cargando && <p className="p-10 text-center text-lg text-gray-500">Cargando monitor…</p>}

        {/* Filtros: ocultos en modo monitor */}
        {!modoMonitor && (
          <section className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <SearchIcon className="pointer-events-none absolute start-4 top-1/2 h-6 w-6 -translate-y-1/2 text-gray-400" />
              <input
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar por CUT o por quien llamó"
                className="min-h-14 w-full rounded-xl border border-gray-300 bg-white ps-12 pe-12 text-lg shadow-theme-xs focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
              />
              {busqueda !== "" && (
                <button
                  type="button"
                  onClick={() => setBusqueda("")}
                  aria-label="Limpiar búsqueda"
                  className="absolute end-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-2xl text-gray-500 active:bg-gray-100 dark:text-gray-300"
                >
                  ×
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 lg:w-96">
              <div className="flex-1">
                <SearchableSelect
                  value={responsable}
                  onChange={seleccionarResponsable}
                  options={usuarios.map((u) => ({ id: u.id, nombre: etiquetaUsuario(u) }))}
                  onSearch={(termino) => buscarUsuarios(termino)}
                  placeholder="Responsable: todos · buscar persona"
                  selectedLabel={responsableNombre}
                />
              </div>
              {responsable !== "" && (
                <button
                  type="button"
                  onClick={() => {
                    setResponsable("");
                    setResponsableNombre("");
                    setPagina(1);
                  }}
                  className="min-h-14 shrink-0 rounded-xl border border-gray-300 bg-white px-4 text-base font-semibold text-gray-700 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
                >
                  Quitar
                </button>
              )}
            </div>
            <div className="inline-flex shrink-0 rounded-xl border border-gray-300 bg-white p-1 dark:border-gray-600 dark:bg-gray-800" role="group" aria-label="Tipo de atención">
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
                  onClick={() => {
                    setTipo(valor);
                    setPagina(1);
                  }}
                  className={`min-h-12 rounded-lg px-4 text-base font-semibold ${
                    tipo === valor ? "bg-brand-600 text-white" : "text-gray-700 active:bg-gray-100 dark:text-gray-200"
                  }`}
                >
                  {texto}
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Indicadores: el filtro aplicado coincide con el de la lista visible */}
        <section className="mb-6" aria-label="Indicadores">
          <Indicadores
            resumen={resumen}
            nuevasSesion={contadorNuevas}
            situacionActiva={situacion}
            onFiltrar={(s) => cambiarSituacion(s)}
            onVerNuevas={verNuevas}
          />
          {situacion && !modoMonitor && (
            <div className="mt-3 flex items-center gap-3 text-base text-gray-700 dark:text-gray-300">
              Filtro: <strong>{situacion === "VENCIDA" ? "Vencidas" : situacion === "VENCE_HOY" ? "Vencen hoy" : situacion === "PROXIMA" ? "Próximas a vencer" : "Sin plazo"}</strong>
              <button type="button" onClick={() => cambiarSituacion("")} className="min-h-11 rounded-lg bg-gray-200 px-3 font-semibold dark:bg-gray-700">
                Quitar filtro
              </button>
            </div>
          )}
        </section>

        {/* Carruseles: vista general, sin filtros de búsqueda */}
        <div className="space-y-10">
          <Carrusel
            id="seccion-prioritarias"
            titulo="Atenciones prioritarias"
            detalle="Vencidas, las que vencen hoy y las próximas a vencer. Vista general, sin filtros."
            cantidad={prioritarias.length}
            vacio="No hay atenciones vencidas ni próximas a vencer."
            autoAvanceMs={avance}
          >
            {prioritarias.map((l) => (
              <TarjetaLlamada
                key={`${l.situacion}-${l.id}`}
                llamada={l}
                onAbrir={() => abrirDetalle(l.id)}
                className="w-[min(380px,85vw)] shrink-0 snap-start"
              />
            ))}
          </Carrusel>

          <Carrusel
            id="seccion-nuevas"
            titulo="Nuevas llamadas"
            detalle="Registradas desde que esta pantalla está abierta."
            cantidad={nuevasSesion.length}
            vacio="Todavía no han entrado llamadas nuevas en esta sesión."
            autoAvanceMs={avance}
          >
            {nuevasSesion.map((l) => (
              <TarjetaLlamada
                key={`nueva-${l.id}`}
                llamada={l}
                nueva
                onAbrir={() => abrirDetalle(l.id)}
                className="w-[min(380px,85vw)] shrink-0 snap-start"
              />
            ))}
          </Carrusel>

          <ProximosVencimientos autoAvanceMs={avance} onAbrir={abrirDetalle} version={version} />
        </div>

        {/* Lista completa: se oculta en modo monitor */}
        {!modoMonitor && (
          <section className="mt-10" aria-label="Todas las atenciones pendientes">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <h2 className="text-xl font-semibold text-gray-900 dark:text-white md:text-2xl">
                Atenciones pendientes
                {paginacion && (
                  <span className="ms-2 text-base font-medium text-gray-500 dark:text-gray-400">
                    ({paginacion.total_filtrado} {filtrando ? "con los filtros elegidos" : "en total"})
                  </span>
                )}
              </h2>
              <div className="inline-flex rounded-xl border border-gray-300 bg-white p-1 dark:border-gray-600 dark:bg-gray-800" role="group" aria-label="Forma de ver la lista">
                {(
                  [
                    ["tarjetas", "Tarjetas"],
                    ["tabla", "Tabla"],
                  ] as const
                ).map(([valor, texto]) => (
                  <button
                    key={valor}
                    type="button"
                    aria-pressed={vista === valor}
                    onClick={() => {
                      setVista(valor);
                      setPagina(1);
                    }}
                    className={`min-h-12 rounded-lg px-5 text-base font-semibold ${
                      vista === valor ? "bg-brand-600 text-white" : "text-gray-700 dark:text-gray-200"
                    }`}
                  >
                    {texto}
                  </button>
                ))}
              </div>
            </div>

            {vista === "tabla" ? (
              <TablaLlamadas
                llamadas={llamadas}
                paginacion={paginacion}
                onPagina={setPagina}
                onAbrir={abrirDetalle}
                vacio={filtrando ? "Ninguna atención coincide con los filtros." : "No hay atenciones pendientes."}
              />
            ) : (
              <>
                {llamadas.length === 0 ? (
                  <div className="rounded-2xl bg-white p-10 text-center text-lg font-semibold text-success-700 shadow-theme-xs dark:bg-gray-800 dark:text-success-300">
                    {filtrando ? "Ninguna atención coincide con los filtros." : "No hay atenciones pendientes."}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
                    {llamadas.map((l) => (
                      <TarjetaLlamada key={l.id} llamada={l} onAbrir={() => abrirDetalle(l.id)} />
                    ))}
                  </div>
                )}
                {paginacion && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-theme-xs ring-1 ring-gray-200 dark:bg-gray-800 dark:ring-gray-700">
                    <div className="text-base text-gray-700 dark:text-gray-300">
                      {paginacion.total_filtrado === 0 ? (
                        "Sin registros"
                      ) : (
                        <>
                          Mostrando{" "}
                          <strong className="tabular-nums">
                            {(paginacion.pagina - 1) * paginacion.tamanio + 1}–
                            {(paginacion.pagina - 1) * paginacion.tamanio + llamadas.length}
                          </strong>{" "}
                          de <strong className="tabular-nums">{paginacion.total_filtrado}</strong> · página {paginacion.pagina} de {paginacion.total_paginas}
                        </>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setPagina((p) => Math.max(1, p - 1))}
                        disabled={paginacion.pagina <= 1}
                        className="min-h-14 min-w-32 rounded-xl border border-gray-300 bg-white px-5 text-base font-semibold text-gray-700 disabled:opacity-40 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
                      >
                        Anterior
                      </button>
                      <button
                        type="button"
                        onClick={() => setPagina((p) => p + 1)}
                        disabled={paginacion.pagina >= paginacion.total_paginas}
                        className="min-h-14 min-w-32 rounded-xl border border-gray-300 bg-white px-5 text-base font-semibold text-gray-700 disabled:opacity-40 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
                      >
                        Siguiente
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {audioBloqueado && (
          <p className="mt-6 text-center text-base text-warning-700 dark:text-warning-300">
            El navegador bloqueó el sonido. Toque la pantalla o pulse “Activar sonido” para escuchar los avisos.
          </p>
        )}
      </div>

      {campanas.length > 0 && (
        <div className="fixed right-4 top-24 z-50 w-[min(28rem,calc(100vw-2rem))] space-y-2" role="status" aria-live="polite">
          {campanas.map((c) => (
            <div
              key={c.id}
              className="flex items-start justify-between gap-3 rounded-xl border-2 border-amber-500 bg-amber-50 p-4 text-amber-900 shadow-xl dark:bg-gray-900 dark:text-amber-200"
            >
              <p className="text-base font-semibold">{c.texto}</p>
              <button
                type="button"
                onClick={() => setCampanas((p) => p.filter((x) => x.id !== c.id))}
                className="shrink-0 rounded-lg bg-white px-3 py-1 text-sm font-semibold text-amber-900 dark:bg-gray-800 dark:text-amber-200"
              >
                Cerrar
              </button>
            </div>
          ))}
        </div>
      )}
      <AvisosNuevas avisos={avisos} onAbrir={abrirDetalle} onCerrar={cerrarAviso} />

      <PanelAlertas
        alertas={alertas}
        vistas={vistas}
        abierto={panelAbierto}
        onAlternar={() => setPanelAbierto((a) => !a)}
        onMarcarVista={marcarVista}
        onAbrir={abrirDetalle}
      />

      {detalleId !== null && (
        <DetalleLlamadaModal llamadaId={detalleId} soloLectura permitirMarcar onClose={() => setDetalleId(null)} onCambio={refrescar} />
      )}
    </>
  );
}
