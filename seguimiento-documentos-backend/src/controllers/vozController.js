const path = require('path');
const vozService = require('../services/vozService');
const campanaService = require('../services/campanaService');
const LlamadaAdministrado = require('../models/LlamadaAdministrado');
const Usuario = require('../models/Usuario');

const INCLUDE_RESPONSABLE = [{ model: Usuario, as: 'responsable', attributes: ['nombre', 'apellido'], required: false }];

const enviarArchivo = async (texto, res) => {
  const archivo = await vozService.audioDeTexto(texto);
  res.set('Content-Type', 'audio/wav');
  res.set('Cache-Control', 'private, max-age=86400');
  res.sendFile(path.resolve(archivo));
};

const errorVoz = (res, error) => {
  console.error('[VOZ] Error al generar audio:', error.message);
  const status = error.status || 500;
  res.status(status).json({ mensaje: status === 503 ? 'Voz no disponible' : status === 504 ? 'La generación de voz tardó demasiado' : 'No se pudo generar el audio' });
};

// GET /api/dashboard/monitor-llamadas/voz/:codigo (requiere sesión; :codigo es el id de la llamada)
// Lee CUT, responsable asignado y motivo desde la base. No se lee el nombre de quien llama.
exports.audioNuevaLlamada = async (req, res) => {
  const id = vozService.validarCodigo(req.params.codigo);
  if (!id) return res.status(400).json({ mensaje: 'Identificador de llamada inválido' });
  try {
    const llamada = await LlamadaAdministrado.findByPk(id, { attributes: ['id', 'cut', 'motivo'], include: INCLUDE_RESPONSABLE });
    if (!llamada) return res.status(404).json({ mensaje: 'Llamada no encontrada' });
    const r = llamada.responsable;
    await enviarArchivo(vozService.construirTexto({
      cut: llamada.cut,
      asignado: r ? `${r.nombre} ${r.apellido}` : null,
      motivo: llamada.motivo,
    }), res);
  } catch (error) {
    errorVoz(res, error);
  }
};

// POST /api/atenciones/llamadas/:id/campana (requiere sesión). Envía el aviso temporal al monitor.
exports.enviarCampana = async (req, res) => {
  const id = vozService.validarCodigo(req.params.id);
  if (!id) return res.status(400).json({ mensaje: 'Identificador de llamada inválido' });
  try {
    const llamada = await LlamadaAdministrado.findByPk(id, { attributes: ['id', 'cut', 'nombre_llamante', 'tipo_atencion', 'motivo', 'fecha_llamada', 'fecha_respuesta', 'respondido'], include: INCLUDE_RESPONSABLE });
    if (!llamada) return res.status(404).json({ mensaje: 'Llamada no encontrada' });
    const aviso = campanaService.publicar(llamada.get({ plain: true }), llamada.responsable);
    res.status(201).json({ id: aviso.id, mensaje: 'Enviada al monitor' });
  } catch (error) {
    console.error('[CAMPANA] Error:', error.message);
    res.status(500).json({ mensaje: 'No se pudo enviar al monitor' });
  }
};

// GET /api/dashboard/monitor-llamadas/avisos?desde=N (requiere sesión)
exports.avisosCampana = (req, res) => {
  const desde = Number.parseInt(req.query.desde, 10) || 0;
  res.json({ avisos: campanaService.desde(desde) });
};

// GET /api/dashboard/monitor-llamadas/alerta/:id/voz (requiere sesión)
// Alerta de plazo (vencida, vence hoy, próxima): el estado se calcula en el servidor, no se toma del navegador.
exports.audioAlertaPlazo = async (req, res) => {
  const id = vozService.validarCodigo(req.params.id);
  if (!id) return res.status(400).json({ mensaje: 'Identificador de llamada inválido' });
  try {
    const llamada = await LlamadaAdministrado.findByPk(id, {
      attributes: ['id', 'cut', 'motivo', 'fecha_llamada', 'fecha_respuesta', 'respondido'],
      include: INCLUDE_RESPONSABLE,
    });
    if (!llamada) return res.status(404).json({ mensaje: 'Llamada no encontrada' });
    const texto = campanaService.construirTextoCampana(llamada.get({ plain: true }), llamada.responsable, 'Alerta de plazo');
    await enviarArchivo(texto, res);
  } catch (error) {
    errorVoz(res, error);
  }
};

// GET /api/dashboard/monitor-llamadas/recordatorio/:id/voz (requiere sesión)
// Recordatorio de la campana: CUT, asignado, fecha, estado del plazo y motivo, leídos desde la base de datos.
exports.audioRecordatorio = async (req, res) => {
  const id = vozService.validarCodigo(req.params.id);
  if (!id) return res.status(400).json({ mensaje: 'Identificador de llamada inválido' });
  try {
    const llamada = await LlamadaAdministrado.findByPk(id, {
      attributes: ['id', 'cut', 'motivo', 'fecha_llamada', 'fecha_respuesta', 'respondido'],
      include: INCLUDE_RESPONSABLE,
    });
    if (!llamada) return res.status(404).json({ mensaje: 'Llamada no encontrada' });
    const texto = campanaService.construirTextoCampana(llamada.get({ plain: true }), llamada.responsable, 'Recordatorio');
    await enviarArchivo(texto, res);
  } catch (error) {
    errorVoz(res, error);
  }
};
