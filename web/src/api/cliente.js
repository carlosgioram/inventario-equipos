// Cliente de la API (Google Apps Script). Siempre devuelve { ok, data } o { ok:false, error }.
// Nunca lanza excepciones: así las pantallas solo tienen que revisar `ok`.

const ERRORES_DE_SESION = ['TOKEN_INVALIDO', 'SESION_VENCIDA']

const SIN_CONEXION = {
  ok: false,
  error: {
    codigo: 'SIN_CONEXION',
    mensaje: 'No hay conexión con el sistema. Revisa tu internet e intenta de nuevo.',
  },
}

const SIN_URL = {
  ok: false,
  error: {
    codigo: 'NO_CONFIGURADO',
    mensaje: 'La app todavía no está conectada al sistema. Pide ayuda para terminar la instalación.',
  },
}

export function crearCliente({ url, sesion, fetchFn = (...a) => fetch(...a), alVencer, tiempoMax = 25000 }) {
  async function pedir(ruta, opciones) {
    if (!url) return SIN_URL
    const control = new AbortController()
    const reloj = setTimeout(() => control.abort(), tiempoMax)
    try {
      const respuesta = await fetchFn(ruta, { ...opciones, signal: control.signal })
      const json = await respuesta.json()
      if (!json || typeof json.ok !== 'boolean') return SIN_CONEXION
      if (!json.ok && ERRORES_DE_SESION.includes(json.error?.codigo)) {
        sesion.borrar()
        if (alVencer) alVencer()
      }
      return json
    } catch {
      return SIN_CONEXION
    } finally {
      clearTimeout(reloj)
    }
  }

  // Lecturas (GET): el token va en la dirección.
  function leer(action, parametros = {}) {
    const consulta = new URLSearchParams({ action, token: sesion.token || '', ...parametros })
    return pedir(`${url}?${consulta}`, { method: 'GET' })
  }

  // Escrituras (POST): cuerpo JSON como text/plain para evitar el preflight de CORS.
  function escribir(action, datos = {}) {
    return pedir(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, token: sesion.token || '', ...datos }),
    })
  }

  async function entrar(clave) {
    const r = await pedir(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'login', clave }),
    })
    if (r.ok) sesion.guardar(r.data.token, r.data.expira)
    return r
  }

  return { leer, escribir, entrar }
}
