const test = require('node:test');
const assert = require('node:assert/strict');
const Auth = require('../src/auth.js');
const { criptoNode } = require('./helpers.js');

const SECRETO = 'a'.repeat(64);

function nuevo() {
  const reloj = { t: 1_800_000_000 };
  const cripto = criptoNode(reloj);
  return { reloj, cripto, auth: Auth.crear(cripto) };
}

test('la clave se guarda como hash con sal, nunca en claro', () => {
  const { auth } = nuevo();
  const r = auth.crearCredencial('mi-clave-segura');
  assert.equal(r.ok, true);
  assert.ok(!JSON.stringify(r.data).includes('mi-clave-segura'));
  assert.equal(r.data.hash.length, 64);
  assert.ok(auth.verificarClave('mi-clave-segura', r.data));
  assert.equal(auth.verificarClave('mi-clave-segurA', r.data), false);
  assert.equal(auth.verificarClave('', r.data), false);
  assert.equal(auth.verificarClave('mi-clave-segura', null), false);
});

test('la misma clave con sal distinta da hash distinto', () => {
  const { auth } = nuevo();
  const a = auth.crearCredencial('mi-clave-segura').data;
  const b = auth.crearCredencial('mi-clave-segura').data;
  assert.notEqual(a.hash, b.hash);
});

test('rechaza claves débiles', () => {
  const { auth } = nuevo();
  assert.equal(auth.crearCredencial('1234').error.codigo, 'CLAVE_DEBIL');
  assert.equal(auth.crearCredencial(12345678).error.codigo, 'CLAVE_DEBIL');
});

test('un token válido se acepta', () => {
  const { auth } = nuevo();
  const { token } = auth.emitirToken(SECRETO);
  assert.equal(token.split('.').length, 3);
  assert.equal(auth.verificarToken(SECRETO, token).ok, true);
});

test('un token vence a los 30 días', () => {
  const { auth, reloj } = nuevo();
  const { token } = auth.emitirToken(SECRETO);
  reloj.t += Auth.DURACION_TOKEN_SEG - 10;
  assert.equal(auth.verificarToken(SECRETO, token).ok, true);
  reloj.t += 20;
  assert.equal(auth.verificarToken(SECRETO, token).error.codigo, 'SESION_VENCIDA');
});

test('un token firmado con otra clave se rechaza (cerrar sesiones)', () => {
  const { auth } = nuevo();
  const { token } = auth.emitirToken(SECRETO);
  assert.equal(auth.verificarToken('b'.repeat(64), token).error.codigo, 'TOKEN_INVALIDO');
});

test('un token alterado se rechaza', () => {
  const { auth, cripto } = nuevo();
  const { token } = auth.emitirToken(SECRETO);
  const [h, c, f] = token.split('.');
  const carga = JSON.parse(cripto.b64urlDecode(c));
  carga.exp += 999999;
  const falso = [h, cripto.b64urlEncode(JSON.stringify(carga)), f].join('.');
  assert.equal(auth.verificarToken(SECRETO, falso).error.codigo, 'TOKEN_INVALIDO');
  assert.equal(auth.verificarToken(SECRETO, token.slice(0, -2) + 'zz').error.codigo, 'TOKEN_INVALIDO');
});

test('un token con alg "none" o sin firma se rechaza', () => {
  const { auth, cripto } = nuevo();
  const h = cripto.b64urlEncode(JSON.stringify({ alg: 'none', typ: 'JWT' }));
  const c = cripto.b64urlEncode(JSON.stringify({ sub: 'dueno', iat: 1_800_000_000, exp: 1_900_000_000 }));
  assert.equal(auth.verificarToken(SECRETO, `${h}.${c}.`).ok, false);
  assert.equal(auth.verificarToken(SECRETO, `${h}.${c}`).ok, false);
});

test('basura, vacíos y tipos raros se rechazan sin romper', () => {
  const { auth } = nuevo();
  for (const t of [undefined, null, '', 'abc', 'a.b.c', 123, {}, 'x'.repeat(5000)]) {
    assert.equal(auth.verificarToken(SECRETO, t).ok, false);
  }
  // sin secreto configurado nunca se acepta nada
  const { token } = auth.emitirToken(SECRETO);
  assert.equal(auth.verificarToken(null, token).ok, false);
  assert.equal(auth.verificarToken('corto', token).ok, false);
});

test('iguales() compara en tiempo constante y con tipos seguros', () => {
  assert.equal(Auth.iguales('abc', 'abc'), true);
  assert.equal(Auth.iguales('abc', 'abd'), false);
  assert.equal(Auth.iguales('abc', 'abcd'), false);
  assert.equal(Auth.iguales('abc', 123), false);
});
