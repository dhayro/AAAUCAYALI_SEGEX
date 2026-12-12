const { Op } = require('sequelize');
const sequelize = require('../config/database');
const AsignacionExpediente = require('../models/AsignacionExpediente');
const HistorialAsignacion = require('../models/HistorialAsignacion');
const Usuario = require('../models/Usuario');
const Cargo = require('../models/Cargo');
const { hoyLima, esFechaValida, sumarDiasCalendario } = require('../utils/fechas');
const { resumenPorAsignacion, aLima, estadoOperativo, esReasignada } = require('../services/estadoRespuestaService');
const { cabezaDeCadena, puedeVerCadena } = require('../services/cadenaAsignacionService');

const parseBoolean = (value) => value === true || value === 'true' || value === 1 || value === '1';

const normalizarTexto = (valor) => (valor === undefined || valor === null ? null : String(valor).trim().toUpperCase() || null);

const parsePlazo = (valor) => {
  const plazo = parseInt(valor, 10);
  if (isNaN(plazo) || plazo < 1) {
    throw new Error('El plazo debe ser un número entero mayor a 0');
  }
  return plazo;
};

const parseFecha = (valor) => {
  if (!esFechaValida(valor)) {
    throw new Error('La fecha debe tener formato YYYY-MM-DD');
  }
  return valor;
};

const includes = [
  {
    model: Usuario,
    as: 'asignado',
    attributes: ['id', 'nombre', 'apellido', 'usuario'],
    include: [{ model: Cargo, attributes: ['id', 'nombre'] }],
    required: false,
  },
  { model: Usuario, as: 'creador', attributes: ['id', 'nombre', 'apellido', 'usuario'], required: false },
  { model: Usuario, as: 'modificador', attributes: ['id', 'nombre', 'apellido', 'usuario'], required: false },
];

const obtenerConRelaciones = (id) => AsignacionExpediente.findByPk(id, { include: includes });

const PERFILES_VER_TODAS = ['admin', 'jefe', 'secretaria'];
const ESTADOS_LISTADO = ['SIN_RESPUESTA', 'POR_EVALUAR', 'RESPONDIDA', 'OBSERVADA', 'CERRADA', 'REASIGNADA'];

const estadoActual = async (asignacion) =>
  estadoOperativo(asignacion, (await resumenPorAsignacion([asignacion.id])).get(asignacion.id).estado);
const mensajeNoEditable = 'No se puede modificar una asignación que ya tiene respuestas, está reasignada o cerrada';
const puedeVerTodas = (usuario) => PERFILES_VER_TODAS.includes(usuario.perfil);
// Incluye la cadena de reasignaciones: el dueño actual ve lo que subió el anterior.
const puedeVerAsignacion = (asignacion, usuario) => puedeVerCadena(asignacion, usuario);

const validarUsuario = async (valor) => {
  const id = parseInt(valor, 10);
  if (isNaN(id)) throw new Error('El usuario asignado es obligatorio');
  const usuario = await Usuario.findByPk(id);
  if (!usuario) throw new Error('El usuario asignado no existe');
  return id;
};

exports.obtenerTodas = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const offset = (page - 1) * limit;
    const { cut, id_usuario, estado, con_prorroga, estado_prorroga } = req.query;

    const whereClause = {};
    if (cut) whereClause.cut = { [Op.like]: `%${normalizarTexto(cut)}%` };
    if (id_usuario) whereClause.id_usuario = parseInt(id_usuario, 10);
    if (!puedeVerTodas(req.user)) whereClause.id_usuario = req.user.id;
    if (estado !== undefined && estado !== '') whereClause.estado = parseBoolean(estado);
    // Base sin el filtro de prórroga: permite contar cada estado aunque la lista esté filtrada por uno.
    const whereBase = { ...whereClause };
    // Rechazos de prórroga guardados en el historial: no se pierden aunque la asignación vuelva a pedir prórroga.
    const historialRechazos = await HistorialAsignacion.findAll({
      where: { tipo: 'PRORROGA_RECHAZADA' },
      attributes: ['id_asignacion'],
      raw: true,
    });
    const rechazosPorAsignacion = {};
    historialRechazos.forEach((h) => {
      rechazosPorAsignacion[h.id_asignacion] = (rechazosPorAsignacion[h.id_asignacion] || 0) + 1;
    });
    if (parseBoolean(req.query.con_rechazo_previo)) {
      whereClause.id = { [Op.in]: [0, ...Object.keys(rechazosPorAsignacion).map(Number)] };
    }
    if (parseBoolean(con_prorroga)) whereClause.estado_prorroga = { [Op.ne]: null };
    if (estado_prorroga) whereClause.estado_prorroga = normalizarTexto(estado_prorroga);

    // Vencimiento vigente (la prórroga aceptada reemplaza al vencimiento original). Más urgente primero; sin fecha al final.
    const vencimientoVigenteSql = '(COALESCE(fecha_vencimiento_prorroga, fecha_vencimiento))';
    const orden = [
      [sequelize.literal(`${vencimientoVigenteSql} IS NULL`), 'ASC'],
      [sequelize.literal(vencimientoVigenteSql), 'ASC'],
      ['id', 'ASC'],
    ];

    // El estado de respuesta se calcula, así que se revisan todas las filas que cumplen los filtros:
    // así los contadores son reales y el filtro de estado funciona antes de paginar.
    const todas = await AsignacionExpediente.findAll({
      where: whereClause,
      attributes: ['id', 'motivo_cierre', 'id_asignacion_anterior'],
      order: orden,
      raw: true,
    });
    const resumen = await resumenPorAsignacion(todas.map((a) => a.id));
    const estadoDe = (a) => estadoOperativo(a, resumen.get(a.id).estado);
    const contadores = Object.fromEntries(ESTADOS_LISTADO.map((e) => [e, 0]));
    todas.forEach((a) => {
      contadores[estadoDe(a)] += 1;
      if (esReasignada(a)) contadores.REASIGNADA += 1;
    });

    const filtroRespuesta = normalizarTexto(req.query.estado_respuesta);
    const filtradas = filtroRespuesta
      ? todas.filter((a) => (filtroRespuesta === 'REASIGNADA' ? esReasignada(a) : estadoDe(a) === filtroRespuesta))
      : todas;
    const count = filtradas.length;
    const idsPagina = filtradas.slice(offset, offset + limit).map((a) => a.id);
    const rows = idsPagina.length
      ? await AsignacionExpediente.findAll({ where: { id: idsPagina }, include: includes, order: orden })
      : [];
    const posicion = new Map(idsPagina.map((id, i) => [id, i]));
    rows.sort((x, y) => posicion.get(x.id) - posicion.get(y.id));

    const filasProrroga = await AsignacionExpediente.findAll({
      where: whereBase,
      attributes: ['id', 'estado_prorroga'],
      raw: true,
    });
    const contadoresProrroga = { PENDIENTE: 0, ACEPTADA: 0, RECHAZADA: 0, CON_RECHAZO_PREVIO: 0 };
    filasProrroga.forEach((f) => {
      if (contadoresProrroga[f.estado_prorroga] !== undefined) contadoresProrroga[f.estado_prorroga] += 1;
      if (rechazosPorAsignacion[f.id]) contadoresProrroga.CON_RECHAZO_PREVIO += 1;
    });

    res.json({
      contadores,
      contadores_prorroga: contadoresProrroga,
      asignaciones: rows.map((a) => {
        const r = resumen.get(a.id);
        const evaluacion = r.evaluacion && { ...r.evaluacion, fecha_evaluacion: aLima(r.evaluacion.fecha_evaluacion) };
        return {
          ...a.get({ plain: true }),
          rechazos_previos: rechazosPorAsignacion[a.id] || 0,
          respuesta: { ...r, estado: estadoDe(a), reasignada: esReasignada(a), ultima_respuesta: aLima(r.ultima_respuesta), evaluacion },
        };
      }),
      totalAsignaciones: count,
      totalPaginas: Math.ceil(count / limit),
      paginaActual: page,
    });
  } catch (error) {
    res.status(500).json({ mensaje: error.message });
  }
};

exports.obtenerPorId = async (req, res) => {
  try {
    const asignacion = await obtenerConRelaciones(req.params.id);
    if (!asignacion || !(await puedeVerAsignacion(asignacion, req.user))) {
      return res.status(404).json({ mensaje: 'Asignación no encontrada' });
    }
    res.json(asignacion);
  } catch (error) {
    res.status(500).json({ mensaje: error.message });
  }
};

exports.crear = async (req, res) => {
  try {
    const cut = normalizarTexto(req.body.cut);
    if (!cut) {
      return res.status(400).json({ mensaje: 'El CUT es obligatorio' });
    }

    const idUsuario = await validarUsuario(req.body.id_usuario);
    const plazo = parsePlazo(req.body.plazo_atencion);
    const fechaAsignacion = req.body.fecha_asignacion ? parseFecha(req.body.fecha_asignacion) : hoyLima();

    const nueva = await AsignacionExpediente.create({
      cut,
      id_expediente: null,
      id_usuario: idUsuario,
      fecha_asignacion: fechaAsignacion,
      plazo_atencion: plazo,
      fecha_vencimiento: sumarDiasCalendario(fechaAsignacion, plazo),
      observacion: normalizarTexto(req.body.observacion),
      numero_orden: normalizarTexto(req.body.numero_orden),
      estado: true,
      id_usuario_creador: req.user.id,
      id_usuario_modificador: req.user.id,
    });
    await HistorialAsignacion.create({
      id_asignacion: nueva.id,
      tipo: 'ASIGNACION_CREADA',
      plazo: plazo,
      fecha_evento: hoyLima(),
      observacion: 'Asignación creada de forma individual',
      id_usuario: req.user.id,
    });

    res.status(201).json(await obtenerConRelaciones(nueva.id));
  } catch (error) {
    res.status(400).json({ mensaje: error.message });
  }
};

const MAX_CARGA_MASIVA = 500;

// Carga masiva desde la plantilla Excel. Valida todas las filas antes de crear: si una falla, no se crea ninguna.
exports.cargaMasiva = async (req, res) => {
  try {
    const filas = Array.isArray(req.body.filas) ? req.body.filas : [];
    if (filas.length === 0) return res.status(400).json({ mensaje: 'El archivo no tiene filas para cargar' });
    if (filas.length > MAX_CARGA_MASIVA) {
      return res.status(400).json({ mensaje: `Máximo ${MAX_CARGA_MASIVA} filas por carga` });
    }

    const usuarios = await Usuario.findAll({ where: { estado: true }, attributes: ['id', 'usuario', 'nombre', 'apellido'] });
    const porLogin = new Map(usuarios.map((u) => [String(u.usuario).trim().toLowerCase(), u]));

    // CUT que ya tienen una asignación activa: se omiten de la carga.
    const cutsArchivo = [...new Set(filas.map((f) => normalizarTexto(f.cut)).filter(Boolean))];
    const asignadosPrevios = new Map();
    if (cutsArchivo.length) {
      const previas = await AsignacionExpediente.findAll({
        where: { estado: true, cut: { [Op.in]: cutsArchivo } },
        attributes: ['cut', 'id_usuario'],
        order: [['id', 'ASC']],
      });
      const nombrePorId = new Map(usuarios.map((u) => [u.id, `${u.nombre} ${u.apellido}`]));
      previas.forEach((p) => {
        const nombres = asignadosPrevios.get(p.cut) || [];
        nombres.push(nombrePorId.get(p.id_usuario) || 'otro usuario');
        asignadosPrevios.set(p.cut, nombres);
      });
    }
    const cutsEnArchivo = new Map();

    const errores = [];
    const validas = [];
    const vista = [];
    filas.forEach((f, i) => {
      const fila = i + 2; // la fila 1 del Excel es el encabezado
      const cut = normalizarTexto(f.cut);
      const login = String(f.usuario ?? '').trim().toLowerCase();
      const usuario = porLogin.get(login);
      const idUsuario = usuario?.id;
      const plazo = parseInt(f.plazo, 10);
      const fecha = f.fecha ? String(f.fecha).trim().slice(0, 10) : hoyLima();

      const problemas = [];
      if (!cut) problemas.push('CUT vacío');
      if (!idUsuario) problemas.push(`usuario "${f.usuario ?? ''}" no existe o está inactivo`);
      if (isNaN(plazo) || plazo < 1) problemas.push('el plazo debe ser un número mayor a 0');
      if (!esFechaValida(fecha)) problemas.push('la fecha debe tener formato AAAA-MM-DD');
      if (cut && cutsEnArchivo.has(cut)) problemas.push(`CUT repetido (igual que la fila ${cutsEnArchivo.get(cut)})`);
      else if (cut) cutsEnArchivo.set(cut, fila);

      vista.push({
        fila,
        cut: cut ?? '',
        id_usuario: idUsuario ?? null,
        usuario: String(f.usuario ?? '').trim(),
        nombre: usuario ? `${usuario.nombre} ${usuario.apellido}` : '',
        plazo: isNaN(plazo) ? '' : plazo,
        fecha,
        fecha_vencimiento: problemas.length || isNaN(plazo) ? '' : sumarDiasCalendario(fecha, plazo),
        observacion: normalizarTexto(f.observacion) ?? '',
        estado: problemas.length ? 'ERROR' : cut && asignadosPrevios.has(cut) ? 'AVISO' : 'LISTA',
        mensaje: problemas.length
          ? problemas.join('; ')
          : cut && asignadosPrevios.has(cut)
          ? `ya asignado a ${[...new Set(asignadosPrevios.get(cut))].join(', ')}`
          : '',
      });

      if (problemas.length) {
        errores.push({ fila, mensaje: problemas.join('; ') });
      } else {
        validas.push({
          cut,
          id_usuario: idUsuario,
          plazo_atencion: plazo,
          fecha_asignacion: fecha,
          fecha_vencimiento: sumarDiasCalendario(fecha, plazo),
          observacion: normalizarTexto(f.observacion),
          numero_orden: normalizarTexto(f.numero_orden),
        });
      }
    });

    // Vista previa: no crea nada hasta que el usuario confirme.
    if (req.body.confirmar !== true) {
      return res.json({
        vista_previa: true,
        filas: vista,
        errores,
        total: filas.length,
        listas: validas.length,
      });
    }

    if (errores.length) {
      return res.status(400).json({
        mensaje: 'Corrija las filas indicadas y vuelva a cargar el archivo. No se creó ninguna asignación.',
        errores,
      });
    }

    await sequelize.transaction(async (t) => {
      for (const v of validas) {
        const creada = await AsignacionExpediente.create(
          {
            ...v,
            id_expediente: null,
            estado: true,
            id_usuario_creador: req.user.id,
            id_usuario_modificador: req.user.id,
          },
          { transaction: t }
        );
        await HistorialAsignacion.create(
          {
            id_asignacion: creada.id,
            tipo: 'ASIGNACION_CREADA',
            plazo: v.plazo_atencion,
            fecha_evento: hoyLima(),
            observacion: 'Asignación creada por carga masiva desde Excel',
            id_usuario: req.user.id,
          },
          { transaction: t }
        );
      }
    });

    res.status(201).json({ creadas: validas.length });
  } catch (error) {
    res.status(500).json({ mensaje: error.message });
  }
};

// Asignaciones activas de un CUT, para avisar al crear una nueva.
exports.asignacionesDelCut = async (req, res) => {
  try {
    const cut = normalizarTexto(req.params.cut);
    const asignaciones = await AsignacionExpediente.findAll({
      where: { cut, estado: true },
      include: includes,
      order: [['fecha_asignacion', 'DESC']],
    });
    res.json(asignaciones);
  } catch (error) {
    res.status(500).json({ mensaje: error.message });
  }
};

exports.actualizar = async (req, res) => {
  try {
    const actual = await AsignacionExpediente.findByPk(req.params.id);
    if (!actual) {
      return res.status(404).json({ mensaje: 'Asignación no encontrada' });
    }
    if ((await estadoActual(actual)) !== 'SIN_RESPUESTA') {
      return res.status(400).json({ mensaje: mensajeNoEditable });
    }

    const cambios = { id_usuario_modificador: req.user.id };
    if (req.body.id_usuario !== undefined) cambios.id_usuario = await validarUsuario(req.body.id_usuario);
    if (req.body.observacion !== undefined) cambios.observacion = normalizarTexto(req.body.observacion);
    if (req.body.numero_orden !== undefined) cambios.numero_orden = normalizarTexto(req.body.numero_orden);

    const fechaAsignacion = req.body.fecha_asignacion !== undefined
      ? parseFecha(req.body.fecha_asignacion)
      : actual.fecha_asignacion;
    const plazo = req.body.plazo_atencion !== undefined
      ? parsePlazo(req.body.plazo_atencion)
      : actual.plazo_atencion;

    cambios.fecha_asignacion = fechaAsignacion;
    cambios.plazo_atencion = plazo;
    cambios.fecha_vencimiento = sumarDiasCalendario(fechaAsignacion, plazo);
    // La fecha vigente de prórroga se mueve con la fecha de vencimiento (misma distancia en días).
    if (actual.fecha_vencimiento_prorroga) {
      const movimiento = Math.round((Date.parse(`${String(cambios.fecha_vencimiento).slice(0, 10)}T00:00:00Z`) - Date.parse(`${String(actual.fecha_vencimiento).slice(0, 10)}T00:00:00Z`)) / 86400000);
      cambios.fecha_vencimiento_prorroga = sumarDiasCalendario(actual.fecha_vencimiento_prorroga, movimiento);
    }

    // Auditoría: cada campo que cambió queda con su valor anterior y el nuevo. Se calcula antes de actualizar.
    const detalles = [];
    const nombreDe = async (id) => {
      const u = await Usuario.findByPk(id, { attributes: ['nombre', 'apellido'] });
      return u ? `${u.nombre} ${u.apellido}` : String(id);
    };
    const fechaTexto = (valor) => String(valor).slice(0, 10);
    const textoOpcional = (valor) => (valor === null || valor === undefined || valor === '' ? '(vacío)' : String(valor));
    if (cambios.id_usuario !== undefined && cambios.id_usuario !== actual.id_usuario) {
      detalles.push(`Asignado a: ${await nombreDe(actual.id_usuario)} → ${await nombreDe(cambios.id_usuario)}`);
    }
    if (fechaTexto(fechaAsignacion) !== fechaTexto(actual.fecha_asignacion)) {
      detalles.push(`Fecha de asignación: ${fechaTexto(actual.fecha_asignacion)} → ${fechaTexto(fechaAsignacion)}`);
    }
    if (Number(plazo) !== Number(actual.plazo_atencion)) {
      detalles.push(`Plazo: ${actual.plazo_atencion} días → ${plazo} días`);
    }
    if (cambios.observacion !== undefined && cambios.observacion !== actual.observacion) {
      detalles.push(`Observación: ${textoOpcional(actual.observacion)} → ${textoOpcional(cambios.observacion)}`);
    }
    if (cambios.numero_orden !== undefined && cambios.numero_orden !== actual.numero_orden) {
      detalles.push(`Número de orden: ${textoOpcional(actual.numero_orden)} → ${textoOpcional(cambios.numero_orden)}`);
    }

    await actual.update(cambios);
    if (detalles.length > 0) {
      await HistorialAsignacion.create({
        id_asignacion: actual.id,
        tipo: 'ASIGNACION_EDITADA',
        plazo,
        fecha_evento: hoyLima(),
        observacion: detalles.join(' | '),
        id_usuario: req.user.id,
      });
    }
    res.json(await obtenerConRelaciones(actual.id));
  } catch (error) {
    res.status(400).json({ mensaje: error.message });
  }
};

const errorConEstado = (mensaje) => Object.assign(new Error(mensaje), { status: 400 });

const DIAS_PARA_PRORROGA = 5;
const diasHastaVencimiento = (fecha) =>
  Math.round((Date.parse(`${String(fecha).slice(0, 10)}T00:00:00Z`) - Date.parse(`${hoyLima()}T00:00:00Z`)) / 86400000);

// Vence en la fecha vigente: la de la última prórroga aceptada, o la original si no hay ninguna.
const vencimientoVigente = (a) => a.fecha_vencimiento_prorroga || a.fecha_vencimiento;

const solicitarProrroga = async (actual, datos, userId) => {
  if (actual.estado_prorroga === 'PENDIENTE') {
    throw errorConEstado('Ya hay una prórroga pendiente de aceptación');
  }
  const diasRestantes = diasHastaVencimiento(vencimientoVigente(actual));
  if (diasRestantes < 0) {
    throw errorConEstado('El plazo ya venció: no se puede solicitar prórroga');
  }
  if (diasRestantes > DIAS_PARA_PRORROGA) {
    throw errorConEstado(`La prórroga se puede solicitar desde ${DIAS_PARA_PRORROGA} días antes del vencimiento`);
  }

  const plazo = parsePlazo(datos.plazo_prorroga);
  const motivo = normalizarTexto(datos.motivo);
  if (!motivo) {
    throw errorConEstado('Debe indicar el motivo de la prórroga');
  }
  const hoy = hoyLima();

  await actual.update({
    fecha_prorroga: hoy,
    plazo_prorroga: plazo,
    estado_prorroga: 'PENDIENTE',
    motivo_prorroga: motivo,
    id_usuario_modificador: userId,
  });
  await HistorialAsignacion.create({
    id_asignacion: actual.id,
    tipo: 'SOLICITUD_PRORROGA',
    plazo,
    fecha_evento: hoy,
    observacion: motivo,
    id_usuario: userId,
  });
};

const aceptarProrrogaPendiente = async (actual, datos, userId) => {
  if (actual.estado_prorroga !== 'PENDIENTE') {
    throw errorConEstado('No hay una prórroga pendiente para aceptar');
  }

  const plazo = datos.plazo_prorroga !== undefined
    ? parsePlazo(datos.plazo_prorroga)
    : actual.plazo_prorroga;

  await actual.update({
    plazo_prorroga: plazo,
    estado_prorroga: 'ACEPTADA',
    fecha_vencimiento_prorroga: sumarDiasCalendario(vencimientoVigente(actual), plazo),
    id_usuario_modificador: userId,
  });
  await HistorialAsignacion.create({
    id_asignacion: actual.id,
    tipo: 'PRORROGA_ACEPTADA',
    plazo,
    fecha_evento: hoyLima(),
    observacion: normalizarTexto(datos.observacion),
    id_usuario: userId,
  });
};

const rechazarProrrogaPendiente = async (actual, datos, userId) => {
  if (actual.estado_prorroga !== 'PENDIENTE') {
    throw errorConEstado('No hay una prórroga pendiente para rechazar');
  }
  const motivo = normalizarTexto(datos.observacion);
  if (!motivo) {
    throw errorConEstado('Debe indicar el motivo del rechazo');
  }

  await actual.update({
    estado_prorroga: 'RECHAZADA',
    id_usuario_modificador: userId,
  });
  await HistorialAsignacion.create({
    id_asignacion: actual.id,
    tipo: 'PRORROGA_RECHAZADA',
    plazo: actual.plazo_prorroga,
    fecha_evento: hoyLima(),
    observacion: motivo,
    id_usuario: userId,
  });
};

const accionIndividual = (accion) => async (req, res) => {
  try {
    const actual = await AsignacionExpediente.findByPk(req.params.id);
    if (!actual) {
      return res.status(404).json({ mensaje: 'Asignación no encontrada' });
    }
    await accion(actual, req.body, req.user.id);
    res.json(await obtenerConRelaciones(actual.id));
  } catch (error) {
    res.status(error.status || 400).json({ mensaje: error.message });
  }
};

const accionMasiva = (accion) => async (req, res) => {
  const ids = Array.isArray(req.body.ids)
    ? [...new Set(req.body.ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))]
    : [];
  if (ids.length === 0) {
    return res.status(400).json({ mensaje: 'Seleccione al menos una asignación' });
  }

  const ok = [];
  const errores = [];
  for (const id of ids) {
    try {
      const actual = await AsignacionExpediente.findByPk(id);
      if (!actual) throw errorConEstado('Asignación no encontrada');
      await accion(actual, req.body, req.user.id, req.user);
      ok.push(id);
    } catch (error) {
      errores.push({ id, mensaje: error.message });
    }
  }
  res.json({ total: ids.length, ok, errores });
};

const prorrogarIndividual = accionIndividual(solicitarProrroga);
exports.prorrogar = async (req, res) => {
  const actual = await AsignacionExpediente.findByPk(req.params.id, { attributes: ['id', 'id_usuario'] });
  if (actual && !puedeVerTodas(req.user) && actual.id_usuario !== req.user.id) {
    return res.status(403).json({ mensaje: 'Solo el usuario asignado o un gestor puede solicitar la prórroga' });
  }
  return prorrogarIndividual(req, res);
};
exports.aceptarProrroga = accionIndividual(aceptarProrrogaPendiente);
exports.rechazarProrroga = accionIndividual(rechazarProrrogaPendiente);
// Cada asignación se revisa como en la prórroga individual: el dueño o un gestor.
const solicitarProrrogaPropia = async (actual, datos, userId, usuario) => {
  if (!puedeVerTodas(usuario) && actual.id_usuario !== usuario.id) {
    throw errorConEstado('Solo el usuario asignado o un gestor puede solicitar la prórroga');
  }
  return solicitarProrroga(actual, datos, userId);
};
exports.prorrogarMasivo = accionMasiva(solicitarProrrogaPropia);
exports.aceptarProrrogaMasivo = accionMasiva(aceptarProrrogaPendiente);
exports.rechazarProrrogaMasivo = accionMasiva(rechazarProrrogaPendiente);

// Reasigna la asignación a otro usuario. La fila actual se cierra para su dueño (cumplimiento hasta su última respuesta)
// y la nueva continúa la misma asignación para el nuevo usuario, con su plazo contado desde hoy.
exports.reasignar = async (req, res) => {
  try {
    const actual = await AsignacionExpediente.findByPk(req.params.id);
    if (!actual) return res.status(404).json({ mensaje: 'Asignación no encontrada' });
    if (actual.motivo_cierre || actual.id_asignacion_siguiente) {
      throw errorConEstado('Esta asignación ya fue reasignada');
    }
    if (!actual.estado) throw errorConEstado('La asignación está inactiva');
    // Gestores o el dueño de la asignación; una asignación ya aprobada (cerrada) no se reasigna.
    if (!puedeVerTodas(req.user) && actual.id_usuario !== req.user.id) {
      return res.status(403).json({ mensaje: 'Solo puede reasignar sus propias asignaciones' });
    }
    if ((await estadoActual(actual)) === 'CERRADA') throw errorConEstado('Esta asignación ya está cerrada');

    const nuevoUsuario = await validarUsuario(req.body.id_usuario);
    if (nuevoUsuario === actual.id_usuario) throw errorConEstado('La asignación ya está a cargo de ese usuario');
    const plazo = parsePlazo(req.body.plazo_atencion);
    const observacion = normalizarTexto(req.body.observacion);

    const anterior = await Usuario.findByPk(actual.id_usuario, { attributes: ['nombre', 'apellido'] });
    const nuevo = await Usuario.findByPk(nuevoUsuario, { attributes: ['nombre', 'apellido'] });
    const nombreAnterior = nombreDeUsuario(anterior);
    const nombreNuevo = nombreDeUsuario(nuevo);
    const resumen = await resumenPorAsignacion([actual.id]);
    const ultimaActividad = resumen.get(actual.id).ultima_respuesta;
    const cierreAnterior = ultimaActividad ? aLima(ultimaActividad) : 'sin respuestas';
    const fechaNueva = hoyLima();

    const nueva = await sequelize.transaction(async (t) => {
      const creada = await AsignacionExpediente.create(
        {
          cut: actual.cut,
          id_expediente: actual.id_expediente,
          id_usuario: nuevoUsuario,
          fecha_asignacion: fechaNueva,
          plazo_atencion: plazo,
          fecha_vencimiento: sumarDiasCalendario(fechaNueva, plazo),
          observacion,
          numero_orden: actual.numero_orden,
          estado: true,
          id_asignacion_anterior: actual.id,
          id_usuario_creador: req.user.id,
          id_usuario_modificador: req.user.id,
        },
        { transaction: t }
      );
      await actual.update(
        { motivo_cierre: 'REASIGNADA', id_asignacion_siguiente: creada.id, id_usuario_modificador: req.user.id },
        { transaction: t }
      );
      await HistorialAsignacion.create(
        {
          id_asignacion: actual.id,
          tipo: 'REASIGNADA',
          plazo: actual.plazo_atencion,
          fecha_evento: fechaNueva,
          observacion: `Reasignada a ${nombreNuevo}. Cumplimiento de ${nombreAnterior} hasta su última actividad: ${cierreAnterior}`,
          id_usuario: req.user.id,
        },
        { transaction: t }
      );
      await HistorialAsignacion.create(
        {
          id_asignacion: creada.id,
          tipo: 'REASIGNACION_RECIBIDA',
          plazo,
          fecha_evento: fechaNueva,
          observacion: `Continúa la asignación #${actual.id} de ${nombreAnterior}. Plazo de ${plazo} días para ${nombreNuevo} desde ${fechaNueva}`,
          id_usuario: req.user.id,
        },
        { transaction: t }
      );
      return creada;
    });

    res.status(201).json(await obtenerConRelaciones(nueva.id));
  } catch (error) {
    res.status(error.status || 400).json({ mensaje: error.message });
  }
};

const nombreDeUsuario = (u) => (u ? `${u.nombre} ${u.apellido}` : '—');

exports.obtenerHistorial = async (req, res) => {
  try {
    const asignacion = await AsignacionExpediente.findByPk(req.params.id, { attributes: ['id', 'id_usuario'] });
    if (!asignacion || !(await puedeVerAsignacion(asignacion, req.user))) {
      return res.status(404).json({ mensaje: 'Asignación no encontrada' });
    }
    const historial = await HistorialAsignacion.findAll({
      where: { id_asignacion: req.params.id },
      include: [{ model: Usuario, as: 'usuario', attributes: ['id', 'nombre', 'apellido', 'usuario'] }],
      order: [['id', 'ASC']],
    });
    res.json(historial);
  } catch (error) {
    res.status(500).json({ mensaje: error.message });
  }
};

exports.eliminar = async (req, res) => {
  try {
    const actual = await AsignacionExpediente.findByPk(req.params.id);
    if (!actual) {
      return res.status(404).json({ mensaje: 'Asignación no encontrada' });
    }
    if ((await estadoActual(actual)) !== 'SIN_RESPUESTA') {
      return res.status(400).json({ mensaje: mensajeNoEditable });
    }
    await actual.update({ estado: false, id_usuario_modificador: req.user.id });
    res.json({ mensaje: 'Asignación desactivada exitosamente' });
  } catch (error) {
    res.status(500).json({ mensaje: error.message });
  }
};
