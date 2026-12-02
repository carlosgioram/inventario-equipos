// Service worker mínimo, SIN caché a propósito.
// Sirve para que Chrome ofrezca instalar la app, pero nunca guarda copias de la
// aplicación ni de los datos: así no puede quedar una versión vieja "pegada" y el
// inventario siempre se pide al sistema en el momento.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (evento) => evento.waitUntil(self.clients.claim()))
self.addEventListener('fetch', () => {
  // no se llama a respondWith: el navegador resuelve cada petición normalmente
})
