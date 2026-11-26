/**
 * Autenticación: clave del dueño + token firmado tipo JWT (HS256) con vencimiento.
 *
 * Las primitivas criptográficas se inyectan (`cripto`) para poder probar en Node
 * y usar `Utilities` en Apps Script:
 *   sha256Hex(texto), hmacHex(clave, mensaje), b64urlEncode(texto),
 *   b64urlDecode(texto), ahoraSeg(), aleatorioHex(bytes)
 */
var Auth = (function () {
  'use strict';

  var DURACION_TOKEN_SEG = 30 * 24 * 3600;
  var MIN_CLAVE = 8;
  var MAX_CLAVE = 128;
  var ITERACIONES = 1000;
  var MAX_INTENTOS = 5;
  var BLOQUEO_SEG = 15 * 60;

  function fallo(codigo, mensaje) {
    return { ok: false, error: { codigo: codigo, mensaje: mensaje } };
  }

  // Comparación en tiempo constante: no revela en qué posición difiere.
  function iguales(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string') { return false; }
    var d = a.length ^ b.length;
    var n = Math.max(a.length, b.length);
    for (var i = 0; i < n; i++) {
      d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
    }
    return d === 0;
  }

  function claveValida(clave) {
    return typeof clave === 'string' && clave.length >= MIN_CLAVE && clave.length <= MAX_CLAVE;
  }

  function crear(cripto) {
    function hashClave(clave, sal) {
      var h = cripto.sha256Hex(sal + ':' + clave);
      for (var i = 1; i < ITERACIONES; i++) {
        h = cripto.sha256Hex(h + ':' + sal + ':' + clave);
      }
      return h;
    }

    // Se guarda { sal, hash }; la clave en claro nunca se guarda.
    function crearCredencial(clave) {
      if (!claveValida(clave)) {
        return fallo('CLAVE_DEBIL', 'La clave debe tener al menos ' + MIN_CLAVE + ' caracteres.');
      }
      var sal = cripto.aleatorioHex(16);
      return { ok: true, data: { sal: sal, hash: hashClave(clave, sal) } };
    }

    function verificarClave(clave, credencial) {
      if (!credencial || !claveValida(clave)) { return false; }
      return iguales(hashClave(clave, credencial.sal), credencial.hash);
    }

    function firmar(secreto, texto) {
      return cripto.hmacHex(secreto, texto);
    }

    function emitirToken(secreto) {
      var ahora = cripto.ahoraSeg();
      var encabezado = cripto.b64urlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
      var carga = cripto.b64urlEncode(JSON.stringify({
        sub: 'dueno', iat: ahora, exp: ahora + DURACION_TOKEN_SEG
      }));
      var base = encabezado + '.' + carga;
      return { token: base + '.' + firmar(secreto, base), expira: ahora + DURACION_TOKEN_SEG };
    }

    function verificarToken(secreto, token) {
      var invalido = fallo('TOKEN_INVALIDO', 'Tu sesión no es válida. Entra de nuevo con tu clave.');
      if (typeof secreto !== 'string' || secreto.length < 32) { return invalido; }
      if (typeof token !== 'string' || token.length > 2000) { return invalido; }
      var partes = token.split('.');
      if (partes.length !== 3) { return invalido; }
      try {
        var encabezado = JSON.parse(cripto.b64urlDecode(partes[0]));
        // Solo HS256: rechaza "none" y cualquier otro algoritmo.
        if (!encabezado || encabezado.alg !== 'HS256') { return invalido; }
        if (!iguales(firmar(secreto, partes[0] + '.' + partes[1]), partes[2])) { return invalido; }
        var carga = JSON.parse(cripto.b64urlDecode(partes[1]));
        var ahora = cripto.ahoraSeg();
        if (typeof carga.exp !== 'number' || typeof carga.iat !== 'number') { return invalido; }
        if (carga.iat > ahora + 300) { return invalido; }
        if (carga.exp <= ahora) {
          return fallo('SESION_VENCIDA', 'Tu sesión venció. Entra de nuevo con tu clave.');
        }
        return { ok: true, data: carga };
      } catch (e) {
        return invalido;
      }
    }

    return {
      crearCredencial: crearCredencial,
      verificarClave: verificarClave,
      emitirToken: emitirToken,
      verificarToken: verificarToken
    };
  }

  return {
    crear: crear,
    iguales: iguales,
    claveValida: claveValida,
    MIN_CLAVE: MIN_CLAVE,
    MAX_INTENTOS: MAX_INTENTOS,
    BLOQUEO_SEG: BLOQUEO_SEG,
    DURACION_TOKEN_SEG: DURACION_TOKEN_SEG
  };
})();

if (typeof module !== 'undefined') { module.exports = Auth; }
