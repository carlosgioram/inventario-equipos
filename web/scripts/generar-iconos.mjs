// Genera los íconos de la app (código de barras blanco sobre azul) sin depender de
// herramientas de diseño. Uso:  node scripts/generar-iconos.mjs
// Todo el dibujo queda dentro del 80% central, así sirve también como ícono "maskable"
// (Android lo recorta en círculo o cuadrado redondeado sin cortar el dibujo).
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const AZUL = [0x0b, 0x3d, 0x91]
const BLANCO = [0xff, 0xff, 0xff]
const AMBAR = [0xff, 0xb3, 0x00]

// barra, hueco, barra, hueco... (en unidades)
const PATRON = [3, 2, 1, 2, 2, 1, 1, 3, 2, 1, 3, 2, 1, 1, 2, 2, 3, 1, 1, 2, 2, 3]

function crc32(buf) {
  let c
  const tabla = []
  for (let n = 0; n < 256; n++) {
    c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    tabla[n] = c >>> 0
  }
  let r = 0xffffffff
  for (const b of buf) r = tabla[(r ^ b) & 0xff] ^ (r >>> 8)
  return (r ^ 0xffffffff) >>> 0
}

function trozo(tipo, datos) {
  const largo = Buffer.alloc(4)
  largo.writeUInt32BE(datos.length)
  const cuerpo = Buffer.concat([Buffer.from(tipo, 'ascii'), datos])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(cuerpo))
  return Buffer.concat([largo, cuerpo, crc])
}

function codificarPNG(ancho, alto, rgba) {
  const cabecera = Buffer.alloc(13)
  cabecera.writeUInt32BE(ancho, 0)
  cabecera.writeUInt32BE(alto, 4)
  cabecera.set([8, 6, 0, 0, 0], 8) // 8 bits, RGBA
  const filas = Buffer.alloc((ancho * 4 + 1) * alto)
  for (let y = 0; y < alto; y++) {
    filas[y * (ancho * 4 + 1)] = 0
    rgba.copy(filas, y * (ancho * 4 + 1) + 1, y * ancho * 4, (y + 1) * ancho * 4)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    trozo('IHDR', cabecera),
    trozo('IDAT', deflateSync(filas, { level: 9 })),
    trozo('IEND', Buffer.alloc(0)),
  ])
}

function dibujar(lado) {
  const rgba = Buffer.alloc(lado * lado * 4)
  const pintar = (x0, y0, x1, y1, [r, g, b]) => {
    for (let y = Math.round(y0); y < Math.round(y1); y++) {
      for (let x = Math.round(x0); x < Math.round(x1); x++) {
        const i = (y * lado + x) * 4
        rgba[i] = r; rgba[i + 1] = g; rgba[i + 2] = b; rgba[i + 3] = 255
      }
    }
  }
  pintar(0, 0, lado, lado, AZUL)

  const total = PATRON.reduce((a, b) => a + b, 0)
  const ancho = lado * 0.56
  const unidad = ancho / total
  let x = lado * 0.22
  PATRON.forEach((u, i) => {
    if (i % 2 === 0) pintar(x, lado * 0.27, x + u * unidad, lado * 0.73, BLANCO)
    x += u * unidad
  })
  // línea de escaneo
  pintar(lado * 0.16, lado * 0.485, lado * 0.84, lado * 0.515, AMBAR)
  return codificarPNG(lado, lado, rgba)
}

const carpeta = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons')
mkdirSync(carpeta, { recursive: true })
const archivos = {
  'icon-192.png': 192,
  'icon-512.png': 512,
  'icon-maskable-512.png': 512,
  'apple-touch-icon.png': 180,
  'favicon.png': 64,
}
for (const [nombre, lado] of Object.entries(archivos)) {
  writeFileSync(join(carpeta, nombre), dibujar(lado))
  console.log('creado', nombre, `${lado}x${lado}`)
}
