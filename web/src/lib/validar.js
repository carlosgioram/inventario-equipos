// Validaciones del formulario: dan el aviso en el momento, sin esperar al servidor.
// El servidor vuelve a validar todo (nunca se confía solo en esto).

// Igual que en el servidor: sin espacios y en mayúsculas ("5cd 123" = "5CD123").
export function normalizarSerie(v) {
  return String(v ?? '').replace(/\s+/g, '').toUpperCase()
}

export function normalizarCodigo(v) {
  return String(v ?? '').trim()
}

// Devuelve { valor } o { mensaje }. Vacío es válido solo si es opcional.
export function leerPrecio(v, { opcional = false } = {}) {
  const texto = String(v ?? '').replace(/[$,\s]/g, '')
  if (texto === '') {
    return opcional ? { valor: null } : { mensaje: 'Escribe el precio, por ejemplo 2500.00' }
  }
  const n = Number(texto)
  if (!Number.isFinite(n) || n < 0 || n > 10000000) {
    return { mensaje: 'Escribe un precio válido, por ejemplo 2500.00' }
  }
  return { valor: Math.round(n * 100) / 100 }
}

export function validarSerie(v) {
  const serie = normalizarSerie(v)
  if (serie === '') return { mensaje: 'Escribe el número de serie.' }
  if (serie.length > 64) return { mensaje: 'El número de serie es muy largo.' }
  return { valor: serie }
}

// Devuelve { datos } si todo está bien, o { errores: { campo: mensaje } }.
export function validarModelo(form, tipos) {
  const errores = {}
  const codigo = normalizarCodigo(form.codigo_barras)
  if (codigo === '') errores.codigo_barras = 'Escribe o escanea el código de barras.'
  else if (codigo.length > 128) errores.codigo_barras = 'El código es muy largo.'

  if (!tipos.includes(form.tipo)) errores.tipo = 'Elige un tipo de equipo.'
  if (String(form.marca ?? '').trim() === '') errores.marca = 'Escribe la marca.'
  if (String(form.modelo ?? '').trim() === '') errores.modelo = 'Escribe el modelo.'

  const precio = leerPrecio(form.precio_venta)
  if (precio.mensaje) errores.precio_venta = precio.mensaje

  if (Object.keys(errores).length > 0) return { errores }
  return {
    datos: {
      codigo_barras: codigo,
      tipo: form.tipo,
      marca: String(form.marca).trim(),
      modelo: String(form.modelo).trim(),
      precio_venta: precio.valor,
    },
  }
}
