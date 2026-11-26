/**
 * Punto de entrada de Apps Script: doGet/doPost, menú de la hoja y conexión
 * de las dependencias reales (Sheets, PropertiesService, CacheService, LockService).
 *
 * Secretos en PropertiesService del script (nunca en el código):
 *   CRED_SAL, CRED_HASH  -> clave del dueño (solo hash con sal)
 *   SECRETO_FIRMA        -> clave con la que se firman los tokens
 */
var MAX_CUERPO = 2000000; // caracteres

function criptoApps() {
  function aHex(bytes) {
    return bytes.map(function (b) { return ((b < 0 ? b + 256 : b)).toString(16).padStart(2, '0'); }).join('');
  }
  return {
    sha256Hex: function (t) {
      return aHex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, t, Utilities.Charset.UTF_8));
    },
    hmacHex: function (clave, mensaje) {
      return aHex(Utilities.computeHmacSha256Signature(mensaje, clave));
    },
    b64urlEncode: function (t) {
      return Utilities.base64EncodeWebSafe(t, Utilities.Charset.UTF_8).replace(/=+$/, '');
    },
    b64urlDecode: function (t) {
      while (t.length % 4 !== 0) { t += '='; }
      return Utilities.newBlob(Utilities.base64DecodeWebSafe(t)).getDataAsString();
    },
    ahoraSeg: function () { return Math.floor(Date.now() / 1000); },
    aleatorioHex: function (bytes) {
      var s = '';
      while (s.length < bytes * 2) { s += Utilities.getUuid().replace(/-/g, ''); }
      return s.slice(0, bytes * 2);
    }
  };
}

function construirApi() {
  var ss = SpreadsheetApp.getActive();
  var props = PropertiesService.getScriptProperties();
  var cache = CacheService.getScriptCache();
  var zona = Session.getScriptTimeZone();

  return crearApi({
    Reglas: Reglas,
    Auth: Auth,
    auth: Auth.crear(criptoApps()),
    repo: crearRepoHojas(ss, { modelos: Reglas.COLUMNAS_MODELOS, equipos: Reglas.COLUMNAS_EQUIPOS }, zona),
    intentos: {
      leer: function () { return Number(cache.get('intentos') || 0); },
      sumar: function () { cache.put('intentos', String(Number(cache.get('intentos') || 0) + 1), Auth.BLOQUEO_SEG); },
      limpiar: function () { cache.remove('intentos'); }
    },
    credencial: function () {
      var sal = props.getProperty('CRED_SAL');
      var hash = props.getProperty('CRED_HASH');
      return sal && hash ? { sal: sal, hash: hash } : null;
    },
    secreto: function () { return props.getProperty('SECRETO_FIRMA'); },
    hoy: function () { return Utilities.formatDate(new Date(), zona, 'yyyy-MM-dd'); },
    candado: function (fn) {
      var lock = LockService.getScriptLock();
      lock.waitLock(20000);
      try { return fn(); } finally { lock.releaseLock(); }
    },
    esperar: function (ms) { Utilities.sleep(ms); },
    registrar: function (err) { console.error(String(err && err.stack ? err.stack : err)); }
  });
}

function responder(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  return responder(construirApi().manejar('GET', (e && e.parameter) || {}));
}

function doPost(e) {
  var cuerpo = e && e.postData ? e.postData.contents : '';
  if (!cuerpo || cuerpo.length > MAX_CUERPO) {
    return responder({ ok: false, error: { codigo: 'FORMATO_INVALIDO', mensaje: 'La petición no tiene el formato esperado.' } });
  }
  var datos;
  try {
    datos = JSON.parse(cuerpo);
  } catch (err) {
    return responder({ ok: false, error: { codigo: 'FORMATO_INVALIDO', mensaje: 'La petición no tiene el formato esperado.' } });
  }
  return responder(construirApi().manejar('POST', datos));
}

// ---------- Menú dentro de la hoja (lo usa el dueño al instalar) ----------

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Inventario')
    .addItem('1. Preparar hojas', 'menuPrepararHojas')
    .addItem('2. Establecer o cambiar mi clave', 'menuEstablecerClave')
    .addItem('Cerrar todas las sesiones', 'menuCerrarSesiones')
    .addToUi();
}

function menuPrepararHojas() {
  prepararHojas(SpreadsheetApp.getActive(), { modelos: Reglas.COLUMNAS_MODELOS, equipos: Reglas.COLUMNAS_EQUIPOS });
  SpreadsheetApp.getUi().alert('Listo. Las hojas Modelos, Equipos y Config están preparadas.');
}

function menuEstablecerClave() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('Tu clave', 'Escribe una clave nueva (mínimo ' + Auth.MIN_CLAVE + ' caracteres). Es la que usarás en el teléfono.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) { return; }
  var cred = Auth.crear(criptoApps()).crearCredencial(r.getResponseText());
  if (!cred.ok) { ui.alert(cred.error.mensaje); return; }
  var props = PropertiesService.getScriptProperties();
  props.setProperty('CRED_SAL', cred.data.sal);
  props.setProperty('CRED_HASH', cred.data.hash);
  props.setProperty('SECRETO_FIRMA', criptoApps().aleatorioHex(32)); // cambia la clave => se cierran las sesiones viejas
  CacheService.getScriptCache().remove('intentos');
  ui.alert('Clave guardada. Entra de nuevo en el teléfono con la clave nueva.');
}

function menuCerrarSesiones() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.alert('¿Cerrar todas las sesiones?', 'Todos los teléfonos tendrán que escribir la clave otra vez.', ui.ButtonSet.YES_NO);
  if (r !== ui.Button.YES) { return; }
  PropertiesService.getScriptProperties().setProperty('SECRETO_FIRMA', criptoApps().aleatorioHex(32));
  ui.alert('Listo. Se cerraron todas las sesiones.');
}
