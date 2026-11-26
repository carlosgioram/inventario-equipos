import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { rutas } from '../router.js'

const api = vi.hoisted(() => ({ leer: vi.fn(), escribir: vi.fn(), entrar: vi.fn() }))
vi.mock('../api/index.js', () => ({
  api,
  sesion: { activa: true, token: 't', borrar: vi.fn() },
  hooks: {},
}))

import Inventario from './Inventario.vue'
import Buscar from './Buscar.vue'
import ModeloDetalle from './ModeloDetalle.vue'
import EditarModelo from './EditarModelo.vue'

const CODIGO = '0123456789012'

function modelo(disponibles, vendidos, extra = {}) {
  return {
    codigo_barras: CODIGO, tipo: 'Termómetro', marca: 'Fluke', modelo: '62 MAX', precio_venta: 2500,
    disponibles, vendidos, total: disponibles + vendidos, ...extra,
  }
}

function equipo(serie, estatus = 'Disponible') {
  return { numero_serie: serie, codigo_barras: CODIGO, estatus, precio_compra: null, fecha_ingreso: '2026-11-25' }
}

async function montar(componente, props = {}, ruta = '/') {
  const router = createRouter({ history: createMemoryHistory(), routes: rutas })
  router.push(ruta)
  await router.isReady()
  const w = mount(componente, { props, global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return { w, router }
}

const boton = (w, texto) => w.findAll('button, a').find((b) => b.text().includes(texto))

beforeEach(() => vi.clearAllMocks())
afterEach(() => { document.body.innerHTML = '' })

describe('Inventario', () => {
  it('lista los modelos con su conteo de disponibles y vendidos', async () => {
    api.leer.mockResolvedValue({ ok: true, data: [modelo(5, 2), modelo(0, 1, { codigo_barras: '2', modelo: 'GLM', marca: 'Bosch', tipo: 'Láser' })] })
    const { w } = await montar(Inventario)
    expect(w.text()).toContain('Termómetro Fluke 62 MAX')
    expect(w.text()).toContain('5 disponibles, 2 vendidos')
    expect(w.text()).toContain('0 disponibles, 1 vendido')
    expect(w.text()).toContain('$2,500.00')
  })

  it('con la base vacía explica qué hacer', async () => {
    api.leer.mockResolvedValue({ ok: true, data: [] })
    const { w } = await montar(Inventario)
    expect(w.text()).toContain('Todavía no hay modelos')
  })

  it('muestra el error del sistema si falla', async () => {
    api.leer.mockResolvedValue({ ok: false, error: { codigo: 'SIN_CONEXION', mensaje: 'No hay conexión con el sistema.' } })
    const { w } = await montar(Inventario)
    expect(w.text()).toContain('No hay conexión con el sistema.')
  })
})

describe('Buscar', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }))
  afterEach(() => vi.useRealTimers())

  it('busca mientras se escribe (con pausa) y muestra la serie que coincidió', async () => {
    api.leer.mockResolvedValue({ ok: true, data: [modelo(1, 0, { series_coincidentes: ['5CD123'] })] })
    const { w } = await montar(Buscar)
    await w.find('input').setValue('5cd')
    expect(api.leer).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(500)
    await flushPromises()
    expect(api.leer).toHaveBeenCalledWith('buscar', { q: '5cd' })
    expect(w.text()).toContain('Termómetro Fluke 62 MAX')
    expect(w.text()).toContain('Serie: 5CD123')
  })

  it('avisa cuando no hay resultados', async () => {
    api.leer.mockResolvedValue({ ok: true, data: [] })
    const { w } = await montar(Buscar)
    await w.find('input').setValue('zzz')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(w.text()).toContain('No encontramos nada con «zzz»')
  })

  it('con el cuadro vacío no consulta nada', async () => {
    const { w } = await montar(Buscar)
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(api.leer).not.toHaveBeenCalled()
  })
})

describe('Detalle de modelo', () => {
  const cinco = ['A1', 'A2', 'A3', 'A4', 'A5'].map((s) => equipo(s))

  function detalle(m, equipos) {
    return { ok: true, data: { modelo: m, equipos } }
  }

  it('muestra conteo arriba y la lista de equipos con casilla', async () => {
    api.leer.mockResolvedValue(detalle(modelo(5, 0), cinco))
    const { w } = await montar(ModeloDetalle, { codigo: CODIGO })
    expect(w.text()).toContain('5 disponibles, 0 vendidos')
    expect(w.findAll('input[type=checkbox]').length).toBe(5)
    expect(boton(w, 'Marcar como vendidos (0)').attributes('disabled')).toBeDefined()
  })

  it('criterio: marcar 3 de 5 pide confirmación y deja 2 disponibles y 3 vendidos', async () => {
    api.leer
      .mockResolvedValueOnce(detalle(modelo(5, 0), cinco))
      .mockResolvedValueOnce(detalle(modelo(2, 3), [equipo('A1', 'Vendido'), equipo('A2'), equipo('A3', 'Vendido'), equipo('A4'), equipo('A5', 'Vendido')]))
    api.escribir.mockResolvedValue({ ok: true, data: { vendidos: 3 } })
    const { w } = await montar(ModeloDetalle, { codigo: CODIGO })

    const casillas = w.findAll('input[type=checkbox]')
    await casillas[0].setValue(true)
    await casillas[2].setValue(true)
    await casillas[4].setValue(true)
    await boton(w, 'Marcar como vendidos (3)').trigger('click')

    // todavía no se guardó nada: primero se confirma
    expect(api.escribir).not.toHaveBeenCalled()
    expect(w.text()).toContain('¿Marcar 3 equipos como vendidos?')

    await boton(w, 'Sí, marcar como vendidos').trigger('click')
    await flushPromises()

    expect(api.escribir).toHaveBeenCalledWith('marcarVendidos', { series: ['A1', 'A3', 'A5'] })
    expect(w.text()).toContain('2 disponibles, 3 vendidos')
    expect(w.text()).toContain('Listo: 3 equipos marcados como vendidos. Quedan 2 disponibles.')
  })

  it('cancelar la confirmación no guarda nada', async () => {
    api.leer.mockResolvedValue(detalle(modelo(5, 0), cinco))
    const { w } = await montar(ModeloDetalle, { codigo: CODIGO })
    await w.findAll('input[type=checkbox]')[0].setValue(true)
    await boton(w, 'Marcar como vendidos (1)').trigger('click')
    await boton(w, 'No, cancelar').trigger('click')
    expect(api.escribir).not.toHaveBeenCalled()
    expect(w.text()).not.toContain('¿Marcar')
  })

  it('los equipos vendidos no se pueden volver a marcar', async () => {
    api.leer.mockResolvedValue(detalle(modelo(1, 1), [equipo('A1'), equipo('A2', 'Vendido')]))
    const { w } = await montar(ModeloDetalle, { codigo: CODIGO })
    const casillas = w.findAll('input[type=checkbox]')
    expect(casillas[0].attributes('disabled')).toBeUndefined()
    expect(casillas[1].attributes('disabled')).toBeDefined()
  })

  it('"Marcar todos los disponibles" selecciona solo los disponibles', async () => {
    api.leer.mockResolvedValue(detalle(modelo(2, 1), [equipo('A1'), equipo('A2', 'Vendido'), equipo('A3')]))
    const { w } = await montar(ModeloDetalle, { codigo: CODIGO })
    await boton(w, 'Marcar todos los disponibles').trigger('click')
    expect(w.text()).toContain('Marcar como vendidos (2)')
  })

  it('eliminar un equipo siempre pide confirmación', async () => {
    api.leer.mockResolvedValue(detalle(modelo(1, 0), [equipo('A1')]))
    api.escribir.mockResolvedValue({ ok: true, data: { numero_serie: 'A1' } })
    const { w } = await montar(ModeloDetalle, { codigo: CODIGO })

    await boton(w, 'Eliminar').trigger('click')
    expect(api.escribir).not.toHaveBeenCalled()
    expect(w.text()).toContain('¿Eliminar este equipo?')
    expect(w.text()).toContain('No se puede deshacer')

    await boton(w, 'Sí, eliminar').trigger('click')
    await flushPromises()
    expect(api.escribir).toHaveBeenCalledWith('eliminarEquipo', { numero_serie: 'A1' })
  })

  it('regla 8: con equipos no ofrece eliminar el modelo y explica por qué', async () => {
    api.leer.mockResolvedValue(detalle(modelo(1, 0), [equipo('A1')]))
    const { w } = await montar(ModeloDetalle, { codigo: CODIGO })
    expect(boton(w, 'Eliminar este modelo')).toBeUndefined()
    expect(w.text()).toContain('primero elimina todos sus equipos')
  })

  it('sin equipos, eliminar el modelo pide confirmación y vuelve al inventario', async () => {
    api.leer.mockResolvedValue(detalle(modelo(0, 0), []))
    api.escribir.mockResolvedValue({ ok: true, data: { codigo_barras: CODIGO } })
    const { w, router } = await montar(ModeloDetalle, { codigo: CODIGO })

    await boton(w, 'Eliminar este modelo').trigger('click')
    expect(w.text()).toContain('¿Eliminar este modelo?')
    await boton(w, 'Sí, eliminar').trigger('click')
    await flushPromises()

    expect(api.escribir).toHaveBeenCalledWith('eliminarModelo', { codigo_barras: CODIGO })
    expect(router.currentRoute.value.name).toBe('inventario')
  })

  it('si el servidor rechaza una acción, muestra su mensaje', async () => {
    api.leer.mockResolvedValue(detalle(modelo(1, 0), [equipo('A1')]))
    api.escribir.mockResolvedValue({ ok: false, error: { codigo: 'SERIE_NO_ENCONTRADA', mensaje: 'No encontramos ese número de serie.' } })
    const { w } = await montar(ModeloDetalle, { codigo: CODIGO })
    await boton(w, 'Eliminar').trigger('click')
    await boton(w, 'Sí, eliminar').trigger('click')
    await flushPromises()
    expect(w.text()).toContain('No encontramos ese número de serie.')
  })
})

describe('Editar modelo', () => {
  beforeEach(() => {
    api.leer.mockImplementation((accion) =>
      Promise.resolve(
        accion === 'config'
          ? { ok: true, data: { tipos: ['Termómetro', 'Láser'] } }
          : { ok: true, data: { modelo: modelo(1, 0), equipos: [] } },
      ),
    )
  })

  it('carga los datos actuales, incluido el precio', async () => {
    const { w } = await montar(EditarModelo, { codigo: CODIGO })
    const campos = w.findAll('input')
    expect(campos[0].element.value).toBe('Fluke')
    expect(campos[1].element.value).toBe('62 MAX')
    expect(campos[2].element.value).toBe('2500')
    expect(w.find('select').element.value).toBe('Termómetro')
  })

  it('guarda el nuevo precio y vuelve al detalle', async () => {
    api.escribir.mockResolvedValue({ ok: true, data: {} })
    const { w, router } = await montar(EditarModelo, { codigo: CODIGO })
    await w.findAll('input')[2].setValue('2700.50')
    await w.find('form').trigger('submit')
    await flushPromises()

    expect(api.escribir).toHaveBeenCalledWith('actualizarModelo', {
      codigo_barras: CODIGO, tipo: 'Termómetro', marca: 'Fluke', modelo: '62 MAX', precio_venta: 2700.5,
    })
    expect(router.currentRoute.value.name).toBe('modelo-detalle')
  })

  it('un precio inválido no se envía', async () => {
    const { w } = await montar(EditarModelo, { codigo: CODIGO })
    await w.findAll('input')[2].setValue('mucho')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(api.escribir).not.toHaveBeenCalled()
    expect(w.text()).toContain('Escribe un precio válido')
  })
})
