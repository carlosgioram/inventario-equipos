import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'
import { aCSV, leerCSV, analizarCSV, protegerCelda, desprotegerCelda, erroresConFila } from './csv.js'

// El backend (CommonJS) se usa tal cual para probar la ida y vuelta completa.
const require = createRequire(import.meta.url)
const Reglas = require('../../../apps-script/src/reglas.js')

const CONFIG = { tipos: ['Termómetro', 'Láser', 'Balanza', 'Otro'], estatus: ['Disponible', 'Vendido'] }
const estadoVacio = () => ({ config: CONFIG, modelos: [], equipos: [] })

function aplicar(estado, cambios) {
  for (const c of cambios) {
    if (c.op === 'agregarModelo') estado.modelos.push(c.modelo)
    else if (c.op === 'agregarEquipo') estado.equipos.push(c.equipo)
    else throw new Error('op inesperada ' + c.op)
  }
}

describe('protección contra fórmulas', () => {
  it('antepone comilla a lo que Excel tomaría como fórmula', () => {
    for (const v of ['=SUMA(1)', '+1', '-1', '@x', "'abc"]) {
      expect(protegerCelda(v)).toBe(`'${v}`)
    }
    expect(protegerCelda('normal')).toBe('normal')
    expect(protegerCelda(null)).toBe('')
  })
  it('es reversible para cualquier valor exportado', () => {
    for (const v of ['=1+1', '+52', '-9', '@a', "'x", "'=x", "''x", 'abc', '', '5CD123', '\t=x']) {
      expect(desprotegerCelda(protegerCelda(v))).toBe(v)
    }
  })
  it('no toca una comilla escrita a mano que no protege nada', () => {
    expect(desprotegerCelda("'abc")).toBe("'abc")
  })
})

describe('analizarCSV', () => {
  it('lee comillas, comas, comillas dobles y saltos de línea dentro de comillas', () => {
    const filas = analizarCSV('a,b\r\n"x,y","dice ""hola"""\r\n"uno\ndos",z\r\n')
    expect(filas).toEqual([['a', 'b'], ['x,y', 'dice "hola"'], ['uno\ndos', 'z']])
  })
  it('acepta punto y coma (Excel en español) y finales de línea distintos', () => {
    expect(analizarCSV('a;b\n1;2\r3;4')).toEqual([['a', 'b'], ['1', '2'], ['3', '4']])
  })
  it('ignora líneas vacías y no falla sin salto final', () => {
    expect(analizarCSV('a,b\n\n1,2')).toEqual([['a', 'b'], ['1', '2']])
  })
})

describe('leerCSV', () => {
  it('rechaza archivos que no son una copia de este sistema', () => {
    expect(leerCSV('').errores[0].mensaje).toBe('El archivo está vacío.')
    expect(leerCSV('nombre,edad\nAna,3').errores[0].mensaje).toMatch(/no parece una copia/)
  })
  it('señala las filas con una hoja desconocida, con su número de fila', () => {
    const r = leerCSV('hoja,codigo_barras\nModelos,1\nOtra,2\n')
    expect(r.errores).toEqual([{ fila: 3, mensaje: 'La columna "hoja" debe decir Modelos o Equipos.' }])
    expect(r.modelos).toHaveLength(1)
  })
  it('acepta columnas en otro orden, mayúsculas en encabezados y BOM', () => {
    const r = leerCSV('﻿CODIGO_BARRAS,Hoja,numero_serie\r\n000123,equipos,A1\r\n')
    expect(r.equipos).toEqual([
      { numero_serie: 'A1', codigo_barras: '000123', estatus: '', precio_compra: '', fecha_ingreso: '' },
    ])
  })
  it('guarda en lineas la fila del archivo de cada registro', () => {
    const r = leerCSV('hoja,codigo_barras,numero_serie\nModelos,1,\nEquipos,1,A1\nEquipos,1,A2\n')
    expect(r.lineas).toEqual({ modelos: [2], equipos: [3, 4] })
  })
  it('traduce los errores del servidor a filas del archivo', () => {
    const lineas = { modelos: [2], equipos: [3, 4] }
    const detalle = [
      { hoja: 'Equipos', fila: 3, mensaje: 'Ese número de serie ya está registrado.' }, // 2º equipo
      { hoja: 'Modelos', fila: 2, mensaje: 'Elige un tipo de equipo de la lista.' },
    ]
    expect(erroresConFila(detalle, lineas)).toEqual([
      { hoja: 'Equipos', fila: 4, mensaje: 'Ese número de serie ya está registrado.' },
      { hoja: 'Modelos', fila: 2, mensaje: 'Elige un tipo de equipo de la lista.' },
    ])
  })
})

describe('exportar', () => {
  it('lleva BOM, encabezados y precios con dos decimales', () => {
    const csv = aCSV({
      modelos: [{ codigo_barras: '000123', tipo: 'Láser', marca: 'Bosch', modelo: 'GLM 50', precio_venta: 1200.5, creado_en: '2026-10-01', actualizado_en: '2026-10-01' }],
      equipos: [{ numero_serie: 'L1', codigo_barras: '000123', estatus: 'Disponible', precio_compra: null, fecha_ingreso: '2026-10-02' }],
    })
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    const lineas = csv.slice(1).trim().split('\r\n')
    expect(lineas[0]).toBe('hoja,codigo_barras,tipo,marca,modelo,precio_venta,creado_en,actualizado_en,numero_serie,estatus,precio_compra,fecha_ingreso')
    expect(lineas[1]).toBe('Modelos,000123,Láser,Bosch,GLM 50,1200.50,2026-10-01,2026-10-01,,,,')
    expect(lineas[2]).toBe('Equipos,000123,,,,,,,L1,Disponible,,2026-10-02')
  })

  it('una celda peligrosa sale protegida y nunca empieza con = + - @', () => {
    const csv = aCSV({
      modelos: [{ codigo_barras: '1', tipo: 'Otro', marca: '=HYPERLINK("http://x")', modelo: '@cmd', precio_venta: 1, creado_en: 'a', actualizado_en: 'a' }],
      equipos: [],
    })
    for (const linea of csv.slice(1).trim().split('\r\n').slice(1)) {
      for (const celda of analizarCSV(linea)[0]) expect(celda).not.toMatch(/^[=+\-@]/)
    }
  })
})

describe('criterio: exportar y reimportar en una hoja vacía restaura los mismos datos', () => {
  it('ida y vuelta por CSV con datos difíciles', () => {
    const origen = estadoVacio()
    const crear = (r) => { expect(r.ok).toBe(true); aplicar(origen, r.cambios) }

    crear(Reglas.crearModelo(origen, { codigo_barras: '000123456789', tipo: 'Termómetro', marca: 'Fluke, Inc.', modelo: 'Modelo "62" MAX', precio_venta: 2500 }, '2026-10-01'))
    crear(Reglas.crearModelo(origen, { codigo_barras: '7501234567890', tipo: 'Láser', marca: '=HYPERLINK("http://x")', modelo: '+52 Ñandú', precio_venta: 1200.5 }, '2026-10-05'))
    crear(Reglas.crearModelo(origen, { codigo_barras: "'=raro", tipo: 'Otro', marca: 'Acentos áéíóú', modelo: 'a;b', precio_venta: 99.99 }, '2026-10-06'))
    crear(Reglas.crearEquipo(origen, { numero_serie: '5CD123', codigo_barras: '000123456789' }, '2026-10-02'))
    crear(Reglas.crearEquipo(origen, { numero_serie: '-9988', codigo_barras: '7501234567890', precio_compra: 900.25, estatus: 'Vendido' }, '2026-10-03'))
    crear(Reglas.crearEquipo(origen, { numero_serie: '@X1', codigo_barras: "'=raro" }, '2026-10-04'))

    // exportar -> archivo CSV -> leerlo -> importar en una base vacía
    const csv = aCSV(Reglas.exportar(origen).data)
    const leido = leerCSV(csv)
    expect(leido.errores).toEqual([])

    const destino = estadoVacio()
    const r = Reglas.importar(destino, { modelos: leido.modelos, equipos: leido.equipos }, '2030-01-01')
    expect(r.ok).toBe(true)
    aplicar(destino, r.cambios)

    expect(destino.modelos).toEqual(origen.modelos)
    expect(destino.equipos).toEqual(origen.equipos)
  })
})
