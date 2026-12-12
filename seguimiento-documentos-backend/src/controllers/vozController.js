const path = require('path');
const vozService = require('../services/vozService');
const LlamadaAdministrado = require('../models/LlamadaAdministrado');
const Usuario = require('../models/Usuario');

// GET /api/dashboard/monitor-llamadas/voz/:codigo (requiere sesión; :codigo es el id de la llamada)
// Lee CUT, responsable asignado y motivo desde la base. No se lee el nombre de quien llama.
exports.audioNuevaLlamada = async (req, res) => {
  const id = vozService.validarCodigo(req.params.codigo);
  if (!id) return res.status(400).json({ mensaje: 'Identificador de llamada inválido' });
  try {
    const llamada = await LlamadaAdministrado.findByPk(id, {
      attributes: ['id', 'cut', 'motivo'],
      include: [{ model: Usuario, as: 'responsable', attributes: ['nombre', 'apellido'], required: false }],
    });
    if (!llamada) return res.status(404).json({ mensaje: 'Llamada no encontrada' });
    const r = llamada.responsable;
    const archivo = await vozService.obtenerAudio({
      cut: llamada.cut,
      asignado: r ? `${r.nombre} ${r.apellido}` : null,
      motivo: llamada.motivo,
    });
    res.set('Content-Type', 'audio/wav');
    res.set('Cache-Control', 'private, max-age=86400');
    res.sendFile(path.resolve(archivo));
  } catch (error) {
    console.error('[VOZ] Error al generar audio:', error.message);
    const status = error.status || 500;
    res.status(status).json({ mensaje: status === 503 ? 'Voz no disponible' : status === 504 ? 'La generación de voz tardó demasiado' : 'No se pudo generar el audio' });
  }
};
