const { Op } = require('sequelize');
const RespuestaAsignacion = require('../models/RespuestaAsignacion');
const EvaluacionAsignacion = require('../models/EvaluacionAsignacion');
const Usuario = require('../models/Usuario');
const HistorialAsignacion = require('../models/HistorialAsignacion');

const ESTADOS = {
  SIN_RESPUESTA: 'SIN_RESPUESTA',
  POR_EVALUAR: 'POR_EVALUAR',
  OBSERVADA: 'OBSERVADA',
  RESPONDIDA: 'RESPONDIDA',
  CERRADA: 'CERRADA',
};

const PRIORIDAD_ESTADO = { POR_EVALUAR: 0, RESPONDIDA: 0, OBSERVADA: 1, SIN_RESPUESTA: 2, CERRADA: 3 };

const estadoDe = (total, evaluacion, envio) => {
  if (evaluacion?.resultado === 'APROBADA') return ESTADOS.CERRADA;
  if (!total) return ESTADOS.SIN_RESPUESTA;
  if (evaluacion?.resultado === 'OBSERVADA' || evaluacion?.resultado === 'PROYECTADA') {
    // Observada hasta que el usuario pulsa "ya respondí" después de la observación.
    return envio && envio > new Date(evaluacion.fecha_evaluacion) ? ESTADOS.RESPONDIDA : ESTADOS.OBSERVADA;
  }
  return ESTADOS.POR_EVALUAR;
};

// Devuelve un Map id_asignacion -> { total, ultima_respuesta, estado, evaluacion }
// para todas las ids pedidas (aunque no tengan respuestas).
const resumenPorAsignacion = async (ids) => {
  const resumen = new Map();
  ids.forEach((id) =>
    resumen.set(id, { total: 0, ultima_respuesta: null, estado: ESTADOS.SIN_RESPUESTA, evaluacion: null })
  );
  if (!ids.length) return resumen;

  const respuestas = await RespuestaAsignacion.findAll({
    attributes: ['id_asignacion', 'fecha_creacion'],
    where: { id_asignacion: { [Op.in]: ids } },
    raw: true,
  });
  respuestas.forEach((r) => {
    const entrada = resumen.get(r.id_asignacion);
    const fecha = new Date(r.fecha_creacion);
    entrada.total += 1;
    if (!entrada.ultima_respuesta || fecha > entrada.ultima_respuesta) entrada.ultima_respuesta = fecha;
  });

  const evaluaciones = await EvaluacionAsignacion.findAll({
    where: { id_asignacion: { [Op.in]: ids } },
    include: [{ model: Usuario, as: 'evaluador', attributes: ['id', 'nombre', 'apellido'] }],
    order: [['id', 'ASC']],
  });
  evaluaciones.forEach((e) => {
    resumen.get(e.id_asignacion).evaluacion = e.get({ plain: true });
  });

  const envios = await HistorialAsignacion.findAll({
    attributes: ['id_asignacion', 'fecha_registro'],
    where: { id_asignacion: { [Op.in]: ids }, tipo: 'RESPUESTA_ENVIADA' },
    raw: true,
  });
  envios.forEach((e) => {
    const entrada = resumen.get(e.id_asignacion);
    const fecha = new Date(e.fecha_registro);
    if (!entrada.envio || fecha > entrada.envio) entrada.envio = fecha;
  });

  resumen.forEach((entrada) => {
    entrada.estado = estadoDe(entrada.total, entrada.evaluacion, entrada.envio);
  });
  return resumen;
};

// Horas desde el inicio del día de asignación (medianoche Lima) hasta la última respuesta.
const tiempoRespuestaHoras = (fechaAsignacion, ultimaRespuesta) => {
  if (!ultimaRespuesta) return null;
  const inicio = new Date(`${String(fechaAsignacion).slice(0, 10)}T00:00:00-05:00`);
  return Math.round(((ultimaRespuesta - inicio) / 3600000) * 10) / 10;
};

// Fecha y hora de Lima (UTC-5, sin horario de verano) con el mismo formato que el resto de la API.
const aLima = (valor) => {
  if (!valor) return null;
  const fecha = new Date(valor);
  return new Date(fecha.getTime() - 5 * 3600000).toISOString().replace('T', ' ').slice(0, 19);
};

const compararFilas = (a, b) =>
  PRIORIDAD_ESTADO[a.estado] - PRIORIDAD_ESTADO[b.estado] ||
  new Date(b.ultima_respuesta) - new Date(a.ultima_respuesta);

// Estado que se muestra: la fila cerrada por reasignación queda CERRADA; las demás usan el estado de sus respuestas.
const estadoOperativo = (asignacion, estadoResumen) => (asignacion.motivo_cierre ? ESTADOS.CERRADA : estadoResumen);
// Marca aparte del estado: la fila que se cerró por reasignación y la que recibió la reasignación.
const esReasignada = (asignacion) => Boolean(asignacion.motivo_cierre || asignacion.id_asignacion_anterior);

module.exports = {
  ESTADOS,
  estadoOperativo,
  esReasignada,
  resumenPorAsignacion,
  tiempoRespuestaHoras,
  compararFilas,
  aLima,
};
