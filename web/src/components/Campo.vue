<script setup>
import { useId } from 'vue'

// Campo de texto grande con etiqueta, ayuda y mensaje de error.
const modelo = defineModel({ type: String, default: '' })
defineProps({
  etiqueta: { type: String, required: true },
  ayuda: { type: String, default: '' },
  error: { type: String, default: '' },
  tipo: { type: String, default: 'text' },
  modoEntrada: { type: String, default: undefined },
  autocompletar: { type: String, default: 'off' },
  mayusculas: { type: Boolean, default: false },
})
const id = useId()
</script>

<template>
  <div>
    <label :for="id">
      {{ etiqueta }}
      <span v-if="ayuda" class="ayuda">{{ ayuda }}</span>
    </label>
    <input
      :id="id"
      v-model="modelo"
      :type="tipo"
      :inputmode="modoEntrada"
      :autocomplete="autocompletar"
      :autocapitalize="mayusculas ? 'characters' : 'off'"
      autocorrect="off"
      spellcheck="false"
      :aria-invalid="error ? 'true' : 'false'"
      :aria-describedby="error ? id + '-error' : undefined"
    />
    <p v-if="error" :id="id + '-error'" class="mensaje error" role="alert">{{ error }}</p>
  </div>
</template>
