// Política de seguridad del contenido (CSP) para la app publicada.
// Le dice al navegador qué puede cargar y a dónde puede conectarse. Si alguien lograra
// meter código ajeno en la página, no podría mandar datos a otro servidor.
export function politicaCSP() {
  return [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'", // Vue ajusta estilos de elementos al mostrar/ocultar
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "font-src 'self'",
    // el sistema (Apps Script) responde desde script.google.com y script.googleusercontent.com
    "connect-src 'self' https://script.google.com https://script.googleusercontent.com",
    "manifest-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ')
}

// Plugin de Vite: inserta la CSP solo al compilar (en desarrollo Vite necesita scripts propios).
export function pluginCSP() {
  return {
    name: 'inventario-csp',
    apply: 'build',
    transformIndexHtml(html) {
      const meta = `<meta http-equiv="Content-Security-Policy" content="${politicaCSP()}" />`
      return html.replace('<!--CSP-->', meta)
    },
  }
}
