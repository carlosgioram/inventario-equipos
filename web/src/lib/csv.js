// Copia de seguridad en CSV: UN solo archivo con las dos hojas.
//   hoja = Modelos  -> usa las columnas de modelo
//   hoja = Equipos  -> usa las columnas de equipo
// Se puede abrir en Excel o Google Sheets (lleva BOM para que se vean bien los acentos).

export const COLUMNAS = [
  'hoja',
  'codigo_barras',
  'tipo', 'marca', 'modelo', 'precio_venta', 'creado_en', 'actualizado_en',
  'numero_serie', 'estatus', 'precio_compra', 'fecha_ingreso',
]

const CAMPOS_MODELO = ['codigo_barras', 'tipo', 'marca', 'modelo', 'precio_venta', 'creado_en', 'actualizado_en']
const CAMPOS_EQUIPO = ['numero_serie', 'codigo_barras', 'estatus', 'precio_compra', 'fecha_ingreso']

// ---------- Protección contra fórmulas (inyección de CSV) ----------
// Excel trata como fórmula lo que empieza con = + - @ (o tab/retorno). Se antepone una
// comilla simple, que Excel muestra como texto. Es reversible y no pierde datos:
//   "=SUMA(1)" <-> "'=SUMA(1)"      "'x" <-> "''x"
const PELIGROSO = /^['=+\-@\t\r]/

export function protegerCelda(valor) {
  const t = valor === null || valor === undefined ? '' : String(valor)
  return PELIGROSO.test(t) ? `'${t}` : t
}

export function desprotegerCelda(celda) {
  return celda.startsWith("'") && PELIGROSO.test(celda.slice(1)) ? celda.slice(1) : celda
}

// ---------- Generar ----------

function citar(texto) {
  return /[",;\r\n]|^\s|\s$/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto
}

function numero(n) {
  return n === null || n === undefined || n === '' ? '' : Number(n).toFixed(2)
}

export function aCSV({ modelos, equipos }) {
  const lineas = [COLUMNAS.join(',')]
  const fila = (valores) => lineas.push(COLUMNAS.map((c) => citar(protegerCelda(valores[c] ?? ''))).join(','))

  for (const m of modelos) {
    fila({ hoja: 'Modelos', ...m, precio_venta: numero(m.precio_venta) })
  }
  for (const e of equipos) {
    fila({ hoja: 'Equipos', ...e, precio_compra: numero(e.precio_compra) })
  }
  return '﻿' + lineas.join('\r\n') + '\r\n'
}

// ---------- Leer ----------

// Lector CSV general (comillas, comas y saltos de línea dentro de comillas).
// Detecta si el archivo usa coma o punto y coma (Excel en español a veces guarda con ;).
export function analizarCSV(texto) {
  const primera = texto.split(/\r\n|\n|\r/, 1)[0] || ''
  const sep = (primera.match(/;/g) || []).length > (primera.match(/,/g) || []).length ? ';' : ','

  const filas = []
  let fila = []
  let campo = ''
  let entreComillas = false

  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]
    if (entreComillas) {
      if (c === '"') {
        if (texto[i + 1] === '"') { campo += '"'; i++ } else { entreComillas = false }
      } else {
        campo += c
      }
    } else if (c === '"') {
      entreComillas = true
    } else if (c === sep) {
      fila.push(campo); campo = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++
      fila.push(campo); campo = ''
      filas.push(fila); fila = []
    } else {
      campo += c
    }
  }
  if (campo !== '' || fila.length > 0) { fila.push(campo); filas.push(fila) }

  // se ignoran las líneas totalmente vacías
  return filas.filter((f) => f.some((v) => v.trim() !== ''))
}

/**
 * Convierte el texto del archivo en { modelos, equipos, lineas, errores }.
 * `lineas.modelos[i]` / `lineas.equipos[i]` = número de fila del archivo (la de
 * encabezados es la 1), para poder decir en qué fila está cada problema.
 */
export function leerCSV(texto) {
  const resultado = { modelos: [], equipos: [], lineas: { modelos: [], equipos: [] }, errores: [] }
  const filas = analizarCSV(String(texto).replace(/^﻿/, ''))

  if (filas.length === 0) {
    resultado.errores.push({ fila: 0, mensaje: 'El archivo está vacío.' })
    return resultado
  }

  const cabecera = filas[0].map((c) => c.trim().toLowerCase())
  if (!cabecera.includes('hoja') || !cabecera.includes('codigo_barras')) {
    resultado.errores.push({
      fila: 1,
      mensaje: 'Este archivo no parece una copia de seguridad de este sistema.',
    })
    return resultado
  }
  const pos = (nombre) => cabecera.indexOf(nombre)

  for (let i = 1; i < filas.length; i++) {
    const celdas = filas[i]
    const valor = (nombre) => {
      const p = pos(nombre)
      return p < 0 || p >= celdas.length ? '' : desprotegerCelda(celdas[p])
    }
    const hoja = valor('hoja').trim().toLowerCase()
    const campos = hoja === 'modelos' ? CAMPOS_MODELO : hoja === 'equipos' ? CAMPOS_EQUIPO : null

    if (!campos) {
      resultado.errores.push({ fila: i + 1, mensaje: 'La columna "hoja" debe decir Modelos o Equipos.' })
      continue
    }
    const objeto = {}
    for (const campo of campos) objeto[campo] = valor(campo)

    const destino = hoja === 'modelos' ? 'modelos' : 'equipos'
    resultado[destino].push(objeto)
    resultado.lineas[destino].push(i + 1)
  }
  return resultado
}

/** Traduce los errores del servidor (hoja + posición) a números de fila del archivo. */
export function erroresConFila(detalle, lineas) {
  return (detalle || []).map((e) => {
    const lista = e.hoja === 'Modelos' ? lineas.modelos : lineas.equipos
    const fila = lista[e.fila - 2] ?? null // el servidor cuenta desde 2 (como la hoja)
    return { fila, hoja: e.hoja, mensaje: e.mensaje }
  })
}
