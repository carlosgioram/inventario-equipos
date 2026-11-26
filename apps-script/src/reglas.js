/**
 * Reglas de negocio del inventario (funciones puras, sin tocar Google Sheets).
 *
 * Cada operación recibe el `estado` actual ({config, modelos, equipos}) y devuelve:
 *   { ok: true,  data, cambios }   cambios = lista de operaciones a guardar
 *   { ok: false, error: { codigo, mensaje } }
 * Los mensajes están en español sencillo: son los que ve el usuario.
 */
var Reglas = (function () {
  'use strict';

  var ESTATUS = ['Disponible', 'Vendido'];
  var COLUMNAS_MODELOS = ['codigo_barras', 'tipo', 'marca', 'modelo', 'precio_venta', 'creado_en', 'actualizado_en'];
  var COLUMNAS_EQUIPOS = ['numero_serie', 'codigo_barras', 'estatus', 'precio_compra', 'fecha_ingreso'];
  var MAX_PRECIO = 10000000;
  var MAX_SERIES_POR_VENTA = 200;
  var MAX_FILAS_IMPORTAR = 5000;
  var MAX_ERRORES_IMPORTAR = 100;

  // ---------- Resultados ----------

  function fallo(codigo, mensaje, extra) {
    var error = { codigo: codigo, mensaje: mensaje };
    if (extra) { error.detalle = extra; }
    return { ok: false, error: error };
  }

  function exito(data, cambios) {
    return { ok: true, data: data, cambios: cambios || [] };
  }

  // ---------- Limpieza de datos de entrada ----------

  function aTexto(v) {
    if (typeof v === 'number' && isFinite(v)) { v = String(v); }
    if (typeof v !== 'string') { return null; }
    if (/[\u0000-\u001f\u007f]/.test(v)) { return null; }
    return v.trim();
  }

  function limpiarCodigo(v) {
    var t = aTexto(v);
    if (t === null || t === '' || t.length > 128) { return null; }
    return t;
  }

  // La serie se guarda sin espacios y en mayúsculas: "5cd 123" y "5CD123" son la misma.
  function limpiarSerie(v) {
    var t = aTexto(v);
    if (t === null) { return null; }
    t = t.replace(/\s+/g, '').toUpperCase();
    if (t === '' || t.length > 64) { return null; }
    return t;
  }

  function limpiarNombre(v, max) {
    var t = aTexto(v);
    if (t === null) { return null; }
    t = t.replace(/\s+/g, ' ');
    if (t === '' || t.length > max) { return null; }
    return t;
  }

  // Devuelve { valor } o null si es inválido. Con `opcional`, vacío => { valor: null }.
  function limpiarPrecio(v, opcional) {
    if (v === null || v === undefined || v === '') {
      return opcional ? { valor: null } : null;
    }
    var n = typeof v === 'string' ? Number(v.replace(/[$,\s]/g, '')) : v;
    if (typeof n !== 'number' || !isFinite(n) || n < 0 || n > MAX_PRECIO) { return null; }
    return { valor: Math.round(n * 100) / 100 };
  }

  function esFechaISO(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) { return false; }
    var d = new Date(s + 'T00:00:00Z');
    return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }

  // ---------- Búsquedas en el estado ----------

  function buscarModelo(estado, codigo) {
    for (var i = 0; i < estado.modelos.length; i++) {
      if (estado.modelos[i].codigo_barras === codigo) { return estado.modelos[i]; }
    }
    return null;
  }

  function buscarEquipo(estado, serie) {
    for (var i = 0; i < estado.equipos.length; i++) {
      if (estado.equipos[i].numero_serie === serie) { return estado.equipos[i]; }
    }
    return null;
  }

  function copiar(o) {
    var c = {};
    for (var k in o) { if (Object.prototype.hasOwnProperty.call(o, k)) { c[k] = o[k]; } }
    return c;
  }

  // ---------- Conteos (regla 10: se calculan, nunca se guardan) ----------

  function resumir(estado, modelo) {
    var disponibles = 0;
    var vendidos = 0;
    for (var i = 0; i < estado.equipos.length; i++) {
      var e = estado.equipos[i];
      if (e.codigo_barras !== modelo.codigo_barras) { continue; }
      if (e.estatus === 'Vendido') { vendidos++; } else { disponibles++; }
    }
    var r = copiar(modelo);
    r.disponibles = disponibles;
    r.vendidos = vendidos;
    r.total = disponibles + vendidos;
    return r;
  }

  function ordenar(lista) {
    return lista.slice().sort(function (a, b) {
      var x = (a.marca + ' ' + a.modelo).localeCompare(b.marca + ' ' + b.modelo, 'es');
      return x !== 0 ? x : a.codigo_barras.localeCompare(b.codigo_barras);
    });
  }

  function resumenModelos(estado) {
    return exito(ordenar(estado.modelos).map(function (m) { return resumir(estado, m); }));
  }

  function detalleModelo(estado, codigo) {
    var c = limpiarCodigo(codigo);
    var m = c === null ? null : buscarModelo(estado, c);
    if (!m) { return fallo('MODELO_NO_ENCONTRADO', 'No encontramos ese modelo.'); }
    var equipos = estado.equipos
      .filter(function (e) { return e.codigo_barras === m.codigo_barras; })
      .sort(function (a, b) { return a.numero_serie.localeCompare(b.numero_serie); });
    return exito({ modelo: resumir(estado, m), equipos: equipos });
  }

  // ---------- Modelos ----------

  function construirModelo(estado, input, fechas) {
    var codigo = limpiarCodigo(input.codigo_barras);
    if (codigo === null) { return fallo('CODIGO_INVALIDO', 'Escribe o escanea un código de barras válido.'); }
    var tipo = limpiarNombre(input.tipo, 60);
    if (tipo === null || estado.config.tipos.indexOf(tipo) < 0) {
      return fallo('TIPO_INVALIDO', 'Elige un tipo de equipo de la lista.');
    }
    var marca = limpiarNombre(input.marca, 60);
    if (marca === null) { return fallo('MARCA_INVALIDA', 'Escribe la marca del equipo.'); }
    var modelo = limpiarNombre(input.modelo, 80);
    if (modelo === null) { return fallo('MODELO_INVALIDO', 'Escribe el nombre del modelo.'); }
    var precio = limpiarPrecio(input.precio_venta, false);
    if (precio === null) { return fallo('PRECIO_INVALIDO', 'Escribe un precio de venta válido, por ejemplo 2500.00.'); }
    if (buscarModelo(estado, codigo)) {
      return fallo('MODELO_DUPLICADO', 'Ya existe un modelo con ese código de barras.');
    }
    var m = {
      codigo_barras: codigo, tipo: tipo, marca: marca, modelo: modelo,
      precio_venta: precio.valor, creado_en: fechas.creado, actualizado_en: fechas.actualizado
    };
    return exito(m, [{ op: 'agregarModelo', modelo: m }]);
  }

  function crearModelo(estado, input, hoy) {
    return construirModelo(estado, input || {}, { creado: hoy, actualizado: hoy });
  }

  // El código de barras no se cambia (es la identidad del modelo); el resto sí.
  function actualizarModelo(estado, input, hoy) {
    input = input || {};
    var codigo = limpiarCodigo(input.codigo_barras);
    var actual = codigo === null ? null : buscarModelo(estado, codigo);
    if (!actual) { return fallo('MODELO_NO_ENCONTRADO', 'No encontramos ese modelo.'); }
    var m = copiar(actual);
    if (input.tipo !== undefined) {
      var tipo = limpiarNombre(input.tipo, 60);
      if (tipo === null || estado.config.tipos.indexOf(tipo) < 0) {
        return fallo('TIPO_INVALIDO', 'Elige un tipo de equipo de la lista.');
      }
      m.tipo = tipo;
    }
    if (input.marca !== undefined) {
      var marca = limpiarNombre(input.marca, 60);
      if (marca === null) { return fallo('MARCA_INVALIDA', 'Escribe la marca del equipo.'); }
      m.marca = marca;
    }
    if (input.modelo !== undefined) {
      var modelo = limpiarNombre(input.modelo, 80);
      if (modelo === null) { return fallo('MODELO_INVALIDO', 'Escribe el nombre del modelo.'); }
      m.modelo = modelo;
    }
    if (input.precio_venta !== undefined) {
      var precio = limpiarPrecio(input.precio_venta, false);
      if (precio === null) { return fallo('PRECIO_INVALIDO', 'Escribe un precio de venta válido, por ejemplo 2500.00.'); }
      m.precio_venta = precio.valor;
    }
    m.actualizado_en = hoy;
    return exito(m, [{ op: 'actualizarModelo', modelo: m }]);
  }

  // Regla 8: no se elimina un modelo con equipos.
  function eliminarModelo(estado, codigoEntrada) {
    var codigo = limpiarCodigo(codigoEntrada);
    var m = codigo === null ? null : buscarModelo(estado, codigo);
    if (!m) { return fallo('MODELO_NO_ENCONTRADO', 'No encontramos ese modelo.'); }
    if (resumir(estado, m).total > 0) {
      return fallo('MODELO_CON_EQUIPOS', 'Este modelo todavía tiene equipos. Primero elimina sus equipos.');
    }
    return exito({ codigo_barras: codigo }, [{ op: 'eliminarModelo', codigo_barras: codigo }]);
  }

  // ---------- Equipos ----------

  function construirEquipo(estado, input, fecha) {
    var serie = limpiarSerie(input.numero_serie);
    if (serie === null) { return fallo('SERIE_INVALIDA', 'Escribe el número de serie del equipo.'); }
    var codigo = limpiarCodigo(input.codigo_barras);
    if (codigo === null) { return fallo('CODIGO_INVALIDO', 'Escribe o escanea un código de barras válido.'); }
    if (!buscarModelo(estado, codigo)) {
      return fallo('MODELO_NO_ENCONTRADO', 'Primero registra el modelo de este código de barras.');
    }
    var estatus = 'Disponible';
    if (input.estatus !== undefined && input.estatus !== null && input.estatus !== '') {
      estatus = limpiarNombre(input.estatus, 20);
      if (estatus === null || ESTATUS.indexOf(estatus) < 0) {
        return fallo('ESTATUS_INVALIDO', 'El estatus debe ser Disponible o Vendido.');
      }
    }
    var compra = limpiarPrecio(input.precio_compra, true);
    if (compra === null) { return fallo('PRECIO_INVALIDO', 'Escribe un precio de compra válido, por ejemplo 1800.00.'); }
    if (buscarEquipo(estado, serie)) {
      return fallo('SERIE_DUPLICADA', 'Ese número de serie ya está registrado.');
    }
    var e = {
      numero_serie: serie, codigo_barras: codigo, estatus: estatus,
      precio_compra: compra.valor, fecha_ingreso: fecha
    };
    return exito(e, [{ op: 'agregarEquipo', equipo: e }]);
  }

  function crearEquipo(estado, input, hoy) {
    return construirEquipo(estado, input || {}, hoy);
  }

  function eliminarEquipo(estado, serieEntrada) {
    var serie = limpiarSerie(serieEntrada);
    if (serie === null || !buscarEquipo(estado, serie)) {
      return fallo('SERIE_NO_ENCONTRADA', 'No encontramos ese número de serie.');
    }
    return exito({ numero_serie: serie }, [{ op: 'eliminarEquipo', numero_serie: serie }]);
  }

  // Todo o nada: si una serie no existe, no se marca ninguna.
  function marcarVendidos(estado, series) {
    if (!Array.isArray(series) || series.length === 0) {
      return fallo('SIN_SELECCION', 'Elige al menos un equipo.');
    }
    if (series.length > MAX_SERIES_POR_VENTA) {
      return fallo('DEMASIADOS', 'Elige máximo ' + MAX_SERIES_POR_VENTA + ' equipos a la vez.');
    }
    var vistas = {};
    var lista = [];
    for (var i = 0; i < series.length; i++) {
      var s = limpiarSerie(series[i]);
      if (s === null) { return fallo('SERIE_INVALIDA', 'Hay un número de serie que no es válido.'); }
      if (!vistas[s]) { vistas[s] = true; lista.push(s); }
    }
    var cambios = [];
    for (var j = 0; j < lista.length; j++) {
      var e = buscarEquipo(estado, lista[j]);
      if (!e) { return fallo('SERIE_NO_ENCONTRADA', 'No encontramos el número de serie ' + lista[j] + '. No se guardó ningún cambio.'); }
      if (e.estatus !== 'Vendido') {
        var nuevo = copiar(e);
        nuevo.estatus = 'Vendido';
        cambios.push({ op: 'actualizarEquipo', equipo: nuevo });
      }
    }
    return exito({ vendidos: cambios.length }, cambios);
  }

  // ---------- Búsqueda ----------

  function buscar(estado, consulta) {
    var q = aTexto(consulta);
    if (q === null || q === '' || q.length > 100) {
      return fallo('BUSQUEDA_INVALIDA', 'Escribe algo para buscar.');
    }
    var qTexto = q.toLowerCase();
    var qSerie = q.replace(/\s+/g, '').toUpperCase();
    var porCodigo = {};
    var seriesDe = {};

    estado.modelos.forEach(function (m) {
      var campos = [m.codigo_barras, m.tipo, m.marca, m.modelo, m.marca + ' ' + m.modelo];
      for (var i = 0; i < campos.length; i++) {
        if (campos[i].toLowerCase().indexOf(qTexto) >= 0) { porCodigo[m.codigo_barras] = true; break; }
      }
    });
    estado.equipos.forEach(function (e) {
      if (e.numero_serie.indexOf(qSerie) >= 0) {
        porCodigo[e.codigo_barras] = true;
        (seriesDe[e.codigo_barras] = seriesDe[e.codigo_barras] || []).push(e.numero_serie);
      }
    });

    var resultado = ordenar(estado.modelos.filter(function (m) { return porCodigo[m.codigo_barras]; }))
      .map(function (m) {
        var r = resumir(estado, m);
        r.series_coincidentes = (seriesDe[m.codigo_barras] || []).sort();
        return r;
      });
    return exito(resultado);
  }

  // ---------- Respaldo ----------

  function exportar(estado) {
    return exito({
      modelos: estado.modelos.map(copiar),
      equipos: estado.equipos.map(copiar)
    });
  }

  // Valida TODO antes de escribir. Si hay un solo problema, no se guarda nada.
  // No sobrescribe: una serie o código que ya existe se reporta como error.
  function importar(estado, filas, hoy) {
    if (!filas || typeof filas !== 'object') {
      return fallo('FORMATO_INVALIDO', 'El archivo no tiene el formato esperado.');
    }
    var modelosIn = filas.modelos === undefined ? [] : filas.modelos;
    var equiposIn = filas.equipos === undefined ? [] : filas.equipos;
    if (!Array.isArray(modelosIn) || !Array.isArray(equiposIn)) {
      return fallo('FORMATO_INVALIDO', 'El archivo no tiene el formato esperado.');
    }
    if (modelosIn.length + equiposIn.length > MAX_FILAS_IMPORTAR) {
      return fallo('ARCHIVO_MUY_GRANDE', 'El archivo tiene demasiadas filas. El máximo es ' + MAX_FILAS_IMPORTAR + '.');
    }

    var trabajo = { config: estado.config, modelos: estado.modelos.slice(), equipos: estado.equipos.slice() };
    var errores = [];
    var cambios = [];

    function anotar(hoja, indice, r, extraCodigo) {
      if (errores.length < MAX_ERRORES_IMPORTAR) {
        errores.push({ hoja: hoja, fila: indice + 2, codigo: extraCodigo || r.error.codigo, mensaje: r.error.mensaje });
      }
    }

    function fechaDe(valor, porDefecto) {
      if (valor === undefined || valor === null || valor === '') { return porDefecto; }
      return esFechaISO(valor) ? valor : null;
    }

    modelosIn.forEach(function (fila, i) {
      if (!fila || typeof fila !== 'object') { anotar('Modelos', i, fallo('FILA_INVALIDA', 'La fila no es válida.')); return; }
      var creado = fechaDe(fila.creado_en, hoy);
      var actualizado = fechaDe(fila.actualizado_en, creado);
      if (creado === null || actualizado === null) {
        anotar('Modelos', i, fallo('FECHA_INVALIDA', 'La fecha debe tener el formato AAAA-MM-DD.'));
        return;
      }
      var r = construirModelo(trabajo, fila, { creado: creado, actualizado: actualizado });
      if (!r.ok) { anotar('Modelos', i, r); return; }
      trabajo.modelos.push(r.data);
      cambios.push(r.cambios[0]);
    });

    equiposIn.forEach(function (fila, i) {
      if (!fila || typeof fila !== 'object') { anotar('Equipos', i, fallo('FILA_INVALIDA', 'La fila no es válida.')); return; }
      var fecha = fechaDe(fila.fecha_ingreso, hoy);
      if (fecha === null) {
        anotar('Equipos', i, fallo('FECHA_INVALIDA', 'La fecha debe tener el formato AAAA-MM-DD.'));
        return;
      }
      var r = construirEquipo(trabajo, fila, fecha);
      if (!r.ok) { anotar('Equipos', i, r); return; }
      trabajo.equipos.push(r.data);
      cambios.push(r.cambios[0]);
    });

    if (errores.length > 0) {
      return fallo('IMPORTACION_INVALIDA',
        'El archivo tiene ' + errores.length + ' problema(s). No se guardó nada.', errores);
    }
    return exito({ modelos: modelosIn.length, equipos: equiposIn.length }, cambios);
  }

  var api = {
    ESTATUS: ESTATUS,
    COLUMNAS_MODELOS: COLUMNAS_MODELOS,
    COLUMNAS_EQUIPOS: COLUMNAS_EQUIPOS,
    resumenModelos: resumenModelos,
    detalleModelo: detalleModelo,
    buscar: buscar,
    crearModelo: crearModelo,
    actualizarModelo: actualizarModelo,
    eliminarModelo: eliminarModelo,
    crearEquipo: crearEquipo,
    eliminarEquipo: eliminarEquipo,
    marcarVendidos: marcarVendidos,
    exportar: exportar,
    importar: importar
  };
  return api;
})();

if (typeof module !== 'undefined') { module.exports = Reglas; }
