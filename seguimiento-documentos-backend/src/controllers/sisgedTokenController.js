const SisgedToken = require('../models/SisgedToken');
const sisgedSyncService = require('../services/sisgedSyncService');
const { Op } = require('sequelize');

const MAX_LONGITUD_TOKEN = 4096;

const expiracionDelJwt = (token) => {
  try {
    const partes = String(token).trim().split('.');
    if (partes.length !== 3) return null;
    const payload = JSON.parse(Buffer.from(partes[1], 'base64url').toString('utf8'));
    return payload.exp ? new Date(payload.exp * 1000) : null;
  } catch {
    return null;
  }
};

// Nunca se devuelve el token completo: solo los últimos 4 caracteres.
const enmascarar = (token) => (token ? `••••••••${String(token).slice(-4)}` : null);

// Auditoría de operaciones administrativas. No registra el valor del token.
const auditar = (req, accion, detalle = {}) => {
  console.log('[AUDIT]', JSON.stringify({
    fecha: new Date().toISOString(),
    accion,
    usuario_id: req.user?.id ?? null,
    perfil: req.user?.perfil ?? null,
    ...detalle,
  }));
};

// Errores: se registran en el servidor; al cliente solo se envía un mensaje genérico.
const errorInterno = (res, contexto, error) => {
  console.error(`[TOKEN] ${contexto}:`, error.message);
  return res.status(500).json({ success: false, error: 'Error interno del servidor' });
};

const idValido = (valor) => {
  const n = Number(valor);
  return Number.isInteger(n) && n > 0 ? n : null;
};

exports.obtenerTokensActivos = async (req, res) => {
  try {
    const tokens = await SisgedToken.findAll({
      where: { activo: true },
      order: [['fecha_creacion', 'DESC']],
      attributes: ['id', 'fecha_vencimiento', 'dias_validez', 'notas', 'fecha_creacion']
    });

    res.status(200).json({
      success: true,
      total: tokens.length,
      data: tokens
    });
  } catch (error) {
    return errorInterno(res, 'Error obteniendo tokens', error);
  }
};

exports.agregarToken = async (req, res) => {
  try {
    const { token, fecha_vencimiento, dias_validez, notas } = req.body || {};

    if (typeof token !== 'string' || !token.trim()) {
      return res.status(400).json({ success: false, error: 'Token es requerido' });
    }
    const tokenLimpio = token.trim();
    if (tokenLimpio.length > MAX_LONGITUD_TOKEN || tokenLimpio.split('.').length !== 3) {
      return res.status(400).json({ success: false, error: 'Formato de token no válido' });
    }
    if (dias_validez !== undefined && !(Number.isInteger(dias_validez) && dias_validez >= 1 && dias_validez <= 365)) {
      return res.status(400).json({ success: false, error: 'dias_validez debe ser un entero entre 1 y 365' });
    }
    if (notas !== undefined && (typeof notas !== 'string' || notas.length > 200)) {
      return res.status(400).json({ success: false, error: 'notas debe ser texto de hasta 200 caracteres' });
    }
    const fechaManual = fecha_vencimiento ? new Date(fecha_vencimiento) : null;
    if (fecha_vencimiento && (!fechaManual || isNaN(fechaManual))) {
      return res.status(400).json({ success: false, error: 'fecha_vencimiento no válida' });
    }

    const vencimiento = expiracionDelJwt(tokenLimpio) || fechaManual;
    if (!vencimiento || isNaN(vencimiento)) {
      return res.status(400).json({ success: false, error: 'No se pudo determinar la fecha de vencimiento del token' });
    }

    // Desactivar tokens anteriores y crear el nuevo, en una sola transacción.
    const sequelize = SisgedToken.sequelize;
    const nuevoToken = await sequelize.transaction(async (t) => {
      await SisgedToken.update({ activo: false }, { where: { activo: true }, transaction: t });
      return SisgedToken.create({
        token: tokenLimpio,
        fecha_vencimiento: vencimiento,
        dias_validez: dias_validez || 30,
        activo: true,
        notas: notas || 'Token agregado manualmente'
      }, { transaction: t });
    });

    sisgedSyncService.limpiarCacheToken();
    auditar(req, 'AGREGAR_TOKEN_SISGED', { token_id: nuevoToken.id, vence: vencimiento });

    res.status(201).json({
      success: true,
      message: 'Token agregado correctamente',
      data: {
        id: nuevoToken.id,
        fecha_creacion: nuevoToken.fecha_creacion,
        fecha_vencimiento: nuevoToken.fecha_vencimiento,
        dias_validez: nuevoToken.dias_validez
      }
    });
  } catch (error) {
    return errorInterno(res, 'Error agregando token', error);
  }
};

exports.obtenerUltimoTokenActivo = async (req, res) => {
  try {
    const ahora = new Date();

    const token = await SisgedToken.findOne({
      where: { activo: true, fecha_vencimiento: { [Op.gte]: ahora } },
      order: [['fecha_creacion', 'DESC']]
    });

    if (!token) {
      return res.status(404).json({ success: false, error: 'No hay tokens activos o todos están vencidos' });
    }

    auditar(req, 'CONSULTAR_TOKEN_ACTIVO', { token_id: token.id });

    res.status(200).json({
      success: true,
      data: {
        id: token.id,
        token: enmascarar(token.token),
        fecha_vencimiento: token.fecha_vencimiento,
        dias_valido: Math.ceil((token.fecha_vencimiento - ahora) / (1000 * 60 * 60 * 24))
      }
    });
  } catch (error) {
    return errorInterno(res, 'Error obteniendo último token', error);
  }
};

exports.desactivarToken = async (req, res) => {
  try {
    const id = idValido(req.params.id);
    if (!id) {
      return res.status(400).json({ success: false, error: 'Identificador no válido' });
    }

    const existente = await SisgedToken.findByPk(id, { attributes: ['id', 'activo'] });
    if (!existente) {
      return res.status(404).json({ success: false, error: 'Token no encontrado' });
    }

    await SisgedToken.update({ activo: false }, { where: { id } });
    sisgedSyncService.limpiarCacheToken();
    auditar(req, 'DESACTIVAR_TOKEN_SISGED', { token_id: id });

    res.status(200).json({ success: true, message: 'Token desactivado' });
  } catch (error) {
    return errorInterno(res, 'Error desactivando token', error);
  }
};

exports.obtenerHistorialTokens = async (req, res) => {
  try {
    const tokens = await SisgedToken.findAll({
      order: [['fecha_creacion', 'DESC']],
      limit: 20,
      attributes: ['id', 'fecha_vencimiento', 'dias_validez', 'activo', 'notas', 'fecha_creacion']
    });

    res.status(200).json({
      success: true,
      total: tokens.length,
      data: tokens
    });
  } catch (error) {
    return errorInterno(res, 'Error obteniendo historial', error);
  }
};

exports.verificarTokenActual = async (req, res) => {
  try {
    const ahora = new Date();

    const tokenBD = await SisgedToken.findOne({
      where: { activo: true, fecha_vencimiento: { [Op.gte]: ahora } },
      order: [['fecha_creacion', 'DESC']],
      attributes: ['id', 'fecha_vencimiento', 'notas', 'fecha_creacion', 'token']
    });

    let diasValido = null;
    if (tokenBD) {
      diasValido = Math.ceil((new Date(tokenBD.fecha_vencimiento) - ahora) / (1000 * 60 * 60 * 24));
      auditar(req, 'VERIFICAR_TOKEN_ACTUAL', { token_id: tokenBD.id });
    }

    res.status(200).json({
      success: true,
      usando_token_de: tokenBD ? 'BASE DE DATOS' : 'NINGUNO',
      token_actual: tokenBD ? {
        id: tokenBD.id,
        token: enmascarar(tokenBD.token),
        fecha_vencimiento: tokenBD.fecha_vencimiento,
        dias_valido: diasValido,
        horas_valido: Math.ceil((new Date(tokenBD.fecha_vencimiento) - ahora) / (1000 * 60 * 60)),
        notas: tokenBD.notas,
        creado: tokenBD.fecha_creacion
      } : null,
      fecha_actual: ahora
    });
  } catch (error) {
    return errorInterno(res, 'Error verificando token', error);
  }
};
