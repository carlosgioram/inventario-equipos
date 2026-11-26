<script setup>
import { ref, onMounted } from 'vue'
import { api } from '../api/index.js'
import TarjetaModelo from '../components/TarjetaModelo.vue'
import Mensaje from '../components/Mensaje.vue'

const modelos = ref([])
const cargando = ref(true)
const error = ref('')

onMounted(async () => {
  const r = await api.leer('modelos')
  cargando.value = false
  if (r.ok) modelos.value = r.data
  else error.value = r.error.mensaje
})
</script>

<template>
  <h1>Inventario</h1>
  <p v-if="cargando">Cargando…</p>
  <Mensaje v-else-if="error" tipo="error">{{ error }}</Mensaje>
  <template v-else>
    <Mensaje v-if="modelos.length === 0" tipo="aviso">
      Todavía no hay modelos. Escanea un equipo para registrar el primero.
    </Mensaje>
    <TarjetaModelo v-for="m in modelos" :key="m.codigo_barras" :modelo="m" />
  </template>

  <router-link class="boton secundario" :to="{ name: 'inicio' }">Volver al inicio</router-link>
</template>
