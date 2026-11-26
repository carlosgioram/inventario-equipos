<script setup>
import { ref, reactive, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { api } from '../api/index.js'
import { validarModelo } from '../lib/validar.js'
import Campo from '../components/Campo.vue'
import Mensaje from '../components/Mensaje.vue'

const props = defineProps({ codigo: { type: String, required: true } })
const router = useRouter()

const tipos = ref([])
const form = reactive({ codigo_barras: props.codigo, tipo: '', marca: '', modelo: '', precio_venta: '' })
const errores = ref({})
const errorGeneral = ref('')
const cargando = ref(true)
const guardando = ref(false)

onMounted(async () => {
  const r = await api.leer('config')
  cargando.value = false
  if (r.ok) tipos.value = r.data.tipos
  else errorGeneral.value = r.error.mensaje
})

async function guardar() {
  errorGeneral.value = ''
  const v = validarModelo(form, tipos.value)
  errores.value = v.errores || {}
  if (v.errores) return

  guardando.value = true
  const r = await api.escribir('crearModelo', v.datos)
  guardando.value = false
  if (!r.ok) {
    errorGeneral.value = r.error.mensaje
    return
  }
  // Modelo listo: ahora sí se pide el número de serie.
  router.replace({ name: 'equipo-nuevo', params: { codigo: r.data.codigo_barras }, query: { nuevo: '1' } })
}
</script>

<template>
  <h1>Modelo nuevo</h1>
  <Mensaje tipo="aviso">Este código todavía no está registrado. Llena los datos del modelo una sola vez.</Mensaje>

  <p v-if="cargando">Cargando…</p>
  <form v-else @submit.prevent="guardar">
    <Campo v-model="form.codigo_barras" etiqueta="Código de barras" :error="errores.codigo_barras" />

    <label for="tipo">Tipo de equipo</label>
    <select id="tipo" v-model="form.tipo" :aria-invalid="errores.tipo ? 'true' : 'false'">
      <option value="" disabled>Elige uno…</option>
      <option v-for="t in tipos" :key="t" :value="t">{{ t }}</option>
    </select>
    <p v-if="errores.tipo" class="mensaje error" role="alert">{{ errores.tipo }}</p>

    <Campo v-model="form.marca" etiqueta="Marca" ayuda="Por ejemplo: Fluke" :error="errores.marca" />
    <Campo v-model="form.modelo" etiqueta="Modelo" ayuda="Por ejemplo: 62 MAX" :error="errores.modelo" />
    <Campo
      v-model="form.precio_venta"
      etiqueta="Precio de venta (pesos)"
      ayuda="Por ejemplo: 2500.00"
      modo-entrada="decimal"
      :error="errores.precio_venta"
    />

    <Mensaje v-if="errorGeneral" tipo="error">{{ errorGeneral }}</Mensaje>

    <button class="boton" type="submit" :disabled="guardando">
      {{ guardando ? 'Guardando…' : 'Guardar modelo' }}
    </button>
    <router-link class="boton secundario" :to="{ name: 'escanear' }">Cancelar</router-link>
  </form>
</template>
