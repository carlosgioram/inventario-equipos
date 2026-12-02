import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { rutas } from '../router.js'

// Se reemplaza la API por una falsa: aquí se prueba lo que ve y hace la persona.
const api = vi.hoisted(() => ({ leer: vi.fn(), escribir: vi.fn(), entrar: vi.fn() }))
vi.mock('../api/index.js', () => ({
  api,
  sesion: { activa: true, token: 't', borrar: vi.fn() },
  hooks: {},
}))

import NuevoEquipo from './NuevoEquipo.vue'
import NuevoModelo from './NuevoModelo.vue'
import Entrar from './Entrar.vue'

const FLUKE = {
  codigo_barras: '0123456789012', tipo: 'Termómetro', marca: 'Fluke', modelo: '62 MAX',
  precio_venta: 2500, disponibles: 5, vendidos: 2,
}

async function montar(componente, props, ruta = '/') {
  const router = createRouter({ history: createMemoryHistory(), routes: rutas })
  router.push(ruta)
  await router.isReady()
  const w = mount(componente, { props, global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return { w, router }
}

const boton = (w, texto) => w.findAll('button, a').find((b) => b.text().includes(texto))

beforeEach(() => {
  vi.clearAllMocks()
})

describe('Agregar series', () => {
  beforeEach(() => {
    api.leer.mockResolvedValue({ ok: true, data: { modelo: FLUKE, equipos: [] } })
  })

  it('muestra el modelo y pide solo el número de serie', async () => {
    const { w } = await montar(NuevoEquipo, { codigo: FLUKE.codigo_barras })
    expect(w.text()).toContain('Termómetro Fluke 62 MAX')
    expect(w.text()).toContain('$2,500.00')
    expect(w.text()).toContain('5 disponibles, 2 vendidos')
    expect(w.findAll('input').length).toBe(2) // serie + precio de compra (opcional)
  })

  it('guarda y muestra el mensaje de confirmación', async () => {
    api.escribir.mockResolvedValue({ ok: true, data: { numero_serie: '5CD123' } })
    const { w } = await montar(NuevoEquipo, { codigo: FLUKE.codigo_barras })
    await w.find('input').setValue('5cd 123')
    await w.find('form').trigger('submit')
    await flushPromises()

    expect(api.escribir).toHaveBeenCalledWith('crearEquipo', {
      numero_serie: '5CD123', codigo_barras: FLUKE.codigo_barras, precio_compra: null,
    })
    expect(w.text()).toContain('Guardado: Termómetro Fluke 62 MAX, serie 5CD123')
    expect(w.find('input').element.value).toBe('') // listo para la siguiente serie
  })

  it('usa los textos de "series" y no el confuso "equipo"', async () => {
    const { w } = await montar(NuevoEquipo, { codigo: FLUKE.codigo_barras })
    expect(w.find('h1').text()).toBe('Agregar series')
    expect(boton(w, 'Guardar serie')).toBeDefined()
    expect(boton(w, 'Escanear otro modelo')).toBeDefined()
    expect(w.text()).not.toContain('Guardar equipo')
  })

  it('el precio de compra es un campo visible, no un desplegable escondido', async () => {
    const { w } = await montar(NuevoEquipo, { codigo: FLUKE.codigo_barras })
    expect(w.find('details').exists()).toBe(false)
    const etiquetas = w.findAll('label').map((l) => l.text())
    expect(etiquetas.some((t) => t.includes('Precio de compra (opcional)'))).toBe(true)
    expect(w.findAll('input')[1].isVisible()).toBe(true)
  })

  it('envía el precio de compra y lo conserva para la siguiente serie del lote', async () => {
    api.escribir.mockResolvedValue({ ok: true, data: { numero_serie: 'A1' } })
    const { w } = await montar(NuevoEquipo, { codigo: FLUKE.codigo_barras })
    const [serie, compra] = w.findAll('input')
    await compra.setValue('1,800.50')

    await serie.setValue('A1')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(api.escribir).toHaveBeenLastCalledWith('crearEquipo', {
      numero_serie: 'A1', codigo_barras: FLUKE.codigo_barras, precio_compra: 1800.5,
    })
    expect(w.findAll('input')[0].element.value).toBe('') // la serie se limpia
    expect(w.findAll('input')[1].element.value).toBe('1,800.50') // el precio se queda

    await w.findAll('input')[0].setValue('A2')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(api.escribir).toHaveBeenLastCalledWith('crearEquipo', {
      numero_serie: 'A2', codigo_barras: FLUKE.codigo_barras, precio_compra: 1800.5,
    })
  })

  it('un precio de compra inválido avisa y no guarda', async () => {
    const { w } = await montar(NuevoEquipo, { codigo: FLUKE.codigo_barras })
    const [serie, compra] = w.findAll('input')
    await serie.setValue('A1')
    await compra.setValue('mucho')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(api.escribir).not.toHaveBeenCalled()
    expect(w.text()).toContain('Escribe un precio válido')
  })

  it('una serie repetida se muestra junto al campo', async () => {
    api.escribir.mockResolvedValue({
      ok: false, error: { codigo: 'SERIE_DUPLICADA', mensaje: 'Ese número de serie ya está registrado.' },
    })
    const { w } = await montar(NuevoEquipo, { codigo: FLUKE.codigo_barras })
    await w.find('input').setValue('5CD123')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(w.text()).toContain('Ese número de serie ya está registrado.')
    expect(w.text()).not.toContain('Guardado:')
  })

  it('no manda nada si falta la serie', async () => {
    const { w } = await montar(NuevoEquipo, { codigo: FLUKE.codigo_barras })
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(api.escribir).not.toHaveBeenCalled()
    expect(w.text()).toContain('Escribe el número de serie.')
  })

  it('si el modelo no existe, lleva al alta de modelo', async () => {
    api.leer.mockResolvedValue({ ok: false, error: { codigo: 'MODELO_NO_ENCONTRADO', mensaje: 'x' } })
    const { router } = await montar(NuevoEquipo, { codigo: '999' })
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('modelo-nuevo')
    expect(router.currentRoute.value.params.codigo).toBe('999')
  })
})

describe('Modelo nuevo', () => {
  beforeEach(() => {
    api.leer.mockResolvedValue({ ok: true, data: { tipos: ['Termómetro', 'Láser', 'Otro'] } })
  })

  it('trae el código ya llenado y los tipos de la hoja', async () => {
    const { w } = await montar(NuevoModelo, { codigo: '000555' })
    expect(w.find('input').element.value).toBe('000555')
    expect(w.findAll('option').map((o) => o.text())).toEqual(['Elige uno…', 'Termómetro', 'Láser', 'Otro'])
  })

  it('no guarda con datos incompletos', async () => {
    const { w } = await montar(NuevoModelo, { codigo: '000555' })
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(api.escribir).not.toHaveBeenCalled()
    expect(w.text()).toContain('Elige un tipo de equipo.')
    expect(w.text()).toContain('Escribe la marca.')
  })

  it('al guardar pasa a pedir la serie', async () => {
    api.escribir.mockResolvedValue({ ok: true, data: { codigo_barras: '000555' } })
    const { w, router } = await montar(NuevoModelo, { codigo: '000555' })
    await w.find('select').setValue('Láser')
    const campos = w.findAll('input')
    await campos[1].setValue('Bosch')
    await campos[2].setValue('GLM 50')
    await campos[3].setValue('1200')
    await w.find('form').trigger('submit')
    await flushPromises()

    expect(api.escribir).toHaveBeenCalledWith('crearModelo', {
      codigo_barras: '000555', tipo: 'Láser', marca: 'Bosch', modelo: 'GLM 50', precio_venta: 1200,
    })
    expect(router.currentRoute.value.name).toBe('equipo-nuevo')
  })
})

describe('Entrar', () => {
  it('muestra el mensaje del servidor si la clave es incorrecta', async () => {
    api.entrar.mockResolvedValue({ ok: false, error: { codigo: 'CLAVE_INCORRECTA', mensaje: 'Clave incorrecta.' } })
    const { w } = await montar(Entrar, {}, '/entrar')
    await w.find('input').setValue('mala')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(w.text()).toContain('Clave incorrecta.')
  })

  it('oculta la clave por defecto y permite mostrarla', async () => {
    const { w } = await montar(Entrar, {}, '/entrar')
    expect(w.find('input').attributes('type')).toBe('password')
    await w.find('input[type=checkbox]').setValue(true)
    expect(w.find('input').attributes('type')).toBe('text')
  })
})
