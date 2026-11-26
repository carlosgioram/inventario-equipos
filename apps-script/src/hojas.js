/**
 * Acceso a Google Sheets (el "repositorio" real). Sin reglas de negocio aquí:
 * solo lee filas como objetos y aplica las operaciones que decidió Reglas.
 *
 * Todas las celdas de texto se guardan con formato "@" (texto plano). Así:
 *  - el código de barras conserva sus ceros a la izquierda;
 *  - un valor que empiece con "=" nunca se interpreta como fórmula.
 */
var HOJA_MODELOS = 'Modelos';
var HOJA_EQUIPOS = 'Equipos';
var HOJA_CONFIG = 'Config';
var FORMATO_MONEDA = '$#,##0.00';
var TIPOS_INICIALES = ['Termómetro', 'Láser', 'Balanza', 'Otro'];

function crearRepoHojas(ss, columnas, zonaHoraria) {
  var FORMATOS_MODELOS = ['@', '@', '@', '@', FORMATO_MONEDA, '@', '@'];
  var FORMATOS_EQUIPOS = ['@', '@', '@', FORMATO_MONEDA, '@'];

  function fechaTexto(v) {
    if (v instanceof Date) { return Utilities.formatDate(v, zonaHoraria, 'yyyy-MM-dd'); }
    return String(v);
  }

  function filaAModelo(r) {
    return {
      codigo_barras: String(r[0]), tipo: String(r[1]), marca: String(r[2]), modelo: String(r[3]),
      precio_venta: Number(r[4]), creado_en: fechaTexto(r[5]), actualizado_en: fechaTexto(r[6])
    };
  }

  function filaAEquipo(r) {
    return {
      numero_serie: String(r[0]), codigo_barras: String(r[1]), estatus: String(r[2]),
      precio_compra: (r[3] === '' || r[3] === null) ? null : Number(r[3]),
      fecha_ingreso: fechaTexto(r[4])
    };
  }

  function valoresDe(objeto, cols) {
    return cols.map(function (c) { return objeto[c] === null ? '' : objeto[c]; });
  }

  function leerHoja(nombre, nCols, convertir) {
    var hoja = ss.getSheetByName(nombre);
    var n = hoja.getLastRow();
    if (n < 2) { return []; }
    return hoja.getRange(2, 1, n - 1, nCols).getValues()
      .filter(function (r) { return String(r[0]).trim() !== ''; })
      .map(convertir);
  }

  function leerTipos() {
    var hoja = ss.getSheetByName(HOJA_CONFIG);
    var n = hoja.getLastRow();
    if (n < 2) { return []; }
    return hoja.getRange(2, 1, n - 1, 1).getValues()
      .map(function (r) { return String(r[0]).trim(); })
      .filter(function (t) { return t !== ''; });
  }

  function leer() {
    return {
      config: { tipos: leerTipos(), estatus: ['Disponible', 'Vendido'] },
      modelos: leerHoja(HOJA_MODELOS, columnas.modelos.length, filaAModelo),
      equipos: leerHoja(HOJA_EQUIPOS, columnas.equipos.length, filaAEquipo)
    };
  }

  function aplicar(cambios) {
    var indices = {};

    function hoja(nombre) { return ss.getSheetByName(nombre); }

    // Mapa clave -> número de fila, construido una sola vez por lote.
    function fila(nombre, clave) {
      if (!indices[nombre]) {
        var h = hoja(nombre);
        var n = h.getLastRow();
        var m = {};
        if (n >= 2) {
          var v = h.getRange(2, 1, n - 1, 1).getValues();
          for (var i = 0; i < v.length; i++) { m[String(v[i][0])] = i + 2; }
        }
        indices[nombre] = m;
      }
      var f = indices[nombre][clave];
      return f === undefined ? -1 : f;
    }

    function escribir(nombre, nFila, valores, formatos) {
      hoja(nombre).getRange(nFila, 1, 1, valores.length)
        .setNumberFormats([formatos])
        .setValues([valores]);
    }

    function agregar(nombre, clave, valores, formatos) {
      var nFila = hoja(nombre).getLastRow() + 1;
      escribir(nombre, nFila, valores, formatos);
      if (indices[nombre]) { indices[nombre][clave] = nFila; }
    }

    function reemplazar(nombre, clave, valores, formatos) {
      var f = fila(nombre, clave);
      if (f < 0) { throw new Error('Fila no encontrada: ' + nombre + ' ' + clave); }
      escribir(nombre, f, valores, formatos);
    }

    function quitar(nombre, clave) {
      var f = fila(nombre, clave);
      if (f < 0) { throw new Error('Fila no encontrada: ' + nombre + ' ' + clave); }
      hoja(nombre).deleteRow(f);
      indices[nombre] = null; // las filas de abajo se corrieron
    }

    cambios.forEach(function (c) {
      switch (c.op) {
        case 'agregarModelo':
          agregar(HOJA_MODELOS, c.modelo.codigo_barras, valoresDe(c.modelo, columnas.modelos), FORMATOS_MODELOS); break;
        case 'actualizarModelo':
          reemplazar(HOJA_MODELOS, c.modelo.codigo_barras, valoresDe(c.modelo, columnas.modelos), FORMATOS_MODELOS); break;
        case 'eliminarModelo':
          quitar(HOJA_MODELOS, c.codigo_barras); break;
        case 'agregarEquipo':
          agregar(HOJA_EQUIPOS, c.equipo.numero_serie, valoresDe(c.equipo, columnas.equipos), FORMATOS_EQUIPOS); break;
        case 'actualizarEquipo':
          reemplazar(HOJA_EQUIPOS, c.equipo.numero_serie, valoresDe(c.equipo, columnas.equipos), FORMATOS_EQUIPOS); break;
        case 'eliminarEquipo':
          quitar(HOJA_EQUIPOS, c.numero_serie); break;
        default:
          throw new Error('Operación desconocida: ' + c.op);
      }
    });
  }

  return { leer: leer, aplicar: aplicar };
}

/** Crea las hojas y encabezados si faltan. Seguro de ejecutar más de una vez. */
function prepararHojas(ss, columnas) {
  function asegurar(nombre, encabezados, formatos) {
    var h = ss.getSheetByName(nombre) || ss.insertSheet(nombre);
    if (h.getRange(1, 1).getValue() === '') {
      h.getRange(1, 1, 1, encabezados.length).setValues([encabezados]).setFontWeight('bold');
      h.setFrozenRows(1);
    }
    var filasDatos = Math.max(h.getMaxRows() - 1, 1);
    formatos.forEach(function (f, i) {
      h.getRange(2, i + 1, filasDatos, 1).setNumberFormat(f);
    });
    return h;
  }

  asegurar(HOJA_MODELOS, columnas.modelos, ['@', '@', '@', '@', FORMATO_MONEDA, '@', '@']);
  asegurar(HOJA_EQUIPOS, columnas.equipos, ['@', '@', '@', FORMATO_MONEDA, '@']);

  var config = asegurar(HOJA_CONFIG, ['tipos_equipo', 'estatus'], ['@', '@']);
  if (config.getLastRow() < 2) {
    config.getRange(2, 1, TIPOS_INICIALES.length, 1)
      .setValues(TIPOS_INICIALES.map(function (t) { return [t]; }));
    config.getRange(2, 2, 2, 1).setValues([['Disponible'], ['Vendido']]);
  }

  // Quita la hoja vacía que Google crea por defecto.
  ['Hoja 1', 'Sheet1'].forEach(function (nombre) {
    var h = ss.getSheetByName(nombre);
    if (h && h.getLastRow() === 0 && ss.getSheets().length > 1) { ss.deleteSheet(h); }
  });
}
