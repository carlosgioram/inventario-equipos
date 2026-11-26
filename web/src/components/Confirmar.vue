<script setup>
import { ref, watch, nextTick, onBeforeUnmount } from 'vue'

// Confirmación grande y clara. El botón seguro ("No, cancelar") es el que queda enfocado.
const props = defineProps({
  abierto: { type: Boolean, default: false },
  titulo: { type: String, required: true },
  texto: { type: String, default: '' },
  textoSi: { type: String, default: 'Sí' },
  textoNo: { type: String, default: 'No, cancelar' },
  peligro: { type: Boolean, default: false },
})
const emit = defineEmits(['si', 'no'])

const botonNo = ref(null)

function alTeclear(e) {
  if (e.key === 'Escape') emit('no')
}

watch(
  () => props.abierto,
  async (abierto) => {
    if (abierto) {
      document.addEventListener('keydown', alTeclear)
      await nextTick()
      botonNo.value?.focus()
    } else {
      document.removeEventListener('keydown', alTeclear)
    }
  },
  { immediate: true },
)
onBeforeUnmount(() => document.removeEventListener('keydown', alTeclear))
</script>

<template>
  <div v-if="abierto" class="confirmar-fondo">
    <div class="confirmar" role="alertdialog" aria-modal="true" aria-labelledby="confirmar-titulo">
      <h2 id="confirmar-titulo">{{ titulo }}</h2>
      <p v-if="texto">{{ texto }}</p>
      <button ref="botonNo" class="boton secundario" type="button" @click="emit('no')">{{ textoNo }}</button>
      <button class="boton" :class="{ peligro }" type="button" @click="emit('si')">{{ textoSi }}</button>
    </div>
  </div>
</template>
