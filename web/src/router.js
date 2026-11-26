import { createRouter, createWebHashHistory } from 'vue-router'
import Entrar from './views/Entrar.vue'
import Inicio from './views/Inicio.vue'
import Escanear from './views/Escanear.vue'
import NuevoModelo from './views/NuevoModelo.vue'
import NuevoEquipo from './views/NuevoEquipo.vue'

export const rutas = [
  { path: '/entrar', name: 'entrar', component: Entrar },
  { path: '/', name: 'inicio', component: Inicio, meta: { privada: true } },
  { path: '/escanear', name: 'escanear', component: Escanear, meta: { privada: true } },
  { path: '/modelo/nuevo/:codigo', name: 'modelo-nuevo', component: NuevoModelo, meta: { privada: true }, props: true },
  { path: '/equipo/nuevo/:codigo', name: 'equipo-nuevo', component: NuevoEquipo, meta: { privada: true }, props: true },
  { path: '/:resto(.*)*', redirect: '/' },
]

// Hash (#/ruta): funciona en GitHub Pages sin configurar el servidor.
export function crearRouter(sesion, historial = createWebHashHistory()) {
  const router = createRouter({ history: historial, routes: rutas })
  router.beforeEach((to) => {
    if (to.meta.privada && !sesion.activa) return { name: 'entrar' }
    if (to.name === 'entrar' && sesion.activa) return { name: 'inicio' }
  })
  return router
}
