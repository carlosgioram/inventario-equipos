import { describe, it, expect } from 'vitest'
import { formatoMXN, nombreModelo, textoConteo } from './formato.js'
import { normalizarSerie, leerPrecio, validarSerie, validarModelo } from './validar.js'
import { hayDetectorNativo, iniciarEscaner, MENSAJE_SIN_CAMARA } from './escaner.js'

describe('formato', () => {
  it('muestra pesos mexicanos como $1,234.00', () => {
    expect(formatoMXN(1234)).toBe('$1,234.00')
    expect(formatoMXN(2500.5)).toBe('$2,500.50')
    expect(formatoMXN(0)).toBe('$0.00')
  })
  it('arma el nombre del modelo', () => {
    expect(nombreModelo({ tipo: 'Termómetro', marca: 'Fluke', modelo: '62 MAX' })).toBe('Termómetro Fluke 62 MAX')
  })
  it('cuenta en singular y plural', () => {
    expect(textoConteo(5, 2)).toBe('5 disponibles, 2 vendidos')
    expect(textoConteo(1, 1)).toBe('1 disponible, 1 vendido')
  })
})

describe('validar', () => {
  it('normaliza la serie igual que el servidor', () => {
    expect(normalizarSerie(' 5cd 123 ')).toBe('5CD123')
  })
  it('pide la serie', () => {
    expect(validarSerie('   ').mensaje).toBe('Escribe el número de serie.')
    expect(validarSerie('5cd123').valor).toBe('5CD123')
  })
  it('lee precios con signo y comas', () => {
    expect(leerPrecio('$2,500.456').valor).toBe(2500.46)
    expect(leerPrecio('').mensaje).toBeTruthy()
    expect(leerPrecio('', { opcional: true }).valor).toBeNull()
    expect(leerPrecio('abc').mensaje).toBeTruthy()
    expect(leerPrecio('-5').mensaje).toBeTruthy()
  })
  it('valida el formulario de modelo y deja el código como texto', () => {
    const tipos = ['Termómetro', 'Otro']
    const mal = validarModelo({ codigo_barras: '', tipo: '', marca: '', modelo: '', precio_venta: '' }, tipos)
    expect(Object.keys(mal.errores).sort()).toEqual(['codigo_barras', 'marca', 'modelo', 'precio_venta', 'tipo'])

    const bien = validarModelo(
      { codigo_barras: ' 000123 ', tipo: 'Termómetro', marca: ' Fluke ', modelo: '62 MAX', precio_venta: '2500' },
      tipos,
    )
    expect(bien.datos).toEqual({
      codigo_barras: '000123', tipo: 'Termómetro', marca: 'Fluke', modelo: '62 MAX', precio_venta: 2500,
    })
  })
})

describe('escáner', () => {
  it('detecta si el navegador trae BarcodeDetector', () => {
    expect(hayDetectorNativo({ BarcodeDetector: function () {} })).toBe(true)
    expect(hayDetectorNativo({})).toBe(false)
  })
  it('sin cámara da un mensaje en español sencillo', async () => {
    await expect(iniciarEscaner({}, () => {}, { win: {}, nav: {} })).rejects.toThrow(MENSAJE_SIN_CAMARA)
  })
  it('si el usuario niega el permiso, da el mismo mensaje', async () => {
    const nav = { mediaDevices: { getUserMedia: () => Promise.reject(new Error('NotAllowedError')) } }
    await expect(
      iniciarEscaner({}, () => {}, { win: { BarcodeDetector: function () {} }, nav }),
    ).rejects.toThrow(MENSAJE_SIN_CAMARA)
  })
})
