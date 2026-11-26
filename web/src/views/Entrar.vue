<script setup>
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '../api/index.js'
import Campo from '../components/Campo.vue'
import Mensaje from '../components/Mensaje.vue'

const route = useRoute()
const router = useRouter()

const clave = ref('')
const verClave = ref(false)
const error = ref('')
const cargando = ref(false)

async function entrar() {
  error.value = ''
  if (clave.value === '') {
    error.value = 'Escribe tu clave.'
    return
  }
  cargando.value = true
  const r = await api.entrar(clave.value)
  cargando.value = false
  if (!r.ok) {
    error.value = r.error.mensaje
    return
  }
  clave.value = ''
  router.replace({ name: 'inicio' })
}
</script>

<template>
  <h1>Entrar</h1>
  <Mensaje v-if="route.query.vencida" tipo="aviso">Tu sesión terminó. Escribe tu clave otra vez.</Mensaje>

  <form @submit.prevent="entrar">
    <Campo
      v-model="clave"
      etiqueta="Tu clave"
      :tipo="verClave ? 'text' : 'password'"
      autocompletar="current-password"
    />
    <label class="casilla">
      <input v-model="verClave" type="checkbox" />
      Mostrar la clave
    </label>

    <Mensaje v-if="error" tipo="error">{{ error }}</Mensaje>

    <button class="boton" type="submit" :disabled="cargando">
      {{ cargando ? 'Entrando…' : 'Entrar' }}
    </button>
  </form>
</template>
