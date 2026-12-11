const { Op, fn, col, literal } = require('sequelize');
const sequelize = require('../config/database');
const AsignacionExpediente = require('../models/AsignacionExpediente');
const LlamadaAdministrado = require('../models/LlamadaAdministrado');
const AccionLlamada = require('../models/AccionLlamada');
const { resumenPorAsignacion, tiempoRespuestaHoras, ESTADOS, aLima } = require('../services/estadoRespuestaService');
const { hoyLima, sumarDiasCalendario } = require('../utils/fechas');
const { DIAS_PROXIMA, SITUACIONES, diasDesde, situacionDe, condicionSituacion } = require('../utils/plazoLlamadas');
const Usuario = require('../models/Usuario');

const PERFILES_GESTION = ['admin', 'jefe', 'secretaria'];
const esGestor = (usuario) => PERFILES_GESTION.includes(usuario.perfil);

const DIAS_POR_VENCER = 5;
const PRIORIDAD_MOTIVO = {
  OBSERVADA: 0,
  VENCIDA: 1,
  LLAMADA_VENCIDA: 1,
  POR_VENCER: 2,
  LLAMADA_POR_VENCER: 2,
  POR_EVALUAR: 3,
  RESPONDIDA: 4,
  LLAMADA_SIN_RESPUESTA: 5,
};

const diasEntre = (fecha, hoy) =>
  Math.round((Date.parse(`${String(fecha).slice(0, 10)}T00:00:00Z`) - Date.parse(`${hoy}T00:00:00Z`)) / 86400000);

const vencimientoVigente = (a) => a.fecha_vencimiento_prorroga || a.fecha_vencimiento;

// Motivo por el que la asignación necesita atención de quien mira el dashboard.
const motivoDeAtencion = (fila, gestor) => {
  if (fila.estado_respuesta === ESTADOS.OBSERVADA) return 'OBSERVADA';
  if (fila.cerrada) return null;
  if (fila.dias < 0) return 'VENCIDA';
  if (fila.dias <= DIAS_POR_VENCER) return 'POR_VENCER';
  if (gestor && fila.estado_respuesta === ESTADOS.POR_EVALUAR) return 'POR_EVALUAR';
  if (gestor && fila.estado_respuesta === ESTADOS.RESPONDIDA) return 'RESPONDIDA';
  return null;
};

exports.resumen = async (req, res) => {
  try {
    const gestor = esGestor(req.user);
    const hoy = hoyLima();

    // Las asignaciones reasignadas ya no son pendientes de su dueño anterior; su cumplimiento queda en los reportes.
    const whereAsignaciones = { estado: true, motivo_cierre: null };
    if (!gestor) whereAsignaciones.id_usuario = req.user.id;
    const asignaciones = await AsignacionExpediente.findAll({
      where: whereAsignaciones,
      attributes: ['id', 'cut', 'id_usuario', 'fecha_asignacion', 'fecha_vencimiento', 'estado_prorroga', 'fecha_vencimiento_prorroga'],
      include: [{ association: 'asignado', attributes: ['id', 'nombre', 'apellido'], required: false }],
    });
    const resumen = await resumenPorAsignacion(asignaciones.map((a) => a.id));

    const filas = asignaciones.map((a) => {
      const plain = a.get({ plain: true });
      const r = resumen.get(a.id);
      const vence = vencimientoVigente(a);
      const fila = {
        id: a.id,
        cut: a.cut,
        asignado: plain.asignado ? `${plain.asignado.nombre} ${plain.asignado.apellido}` : null,
        vence,
        dias: diasEntre(vence, hoy),
        estado_prorroga: a.estado_prorroga,
        estado_respuesta: r.estado,
        cerrada: r.estado === ESTADOS.CERRADA,
        tiempo_respuesta_horas: r.estado === ESTADOS.CERRADA ? tiempoRespuestaHoras(a.fecha_asignacion, r.ultima_respuesta) : null,
      };
      return { ...fila, motivo: motivoDeAtencion(fila, gestor) };
    });

    const abiertas = filas.filter((f) => !f.cerrada);
    const cerradas = filas.filter((f) => f.cerrada);
    const tiempos = cerradas.map((f) => f.tiempo_respuesta_horas).filter((h) => h !== null);
    const contar = (estado) => filas.filter((f) => f.estado_respuesta === estado).length;

    const whereLlamadas = gestor
      ? {}
      : { [Op.or]: [{ id_responsable: req.user.id }, { id_usuario_creador: req.user.id }] };
    const llamadas = await LlamadaAdministrado.findAll({
      where: whereLlamadas,
      attributes: ['id', 'cut', 'respondido', 'fecha_respuesta'],
      include: [{ model: Usuario, as: 'responsable', attributes: ['nombre', 'apellido'], required: false }],
    });
    const idsLlamadas = llamadas.map((l) => l.id);

    // Llamadas sin respuesta cuyo plazo ya venció, o que vencen en los próximos días.
    const limiteLlamada = sumarDiasCalendario(hoy, DIAS_POR_VENCER);
    const sinResponder = llamadas.filter((l) => !l.respondido && l.fecha_respuesta);
    const llamadasVencidas = sinResponder.filter((l) => l.fecha_respuesta < hoy);
    const llamadasPorVencer = sinResponder.filter((l) => l.fecha_respuesta >= hoy && l.fecha_respuesta <= limiteLlamada);
    const itemLlamada = (l, motivo) => {
      const plain = l.get({ plain: true });
      return {
        id: `llamada-${l.id}`,
        cut: l.cut,
        asignado: plain.responsable ? `${plain.responsable.nombre} ${plain.responsable.apellido}` : null,
        vence: l.fecha_respuesta,
        dias: l.fecha_respuesta ? diasEntre(l.fecha_respuesta, hoy) : null,
        motivo,
      };
    };
    const accionesPendientes = idsLlamadas.length
      ? await AccionLlamada.count({ where: { estado: 'PENDIENTE', id_llamada: { [Op.in]: idsLlamadas } } })
      : 0;

    const itemsLlamadas = [
      ...llamadasVencidas.map((l) => itemLlamada(l, 'LLAMADA_VENCIDA')),
      ...llamadasPorVencer.map((l) => itemLlamada(l, 'LLAMADA_POR_VENCER')),
    ];
    const atencion = [...filas.filter((f) => f.motivo), ...itemsLlamadas]
      .sort((a, b) => PRIORIDAD_MOTIVO[a.motivo] - PRIORIDAD_MOTIVO[b.motivo] || (a.dias ?? 99999) - (b.dias ?? 99999))
      .slice(0, 15)
      .map(({ id, cut, asignado, vence, dias, motivo }) => ({ id, cut, asignado, vence, dias, motivo }));

    res.json({
      alcance: gestor ? 'TODOS' : 'PERSONAL',
      asignaciones: {
        abiertas: abiertas.length,
        vencidas: abiertas.filter((f) => f.dias < 0).length,
        por_vencer: abiertas.filter((f) => f.dias >= 0 && f.dias <= DIAS_POR_VENCER).length,
        prorrogas_pendientes: filas.filter((f) => f.estado_prorroga === 'PENDIENTE').length,
        cerradas: cerradas.length,
        tiempo_promedio_horas: tiempos.length
          ? Math.round((tiempos.reduce((s, h) => s + h, 0) / tiempos.length) * 10) / 10
          : null,
      },
      respuestas: {
        sin_respuesta: contar(ESTADOS.SIN_RESPUESTA),
        por_evaluar: contar(ESTADOS.POR_EVALUAR),
        respondidas: contar(ESTADOS.RESPONDIDA),
        observadas: contar(ESTADOS.OBSERVADA),
        cerradas: contar(ESTADOS.CERRADA),
      },
      llamadas: {
        total: llamadas.length,
        respondidas: llamadas.filter((l) => l.respondido).length,
        sin_respuesta: llamadas.filter((l) => !l.respondido).length,
        vencidas: llamadasVencidas.length,
        por_vencer: llamadasPorVencer.length,
        acciones_pendientes: accionesPendientes,
      },
      atencion,
    });
  } catch (error) {
    res.status(500).json({ mensaje: error.message });
  }
};

const CAMPOS_MONITOR = ['id', 'cut', 'nombre_llamante', 'telefono', 'motivo', 'tipo_atencion', 'fecha_llamada', 'fecha_respuesta'];
const INCLUDE_RESPONSABLE = [{ model: Usuario, as: 'responsable', attributes: ['id', 'nombre', 'apellido'], required: false }];

const itemMonitor = (l, hoy) => ({
  id: l.id,
  cut: l.cut,
  nombre_llamante: l.nombre_llamante,
  tipo_atencion: l.tipo_atencion,
  fecha_llamada: aLima(l.fecha_llamada),
  fecha_respuesta: l.fecha_respuesta,
  dias: l.fecha_respuesta ? diasDesde(l.fecha_respuesta, hoy) : null,
  situacion: situacionDe(l.fecha_respuesta, hoy),
  responsable: l.get({ plain: true }).responsable,
});

// Alertas globales: NO dependen de búsqueda ni filtros, para que el aviso sonoro sea igual para todos.
// Solo llamadas sin respuesta. Los totales son reales; las listas tienen un tope.
const alertasGlobales = async (hoy) => {
  const consulta = (situacion, tope) =>
    LlamadaAdministrado.findAndCountAll({
      where: { [Op.and]: [{ respondido: false }, condicionSituacion(situacion, hoy)] },
      attributes: CAMPOS_MONITOR,
      include: INCLUDE_RESPONSABLE,
      order: [['fecha_respuesta', 'ASC'], ['id', 'ASC']],
      limit: tope,
      distinct: true,
    });
  const [vencidas, venceHoy, proximas] = await Promise.all([
    consulta('VENCIDA', 200),
    consulta('VENCE_HOY', 200),
    consulta('PROXIMA', 50),
  ]);
  const bloque = (r) => ({ total: r.count, items: r.rows.map((l) => itemMonitor(l, hoy)) });
  return { vencidas: bloque(vencidas), vencen_hoy: bloque(venceHoy), proximas: bloque(proximas) };
};

// Llamadas registradas después de un marcador (id). Sin filtros: cualquiera con sesión debe enterarse.
const nuevasDesde = async (desdeId, hoy) => {
  if (!Number.isInteger(desdeId) || desdeId < 0) return [];
  const rows = await LlamadaAdministrado.findAll({
    where: { respondido: false, id: { [Op.gt]: desdeId } },
    attributes: CAMPOS_MONITOR,
    include: INCLUDE_RESPONSABLE,
    order: [['id', 'ASC']],
    limit: 20,
  });
  return rows.map((l) => ({ ...itemMonitor(l, hoy), fecha_registro: aLima(l.fecha_llamada) }));
};

// Monitor de llamadas: filtros, orden, paginación y conteos se resuelven en la base de datos.
// Alcance: visible para cualquier usuario con sesión (política de lectura vigente, sin cambios).
const TAMANIO_MAX_MONITOR = 100;
const SITUACIONES_MONITOR = ['VENCIDA', 'VENCE_HOY', 'PROXIMA', 'EN_PLAZO', 'SIN_PLAZO'];

exports.monitorLlamadas = async (req, res) => {
  try {
    const hoy = hoyLima();
    const { q, responsable, tipo, situacion } = req.query;
    const pagina = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const tamanio = Math.min(Math.max(parseInt(req.query.limit, 10) || 25, 1), TAMANIO_MAX_MONITOR);

    // Filtros de búsqueda: también alimentan los indicadores, para que coincidan con lo visible.
    const filtros = [{ respondido: false }];
    if (tipo === 'LLAMADA' || tipo === 'PRESENCIAL') filtros.push({ tipo_atencion: tipo });
    if (q && String(q).trim()) {
      const like = { [Op.like]: `%${String(q).trim().toUpperCase()}%` };
      filtros.push({ [Op.or]: [{ cut: like }, { nombre_llamante: like }] });
    }
    if (responsable && !isNaN(parseInt(responsable, 10))) {
      filtros.push({ id_responsable: parseInt(responsable, 10) });
    }

    // Indicadores: una sola consulta agregada sobre los filtros de búsqueda (sin la situación elegida).
    const escapar = (valor) => sequelize.escape(valor);
    const caso = (condicion) => fn('SUM', literal(`CASE WHEN ${condicion} THEN 1 ELSE 0 END`));
    const fila = await LlamadaAdministrado.findOne({
      attributes: [
        [fn('COUNT', col('id')), 'total'],
        [caso(`fecha_respuesta < ${escapar(hoy)}`), 'vencidas'],
        [caso(`fecha_respuesta = ${escapar(hoy)}`), 'vencen_hoy'],
        [caso(`fecha_respuesta > ${escapar(hoy)} AND fecha_respuesta <= ${escapar(sumarDiasCalendario(hoy, DIAS_PROXIMA))}`), 'proximas'],
        [caso(`fecha_respuesta > ${escapar(sumarDiasCalendario(hoy, DIAS_PROXIMA))}`), 'en_plazo'],
        [caso('fecha_respuesta IS NULL'), 'sin_plazo'],
      ],
      where: { [Op.and]: filtros },
      raw: true,
    });
    const num = (v) => Number(v) || 0;
    const resumen = {
      total: num(fila.total),
      vencidas: num(fila.vencidas),
      vencen_hoy: num(fila.vencen_hoy),
      proximas: num(fila.proximas),
      // Compatibilidad: "por vencer" agrupa vence hoy y próximas.
      por_vencer: num(fila.vencen_hoy) + num(fila.proximas),
      en_plazo: num(fila.en_plazo),
      sin_plazo: num(fila.sin_plazo),
    };

    // Lista de la página: el filtro de situación se aplica solo aquí.
    const condiciones = [...filtros];
    if (SITUACIONES_MONITOR.includes(situacion)) condiciones.push(condicionSituacion(situacion, hoy));

    const { count, rows } = await LlamadaAdministrado.findAndCountAll({
      where: { [Op.and]: condiciones },
      attributes: ['id', 'cut', 'nombre_llamante', 'telefono', 'motivo', 'tipo_atencion', 'fecha_llamada', 'fecha_respuesta'],
      include: [{ model: Usuario, as: 'responsable', attributes: ['id', 'nombre', 'apellido'], required: false }],
      // Plazo más cercano primero; sin plazo al final; desempate por id.
      order: [[literal('fecha_respuesta IS NULL'), 'ASC'], ['fecha_respuesta', 'ASC'], ['id', 'ASC']],
      limit: tamanio,
      offset: (pagina - 1) * tamanio,
      distinct: true,
    });

    // Datos solo de la página: acciones pendientes y llamadas del mismo CUT.
    const ids = rows.map((r) => r.id);
    const cuts = [...new Set(rows.map((r) => r.cut))];
    const pendientesPorLlamada = {};
    if (ids.length) {
      const pendientes = await AccionLlamada.findAll({
        attributes: ['id_llamada'],
        where: { estado: 'PENDIENTE', id_llamada: { [Op.in]: ids } },
        raw: true,
      });
      pendientes.forEach((a) => {
        pendientesPorLlamada[a.id_llamada] = (pendientesPorLlamada[a.id_llamada] || 0) + 1;
      });
    }
    const porCut = {};
    const presencialesPorCut = {};
    if (cuts.length) {
      const delCut = await LlamadaAdministrado.findAll({
        attributes: ['cut', 'tipo_atencion'],
        where: { cut: { [Op.in]: cuts } },
        raw: true,
      });
      delCut.forEach((f) => {
        porCut[f.cut] = (porCut[f.cut] || 0) + 1;
        if (f.tipo_atencion === 'PRESENCIAL') presencialesPorCut[f.cut] = (presencialesPorCut[f.cut] || 0) + 1;
      });
    }

    const llamadas = rows.map((l) => {
      const plain = l.get({ plain: true });
      return {
        id: l.id,
        cut: l.cut,
        nombre_llamante: l.nombre_llamante,
        tipo_atencion: l.tipo_atencion,
        telefono: l.telefono,
        motivo: l.motivo,
        fecha_llamada: aLima(l.fecha_llamada),
        fecha_respuesta: l.fecha_respuesta,
        dias: l.fecha_respuesta ? diasDesde(l.fecha_respuesta, hoy) : null,
        situacion: situacionDe(l.fecha_respuesta, hoy),
        responsable: plain.responsable,
        acciones_pendientes: pendientesPorLlamada[l.id] || 0,
        total_del_cut: porCut[l.cut] || 1,
        presenciales_del_cut: presencialesPorCut[l.cut] || 0,
      };
    });

    // Marcador para detectar llamadas nuevas: el id más alto registrado (con o sin respuesta).
    const ultima = await LlamadaAdministrado.findOne({ attributes: ['id'], order: [['id', 'DESC']], raw: true });
    const desdeId = parseInt(req.query.desde_id, 10);
    const [alertas, nuevas] = await Promise.all([alertasGlobales(hoy), nuevasDesde(desdeId, hoy)]);

    res.json({
      resumen,
      llamadas,
      paginacion: {
        pagina,
        tamanio,
        total_filtrado: count,
        total_paginas: Math.max(Math.ceil(count / tamanio), 1),
      },
      alertas,
      nuevas,
      max_id: ultima ? ultima.id : 0,
      generado_en: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[monitor-llamadas]', error);
    res.status(500).json({ mensaje: 'No se pudo cargar el monitor de llamadas' });
  }
};
