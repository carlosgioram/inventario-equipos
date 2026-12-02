import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { politicaCSP, pluginCSP } from './csp.js'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..')
const leer = (ruta) => readFileSync(join(raiz, ruta))

// Ancho y alto salen del encabezado IHDR del PNG (bytes 16–23).
function medidasPNG(buffer) {
  expect(buffer.subarray(1, 4).toString('ascii')).toBe('PNG')
  return { ancho: buffer.readUInt32BE(16), alto: buffer.readUInt32BE(20) }
}

describe('PWA instalable', () => {
  const manifest = JSON.parse(leer('public/manifest.webmanifest').toString('utf8'))

  it('el manifest cumple lo que Chrome pide para instalar y abrir a pantalla completa', () => {
    expect(manifest.name).toBeTruthy()
    expect(manifest.short_name).toBeTruthy()
    expect(manifest.start_url).toBe('./') // relativo: funciona en la subcarpeta de GitHub Pages
    expect(manifest.display).toBe('standalone')
    expect(manifest.lang).toBe('es-MX')
    expect(manifest.theme_color).toMatch(/^#[0-9a-f]{6}$/i)
  })

  it('declara íconos de 192 y 512 px, y uno maskable, y los archivos existen con ese tamaño', () => {
    const tamanos = manifest.icons.map((i) => i.sizes)
    expect(tamanos).toContain('192x192')
    expect(tamanos).toContain('512x512')
    expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true)
    for (const icono of manifest.icons) {
      const { ancho, alto } = medidasPNG(leer(`public/${icono.src}`))
      expect(`${ancho}x${alto}`).toBe(icono.sizes)
    }
  })

  it('index.html enlaza el manifest y el ícono de iPhone/Android con rutas que Vite ajusta', () => {
    const html = leer('index.html').toString('utf8')
    expect(html).toContain('rel="manifest"')
    expect(html).toContain('apple-touch-icon')
    expect(html).toContain('<!--CSP-->')
    expect(html).toContain('lang="es"')
  })

  it('el service worker no guarda nada en caché', () => {
    // se quitan los comentarios: solo importa el código
    const sw = leer('public/sw.js').toString('utf8').replace(/\/\/.*$/gm, '')
    expect(sw).not.toMatch(/caches\./)
    expect(sw).not.toMatch(/respondWith/)
    expect(sw).toMatch(/addEventListener\('fetch'/)
  })
})

describe('Política de seguridad (CSP)', () => {
  const csp = politicaCSP()
  const directiva = (nombre) => csp.split('; ').find((d) => d.startsWith(nombre + ' ')) || ''

  it('solo permite scripts propios y nunca eval ni scripts en línea', () => {
    expect(directiva('script-src')).toBe("script-src 'self'")
    expect(csp).not.toContain('unsafe-eval')
    expect(directiva('script-src')).not.toContain('unsafe-inline')
  })

  it('solo deja conectarse a la propia página y a Google Apps Script', () => {
    const conexion = directiva('connect-src').split(' ').slice(1)
    expect(conexion).toEqual(["'self'", 'https://script.google.com', 'https://script.googleusercontent.com'])
  })

  it('bloquea todo lo demás por defecto, plugins y cambios de base', () => {
    expect(csp).toContain("default-src 'none'")
    expect(csp).toContain("object-src 'none'")
    expect(csp).toContain("base-uri 'self'")
    expect(csp).toContain("form-action 'self'")
  })

  it('permite la cámara en el video y los íconos', () => {
    expect(directiva('media-src')).toContain('blob:')
    expect(directiva('img-src')).toContain("'self'")
  })

  it('el plugin la inserta al compilar y solo ahí', () => {
    const plugin = pluginCSP()
    expect(plugin.apply).toBe('build')
    const html = plugin.transformIndexHtml('<head><!--CSP--></head>')
    expect(html).toContain('http-equiv="Content-Security-Policy"')
    expect(html).not.toContain('<!--CSP-->')
  })
})
