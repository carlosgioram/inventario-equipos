<script setup>
import { ref, onMounted, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '../api/index.js'
import { validarSerie, leerPrecio } from '../lib/validar.js'
import { nombreModelo, formatoMXN, textoConteo } from '../lib/formato.js'
import Campo from '../components/Campo.vue'
import Mensaje from '../components/Mensaje.vue'

const props = defineProps({ codigo: { type: String, required: true } })
const route = useRoute()
const router = useRouter()

const modelo = ref(null)
const cargando = ref(true)
const serie = ref('')
const compra = ref('')
const errores = ref({})
const errorGeneral = ref('')
const guardado = ref(route.query.nuevo ? 'Modelo guardado. Ahora escribe el número de serie.' : '')
const guardando = ref(false)

async function cargarModelo() {
  const r = await api.leer('modelo', { codigo: props.codigo })
  if (r.ok) {
    modelo.value = r.data.modelo
  } else if (r.error.codigo === 'MODELO_NO_ENCONTRADO') {
    router.replace({ name: 'modelo-nuevo', params: { codigo: props.codigo } })
  } else {
    errorGeneral.value = r.error.mensaje
  }
}

onMounted(async () => {
  await cargarModelo()
  cargando.value = false
})

async function guardar() {
  errorGeneral.value = ''
  guardado.value = ''
  errores.value = {}

  const s = validarSerie(serie.value)
  if (s.mensaje) errores.value.serie = s.mensaje
  const c = leerPrecio(compra.value, { opcional: true })
  if (c.mensaje) errores.value.compra = c.mensaje
  if (Object.keys(errores.value).length > 0) return

  guardando.value = true
  const r = await api.escribir('crearEquipo', {
    numero_serie: s.valor,
    codigo_barras: props.codigo,
    precio_compra: c.valor,
  })
  guardando.value = false

  if (!r.ok) {
    // La serie repetida se muestra junto al campo, que es donde se corrige.
    if (r.error.codigo === 'SERIE_DUPLICADA') errores.value.serie = r.error.mensaje
    else errorGeneral.value = r.error.mensaje
    return
  }

  guardado.value = `Guardado: ${nombreModelo(modelo.value)}, serie ${r.data.numero_serie}`
  serie.value = '' // el precio de compra se conserva: suele ser el mismo para todo el lote
  await cargarModelo() // actualiza el conteo
  await nextTick()
  document.getElementById('campo-serie')?.querySelector('input')?.focus()
}
</script>

<template>
  <h1>Agregar series</h1>
  <p v-if="cargando">Cargando…</p>

  <template v-else-if="modelo">
    <div class="tarjeta">
      <div class="nombre">{{ nombreModelo(modelo) }}</div>
      <div class="detalle">Precio de venta: {{ formatoMXN(modelo.precio_venta) }}</div>
      <div class="detalle">{{ textoConteo(modelo.disponibles, modelo.vendidos) }}</div>
    </div>

    <Mensaje v-if="guardado" tipo="ok">{{ guardado }}</Mensaje>

    <form @submit.prevent="guardar">
      <div id="campo-serie">
        <Campo
          v-model="serie"
          etiqueta="Número de serie"
          ayuda="Está en la etiqueta del equipo"
          :error="errores.serie"
          mayusculas
        />
      </div>

      <Campo
        v-model="compra"
        etiqueta="Precio de compra (opcional)"
        ayuda="Si lo llenas, se usa para todas las series que agregues ahora"
        modo-entrada="decimal"
        :error="errores.compra"
      />

      <Mensaje v-if="errorGeneral" tipo="error">{{ errorGeneral }}</Mensaje>

      <button class="boton" type="submit" :disabled="guardando">
        {{ guardando ? 'Guardando…' : 'Guardar serie' }}
      </button>
    </form>

    <router-link class="boton secundario" :to="{ name: 'escanear' }">Escanear otro modelo</router-link>
    <router-link class="boton secundario" :to="{ name: 'inicio' }">Terminar</router-link>
  </template>

  <template v-else>
    <Mensaje v-if="errorGeneral" tipo="error">{{ errorGeneral }}</Mensaje>
    <router-link class="boton secundario" :to="{ name: 'inicio' }">Volver al inicio</router-link>
  </template>
</template>
