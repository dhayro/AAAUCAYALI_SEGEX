// Notificaciones por voz neuronal local (Piper TTS).
// Seguridad: solo se genera la frase del catálogo cerrado; el único dato variable es un entero validado.
// Piper se ejecuta con argumentos fijos (sin shell) y el texto viaja por stdin.
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn } = require('child_process');

const CONFIG = {
  python: process.env.PIPER_PYTHON || '',
  modelo: process.env.PIPER_MODELO || '',
  cacheDir: process.env.VOZ_CACHE_DIR || path.join(__dirname, '../../cache-voz'),
  timeoutMs: Number(process.env.PIPER_TIMEOUT_MS) || 15000,
  maxArchivos: Number(process.env.VOZ_CACHE_MAX) || 500,
  // Velocidad de habla (más alto = más lento). Para que el CUT y los datos se puedan anotar.
  velocidad: Number(process.env.PIPER_LENGTH_SCALE) || 1.2,
};

// Plantilla cerrada. Los datos llegan de la base y se limpian antes de leerlos.
const limpiar = (valor, maximo) =>
  String(valor ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[^\p{L}\p{N}\s.,;:\-\/()]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maximo);

// El CUT se deletrea dígito por dígito para que se pueda anotar: "92142-2026" -> "nueve, dos, uno, cuatro, dos, guion, ...".
const PALABRAS_DIGITO = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve'];
const UNIDADES = PALABRAS_DIGITO;
const ESPECIALES = ['diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve',
  'veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
const DECENAS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
const CENTENAS = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];
const hasta99 = (n) => {
  if (n < 10) return UNIDADES[n];
  if (n < 30) return ESPECIALES[n - 10];
  const u = n % 10;
  return u ? `${DECENAS[Math.floor(n / 10)]} y ${UNIDADES[u]}` : DECENAS[Math.floor(n / 10)];
};
const hasta999 = (n) => {
  if (n === 100) return 'cien';
  const c = Math.floor(n / 100);
  const r = n % 100;
  return [c ? CENTENAS[c] : '', r ? hasta99(r) : ''].filter(Boolean).join(' ');
};
// Número en español para años de cuatro cifras: 2026 -> "dos mil veintiséis".
const numeroALetras = (n) => {
  const miles = Math.floor(n / 1000);
  const resto = n % 1000;
  return [miles ? (miles === 1 ? 'mil' : `${hasta999(miles)} mil`) : '', resto ? hasta999(resto) : ''].filter(Boolean).join(' ');
};

// Deletrea el CUT para anotarlo. Lo que va después del guion (el año) se dice completo.
// "92142-2026" -> "nueve, dos, uno, cuatro, dos, guion, dos mil veintiséis".
const deletrearCut = (cut) => {
  const partes = String(cut).split(/(-|\/)/);
  return partes
    .map((parte, i) => {
      if (parte === '-') return 'guion';
      if (parte === '/') return 'barra';
      if (!parte) return '';
      if (i > 0 && partes[i - 1] === '-' && /^\d{4}$/.test(parte)) return numeroALetras(Number(parte));
      return parte
        .split('')
        .map((c) => (/\d/.test(c) ? UNIDADES[Number(c)] : c))
        .join(', ');
    })
    .filter(Boolean)
    .join(', ');
};

// datos: { cut, asignado, motivo } — asignado es el nombre del responsable (no quien llama).
const construirTexto = ({ cut, asignado, motivo }) => {
  const cutLimpio = limpiar(cut, 40) || 'sin CUT';
  const asignadoLimpio = limpiar(asignado, 80);
  const motivoLimpio = limpiar(motivo, 200) || 'sin motivo';
  const parteAsignada = asignadoLimpio ? `Asignada a ${asignadoLimpio}.` : 'Sin responsable asignado.';
  return `Nueva llamada registrada. ${parteAsignada} CUT ${deletrearCut(cutLimpio)}. Motivo: ${motivoLimpio}.`;
};

// Acepta solo enteros positivos de hasta 9 cifras.
const validarCodigo = (raw) => {
  const texto = String(raw ?? '');
  if (!/^\d{1,9}$/.test(texto)) return null;
  const n = Number(texto);
  return n >= 1 ? n : null;
};

// Cola de concurrencia: como máximo una generación de Piper a la vez.
let activos = 0;
const cola = [];
const adquirir = () =>
  new Promise((resolver) => {
    if (activos < 1) { activos++; resolver(); } else cola.push(resolver);
  });
const liberar = () => {
  const siguiente = cola.shift();
  if (siguiente) siguiente(); else activos--;
};

// Evita generar dos veces el mismo audio si llegan peticiones simultáneas.
const pendientes = new Map();

const generarWav = (texto, destino) =>
  new Promise((resolve, reject) => {
    // PYTHONUTF8 evita que la "ñ" y las tildes se lean mal en Windows.
    const proc = spawn(
      CONFIG.python,
      ['-m', 'piper', '-m', CONFIG.modelo, '--length-scale', String(CONFIG.velocidad), '-f', destino],
      { windowsHide: true, env: { ...process.env, PYTHONUTF8: '1' } }
    );
    let stderr = '';
    const timer = setTimeout(() => { proc.kill(); reject(Object.assign(new Error('Tiempo de generación excedido'), { status: 504 })); }, CONFIG.timeoutMs);
    proc.stderr.on('data', (d) => { stderr += d.toString(); if (stderr.length > 4000) stderr = stderr.slice(-4000); });
    proc.on('error', (e) => { clearTimeout(timer); reject(e); });
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0 && fs.existsSync(destino)) resolve();
      else reject(new Error(`Piper terminó con código ${code}: ${stderr.slice(-300)}`));
    });
    proc.stdin.end(texto, 'utf8');
  });

// Mantiene la caché acotada: elimina los audios más antiguos al superar el límite.
const podarCache = () => {
  const archivos = fs.readdirSync(CONFIG.cacheDir)
    .filter((f) => f.endsWith('.wav'))
    .map((f) => ({ f, t: fs.statSync(path.join(CONFIG.cacheDir, f)).mtimeMs }))
    .sort((a, b) => a.t - b.t);
  while (archivos.length > CONFIG.maxArchivos) {
    fs.unlinkSync(path.join(CONFIG.cacheDir, archivos.shift().f));
  }
};

const configurada = () => Boolean(CONFIG.python && CONFIG.modelo && fs.existsSync(CONFIG.modelo));

// Devuelve la ruta absoluta del WAV para los datos de una llamada ya leídos de la base.
const audioDeTexto = (texto) => {
  if (!configurada()) {
    return Promise.reject(Object.assign(new Error('Voz no configurada'), { status: 503 }));
  }
  const clave = crypto.createHash('sha256').update(`${CONFIG.modelo}|${CONFIG.velocidad}|${texto}`).digest('hex');
  const archivo = path.resolve(CONFIG.cacheDir, `${clave}.wav`);
  fs.mkdirSync(CONFIG.cacheDir, { recursive: true });

  if (fs.existsSync(archivo)) {
    const ahora = new Date();
    fs.utimesSync(archivo, ahora, ahora); // marca de uso reciente para la poda
    return Promise.resolve(archivo);
  }
  if (pendientes.has(clave)) return pendientes.get(clave);

  const trabajo = (async () => {
    await adquirir();
    try {
      if (!fs.existsSync(archivo)) {
        const temporal = path.join(CONFIG.cacheDir, `${clave}.${process.pid}.tmp.wav`);
        await generarWav(texto, temporal);
        fs.renameSync(temporal, archivo);
        podarCache();
      }
      return archivo;
    } finally {
      liberar();
    }
  })();
  const limpiar = () => pendientes.delete(clave);
  pendientes.set(clave, trabajo);
  trabajo.then(limpiar, limpiar);
  return trabajo;
};

const obtenerAudio = (datos) => audioDeTexto(construirTexto(datos));

module.exports = { obtenerAudio, audioDeTexto, validarCodigo, construirTexto, deletrearCut, limpiar, configurada, CONFIG };
