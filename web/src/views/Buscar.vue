<script setup>
import { ref, watch, onBeforeUnmount } from 'vue'
import { api } from '../api/index.js'
import Campo from '../components/Campo.vue'
import TarjetaModelo from '../components/TarjetaModelo.vue'
import Mensaje from '../components/Mensaje.vue'

const texto = ref('')
const resultados = ref([])
const buscado = ref('') // lo último que se buscó de verdad
const cargando = ref(false)
const error = ref('')

let temporizador = null
let ultimaPeticion = 0

async function buscar() {
  clearTimeout(temporizador)
  const q = texto.value.trim()
  if (q === '') {
    resultados.value = []
    buscado.value = ''
    error.value = ''
    return
  }
  const numero = ++ultimaPeticion
  cargando.value = true
  error.value = ''
  const r = await api.leer('buscar', { q })
  if (numero !== ultimaPeticion) return // llegó tarde: ya se pidió otra búsqueda
  cargando.value = false
  if (r.ok) {
    resultados.value = r.data
    buscado.value = q
  } else {
    error.value = r.error.mensaje
  }
}

// Busca solo mientras se escribe, con una pausa para no saturar el sistema.
watch(texto, () => {
  clearTimeout(temporizador)
  temporizador = setTimeout(buscar, 450)
})
onBeforeUnmount(() => clearTimeout(temporizador))
</script>

<template>
  <h1>Buscar</h1>
  <form @submit.prevent="buscar">
    <Campo
      v-model="texto"
      etiqueta="¿Qué buscas?"
      ayuda="Código de barras, número de serie, marca, modelo o tipo"
      tipo="search"
    />
    <button class="boton" type="submit" :disabled="cargando">Buscar</button>
  </form>

  <p v-if="cargando">Buscando…</p>
  <Mensaje v-if="error" tipo="error">{{ error }}</Mensaje>

  <template v-if="!cargando && !error && buscado !== ''">
    <Mensaje v-if="resultados.length === 0" tipo="aviso">No encontramos nada con «{{ buscado }}».</Mensaje>
    <TarjetaModelo v-for="m in resultados" :key="m.codigo_barras" :modelo="m" />
  </template>

  <router-link class="boton secundario" :to="{ name: 'inicio' }">Volver al inicio</router-link>
</template>
