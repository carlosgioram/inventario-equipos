const test = require('node:test');
const assert = require('node:assert/strict');
const Reglas = require('../src/reglas.js');
const Auth = require('../src/auth.js');
const { crearApi } = require('../src/api.js');
const { HOY, criptoNode, estadoVacio, repoMemoria, MODELO_FLUKE } = require('./helpers.js');

const CLAVE = 'clave-del-dueno-123';

function montar({ repo, configurado = true } = {}) {
  const reloj = { t: 1_800_000_000 };
  const auth = Auth.crear(criptoNode(reloj));
  const estado = estadoVacio();
  const credencial = auth.crearCredencial(CLAVE).data;
  let intentos = 0;
  let esperas = 0;
  const errores = [];
  const api = crearApi({
    Reglas, Auth, auth,
    repo: repo || repoMemoria(estado),
    intentos: { leer: () => intentos, sumar: () => { intentos++; }, limpiar: () => { intentos = 0; } },
    credencial: () => (configurado ? credencial : null),
    secreto: () => (configurado ? 'c'.repeat(64) : null),
    hoy: () => HOY,
    candado: (fn) => fn(),
    esperar: () => { esperas++; },
    registrar: (e) => errores.push(e),
  });
  return { api, estado, reloj, errores, esperas: () => esperas };
}

function entrar(ctx) {
  const r = ctx.api.manejar('POST', { action: 'login', clave: CLAVE });
  assert.equal(r.ok, true);
  return r.data.token;
}

test('sin token no se lee ni se escribe nada', () => {
  const { api, estado } = montar();
  assert.equal(api.manejar('GET', { action: 'modelos' }).error.codigo, 'TOKEN_INVALIDO');
  assert.equal(api.manejar('GET', { action: 'modelos', token: 'basura' }).error.codigo, 'TOKEN_INVALIDO');
  const r = api.manejar('POST', { action: 'crearModelo', ...MODELO_FLUKE });
  assert.equal(r.error.codigo, 'TOKEN_INVALIDO');
  assert.equal(estado.modelos.length, 0);
});

test('login correcto entrega un token que sirve para leer y escribir', () => {
  const ctx = montar();
  const token = entrar(ctx);
  const creado = ctx.api.manejar('POST', { action: 'crearModelo', token, ...MODELO_FLUKE });
  assert.equal(creado.ok, true);
  const lista = ctx.api.manejar('GET', { action: 'modelos', token });
  assert.equal(lista.data[0].modelo, '62 MAX');
});

test('login con clave mala da un mensaje genérico', () => {
  const ctx = montar();
  const r = ctx.api.manejar('POST', { action: 'login', clave: 'otra-clave-123' });
  assert.deepEqual(r.error, { codigo: 'CLAVE_INCORRECTA', mensaje: 'Clave incorrecta.' });
  assert.equal(ctx.esperas(), 1);
});

test('tras 5 intentos fallidos se bloquea, incluso con la clave buena', () => {
  const ctx = montar();
  for (let i = 0; i < 5; i++) {
    assert.equal(ctx.api.manejar('POST', { action: 'login', clave: 'mala-clave-' + i }).error.codigo, 'CLAVE_INCORRECTA');
  }
  const r = ctx.api.manejar('POST', { action: 'login', clave: CLAVE });
  assert.equal(r.error.codigo, 'BLOQUEADO');
});

test('un login correcto reinicia el contador de intentos', () => {
  const ctx = montar();
  for (let i = 0; i < 4; i++) { ctx.api.manejar('POST', { action: 'login', clave: 'mala-clave-' + i }); }
  entrar(ctx);
  for (let i = 0; i < 4; i++) { ctx.api.manejar('POST', { action: 'login', clave: 'mala-clave-' + i }); }
  assert.equal(ctx.api.manejar('POST', { action: 'login', clave: CLAVE }).ok, true);
});

test('sin clave configurada, el sistema avisa que no está listo', () => {
  const ctx = montar({ configurado: false });
  assert.equal(ctx.api.manejar('POST', { action: 'login', clave: CLAVE }).error.codigo, 'NO_CONFIGURADO');
  assert.equal(ctx.api.manejar('GET', { action: 'modelos', token: 'x' }).error.codigo, 'NO_CONFIGURADO');
});

test('las escrituras no se aceptan por GET ni el login por GET', () => {
  const ctx = montar();
  const token = entrar(ctx);
  assert.equal(ctx.api.manejar('GET', { action: 'crearModelo', token, ...MODELO_FLUKE }).error.codigo, 'ACCION_DESCONOCIDA');
  assert.equal(ctx.api.manejar('GET', { action: 'login', clave: CLAVE }).error.codigo, 'ACCION_DESCONOCIDA');
  assert.equal(ctx.estado.modelos.length, 0);
});

test('acciones raras no llegan a ejecutar nada (prototype pollution)', () => {
  const ctx = montar();
  const token = entrar(ctx);
  for (const action of ['constructor', '__proto__', 'toString', 'hasOwnProperty', undefined, 42, null]) {
    assert.equal(ctx.api.manejar('POST', { action, token }).error.codigo, 'ACCION_DESCONOCIDA', String(action));
    assert.equal(ctx.api.manejar('GET', { action, token }).error.codigo, 'ACCION_DESCONOCIDA', String(action));
  }
});

test('cuerpos que no son objetos se rechazan', () => {
  const { api } = montar();
  for (const cuerpo of [null, 'texto', 5, [], undefined]) {
    assert.equal(api.manejar('POST', cuerpo).error.codigo, 'FORMATO_INVALIDO');
  }
});

test('flujo completo: modelo, serie, serie repetida, vender, buscar, exportar', () => {
  const ctx = montar();
  const token = entrar(ctx);
  const llamar = (accion, datos = {}) => ctx.api.manejar('POST', { action: accion, token, ...datos });

  assert.equal(llamar('crearModelo', MODELO_FLUKE).ok, true);
  assert.equal(llamar('crearEquipo', { numero_serie: '5CD123', codigo_barras: MODELO_FLUKE.codigo_barras }).ok, true);

  const repetida = llamar('crearEquipo', { numero_serie: '5CD123', codigo_barras: MODELO_FLUKE.codigo_barras });
  assert.equal(repetida.error.codigo, 'SERIE_DUPLICADA');
  assert.equal(ctx.estado.equipos.length, 1);

  assert.equal(llamar('marcarVendidos', { series: ['5CD123'] }).data.vendidos, 1);

  const modelo = ctx.api.manejar('GET', { action: 'modelo', token, codigo: MODELO_FLUKE.codigo_barras });
  assert.equal(modelo.data.modelo.vendidos, 1);
  assert.equal(modelo.data.modelo.disponibles, 0);

  const busqueda = ctx.api.manejar('GET', { action: 'buscar', token, q: '5cd' });
  assert.equal(busqueda.data.length, 1);

  const respaldo = llamar('exportar');
  assert.equal(respaldo.data.equipos.length, 1);
  assert.equal('cambios' in respaldo, false);
});

test('importar por la API escribe solo si todo es válido', () => {
  const ctx = montar();
  const token = entrar(ctx);
  const malo = ctx.api.manejar('POST', { action: 'importar', token, filas: { modelos: [{ ...MODELO_FLUKE, tipo: 'Cohete' }] } });
  assert.equal(malo.error.codigo, 'IMPORTACION_INVALIDA');
  assert.equal(ctx.estado.modelos.length, 0);

  const bueno = ctx.api.manejar('POST', { action: 'importar', token, filas: { modelos: [MODELO_FLUKE] } });
  assert.equal(bueno.ok, true);
  assert.equal(ctx.estado.modelos.length, 1);
});

test('importar con solo_validar revisa pero no escribe; sin la opción sí escribe', () => {
  const ctx = montar();
  const token = entrar(ctx);
  const filas = { modelos: [MODELO_FLUKE], equipos: [{ numero_serie: 'A1', codigo_barras: MODELO_FLUKE.codigo_barras }] };

  const prueba = ctx.api.manejar('POST', { action: 'importar', token, filas, solo_validar: true });
  assert.deepEqual(prueba.data, { modelos: 1, equipos: 1 });
  assert.equal(ctx.estado.modelos.length, 0);
  assert.equal(ctx.estado.equipos.length, 0);

  // con errores, solo_validar también los reporta
  const mala = ctx.api.manejar('POST', { action: 'importar', token, solo_validar: true, filas: { modelos: [{ ...MODELO_FLUKE, tipo: 'Cohete' }] } });
  assert.equal(mala.error.codigo, 'IMPORTACION_INVALIDA');

  const real = ctx.api.manejar('POST', { action: 'importar', token, filas });
  assert.equal(real.ok, true);
  assert.equal(ctx.estado.modelos.length, 1);
  assert.equal(ctx.estado.equipos.length, 1);
});

test('solo_validar solo vale si es exactamente true', () => {
  const ctx = montar();
  const token = entrar(ctx);
  ctx.api.manejar('POST', { action: 'importar', token, filas: { modelos: [MODELO_FLUKE] }, solo_validar: 'true' });
  assert.equal(ctx.estado.modelos.length, 1);
});

test('un error inesperado no filtra detalles al usuario', () => {
  const estado = estadoVacio();
  const repo = { leer: () => { throw new Error('secreto interno: tabla X'); }, aplicar: () => {} };
  const ctx = montar({ repo });
  const token = entrar(ctx);
  const r = ctx.api.manejar('GET', { action: 'modelos', token });
  assert.equal(r.error.codigo, 'ERROR_INTERNO');
  assert.ok(!JSON.stringify(r).includes('secreto interno'));
  assert.equal(ctx.errores.length, 1);
  void estado;
});

test('config devuelve los tipos de equipo de la hoja Config', () => {
  const ctx = montar();
  const token = entrar(ctx);
  const r = ctx.api.manejar('GET', { action: 'config', token });
  assert.deepEqual(r.data.tipos, ['Termómetro', 'Láser', 'Balanza', 'Otro']);
  assert.equal(ctx.api.manejar('GET', { action: 'config' }).error.codigo, 'TOKEN_INVALIDO');
});

test('la respuesta de éxito y error siempre tiene la forma acordada', () => {
  const ctx = montar();
  const token = entrar(ctx);
  const ok = ctx.api.manejar('GET', { action: 'modelos', token });
  assert.deepEqual(Object.keys(ok).sort(), ['data', 'ok']);
  const mal = ctx.api.manejar('GET', { action: 'modelos' });
  assert.deepEqual(Object.keys(mal).sort(), ['error', 'ok']);
  assert.deepEqual(Object.keys(mal.error).sort(), ['codigo', 'mensaje']);
});
