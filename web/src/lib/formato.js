const moneda = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })

// 1234 -> "$1,234.00"
export function formatoMXN(n) {
  return moneda.format(Number(n) || 0)
}

// "Termómetro Fluke 62 MAX"
export function nombreModelo(m) {
  return [m.tipo, m.marca, m.modelo].filter(Boolean).join(' ')
}

// "5 disponibles, 2 vendidos"
export function textoConteo(disponibles, vendidos) {
  const d = disponibles === 1 ? '1 disponible' : `${disponibles} disponibles`
  const v = vendidos === 1 ? '1 vendido' : `${vendidos} vendidos`
  return `${d}, ${v}`
}
