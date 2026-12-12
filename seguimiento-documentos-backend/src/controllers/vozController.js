const path = require('path');
const vozService = require('../services/vozService');

// GET /api/dashboard/monitor-llamadas/voz/:codigo (requiere sesión)
exports.audioNuevaLlamada = async (req, res) => {
  const codigo = vozService.validarCodigo(req.params.codigo);
  if (!codigo) return res.status(400).json({ mensaje: 'Código de llamada inválido' });
  try {
    const archivo = await vozService.obtenerAudio(codigo);
    res.set('Content-Type', 'audio/wav');
    res.set('Cache-Control', 'private, max-age=86400');
    res.sendFile(path.resolve(archivo));
  } catch (error) {
    console.error('[VOZ] Error al generar audio:', error.message);
    const status = error.status || 500;
    res.status(status).json({ mensaje: status === 503 ? 'Voz no disponible' : status === 504 ? 'La generación de voz tardó demasiado' : 'No se pudo generar el audio' });
  }
};
