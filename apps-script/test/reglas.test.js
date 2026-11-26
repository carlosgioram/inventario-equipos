const test = require('node:test');
const assert = require('node:assert/strict');
const Reglas = require('../src/reglas.js');
const { HOY, estadoVacio, aplicarCambios, MODELO_FLUKE } = require('./helpers.js');

// Ejecuta una operación y, si salió bien, guarda los cambios en el estado.
function hacer(estado, resultado) {
  if (resultado.ok) { aplicarCambios(estado, resultado.cambios); }
  return resultado;
}

function estadoConModelo() {
  const estado = estadoVacio();
  hacer(estado, Reglas.crearModelo(estado, MODELO_FLUKE, HOY));
  return estado;
}

function agregarSeries(estado, series) {
  for (const s of series) {
    const r = hacer(estado, Reglas.crearEquipo(estado, { numero_serie: s, codigo_barras: MODELO_FLUKE.codigo_barras }, HOY));
    assert.equal(r.ok, true, `no se pudo crear ${s}`);
  }
}

// ---------- Modelos ----------

test('crea un modelo con fechas y precio redondeado', () => {
  const estado = estadoVacio();
  const r = Reglas.crearModelo(estado, { ...MODELO_FLUKE, precio_venta: '2,500.456' }, HOY);
  assert.equal(r.ok, true);
  assert.equal(r.data.precio_venta, 2500.46);
  assert.equal(r.data.creado_en, HOY);
  assert.equal(r.data.actualizado_en, HOY);
});

test('el código de barras conserva los ceros a la izquierda', () => {
  const estado = estadoVacio();
  const r = Reglas.crearModelo(estado, { ...MODELO_FLUKE, codigo_barras: '000123' }, HOY);
  assert.equal(r.data.codigo_barras, '000123');
});

test('regla 1/3: no se crea un modelo con código repetido', () => {
  const estado = estadoConModelo();
  const r = Reglas.crearModelo(estado, MODELO_FLUKE, HOY);
  assert.equal(r.ok, false);
  assert.equal(r.error.codigo, 'MODELO_DUPLICADO');
});

test('rechaza tipo que no está en la lista de Config', () => {
  const r = Reglas.crearModelo(estadoVacio(), { ...MODELO_FLUKE, tipo: 'Cohete' }, HOY);
  assert.equal(r.error.codigo, 'TIPO_INVALIDO');
});

test('rechaza precios inválidos (negativo, texto, vacío, enorme)', () => {
  for (const precio of [-1, 'abc', '', null, undefined, 1e9, NaN]) {
    const r = Reglas.crearModelo(estadoVacio(), { ...MODELO_FLUKE, precio_venta: precio }, HOY);
    assert.equal(r.error?.codigo, 'PRECIO_INVALIDO', `precio ${precio}`);
  }
});

test('rechaza datos con caracteres de control o campos vacíos', () => {
  assert.equal(Reglas.crearModelo(estadoVacio(), { ...MODELO_FLUKE, marca: '   ' }, HOY).error.codigo, 'MARCA_INVALIDA');
  assert.equal(Reglas.crearModelo(estadoVacio(), { ...MODELO_FLUKE, modelo: 'a\u0000b' }, HOY).error.codigo, 'MODELO_INVALIDO');
  assert.equal(Reglas.crearModelo(estadoVacio(), { ...MODELO_FLUKE, codigo_barras: { x: 1 } }, HOY).error.codigo, 'CODIGO_INVALIDO');
});

test('regla 6: actualizar el precio de venta cambia el modelo, no los equipos', () => {
  const estado = estadoConModelo();
  agregarSeries(estado, ['A1']);
  const antes = JSON.stringify(estado.equipos);
  const r = hacer(estado, Reglas.actualizarModelo(estado, { codigo_barras: MODELO_FLUKE.codigo_barras, precio_venta: 2700 }, '2026-12-01'));
  assert.equal(r.ok, true);
  assert.equal(estado.modelos[0].precio_venta, 2700);
  assert.equal(estado.modelos[0].actualizado_en, '2026-12-01');
  assert.equal(estado.modelos[0].creado_en, HOY);
  assert.equal(JSON.stringify(estado.equipos), antes);
});

test('actualizar un modelo que no existe da un error claro', () => {
  const r = Reglas.actualizarModelo(estadoVacio(), { codigo_barras: '999', precio_venta: 1 }, HOY);
  assert.equal(r.error.codigo, 'MODELO_NO_ENCONTRADO');
});

test('regla 8: no se elimina un modelo con equipos; sí cuando ya no tiene', () => {
  const estado = estadoConModelo();
  agregarSeries(estado, ['A1']);
  const bloqueado = Reglas.eliminarModelo(estado, MODELO_FLUKE.codigo_barras);
  assert.equal(bloqueado.error.codigo, 'MODELO_CON_EQUIPOS');
  assert.equal(bloqueado.cambios, undefined);

  hacer(estado, Reglas.eliminarEquipo(estado, 'A1'));
  const ok = hacer(estado, Reglas.eliminarModelo(estado, MODELO_FLUKE.codigo_barras));
  assert.equal(ok.ok, true);
  assert.equal(estado.modelos.length, 0);
});

// ---------- Equipos ----------

test('regla 5: el estatus por defecto es Disponible', () => {
  const estado = estadoConModelo();
  const r = Reglas.crearEquipo(estado, { numero_serie: '5CD123', codigo_barras: MODELO_FLUKE.codigo_barras }, HOY);
  assert.equal(r.data.estatus, 'Disponible');
  assert.equal(r.data.precio_compra, null);
  assert.equal(r.data.fecha_ingreso, HOY);
});

test('regla 5: estatus fuera de la lista se rechaza', () => {
  const estado = estadoConModelo();
  const r = Reglas.crearEquipo(estado, { numero_serie: 'X1', codigo_barras: MODELO_FLUKE.codigo_barras, estatus: 'Regalado' }, HOY);
  assert.equal(r.error.codigo, 'ESTATUS_INVALIDO');
});

test('regla 2/4: una serie repetida se rechaza y no crea registro', () => {
  const estado = estadoConModelo();
  agregarSeries(estado, ['5CD123']);
  const r = Reglas.crearEquipo(estado, { numero_serie: '5CD123', codigo_barras: MODELO_FLUKE.codigo_barras }, HOY);
  assert.equal(r.ok, false);
  assert.equal(r.error.codigo, 'SERIE_DUPLICADA');
  assert.equal(r.error.mensaje, 'Ese número de serie ya está registrado.');
  assert.equal(estado.equipos.length, 1);
});

test('regla 2: la serie es única aunque cambien mayúsculas o espacios', () => {
  const estado = estadoConModelo();
  agregarSeries(estado, ['5CD123']);
  for (const variante of ['5cd123', ' 5CD 123 ']) {
    const r = Reglas.crearEquipo(estado, { numero_serie: variante, codigo_barras: MODELO_FLUKE.codigo_barras }, HOY);
    assert.equal(r.error.codigo, 'SERIE_DUPLICADA', variante);
  }
});

test('regla 2: la serie es única en toda la base, aunque sea de otro modelo', () => {
  const estado = estadoConModelo();
  hacer(estado, Reglas.crearModelo(estado, { ...MODELO_FLUKE, codigo_barras: '222', modelo: 'Otro' }, HOY));
  agregarSeries(estado, ['S1']);
  const r = Reglas.crearEquipo(estado, { numero_serie: 'S1', codigo_barras: '222' }, HOY);
  assert.equal(r.error.codigo, 'SERIE_DUPLICADA');
});

test('un equipo necesita que su modelo exista', () => {
  const r = Reglas.crearEquipo(estadoVacio(), { numero_serie: 'S1', codigo_barras: '999' }, HOY);
  assert.equal(r.error.codigo, 'MODELO_NO_ENCONTRADO');
});

test('regla 7: el precio de compra es opcional y se guarda por equipo', () => {
  const estado = estadoConModelo();
  const r = Reglas.crearEquipo(estado, { numero_serie: 'S1', codigo_barras: MODELO_FLUKE.codigo_barras, precio_compra: '1800' }, HOY);
  assert.equal(r.data.precio_compra, 1800);
  const mala = Reglas.crearEquipo(estado, { numero_serie: 'S2', codigo_barras: MODELO_FLUKE.codigo_barras, precio_compra: -5 }, HOY);
  assert.equal(mala.error.codigo, 'PRECIO_INVALIDO');
});

test('eliminar un equipo que no existe da un error claro', () => {
  assert.equal(Reglas.eliminarEquipo(estadoVacio(), 'NADA').error.codigo, 'SERIE_NO_ENCONTRADA');
});

// ---------- Conteos y ventas ----------

test('criterio: marcar 3 de 5 como vendidos deja 2 disponibles y 3 vendidos', () => {
  const estado = estadoConModelo();
  agregarSeries(estado, ['A1', 'A2', 'A3', 'A4', 'A5']);
  const r = hacer(estado, Reglas.marcarVendidos(estado, ['A1', 'a3', 'A5']));
  assert.equal(r.data.vendidos, 3);

  const lista = Reglas.resumenModelos(estado).data;
  assert.equal(lista.length, 1);
  assert.equal(lista[0].disponibles, 2);
  assert.equal(lista[0].vendidos, 3);
  assert.equal(lista[0].total, 5);
});

test('regla 10: el conteo no se guarda en el modelo', () => {
  const estado = estadoConModelo();
  agregarSeries(estado, ['A1']);
  assert.equal('disponibles' in estado.modelos[0], false);
  assert.equal('vendidos' in estado.modelos[0], false);
});

test('marcarVendidos es todo o nada si una serie no existe', () => {
  const estado = estadoConModelo();
  agregarSeries(estado, ['A1', 'A2']);
  const r = Reglas.marcarVendidos(estado, ['A1', 'NOEXISTE']);
  assert.equal(r.ok, false);
  assert.equal(r.error.codigo, 'SERIE_NO_ENCONTRADA');
  assert.ok(estado.equipos.every((e) => e.estatus === 'Disponible'));
});

test('marcarVendidos ignora repetidos y los ya vendidos', () => {
  const estado = estadoConModelo();
  agregarSeries(estado, ['A1', 'A2']);
  hacer(estado, Reglas.marcarVendidos(estado, ['A1']));
  const r = hacer(estado, Reglas.marcarVendidos(estado, ['A1', 'A1', 'A2']));
  assert.equal(r.data.vendidos, 1);
});

test('marcarVendidos exige una lista con al menos un equipo', () => {
  assert.equal(Reglas.marcarVendidos(estadoVacio(), []).error.codigo, 'SIN_SELECCION');
  assert.equal(Reglas.marcarVendidos(estadoVacio(), 'A1').error.codigo, 'SIN_SELECCION');
});

test('detalleModelo devuelve el modelo con sus equipos y conteos', () => {
  const estado = estadoConModelo();
  agregarSeries(estado, ['B2', 'B1']);
  const r = Reglas.detalleModelo(estado, MODELO_FLUKE.codigo_barras);
  assert.deepEqual(r.data.equipos.map((e) => e.numero_serie), ['B1', 'B2']);
  assert.equal(r.data.modelo.disponibles, 2);
  assert.equal(Reglas.detalleModelo(estado, 'nada').error.codigo, 'MODELO_NO_ENCONTRADO');
});

// ---------- Búsqueda ----------

test('buscar por código, serie, modelo y tipo', () => {
  const estado = estadoConModelo();
  hacer(estado, Reglas.crearModelo(estado, { codigo_barras: '555', tipo: 'Láser', marca: 'Bosch', modelo: 'GLM 50', precio_venta: 1200 }, HOY));
  agregarSeries(estado, ['5CD123']);

  assert.deepEqual(Reglas.buscar(estado, '0123456789').data.map((m) => m.codigo_barras), [MODELO_FLUKE.codigo_barras]);
  assert.deepEqual(Reglas.buscar(estado, 'fluke').data.map((m) => m.modelo), ['62 MAX']);
  assert.deepEqual(Reglas.buscar(estado, 'láser').data.map((m) => m.marca), ['Bosch']);

  const porSerie = Reglas.buscar(estado, '5cd1').data;
  assert.equal(porSerie.length, 1);
  assert.deepEqual(porSerie[0].series_coincidentes, ['5CD123']);

  assert.deepEqual(Reglas.buscar(estado, 'zzz').data, []);
  assert.equal(Reglas.buscar(estado, '   ').error.codigo, 'BUSQUEDA_INVALIDA');
});

// ---------- Exportar / importar ----------

test('criterio: exportar y reimportar en una hoja vacía restaura los mismos datos', () => {
  const origen = estadoConModelo();
  hacer(origen, Reglas.crearModelo(origen, { codigo_barras: '000555', tipo: 'Láser', marca: 'Bosch', modelo: 'GLM 50', precio_venta: 1200.5 }, '2026-10-01'));
  agregarSeries(origen, ['A1', 'A2']);
  hacer(origen, Reglas.crearEquipo(origen, { numero_serie: 'L1', codigo_barras: '000555', precio_compra: 900, estatus: 'Vendido' }, '2026-10-02'));

  const respaldo = JSON.parse(JSON.stringify(Reglas.exportar(origen).data));

  const destino = estadoVacio();
  const r = hacer(destino, Reglas.importar(destino, respaldo, '2030-01-01'));
  assert.equal(r.ok, true);
  assert.deepEqual(destino.modelos, origen.modelos);
  assert.deepEqual(destino.equipos, origen.equipos);
});

test('importar valida todo antes de escribir y reporta fila por fila', () => {
  const estado = estadoVacio();
  const filas = {
    modelos: [
      MODELO_FLUKE,
      { ...MODELO_FLUKE, codigo_barras: '2', tipo: 'Cohete' },
    ],
    equipos: [
      { numero_serie: 'A1', codigo_barras: MODELO_FLUKE.codigo_barras },
      { numero_serie: 'a1', codigo_barras: MODELO_FLUKE.codigo_barras },
      { numero_serie: 'A2', codigo_barras: 'nohay' },
      { numero_serie: 'A3', codigo_barras: MODELO_FLUKE.codigo_barras, fecha_ingreso: '25/11/2026' },
    ],
  };
  const r = Reglas.importar(estado, filas, HOY);
  assert.equal(r.ok, false);
  assert.equal(r.error.codigo, 'IMPORTACION_INVALIDA');
  assert.deepEqual(
    r.error.detalle.map((e) => [e.hoja, e.fila, e.codigo]),
    [['Modelos', 3, 'TIPO_INVALIDO'], ['Equipos', 3, 'SERIE_DUPLICADA'], ['Equipos', 4, 'MODELO_NO_ENCONTRADO'], ['Equipos', 5, 'FECHA_INVALIDA']],
  );
  assert.equal(r.cambios, undefined);
});

test('importar no sobrescribe: una serie que ya existe se reporta como error', () => {
  const estado = estadoConModelo();
  agregarSeries(estado, ['A1']);
  const r = Reglas.importar(estado, { equipos: [{ numero_serie: 'A1', codigo_barras: MODELO_FLUKE.codigo_barras }] }, HOY);
  assert.equal(r.error.codigo, 'IMPORTACION_INVALIDA');
});

test('importar rechaza formatos raros', () => {
  assert.equal(Reglas.importar(estadoVacio(), null, HOY).error.codigo, 'FORMATO_INVALIDO');
  assert.equal(Reglas.importar(estadoVacio(), { modelos: 'x' }, HOY).error.codigo, 'FORMATO_INVALIDO');
});
