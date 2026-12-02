import { createApp } from 'vue'
import App from './App.vue'
import { crearRouter } from './router.js'
import { sesion, hooks } from './api/index.js'
import './styles.css'

const router = crearRouter(sesion)

// Si el servidor dice que la sesión ya no sirve, se vuelve a pedir la clave.
hooks.alVencer = () => router.push({ name: 'entrar', query: { vencida: '1' } })

createApp(App).use(router).mount('#app')

// Permite instalar la app en el teléfono (el service worker no guarda nada en caché).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {})
}
