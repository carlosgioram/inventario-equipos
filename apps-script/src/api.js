/**
 * Router de la API. No conoce Google: todo lo externo entra por `d` (dependencias),
 * así se prueba completo en Node con un repositorio en memoria.
 *
 * d = { Reglas, Auth, auth, repo, intentos, credencial, secreto,
 *       hoy, candado, esperar, registrar }
 *   repo:     { leer() -> estado, aplicar(cambios) }
 *   intentos: { leer(), sumar(), limpiar() }   (contador de logins fallidos)
 */
function crearApi(d) {
  'use strict';

  var R = d.Reglas;

  function fallo(codigo, mensaje, detalle) {
    var error = { codigo: codigo, mensaje: mensaje };
    if (detalle) { error.detalle = detalle; }
    return { ok: false, error: error };
  }

  function salida(r) {
    return r.ok ? { ok: true, data: r.data } : { ok: false, error: r.error };
  }

  // GET: solo lecturas.
  var LECTURAS = {
    config: function (estado) { return { ok: true, data: { tipos: estado.config.tipos.slice() } }; },
    modelos: function (estado) { return R.resumenModelos(estado); },
    modelo: function (estado, p) { return R.detalleModelo(estado, p.codigo); },
    buscar: function (estado, p) { return R.buscar(estado, p.q); }
  };

  // POST: escrituras (y exportar, que solo lee pero va por POST según el contrato).
  var ESCRITURAS = {
    crearModelo: function (e, p, hoy) { return R.crearModelo(e, p, hoy); },
    actualizarModelo: function (e, p, hoy) { return R.actualizarModelo(e, p, hoy); },
    eliminarModelo: function (e, p) { return R.eliminarModelo(e, p.codigo_barras); },
    crearEquipo: function (e, p, hoy) { return R.crearEquipo(e, p, hoy); },
    eliminarEquipo: function (e, p) { return R.eliminarEquipo(e, p.numero_serie); },
    marcarVendidos: function (e, p) { return R.marcarVendidos(e, p.series); },
    exportar: function (e) { return R.exportar(e); },
    // Con solo_validar: true revisa todo y devuelve los conteos, pero no escribe nada.
    importar: function (e, p, hoy) {
      var r = R.importar(e, p.filas, hoy);
      if (r.ok && p.solo_validar === true) { r.cambios = []; }
      return r;
    }
  };

  function tiene(tabla, nombre) {
    return typeof nombre === 'string' && Object.prototype.hasOwnProperty.call(tabla, nombre);
  }

  function login(p) {
    return d.candado(function () {
      if (d.intentos.leer() >= d.Auth.MAX_INTENTOS) {
        return fallo('BLOQUEADO', 'Demasiados intentos. Espera 15 minutos e inténtalo de nuevo.');
      }
      var credencial = d.credencial();
      var secreto = d.secreto();
      if (!credencial || !secreto) {
        return fallo('NO_CONFIGURADO', 'El sistema todavía no está listo. Pide ayuda para terminar la instalación.');
      }
      if (!d.auth.verificarClave(p.clave, credencial)) {
        d.intentos.sumar();
        d.esperar(1000);
        return fallo('CLAVE_INCORRECTA', 'Clave incorrecta.');
      }
      d.intentos.limpiar();
      var t = d.auth.emitirToken(secreto);
      return { ok: true, data: { token: t.token, expira: t.expira } };
    });
  }

  function manejar(metodo, p) {
    try {
      if (!p || typeof p !== 'object' || Array.isArray(p)) {
        return salida(fallo('FORMATO_INVALIDO', 'La petición no tiene el formato esperado.'));
      }
      var accion = p.action;

      if (metodo === 'POST' && accion === 'login') {
        return salida(login(p));
      }

      var esLectura = metodo === 'GET' && tiene(LECTURAS, accion);
      var esEscritura = metodo === 'POST' && tiene(ESCRITURAS, accion);
      if (!esLectura && !esEscritura) {
        return salida(fallo('ACCION_DESCONOCIDA', 'No se reconoce esa acción.'));
      }

      var secreto = d.secreto();
      if (!secreto) {
        return salida(fallo('NO_CONFIGURADO', 'El sistema todavía no está listo. Pide ayuda para terminar la instalación.'));
      }
      var sesion = d.auth.verificarToken(secreto, p.token);
      if (!sesion.ok) { return salida(sesion); }

      if (esLectura) {
        return salida(LECTURAS[accion](d.repo.leer(), p));
      }

      return salida(d.candado(function () {
        var r = ESCRITURAS[accion](d.repo.leer(), p, d.hoy());
        if (r.ok && r.cambios && r.cambios.length > 0) { d.repo.aplicar(r.cambios); }
        return r;
      }));
    } catch (err) {
      d.registrar(err);
      return salida(fallo('ERROR_INTERNO', 'Ocurrió un problema. Intenta de nuevo.'));
    }
  }

  return { manejar: manejar };
}

if (typeof module !== 'undefined') { module.exports = { crearApi: crearApi }; }
