import { describe, it, expect, vi } from 'vitest'
import { crearCliente } from './cliente.js'
import { crearSesion } from './sesion.js'

function almacenFalso(inicial = {}) {
  const datos = { ...inicial }
  return {
    getItem: (k) => (k in datos ? datos[k] : null),
    setItem: (k, v) => { datos[k] = String(v) },
    removeItem: (k) => { delete datos[k] },
    datos,
  }
}

const respuesta = (json) => Promise.resolve({ json: () => Promise.resolve(json) })

describe('sesión', () => {
  it('guarda y recupera el token mientras no venza', () => {
    const almacen = almacenFalso()
    const s1 = crearSesion(almacen, () => 1000)
    s1.guardar('tok', 2000)
    const s2 = crearSesion(almacen, () => 1500)
    expect(s2.activa).toBe(true)
    expect(s2.token).toBe('tok')
  })
  it('ignora y borra un token vencido o dañado', () => {
    const vencido = almacenFalso({ 'inventario.sesion': JSON.stringify({ token: 'x', expira: 10 }) })
    expect(crearSesion(vencido, () => 1000).activa).toBe(false)
    expect(vencido.datos['inventario.sesion']).toBeUndefined()

    const danado = almacenFalso({ 'inventario.sesion': '{{{' })
    expect(crearSesion(danado, () => 1000).activa).toBe(false)
  })
  it('borrar cierra la sesión', () => {
    const s = crearSesion(almacenFalso(), () => 1)
    s.guardar('tok', 99)
    s.borrar()
    expect(s.activa).toBe(false)
    expect(s.token).toBe('')
  })
})

describe('cliente de la API', () => {
  function montar(fetchFn, extra = {}) {
    const sesion = crearSesion(almacenFalso(), () => 1)
    sesion.guardar('mi-token', 99)
    const cliente = crearCliente({ url: 'https://ejemplo.test/exec', sesion, fetchFn, ...extra })
    return { cliente, sesion }
  }

  it('las lecturas van por GET con el token y los parámetros', async () => {
    const fetchFn = vi.fn(() => respuesta({ ok: true, data: [] }))
    const { cliente } = montar(fetchFn)
    await cliente.leer('modelo', { codigo: '000123' })
    const [url, opciones] = fetchFn.mock.calls[0]
    const u = new URL(url)
    expect(opciones.method).toBe('GET')
    expect(u.searchParams.get('action')).toBe('modelo')
    expect(u.searchParams.get('codigo')).toBe('000123')
    expect(u.searchParams.get('token')).toBe('mi-token')
  })

  it('las escrituras van por POST como text/plain (sin preflight)', async () => {
    const fetchFn = vi.fn(() => respuesta({ ok: true, data: {} }))
    const { cliente } = montar(fetchFn)
    await cliente.escribir('crearEquipo', { numero_serie: 'A1' })
    const [, opciones] = fetchFn.mock.calls[0]
    expect(opciones.method).toBe('POST')
    expect(opciones.headers['Content-Type']).toContain('text/plain')
    expect(JSON.parse(opciones.body)).toEqual({ action: 'crearEquipo', token: 'mi-token', numero_serie: 'A1' })
  })

  it('entrar guarda el token recibido', async () => {
    const fetchFn = vi.fn(() => respuesta({ ok: true, data: { token: 'nuevo', expira: 500 } }))
    const { cliente, sesion } = montar(fetchFn)
    sesion.borrar()
    const r = await cliente.entrar('mi-clave')
    expect(r.ok).toBe(true)
    expect(sesion.token).toBe('nuevo')
    expect(JSON.parse(fetchFn.mock.calls[0][1].body)).toEqual({ action: 'login', clave: 'mi-clave' })
  })

  it('una clave incorrecta no guarda nada', async () => {
    const fetchFn = () => respuesta({ ok: false, error: { codigo: 'CLAVE_INCORRECTA', mensaje: 'Clave incorrecta.' } })
    const { cliente, sesion } = montar(fetchFn)
    sesion.borrar()
    const r = await cliente.entrar('mala')
    expect(r.error.mensaje).toBe('Clave incorrecta.')
    expect(sesion.activa).toBe(false)
  })

  it('si la sesión venció, la borra y avisa', async () => {
    const alVencer = vi.fn()
    const fetchFn = () => respuesta({ ok: false, error: { codigo: 'SESION_VENCIDA', mensaje: 'Tu sesión venció.' } })
    const { cliente, sesion } = montar(fetchFn, { alVencer })
    await cliente.leer('modelos')
    expect(sesion.activa).toBe(false)
    expect(alVencer).toHaveBeenCalledOnce()
  })

  it('sin internet o con respuesta rara da un mensaje claro, sin lanzar errores', async () => {
    const sinRed = montar(() => Promise.reject(new TypeError('Failed to fetch')))
    expect((await sinRed.cliente.leer('modelos')).error.codigo).toBe('SIN_CONEXION')

    const rara = montar(() => respuesta({ hola: 1 }))
    expect((await rara.cliente.leer('modelos')).error.mensaje).toMatch(/conexión/)

    const html = montar(() => Promise.resolve({ json: () => Promise.reject(new SyntaxError('<html>')) }))
    expect((await html.cliente.leer('modelos')).error.codigo).toBe('SIN_CONEXION')
  })

  it('sin URL configurada avisa que falta instalar', async () => {
    const sesion = crearSesion(almacenFalso(), () => 1)
    const cliente = crearCliente({ url: undefined, sesion, fetchFn: vi.fn() })
    expect((await cliente.leer('modelos')).error.codigo).toBe('NO_CONFIGURADO')
  })
})
