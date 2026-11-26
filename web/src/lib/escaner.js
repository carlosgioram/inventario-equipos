// Lectura de códigos con la cámara trasera.
// 1) API nativa BarcodeDetector (Chrome en Android) — rápida y sin descargar nada.
// 2) Respaldo: @zxing/browser, que solo se descarga si hace falta.

export const FORMATOS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'qr_code']

const RESTRICCIONES = {
  audio: false,
  video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
}

export function hayDetectorNativo(win = globalThis) {
  return typeof win.BarcodeDetector === 'function'
}

export const MENSAJE_SIN_CAMARA =
  'No pudimos abrir la cámara. Puedes escribir el código a mano en el cuadro de abajo.'

/**
 * Abre la cámara en `video` y llama a `alLeer(texto)` cuando detecta un código.
 * Devuelve { detener() }. Lanza Error con mensaje en español si no se puede abrir.
 */
export async function iniciarEscaner(video, alLeer, { win = globalThis, nav = globalThis.navigator } = {}) {
  if (!nav?.mediaDevices?.getUserMedia) {
    throw new Error(MENSAJE_SIN_CAMARA)
  }
  return hayDetectorNativo(win)
    ? iniciarNativo(video, alLeer, win, nav)
    : iniciarZxing(video, alLeer)
}

async function iniciarNativo(video, alLeer, win, nav) {
  let flujo
  try {
    flujo = await nav.mediaDevices.getUserMedia(RESTRICCIONES)
  } catch {
    throw new Error(MENSAJE_SIN_CAMARA)
  }
  video.srcObject = flujo
  video.setAttribute('playsinline', 'true')
  await video.play().catch(() => {})

  const detector = new win.BarcodeDetector({ formats: FORMATOS })
  let activo = true
  let ocupado = false

  const reloj = setInterval(async () => {
    if (!activo || ocupado || video.readyState < 2) return
    ocupado = true
    try {
      const codigos = await detector.detect(video)
      if (activo && codigos.length > 0 && codigos[0].rawValue) {
        alLeer(codigos[0].rawValue)
      }
    } catch {
      // un cuadro que no se pudo leer no es un error: se intenta con el siguiente
    } finally {
      ocupado = false
    }
  }, 150)

  return {
    detener() {
      activo = false
      clearInterval(reloj)
      flujo.getTracks().forEach((t) => t.stop())
      video.srcObject = null
    },
  }
}

async function iniciarZxing(video, alLeer) {
  const { BrowserMultiFormatReader } = await import('@zxing/browser')
  const lector = new BrowserMultiFormatReader()
  let controles
  try {
    controles = await lector.decodeFromConstraints(RESTRICCIONES, video, (resultado) => {
      if (resultado) alLeer(resultado.getText())
    })
  } catch {
    throw new Error(MENSAJE_SIN_CAMARA)
  }
  return { detener: () => controles.stop() }
}
