<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { api } from '../api/index.js'
import { iniciarEscaner } from '../lib/escaner.js'
import { normalizarCodigo } from '../lib/validar.js'
import Campo from '../components/Campo.vue'
import Mensaje from '../components/Mensaje.vue'

const router = useRouter()

const video = ref(null)
const escaner = ref(null)
const camaraLista = ref(false)
const avisoCamara = ref('')
const manual = ref('')
const error = ref('')
const buscando = ref(false)

// Con el código en mano: si el modelo existe → pedir la serie; si no → alta de modelo.
async function procesar(texto) {
  const codigo = normalizarCodigo(texto)
  if (buscando.value) return
  if (codigo === '') {
    error.value = 'Escribe o escanea un código.'
    return
  }
  buscando.value = true
  error.value = ''
  detener()
  if (navigator.vibrate) navigator.vibrate(100)

  const r = await api.leer('modelo', { codigo })
  buscando.value = false
  if (r.ok) {
    router.push({ name: 'equipo-nuevo', params: { codigo } })
  } else if (r.error.codigo === 'MODELO_NO_ENCONTRADO') {
    router.push({ name: 'modelo-nuevo', params: { codigo } })
  } else {
    error.value = r.error.mensaje
    await abrirCamara()
  }
}

function detener() {
  if (escaner.value) {
    escaner.value.detener()
    escaner.value = null
  }
  camaraLista.value = false
}

async function abrirCamara() {
  avisoCamara.value = ''
  try {
    escaner.value = await iniciarEscaner(video.value, procesar)
    camaraLista.value = true
  } catch (e) {
    avisoCamara.value = e.message
  }
}

onMounted(abrirCamara)
onBeforeUnmount(detener)
</script>

<template>
  <h1>Escanear equipo</h1>
  <p>Apunta la cámara al código de barras de la caja.</p>

  <div v-show="camaraLista" class="camara">
    <video ref="video" muted playsinline></video>
    <div class="marco"></div>
  </div>

  <Mensaje v-if="avisoCamara" tipo="aviso">{{ avisoCamara }}</Mensaje>
  <Mensaje v-if="error" tipo="error">{{ error }}</Mensaje>
  <Mensaje v-if="buscando" tipo="aviso">Buscando…</Mensaje>

  <h2>¿No se puede escanear?</h2>
  <form @submit.prevent="procesar(manual)">
    <Campo v-model="manual" etiqueta="Escribe el código de barras" modo-entrada="text" />
    <button class="boton" type="submit" :disabled="buscando">Buscar este código</button>
  </form>

  <router-link class="boton secundario" :to="{ name: 'inicio' }">Volver al inicio</router-link>
</template>
