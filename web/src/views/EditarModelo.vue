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
  const [config, detalle] = await Promise.all([api.leer('config'), api.leer('modelo', { codigo: props.codigo })])
  cargando.value = false
  if (!config.ok) return (errorGeneral.value = config.error.mensaje)
  if (!detalle.ok) return (errorGeneral.value = detalle.error.mensaje)
  tipos.value = config.data.tipos
  const m = detalle.data.modelo
  Object.assign(form, { tipo: m.tipo, marca: m.marca, modelo: m.modelo, precio_venta: String(m.precio_venta) })
})

async function guardar() {
  errorGeneral.value = ''
  const v = validarModelo(form, tipos.value)
  errores.value = v.errores || {}
  if (v.errores) return

  guardando.value = true
  const r = await api.escribir('actualizarModelo', v.datos)
  guardando.value = false
  if (!r.ok) {
    errorGeneral.value = r.error.mensaje
    return
  }
  router.replace({ name: 'modelo-detalle', params: { codigo: props.codigo }, query: { editado: '1' } })
}
</script>

<template>
  <h1>Editar modelo</h1>
  <p v-if="cargando">Cargando…</p>

  <form v-else-if="tipos.length" @submit.prevent="guardar">
    <p class="ayuda">Código de barras: <strong>{{ codigo }}</strong> (no se puede cambiar)</p>

    <label for="tipo">Tipo de equipo</label>
    <select id="tipo" v-model="form.tipo" :aria-invalid="errores.tipo ? 'true' : 'false'">
      <option v-for="t in tipos" :key="t" :value="t">{{ t }}</option>
    </select>
    <p v-if="errores.tipo" class="mensaje error" role="alert">{{ errores.tipo }}</p>

    <Campo v-model="form.marca" etiqueta="Marca" :error="errores.marca" />
    <Campo v-model="form.modelo" etiqueta="Modelo" :error="errores.modelo" />
    <Campo
      v-model="form.precio_venta"
      etiqueta="Precio de venta (pesos)"
      ayuda="Por ejemplo: 2500.00"
      modo-entrada="decimal"
      :error="errores.precio_venta"
    />

    <Mensaje v-if="errorGeneral" tipo="error">{{ errorGeneral }}</Mensaje>

    <button class="boton" type="submit" :disabled="guardando">
      {{ guardando ? 'Guardando…' : 'Guardar cambios' }}
    </button>
    <router-link class="boton secundario" :to="{ name: 'modelo-detalle', params: { codigo } }">Cancelar</router-link>
  </form>

  <template v-else>
    <Mensaje v-if="errorGeneral" tipo="error">{{ errorGeneral }}</Mensaje>
    <router-link class="boton secundario" :to="{ name: 'inventario' }">Volver al inventario</router-link>
  </template>
</template>
