// Campana: aviso temporal que se envía al monitor para que suene con voz.
// No se guarda en la base de datos: vive en memoria y expira solo.
const { hoyLima } = require('../utils/fechas');
const { situacionDe, diasDesde } = require('../utils/plazoLlamadas');
const { limpiar, deletrearCut } = require('./vozService');

const DURACION_MS = 15 * 60 * 1000;
const MAXIMO = 50;

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const fechaLarga = (ymd) => {
  const [a, m, d] = String(ymd).slice(0, 10).split('-').map(Number);
  return `${d} de ${MESES[m - 1]} de ${a}`;
};
const dias = (n) => `${n} día${n === 1 ? '' : 's'}`;

const estadoPlazo = (llamada, hoy) => {
  if (llamada.respondido) return 'Ya fue respondida.';
  const situacion = situacionDe(llamada.fecha_respuesta, hoy);
  if (situacion === 'SIN_PLAZO') return 'No tiene plazo asignado.';
  const d = diasDesde(llamada.fecha_respuesta, hoy);
  switch (situacion) {
    case 'VENCIDA':
      return `Vencida desde hace ${dias(-d)}, el plazo era el ${fechaLarga(llamada.fecha_respuesta)}.`;
    case 'VENCE_HOY':
      return 'Vence hoy.';
    case 'PROXIMA':
      return `Vence el ${fechaLarga(llamada.fecha_respuesta)}, en ${dias(d)}.`;
    default:
      return `En plazo hasta el ${fechaLarga(llamada.fecha_respuesta)}.`;
  }
};

// Texto que se lee en voz alta. No incluye el nombre de quien llama.
// prefijo: "Atención" para la campana o "Alerta de plazo" para las alertas del monitor.
const construirTextoCampana = (llamada, responsable, prefijo = 'Atención') => {
  const hoy = hoyLima();
  const cut = deletrearCut(limpiar(llamada.cut, 40) || 'sin CUT');
  const asignado = responsable ? limpiar(`${responsable.nombre} ${responsable.apellido}`, 80) : '';
  const motivo = limpiar(llamada.motivo, 200) || 'sin motivo';
  const fecha = fechaLarga(String(llamada.fecha_llamada).slice(0, 10));
  const parteAsignada = asignado ? `Asignada a ${asignado}.` : 'Sin responsable asignado.';
  return `${prefijo}. ${parteAsignada} CUT ${cut}. Llamada registrada el ${fecha}. ${estadoPlazo(llamada, hoy)} Motivo: ${motivo}.`;
};

const avisos = [];
let secuencia = 0;

const depurar = () => {
  const ahora = Date.now();
  while (avisos.length && avisos[0].expira < ahora) avisos.shift();
  while (avisos.length > MAXIMO) avisos.shift();
};

// Misma forma que una llamada nueva del monitor, para mostrar la misma tarjeta y leer la misma voz.
const aLima = (valor) => {
  if (!valor) return null;
  return new Date(new Date(valor).getTime() - 5 * 3600000).toISOString().replace('T', ' ').slice(0, 19);
};

const llamadaComoMonitor = (llamada, responsable) => {
  const hoy = hoyLima();
  return {
    id: llamada.id,
    cut: llamada.cut,
    nombre_llamante: llamada.nombre_llamante,
    tipo_atencion: llamada.tipo_atencion,
    fecha_llamada: aLima(llamada.fecha_llamada),
    fecha_respuesta: llamada.fecha_respuesta,
    dias: llamada.fecha_respuesta ? diasDesde(llamada.fecha_respuesta, hoy) : null,
    situacion: situacionDe(llamada.fecha_respuesta, hoy),
    responsable: responsable ? { id: responsable.id, nombre: responsable.nombre, apellido: responsable.apellido } : null,
    fecha_registro: aLima(llamada.fecha_llamada),
  };
};

const publicar = (llamada, responsable) => {
  depurar();
  const aviso = {
    id: ++secuencia,
    llamada: llamadaComoMonitor(llamada, responsable),
    creado: Date.now(),
    expira: Date.now() + DURACION_MS,
  };
  avisos.push(aviso);
  return aviso;
};

// Avisos publicados después del id indicado (para que el monitor solo reciba los nuevos).
const desde = (id) => {
  depurar();
  return avisos.filter((a) => a.id > id).map(({ id: i, llamada, creado }) => ({ id: i, llamada, creado }));
};

module.exports = { publicar, desde, construirTextoCampana, DURACION_MS };
