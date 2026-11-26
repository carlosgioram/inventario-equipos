import { crearCliente } from './cliente.js'
import { crearSesion } from './sesion.js'

export const sesion = crearSesion()

// `alVencer` se conecta en main.js (necesita el router).
export const hooks = { alVencer: null }

export const api = crearCliente({
  url: import.meta.env.VITE_API_URL,
  sesion,
  alVencer: () => hooks.alVencer && hooks.alVencer(),
})
