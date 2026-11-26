import { createRouter, createWebHashHistory } from 'vue-router'
import Entrar from './views/Entrar.vue'
import Inicio from './views/Inicio.vue'
import Escanear from './views/Escanear.vue'
import NuevoModelo from './views/NuevoModelo.vue'
import NuevoEquipo from './views/NuevoEquipo.vue'
import Inventario from './views/Inventario.vue'
import Buscar from './views/Buscar.vue'
import ModeloDetalle from './views/ModeloDetalle.vue'
import EditarModelo from './views/EditarModelo.vue'
import Respaldo from './views/Respaldo.vue'

export const rutas = [
  { path: '/entrar', name: 'entrar', component: Entrar },
  { path: '/', name: 'inicio', component: Inicio, meta: { privada: true } },
  { path: '/escanear', name: 'escanear', component: Escanear, meta: { privada: true } },
  { path: '/modelo/nuevo/:codigo', name: 'modelo-nuevo', component: NuevoModelo, meta: { privada: true }, props: true },
  { path: '/equipo/nuevo/:codigo', name: 'equipo-nuevo', component: NuevoEquipo, meta: { privada: true }, props: true },
  { path: '/inventario', name: 'inventario', component: Inventario, meta: { privada: true } },
  { path: '/buscar', name: 'buscar', component: Buscar, meta: { privada: true } },
  { path: '/inventario/:codigo', name: 'modelo-detalle', component: ModeloDetalle, meta: { privada: true }, props: true },
  { path: '/inventario/:codigo/editar', name: 'modelo-editar', component: EditarModelo, meta: { privada: true }, props: true },
  { path: '/respaldo', name: 'respaldo', component: Respaldo, meta: { privada: true } },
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
