import { createApp } from 'vue'
import App from './App.vue'
import { crearRouter } from './router.js'
import { sesion, hooks } from './api/index.js'
import './styles.css'

const router = crearRouter(sesion)

// Si el servidor dice que la sesión ya no sirve, se vuelve a pedir la clave.
hooks.alVencer = () => router.push({ name: 'entrar', query: { vencida: '1' } })

createApp(App).use(router).mount('#app')
