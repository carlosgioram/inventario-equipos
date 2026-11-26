<script setup>
// tipo: 'error' | 'ok' | 'aviso'. Los errores se anuncian a lectores de pantalla.
defineProps({ tipo: { type: String, default: 'aviso' } })
</script>

<template>
  <div class="mensaje" :class="tipo" :role="tipo === 'error' ? 'alert' : 'status'">
    <slot />
  </div>
</template>
