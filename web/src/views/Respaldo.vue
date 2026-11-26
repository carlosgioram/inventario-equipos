<script setup>
import { ref, computed } from 'vue'
import { api } from '../api/index.js'
import { aCSV, leerCSV, erroresConFila } from '../lib/csv.js'
import { nombreModelo } from '../lib/formato.js'
import Confirmar from '../components/Confirmar.vue'
import Mensaje from '../components/Mensaje.vue'

const LLAVE_ULTIMA = 'inventario.ultimaCopia'
const MAX_BYTES = 1500000
const MAX_ERRORES_VISIBLES = 10

const ocupado = ref(false)
const ok = ref('')
const error = ref('')
const ultimaCopia = ref(leerUltimaCopia())

// Importación
const revision = ref(null) // { filas, conteo, errores }
const confirmando = ref(false)

function leerUltimaCopia() {
  try { return localStorage.getItem(LLAVE_ULTIMA) || '' } catch { return '' }
}

function hoyISO() {
  const d = new Date()
  const dos = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`
}

function limpiar() {
  ok.value = ''
  error.value = ''
  revision.value = null
}

// ---------- Exportar ----------

async function exportar() {
  limpiar()
  ocupado.value = true
  const r = await api.escribir('exportar')
  ocupado.value = false
  if (!r.ok) {
    error.value = r.error.mensaje
    return
  }
  const archivo = `inventario-${hoyISO()}.csv`
  const blob = new Blob([aCSV(r.data)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = archivo
  document.body.appendChild(enlace)
  enlace.click()
  enlace.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)

  try { localStorage.setItem(LLAVE_ULTIMA, hoyISO()) } catch { /* sin almacenamiento: no pasa nada */ }
  ultimaCopia.value = hoyISO()
  ok.value =
    `Listo. Se descargó el archivo ${archivo} con ${r.data.modelos.length} modelos y ` +
    `${r.data.equipos.length} equipos. Guárdalo en un lugar seguro.`
}

// ---------- Importar ----------

function leerArchivo(archivo) {
  if (typeof archivo.text === 'function') return archivo.text()
  return new Promise((resolve, reject) => {
    const lector = new FileReader()
    lector.onload = () => resolve(String(lector.result))
    lector.onerror = reject
    lector.readAsText(archivo)
  })
}

async function elegirArchivo(evento) {
  const entrada = evento.target
  const archivo = entrada.files && entrada.files[0]
  limpiar()
  if (!archivo) return

  if (archivo.size > MAX_BYTES) {
    error.value = 'El archivo es demasiado grande. Debe ser una copia de seguridad de este sistema.'
    entrada.value = ''
    return
  }

  ocupado.value = true
  let texto
  try {
    texto = await leerArchivo(archivo)
  } catch {
    ocupado.value = false
    error.value = 'No pudimos leer ese archivo. Intenta con otro.'
    entrada.value = ''
    return
  }
  entrada.value = '' // permite elegir el mismo archivo otra vez

  const leido = leerCSV(texto)
  if (leido.errores.length > 0) {
    ocupado.value = false
    revision.value = { filas: null, conteo: null, errores: leido.errores }
    return
  }
  if (leido.modelos.length + leido.equipos.length === 0) {
    ocupado.value = false
    error.value = 'El archivo no tiene modelos ni equipos.'
    return
  }

  // El servidor revisa todo, pero todavía no guarda nada.
  const filas = { modelos: leido.modelos, equipos: leido.equipos }
  const r = await api.escribir('importar', { filas, solo_validar: true })
  ocupado.value = false

  if (r.ok) {
    revision.value = { filas, conteo: r.data, errores: [], lineas: leido.lineas }
  } else if (r.error.codigo === 'IMPORTACION_INVALIDA') {
    revision.value = { filas: null, conteo: null, errores: erroresConFila(r.error.detalle, leido.lineas) }
  } else {
    error.value = r.error.mensaje
  }
}

async function guardarImportacion() {
  confirmando.value = false
  const filas = revision.value.filas
  ocupado.value = true
  const r = await api.escribir('importar', { filas })
  ocupado.value = false
  if (r.ok) {
    revision.value = null
    ok.value = `Listo. Se guardaron ${r.data.modelos} modelos y ${r.data.equipos} equipos.`
  } else if (r.error.codigo === 'IMPORTACION_INVALIDA') {
    // el inventario cambió entre la revisión y el guardado
    revision.value = { filas: null, conteo: null, errores: erroresConFila(r.error.detalle, revision.value.lineas) }
  } else {
    error.value = r.error.mensaje
  }
}

const erroresVisibles = computed(() => (revision.value?.errores || []).slice(0, MAX_ERRORES_VISIBLES))
const erroresOcultos = computed(() => Math.max((revision.value?.errores.length || 0) - MAX_ERRORES_VISIBLES, 0))

const muestra = computed(() => {
  if (!revision.value?.filas) return { modelos: [], equipos: [] }
  return {
    modelos: revision.value.filas.modelos.slice(0, 5),
    equipos: revision.value.filas.equipos.slice(0, 5),
  }
})
</script>

<template>
  <h1>Copia de seguridad</h1>

  <Mensaje v-if="ok" tipo="ok">{{ ok }}</Mensaje>
  <Mensaje v-if="error" tipo="error">{{ error }}</Mensaje>

  <h2>Guardar una copia</h2>
  <p>Descarga un archivo con todo tu inventario. Haz una copia cada semana.</p>
  <p class="ayuda">{{ ultimaCopia ? `Última copia: ${ultimaCopia}` : 'Todavía no has hecho ninguna copia.' }}</p>
  <button class="boton" type="button" :disabled="ocupado" @click="exportar">
    {{ ocupado && !revision ? 'Preparando…' : 'Guardar copia (descargar)' }}
  </button>

  <h2>Restaurar desde una copia</h2>
  <p>
    Elige un archivo que hayas guardado antes. No borra nada de lo que ya tienes: si un modelo o un
    número de serie ya está registrado, te avisamos y no se guarda nada.
  </p>
  <label class="boton secundario" for="archivo-copia">Elegir archivo…</label>
  <input
    id="archivo-copia"
    class="solo-lector"
    type="file"
    accept=".csv,text/csv"
    :disabled="ocupado"
    @change="elegirArchivo"
  />

  <!-- Hay problemas: no se guarda nada -->
  <section v-if="revision && revision.errores.length > 0" aria-live="polite">
    <Mensaje tipo="error">
      El archivo tiene {{ revision.errores.length }} problema{{ revision.errores.length === 1 ? '' : 's' }}.
      No se guardó nada. Corrige el archivo y vuelve a intentar.
    </Mensaje>
    <ul class="problemas">
      <li v-for="(p, i) in erroresVisibles" :key="i">
        <strong>{{ p.fila ? `Fila ${p.fila}` : 'Archivo' }}:</strong> {{ p.mensaje }}
      </li>
    </ul>
    <p v-if="erroresOcultos > 0" class="ayuda">…y {{ erroresOcultos }} más.</p>
  </section>

  <!-- Todo bien: se muestra lo que se va a guardar y se pide confirmación -->
  <section v-else-if="revision && revision.conteo" aria-live="polite">
    <Mensaje tipo="aviso">
      El archivo está bien. Se guardarán <strong>{{ revision.conteo.modelos }} modelos</strong> y
      <strong>{{ revision.conteo.equipos }} equipos</strong>.
    </Mensaje>

    <div v-if="muestra.modelos.length" class="tarjeta">
      <strong>Modelos (primeros {{ muestra.modelos.length }})</strong>
      <div v-for="m in muestra.modelos" :key="m.codigo_barras" class="detalle">{{ nombreModelo(m) }}</div>
    </div>
    <div v-if="muestra.equipos.length" class="tarjeta">
      <strong>Equipos (primeros {{ muestra.equipos.length }})</strong>
      <div v-for="e in muestra.equipos" :key="e.numero_serie" class="detalle">
        Serie {{ e.numero_serie }}, {{ e.estatus || 'Disponible' }}
      </div>
    </div>

    <button class="boton" type="button" :disabled="ocupado" @click="confirmando = true">Guardar en el inventario</button>
    <button class="boton secundario" type="button" @click="revision = null">Cancelar</button>
  </section>

  <router-link class="boton secundario" :to="{ name: 'inicio' }">Volver al inicio</router-link>

  <Confirmar
    :abierto="confirmando"
    titulo="¿Guardar esta copia en el inventario?"
    :texto="revision?.conteo ? `${revision.conteo.modelos} modelos y ${revision.conteo.equipos} equipos.` : ''"
    texto-si="Sí, guardar"
    @si="guardarImportacion"
    @no="confirmando = false"
  />
</template>
