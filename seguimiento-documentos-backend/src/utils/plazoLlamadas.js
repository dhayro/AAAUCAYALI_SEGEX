// Única fuente de verdad para el estado de plazo de las llamadas al administrado.
// Monitor, indicadores y calendario deben usar estas reglas para no divergir.
//
// Regla: el plazo es la fecha_respuesta (DATEONLY, día calendario de Lima).
//   VENCIDA      -> fecha_respuesta < hoy
//   VENCE_HOY    -> fecha_respuesta = hoy
//   PROXIMA      -> hoy < fecha_respuesta <= hoy + DIAS_PROXIMA
//   EN_PLAZO     -> fecha_respuesta > hoy + DIAS_PROXIMA
//   SIN_PLAZO    -> fecha_respuesta IS NULL
// Solo aplica a llamadas no respondidas. Una llamada respondida o anulada no tiene situación de plazo.
// No se asigna ningún plazo por defecto: sin fecha, la llamada queda SIN_PLAZO.
// Días no laborables: NO se consideran (regla actual del sistema, pendiente de confirmación).

const { Op } = require('sequelize');
const { sumarDiasCalendario } = require('./fechas');

const DIAS_PROXIMA = 5;

const SITUACIONES = ['VENCIDA', 'VENCE_HOY', 'PROXIMA', 'EN_PLAZO', 'SIN_PLAZO'];

// Diferencia en días calendario entre un YYYY-MM-DD y hoy (YYYY-MM-DD).
const diasDesde = (fechaYMD, hoy) =>
  Math.round((Date.parse(`${String(fechaYMD).slice(0, 10)}T00:00:00Z`) - Date.parse(`${hoy}T00:00:00Z`)) / 86400000);

const situacionDe = (fechaRespuesta, hoy) => {
  if (!fechaRespuesta) return 'SIN_PLAZO';
  const dias = diasDesde(fechaRespuesta, hoy);
  if (dias < 0) return 'VENCIDA';
  if (dias === 0) return 'VENCE_HOY';
  if (dias <= DIAS_PROXIMA) return 'PROXIMA';
  return 'EN_PLAZO';
};

// Condición Sequelize equivalente a una situación. Se usa en listados, filtros y conteos.
const condicionSituacion = (situacion, hoy) => {
  const limite = sumarDiasCalendario(hoy, DIAS_PROXIMA);
  switch (situacion) {
    case 'VENCIDA':
      return { fecha_respuesta: { [Op.lt]: hoy } };
    case 'VENCE_HOY':
      return { fecha_respuesta: hoy };
    case 'PROXIMA':
      return { fecha_respuesta: { [Op.gt]: hoy, [Op.lte]: limite } };
    case 'EN_PLAZO':
      return { fecha_respuesta: { [Op.gt]: limite } };
    case 'SIN_PLAZO':
      return { fecha_respuesta: null };
    default:
      return null;
  }
};

module.exports = { DIAS_PROXIMA, SITUACIONES, diasDesde, situacionDe, condicionSituacion };
