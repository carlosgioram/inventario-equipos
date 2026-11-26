<script setup>
import { useRouter } from 'vue-router'
import { sesion } from './api/index.js'

const router = useRouter()

function salir() {
  sesion.borrar()
  router.push({ name: 'entrar' })
}
</script>

<template>
  <header class="barra">
    <strong>Inventario</strong>
    <button v-if="sesion.activa" class="boton barra-boton" type="button" @click="salir">Salir</button>
  </header>
  <main class="pantalla">
    <router-view />
  </main>
</template>
