import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { rutas } from '../router.js'
import { aCSV } from '../lib/csv.js'

const api = vi.hoisted(() => ({ leer: vi.fn(), escribir: vi.fn(), entrar: vi.fn() }))
vi.mock('../api/index.js', () => ({
  api,
  sesion: { activa: true, token: 't', borrar: vi.fn() },
  hooks: {},
}))

import Respaldo from './Respaldo.vue'

const MODELO = { codigo_barras: '000123', tipo: 'Termómetro', marca: 'Fluke', modelo: '62 MAX', precio_venta: 2500, creado_en: '2026-10-01', actualizado_en: '2026-10-01' }
const EQUIPO = { numero_serie: '5CD123', codigo_barras: '000123', estatus: 'Disponible', precio_compra: null, fecha_ingreso: '2026-10-02' }

async function montar() {
  const router = createRouter({ history: createMemoryHistory(), routes: rutas })
  router.push('/respaldo')
  await router.isReady()
  const w = mount(Respaldo, { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return w
}

const boton = (w, texto) => w.findAll('button, a, label').find((b) => b.text().includes(texto))

async function elegir(w, texto, nombre = 'copia.csv') {
  const archivo = new File([texto], nombre, { type: 'text/csv' })
  const entrada = w.find('input[type=file]')
  Object.defineProperty(entrada.element, 'files', { value: [archivo], configurable: true })
  await entrada.trigger('change')
  await flushPromises()
}

let descargas
beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  descargas = []
  URL.createObjectURL = vi.fn(() => 'blob:falso')
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
    descargas.push({ nombre: this.download, href: this.href })
  })
})
afterEach(() => { document.body.innerHTML = '' })

describe('Respaldo: exportar', () => {
  it('descarga un CSV con fecha en el nombre y recuerda la última copia', async () => {
    api.escribir.mockResolvedValue({ ok: true, data: { modelos: [MODELO], equipos: [EQUIPO] } })
    const w = await montar()
    expect(w.text()).toContain('Todavía no has hecho ninguna copia.')

    await boton(w, 'Guardar copia').trigger('click')
    await flushPromises()

    expect(api.escribir).toHaveBeenCalledWith('exportar')
    expect(descargas).toHaveLength(1)
    expect(descargas[0].nombre).toMatch(/^inventario-\d{4}-\d{2}-\d{2}\.csv$/)
    expect(w.text()).toContain('con 1 modelos y 1 equipos')
    expect(w.text()).toContain('Última copia:')
    expect(localStorage.getItem('inventario.ultimaCopia')).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('si el sistema falla, avisa y no descarga nada', async () => {
    api.escribir.mockResolvedValue({ ok: false, error: { codigo: 'SIN_CONEXION', mensaje: 'No hay conexión con el sistema.' } })
    const w = await montar()
    await boton(w, 'Guardar copia').trigger('click')
    await flushPromises()
    expect(descargas).toHaveLength(0)
    expect(w.text()).toContain('No hay conexión con el sistema.')
  })
})

describe('Respaldo: importar', () => {
  const csvBueno = aCSV({ modelos: [MODELO], equipos: [EQUIPO] })

  it('primero revisa y muestra qué se va a guardar; guarda solo tras confirmar', async () => {
    api.escribir.mockResolvedValueOnce({ ok: true, data: { modelos: 1, equipos: 1 } })
    const w = await montar()
    await elegir(w, csvBueno)

    expect(api.escribir).toHaveBeenCalledTimes(1)
    const [accion, datos] = api.escribir.mock.calls[0]
    expect(accion).toBe('importar')
    expect(datos.solo_validar).toBe(true)
    expect(datos.filas.modelos[0].codigo_barras).toBe('000123') // ceros conservados
    expect(w.text()).toContain('1 modelos')
    expect(w.text()).toContain('Termómetro Fluke 62 MAX')
    expect(w.text()).toContain('Serie 5CD123')

    api.escribir.mockResolvedValueOnce({ ok: true, data: { modelos: 1, equipos: 1 } })
    await boton(w, 'Guardar en el inventario').trigger('click')
    expect(api.escribir).toHaveBeenCalledTimes(1) // falta confirmar
    await boton(w, 'Sí, guardar').trigger('click')
    await flushPromises()

    expect(api.escribir).toHaveBeenCalledTimes(2)
    expect(api.escribir.mock.calls[1][1].solo_validar).toBeUndefined()
    expect(w.text()).toContain('Listo. Se guardaron 1 modelos y 1 equipos.')
  })

  it('cancelar la revisión no guarda nada', async () => {
    api.escribir.mockResolvedValueOnce({ ok: true, data: { modelos: 1, equipos: 1 } })
    const w = await montar()
    await elegir(w, csvBueno)
    await boton(w, 'Cancelar').trigger('click')
    expect(api.escribir).toHaveBeenCalledTimes(1)
    expect(w.text()).not.toContain('El archivo está bien')
  })

  it('muestra los problemas con su fila del archivo y no ofrece guardar', async () => {
    api.escribir.mockResolvedValueOnce({
      ok: false,
      error: {
        codigo: 'IMPORTACION_INVALIDA',
        mensaje: 'x',
        detalle: [{ hoja: 'Equipos', fila: 2, codigo: 'SERIE_DUPLICADA', mensaje: 'Ese número de serie ya está registrado.' }],
      },
    })
    const w = await montar()
    await elegir(w, csvBueno)
    // el único equipo está en la fila 3 del archivo (1 = encabezados, 2 = modelo)
    expect(w.text()).toContain('Fila 3: Ese número de serie ya está registrado.')
    expect(w.text()).toContain('No se guardó nada')
    expect(boton(w, 'Guardar en el inventario')).toBeUndefined()
  })

  it('un archivo que no es una copia de seguridad ni llega al servidor', async () => {
    const w = await montar()
    await elegir(w, 'nombre,edad\nAna,3\n')
    expect(api.escribir).not.toHaveBeenCalled()
    expect(w.text()).toContain('no parece una copia de seguridad')
  })

  it('un archivo vacío de datos avisa', async () => {
    const w = await montar()
    await elegir(w, 'hoja,codigo_barras\n')
    expect(api.escribir).not.toHaveBeenCalled()
    expect(w.text()).toContain('no tiene modelos ni equipos')
  })

  it('rechaza archivos demasiado grandes sin leerlos', async () => {
    const w = await montar()
    const grande = new File(['x'], 'enorme.csv')
    Object.defineProperty(grande, 'size', { value: 5_000_000 })
    const entrada = w.find('input[type=file]')
    Object.defineProperty(entrada.element, 'files', { value: [grande], configurable: true })
    await entrada.trigger('change')
    await flushPromises()
    expect(api.escribir).not.toHaveBeenCalled()
    expect(w.text()).toContain('demasiado grande')
  })
})
