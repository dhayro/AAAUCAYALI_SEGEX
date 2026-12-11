const SISGED_BASE_URL = 'https://sisgedpiloto.ana.gob.pe/apiRestSG/api/SISGED';
const sisgedSyncService = require('../services/sisgedSyncService');
const postmanUpdateService = require('../services/postmanUpdateService');
const { guardarTrazabilidad } = require('../services/trazabilidadService');
const { agregarUsuariosLocales } = require('../services/usuarioSisgedMapeoService');
const Usuario = require('../models/Usuario');
const { extraerCodigosDestino, esDestinoPermitido, esAdmin } = require('../services/destinosService');
const JSZip = require('jszip');
const analisisResolucionesService = require('../services/analisisResolucionesService');

// Obtener token: primero de BD, luego de Postman
async function obtenerTokenOptimizado() {
  try {
    const SisgedToken = require('../models/SisgedToken');

    if (SisgedToken) {
      const ahora = new Date();
      const tokenBD = await SisgedToken.findOne({
        where: {
          activo: true,
          fecha_vencimiento: {
            [require('sequelize').Op.gte]: ahora
          }
        },
        order: [['fecha_creacion', 'DESC']]
      });

      if (tokenBD) {
        console.log('[CONTROLLER] ✅ Usando token de BD (vencimiento:', tokenBD.fecha_vencimiento, ')');
        return tokenBD.token;
      }
    }
  } catch (error) {
    console.log('[CONTROLLER] No se pudo obtener token de BD:', error.message);
  }

  // Si no hay token en BD, obtener de Postman
  console.log('[CONTROLLER] Obteniendo token de Postman...');
  return await sisgedSyncService.obtenerToken();
}

const fetchWithTimeout = (url, options = {}, timeout = 30000) => {
  return Promise.race([
    fetch(url, options),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Timeout')), timeout)
    )
  ]);
};

// Hosts y ruta de SISGED permitidos. El proxy no acepta otros destinos (evita usarlo como relevo genérico).
const HOSTS_SISGED_PERMITIDOS = ['sisgedpiloto.ana.gob.pe', 'sisged.ana.gob.pe'];
const RUTA_SISGED_PERMITIDA = '/apiRestSG/api/SISGED';

const destinoPermitido = (texto) => {
  let url;
  try { url = new URL(String(texto)); } catch { return null; }
  if (url.protocol !== 'https:') return null;
  if (!HOSTS_SISGED_PERMITIDOS.includes(url.hostname)) return null;
  if (!url.pathname.startsWith(RUTA_SISGED_PERMITIDA)) return null;
  return url;
};

// El token de SISGED llega en la cabecera X-Sisged-Token; Authorization queda para la sesión de SEGEX.
exports.proxyRequest = async (req, res) => {
  try {
    const tokenSisged = req.headers['x-sisged-token'];
    if (typeof tokenSisged !== 'string' || !tokenSisged.trim()) {
      return res.status(400).json({ success: false, error: 'Cabecera X-Sisged-Token requerida' });
    }

    const url = destinoPermitido(req.body?.url);
    if (!url) {
      return res.status(400).json({ success: false, error: 'Destino no permitido' });
    }

    console.log('[PROXY] Consulta a SISGED', JSON.stringify({ usuario_id: req.user?.id, host: url.hostname, ruta: url.pathname }));
    const response = await fetchWithTimeout(url.toString(), {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
        'Authorization': `Bearer ${tokenSisged.trim()}`,
        'User-Agent': 'Node.js',
      },
    }, 30000);

    let data;
    try {
      data = await response.json();
    } catch (e) {
      data = await response.text();
    }
    return res.status(response.status).json({
      success: response.ok,
      statusCode: response.status,
      data,
    });
  } catch (error) {
    console.error('[PROXY] Error:', error.message);
    return res.status(502).json({
      success: false,
      error: 'No se pudo consultar SISGED',
      statusCode: 502,
    });
  }
};

exports.getTestData = async (req, res) => {
  try {
    const mockData = {
      success: true,
      statusCode: 200,
      data: [
        {
          idoc: 1,
          ncut: '187610-2026',
          asunto: 'Solicitud de información sobre proyectos',
          proced: 'SOLICITUD',
          ndoc: 'DOC-001-2026',
          usurem: 'aliaga romayna',
          ofirem: 'ANA',
          estupa: 'NO TUPA',
        },
        {
          idoc: 2,
          ncut: '187611-2026',
          asunto: 'Consulta sobre permisos',
          proced: 'CONSULTA',
          ndoc: 'DOC-002-2026',
          usurem: 'juan perez',
          ofirem: 'ANA',
          estupa: 'TUPA',
        },
      ],
    };

    res.status(200).json(mockData);
  } catch (error) {
    console.error('[TEST] Error:', error.message);
    res.status(500).json({ error: error.message });
  }
};

exports.getGeneral = async (req, res) => {
  try {
    const token = req.headers.authorization?.replace('Bearer ', '');

    if (!token) {
      return res.status(401).json({ error: 'Token requerido' });
    }

    const params = new URLSearchParams();
    params.append('CUT_MIDAGRI', req.query.CUT_MIDAGRI || '');
    params.append('NRO_DOCUMENTO', req.query.NRO_DOCUMENTO || '');
    params.append('ASUNTO', req.query.ASUNTO || '');
    params.append('ID_TIPO_DOCUMENTO', req.query.ID_TIPO_DOCUMENTO || '0');
    params.append('ID_ESTADO_DOCUMENTO', req.query.ID_ESTADO_DOCUMENTO || '0');
    params.append('ID_OFICINA', req.query.ID_OFICINA || '0');
    params.append('ID_USUARIO', req.query.ID_USUARIO || '0');
    params.append('FEC_INICIO', req.query.FEC_INICIO || '');
    params.append('FEC_FIN', req.query.FEC_FIN || '');
    params.append('NRO_CUT', req.query.NRO_CUT || '');
    params.append('NRO_TICKET', req.query.NRO_TICKET || '');
    params.append('REFERENCIA', req.query.REFERENCIA || '');
    params.append('DESTINOS', req.query.DESTINOS || '');
    params.append('USUARIO_REMITENTE', req.query.USUARIO_REMITENTE || '');
    params.append('ID_TUPA_REQUISITO', req.query.ID_TUPA_REQUISITO || '0');
    params.append('ID_TUPA', req.query.ID_TUPA || '0');
    params.append('NRO_EXPEDIENTE', req.query.NRO_EXPEDIENTE || '');
    params.append('ID_TIPO_PERSONA', req.query.ID_TIPO_PERSONA || '0');
    params.append('NRO_DOC_PERSONA', req.query.NRO_DOC_PERSONA || '');
    params.append('FLG_BORRADOR', req.query.FLG_BORRADOR || '0');
    params.append('FLG_ANEXO', req.query.FLG_ANEXO || '0');

    const url = `${SISGED_BASE_URL}/general?${params.toString()}`;
    console.log(`[GENERAL] Fetching: ${url.substring(0, 100)}...`);

    const response = await fetchWithTimeout(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
        'Authorization': `Bearer ${token}`,
        'User-Agent': 'Node.js',
      },
    }, 30000);

    console.log(`[GENERAL] Status: ${response.status}`);

    let data;
    try {
      data = await response.json();
    } catch (e) {
      data = await response.text();
    }

    return res.status(response.status).json({
      success: response.ok,
      statusCode: response.status,
      data,
    });
  } catch (error) {
    console.error('[GENERAL] Error:', error.message);
    return res.status(502).json({
      success: false,
      error: error.message || 'Error al conectar con SISGED',
      statusCode: 502,
    });
  }
};

exports.getTrazabilidad = async (req, res) => {
  try {
    const token = req.headers.authorization?.replace('Bearer ', '');

    if (!token) {
      return res.status(401).json({ error: 'Token requerido' });
    }

    const params = new URLSearchParams();
    params.append('NRO_CUT', req.query.NRO_CUT || '');
    params.append('ID_OFICINA', req.query.ID_OFICINA || '92');
    params.append('ID_USUARIO', req.query.ID_USUARIO || '860');
    params.append('ID_PERFIL', req.query.ID_PERFIL || '16');
    params.append('FLG_ANULADO', req.query.FLG_ANULADO || '1');

    const url = `${SISGED_BASE_URL}/trazabilidad?${params.toString()}`;

    const response = await fetchWithTimeout(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
        'Authorization': `Bearer ${token}`,
        'User-Agent': 'Node.js',
      },
    }, 30000);

    let data;
    try {
      data = await response.json();
    } catch (e) {
      data = await response.text();
    }

    return res.status(response.status).json({
      success: response.ok,
      statusCode: response.status,
      data,
    });
  } catch (error) {
    console.error('[TRAZABILIDAD] Error:', error.message);
    return res.status(502).json({
      success: false,
      error: error.message || 'Error al conectar con SISGED',
      statusCode: 502,
    });
  }
};

exports.sincronizar = async (req, res) => {
  console.log('[SYNC] POST /sincronizar recibido');
  console.log('[SYNC] Intentando obtener datos de SISGED...');

  try {
    const datos = await sisgedSyncService.obtenerDatosDeSISGED();
    console.log('[SYNC] Datos obtenidos exitosamente:', datos?.length || 0);

    res.status(200).json({
      success: true,
      message: 'Datos obtenidos de SISGED',
      total: datos.length,
      data: datos
    });
  } catch (error) {
    console.error('[SYNC] ERROR:', error.message);
    console.error('[SYNC] Stack:', error.stack);

    res.status(500).json({
      success: false,
      error: error.message
    });
  }
};

exports.sincronizarConParametros = async (req, res) => {
  console.log('[SYNC-PARAMS] POST /sincronizar-con-parametros recibido');

  try {
    const { params, token, endpoint } = req.body;

    console.log('[SYNC-PARAMS] Endpoint:', endpoint || 'general');
    console.log('[SYNC-PARAMS] Parámetros recibidos');
    console.log('[SYNC-PARAMS] Obteniendo datos de SISGED...');
    const datos = await sisgedSyncService.obtenerDatosDeSISGED(endpoint, params);

    if (endpoint === 'archivo') {
      console.log('[SYNC-PARAMS] ✅ Archivo obtenido');
      res.status(200).json({
        success: true,
        message: 'URL del archivo obtenida',
        pdfUrl: datos.pdfUrl
      });
    } else {
      if (endpoint === 'trazabilidad') {
        const guardados = await guardarTrazabilidad(params?.NRO_CUT, datos);
        console.log('[SYNC-PARAMS] Trazabilidad guardada:', guardados, 'documentos');
      }
      // En los movimientos se agrega el usuario del sistema que corresponde a quien envía y a quien recibe.
      let datosFinales = endpoint === 'movimientos' ? await agregarUsuariosLocales(datos) : datos;
      // Los documentos de otros destinos solo los ve el admin. SISGED devuelve la lista anidada: [[...]].
      if (endpoint === 'general' && !esAdmin(req.user) && Array.isArray(datosFinales?.[0])) {
        const lista = datosFinales[0]
          .filter((doc) => esDestinoPermitido(doc.destinos))
          .map((doc) => ({ ...doc, destino_codigos: extraerCodigosDestino(doc.destinos) }));
        datosFinales = [lista];
      }
      console.log('[SYNC-PARAMS] ✅ Completado:', datosFinales?.length || 0, 'registros');
      res.status(200).json({
        success: true,
        message: 'Parámetros actualizados en Postman y datos obtenidos',
        total: datosFinales.length,
        data: datosFinales
      });
    }
  } catch (error) {
    console.error('[SYNC-PARAMS] ERROR:', error.message);

    res.status(500).json({
      success: false,
      error: error.message
    });
  }
};

// Documentos creados en SISGED para el reporte: rango de fechas, tipo, oficina y cantidad de filas.
exports.documentosCreados = async (req, res) => {
  try {
    const { desde, hasta, tipo, oficina, filas } = req.body || {};
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(desde || '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(hasta || ''))) {
      return res.status(400).json({ mensaje: 'Indique el rango de fechas' });
    }
    if (desde > hasta) {
      return res.status(400).json({ mensaje: 'La fecha inicial no puede ser mayor que la final' });
    }
    if (tipo && !/^\d+$/.test(String(tipo))) return res.status(400).json({ mensaje: 'Tipo de documento no válido' });
    if (oficina && !/^\d+$/.test(String(oficina))) return res.status(400).json({ mensaje: 'Oficina no válida' });
    const cantidad = [15, 50, 100, 150, 300].includes(Number(filas)) ? Number(filas) : 15;
    const pagina = Math.max(1, parseInt(req.body.pagina, 10) || 1);
    const todas = req.body.todas === true;
    // Quien no es admin solo ve los documentos con un destino suyo: se filtra toda la lista y luego se pagina.
    if (!esAdmin(req.user)) {
      const todos = await sisgedSyncService.obtenerDocumentosCreados({ desde, hasta, tipo, oficina, filas: cantidad, todas: true });
      const visibles = todos.filas;
      if (todas) return res.json({ total: visibles.length, filas: visibles });
      const paginas = Math.max(1, Math.ceil(visibles.length / cantidad));
      const inicio = (pagina - 1) * cantidad;
      return res.json({ total: visibles.length, pagina, paginas, filas: visibles.slice(inicio, inicio + cantidad) });
    }
    const datos = await sisgedSyncService.obtenerDocumentosCreados({ desde, hasta, tipo, oficina, filas: cantidad, pagina, todas });
    res.json(datos);
  } catch (error) {
    res.status(500).json({ mensaje: error.message });
  }
};

// Descarga masiva: ZIP con los PDF de los documentos elegidos en el reporte (solo lectura en SEGEX).
exports.descargarDocumentos = async (req, res) => {
  const inicio = Date.now();
  try {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : [];
    console.log(`[DESCARGA] POST /documentos-creados/descargar: ${ids.length} ids`);
    if (ids.length === 0) return res.status(400).json({ mensaje: 'Seleccione al menos un documento' });
    if (ids.length > sisgedSyncService.MAX_DOCUMENTOS_DESCARGA) {
      return res.status(400).json({ mensaje: `Descargue como máximo ${sisgedSyncService.MAX_DOCUMENTOS_DESCARGA} documentos por vez` });
    }
    if (!ids.every((id) => /^\d+$/.test(id))) return res.status(400).json({ mensaje: 'Documentos no válidos' });

    // USU_CREACION de SISGED es el usuario con el que entró a SEGEX.
    const usuario = await Usuario.findByPk(req.user.id, { attributes: ['usuario'] });
    if (!usuario?.usuario) return res.status(400).json({ mensaje: 'Su usuario no tiene nombre de usuario registrado' });

    const zip = await sisgedSyncService.descargarTandaZip(ids, usuario.usuario);
    console.log(`[DESCARGA] ZIP listo: ${zip.length} bytes en ${(Date.now() - inicio) / 1000}s`);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="documentos-sisged.zip"');
    res.send(zip);
    console.log(`[DESCARGA] ZIP enviado al navegador`);
  } catch (error) {
    console.error(`[DESCARGA] Error tras ${(Date.now() - inicio) / 1000}s: ${error.message}`);
    res.status(500).json({ mensaje: error.message });
  }
};

// Resoluciones y actas de notificación (solo lectura): admin, jefe y secretaria.
exports.documentosResoluciones = async (req, res) => {
  try {
    const { desde, hasta } = req.body || {};
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(desde || '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(hasta || ''))) {
      return res.status(400).json({ mensaje: 'Indique el rango de fechas' });
    }
    if (desde > hasta) return res.status(400).json({ mensaje: 'La fecha inicial no puede ser mayor que la final' });
    const cantidad = [15, 50, 100, 150, 300].includes(Number(req.body.filas)) ? Number(req.body.filas) : 15;
    const pagina = Math.max(1, parseInt(req.body.pagina, 10) || 1);
    const todas = req.body.todas === true;

    const tipo = ['129', '173'].includes(String(req.body.tipo)) ? String(req.body.tipo) : '';
    const todos = await sisgedSyncService.obtenerDocumentosResoluciones({ desde, hasta, tipo });
    const visibles = todos;
    if (todas) return res.json({ total: visibles.length, filas: visibles });

    const paginas = Math.max(1, Math.ceil(visibles.length / cantidad));
    const inicio = (pagina - 1) * cantidad;
    res.json({ total: visibles.length, pagina, paginas, filas: visibles.slice(inicio, inicio + cantidad) });
  } catch (error) {
    res.status(500).json({ mensaje: error.message });
  }
};

exports.limpiarCache = async (req, res) => {
  try {
    sisgedSyncService.limpiarCacheToken();
    res.status(200).json({
      success: true,
      message: 'Cache de token limpiado. El próximo request obtendrá un nuevo token de Postman'
    });
  } catch (error) {
    console.error('[CACHE] Error:', error.message);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
};

exports.sincronizarPostman = async (req, res) => {
  console.log('[SYNC-POSTMAN] POST /sincronizar-postman recibido');

  try {
    const { params, token, endpoint } = req.body;

    console.log('[SYNC-POSTMAN] Actualizando Postman con endpoint:', endpoint);
    await postmanUpdateService.actualizarColeccionPostman({ params, token, endpoint });

    res.status(200).json({
      success: true,
      message: 'Postman sincronizado con los parámetros actuales'
    });
  } catch (error) {
    console.error('[SYNC-POSTMAN] Error:', error.message);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
};

exports.obtenerArchivo = async (req, res) => {
  console.log('[ARCHIVO] GET /obtener-archivo recibido');

  try {
    const { ID_DOCUMENTO, ID_USUARIO, ID_OFICINA, ID_PERFIL, FLG_TIPO, FLG_FIRMA, CODIGO_ADJUNTO } = req.query;

    if (!ID_DOCUMENTO) {
      return res.status(400).json({ error: 'ID_DOCUMENTO requerido' });
    }

    const url = `https://sisged.ana.gob.pe/SISGED/Firma/Archivo/ArchivoVer?ID_DOCUMENTO=${ID_DOCUMENTO}&ID_USUARIO=${ID_USUARIO || 1}&ID_OFICINA=${ID_OFICINA || 1}&ID_PERFIL=${ID_PERFIL || 1}&FLG_TIPO=${FLG_TIPO || 1}&FLG_FIRMA=${FLG_FIRMA || 1}&CODIGO_ADJUNTO=${CODIGO_ADJUNTO || '-'}`;

    console.log('[ARCHIVO] Obteniendo desde URL:', url.substring(0, 100) + '...');

    const token = await sisgedSyncService.obtenerToken();

    const response = await fetchWithTimeout(url, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Accept': 'application/pdf, application/octet-stream'
      }
    }, 30000);

    console.log('[ARCHIVO] Status:', response.status);

    if (!response.ok) {
      throw new Error(`SISGED respondió con error: ${response.status}`);
    }

    const buffer = await response.arrayBuffer();
    res.setHeader('Content-Type', response.headers.get('content-type') || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="documento.pdf"`);
    res.send(Buffer.from(buffer));

  } catch (error) {
    console.error('[ARCHIVO] Error:', error.message);
    res.status(502).json({
      success: false,
      error: error.message || 'Error al obtener archivo'
    });
  }
};

// Analiza los PDF de un ZIP subido (el que se descarga del reporte) y devuelve una fila por PDF.
// Trabajos de análisis de ZIP en segundo plano: el navegador consulta el avance hasta que terminan.
const trabajosAnalisis = new Map();
const RETENCION_TRABAJO_MS = 60 * 60 * 1000;

const limpiarTrabajosAnalisis = () => {
  const limite = Date.now() - RETENCION_TRABAJO_MS;
  for (const [id, trabajo] of trabajosAnalisis) {
    if (trabajo.creado < limite) trabajosAnalisis.delete(id);
  }
};

const procesarZipEnSegundoPlano = async (trabajo, buffer) => {
  try {
    const zip = await JSZip.loadAsync(buffer);
    const pdfs = Object.keys(zip.files).filter((nombre) => !zip.files[nombre].dir && nombre.toLowerCase().endsWith('.pdf'));
    if (pdfs.length === 0) throw new Error('El ZIP no tiene archivos PDF');
    trabajo.total = pdfs.length;
    trabajo.estado = 'PROCESANDO';
    console.log(`[ANALISIS] ${pdfs.length} PDF en el ZIP`);

    for (const nombre of pdfs) {
      const archivo = nombre.split('/').pop();
      try {
        trabajo.filas.push(await analisisResolucionesService.analizarPdf(await zip.files[nombre].async('nodebuffer'), archivo));
      } catch (error) {
        trabajo.filas.push({ archivo, numero_resolucion: '', fecha: '', cut: '', ala: '', administrado: '', contenido: `Error al leer el PDF: ${error.message}`, patron: 'Ninguno' });
      }
      trabajo.procesados += 1;
    }
    trabajo.estado = 'LISTO';
    console.log(`[ANALISIS] Listo: ${trabajo.filas.length} filas`);
  } catch (error) {
    trabajo.estado = 'ERROR';
    trabajo.mensaje = error.message;
    console.error(`[ANALISIS] Error: ${error.message}`);
  }
};

// Recibe el ZIP y responde enseguida con el identificador del trabajo.
exports.analizarZip = async (req, res) => {
  if (!req.file) return res.status(400).json({ mensaje: 'Suba un archivo ZIP' });
  limpiarTrabajosAnalisis();
  const trabajo = {
    id: require('crypto').randomUUID(),
    usuario: req.user.id,
    creado: Date.now(),
    estado: 'CONTANDO',
    total: 0,
    procesados: 0,
    filas: [],
    mensaje: '',
  };
  trabajosAnalisis.set(trabajo.id, trabajo);
  procesarZipEnSegundoPlano(trabajo, req.file.buffer);
  res.status(202).json({ job_id: trabajo.id });
};

// Avance del análisis. Cuando termina devuelve las filas y libera el trabajo.
exports.progresoAnalisisZip = (req, res) => {
  const trabajo = trabajosAnalisis.get(req.params.jobId);
  if (!trabajo || trabajo.usuario !== req.user.id) return res.status(404).json({ mensaje: 'Análisis no encontrado o vencido' });
  const avance = { estado: trabajo.estado, total: trabajo.total, procesados: trabajo.procesados, mensaje: trabajo.mensaje };
  if (trabajo.estado === 'LISTO') {
    trabajosAnalisis.delete(trabajo.id);
    return res.json({ ...avance, total_filas: trabajo.filas.length, filas: trabajo.filas });
  }
  if (trabajo.estado === 'ERROR') {
    trabajosAnalisis.delete(trabajo.id);
  }
  res.json(avance);
};
