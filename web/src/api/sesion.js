import { reactive } from 'vue'

const LLAVE = 'inventario.sesion'

// La sesión vive en el teléfono (localStorage). El token vence solo a los 30 días.
export function crearSesion(almacen = globalThis.localStorage, ahoraSeg = () => Math.floor(Date.now() / 1000)) {
  const estado = reactive({ token: '', expira: 0 })

  try {
    const guardado = JSON.parse(almacen.getItem(LLAVE) || 'null')
    if (guardado && typeof guardado.token === 'string' && guardado.expira > ahoraSeg()) {
      estado.token = guardado.token
      estado.expira = guardado.expira
    } else if (guardado) {
      almacen.removeItem(LLAVE)
    }
  } catch {
    // dato dañado: se ignora y se pide la clave otra vez
  }

  return {
    get token() { return estado.token },
    get activa() { return estado.token !== '' && estado.expira > ahoraSeg() },
    guardar(token, expira) {
      estado.token = token
      estado.expira = expira
      almacen.setItem(LLAVE, JSON.stringify({ token, expira }))
    },
    borrar() {
      estado.token = ''
      estado.expira = 0
      almacen.removeItem(LLAVE)
    },
  }
}
