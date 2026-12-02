<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '../api/index.js'
import { nombreModelo, formatoMXN, textoConteo } from '../lib/formato.js'
import Confirmar from '../components/Confirmar.vue'
import Mensaje from '../components/Mensaje.vue'

const props = defineProps({ codigo: { type: String, required: true } })
const route = useRoute()
const router = useRouter()

const modelo = ref(null)
const equipos = ref([])
const cargando = ref(true)
const seleccion = ref([]) // números de serie marcados con la casilla
const dialogo = ref(null) // { tipo: 'vender' | 'equipo' | 'modelo', serie? }
const trabajando = ref(false)
const ok = ref(route.query.editado ? 'Cambios guardados.' : '')
const error = ref('')

const disponibles = computed(() => equipos.value.filter((e) => e.estatus === 'Disponible'))
const todosMarcados = computed(
  () => disponibles.value.length > 0 && seleccion.value.length === disponibles.value.length,
)

async function cargar() {
  const r = await api.leer('modelo', { codigo: props.codigo })
  if (r.ok) {
    modelo.value = r.data.modelo
    equipos.value = r.data.equipos
    // se quita de la selección lo que ya no esté disponible
    const libres = new Set(disponibles.value.map((e) => e.numero_serie))
    seleccion.value = seleccion.value.filter((s) => libres.has(s))
  } else {
    modelo.value = null
    error.value = r.error.mensaje
  }
}

onMounted(async () => {
  await cargar()
  cargando.value = false
})

function alternarTodos() {
  seleccion.value = todosMarcados.value ? [] : disponibles.value.map((e) => e.numero_serie)
}

const textoDialogo = computed(() => {
  const d = dialogo.value
  if (!d) return null
  const nombre = nombreModelo(modelo.value)
  if (d.tipo === 'vender') {
    const n = seleccion.value.length
    return {
      titulo: n === 1 ? '¿Marcar 1 equipo como vendido?' : `¿Marcar ${n} equipos como vendidos?`,
      texto: nombre,
      si: 'Sí, marcar como vendidos',
      peligro: false,
    }
  }
  if (d.tipo === 'equipo') {
    return {
      titulo: '¿Eliminar este equipo?',
      texto: `${nombre}, serie ${d.serie}. No se puede deshacer.`,
      si: 'Sí, eliminar',
      peligro: true,
    }
  }
  return {
    titulo: '¿Eliminar este modelo?',
    texto: `${nombre}. No se puede deshacer.`,
    si: 'Sí, eliminar',
    peligro: true,
  }
})

async function confirmar() {
  const d = dialogo.value
  dialogo.value = null
  trabajando.value = true
  ok.value = ''
  error.value = ''

  if (d.tipo === 'vender') {
    const series = [...seleccion.value]
    const r = await api.escribir('marcarVendidos', { series })
    if (r.ok) {
      seleccion.value = []
      await cargar()
      const n = r.data.vendidos
      ok.value =
        `Listo: ${n === 1 ? '1 equipo marcado como vendido' : `${n} equipos marcados como vendidos`}. ` +
        `Quedan ${modelo.value.disponibles} disponibles.`
    } else {
      error.value = r.error.mensaje
    }
  } else if (d.tipo === 'equipo') {
    const r = await api.escribir('eliminarEquipo', { numero_serie: d.serie })
    if (r.ok) {
      await cargar()
      ok.value = `Equipo ${d.serie} eliminado.`
    } else {
      error.value = r.error.mensaje
    }
  } else {
    const r = await api.escribir('eliminarModelo', { codigo_barras: props.codigo })
    if (r.ok) {
      router.replace({ name: 'inventario' })
      return
    }
    error.value = r.error.mensaje
  }
  trabajando.value = false
}
</script>

<template>
  <p v-if="cargando">Cargando…</p>

  <template v-else-if="modelo">
    <h1>{{ nombreModelo(modelo) }}</h1>
    <div class="tarjeta">
      <div class="detalle">Precio de venta: {{ formatoMXN(modelo.precio_venta) }}</div>
      <div class="conteo">{{ textoConteo(modelo.disponibles, modelo.vendidos) }}</div>
      <div class="detalle">Código de barras: {{ modelo.codigo_barras }}</div>
    </div>

    <Mensaje v-if="ok" tipo="ok">{{ ok }}</Mensaje>
    <Mensaje v-if="error" tipo="error">{{ error }}</Mensaje>

    <router-link class="boton" :to="{ name: 'equipo-nuevo', params: { codigo } }">Agregar series</router-link>

    <h2>Equipos</h2>
    <Mensaje v-if="equipos.length === 0" tipo="aviso">Este modelo todavía no tiene equipos.</Mensaje>

    <template v-else>
      <button
        v-if="disponibles.length > 0"
        class="boton secundario"
        type="button"
        @click="alternarTodos"
      >
        {{ todosMarcados ? 'Quitar todas las marcas' : 'Marcar todos los disponibles' }}
      </button>

      <ul class="equipos">
        <li v-for="e in equipos" :key="e.numero_serie" class="fila-equipo" :class="{ vendido: e.estatus === 'Vendido' }">
          <label class="casilla">
            <input
              v-model="seleccion"
              type="checkbox"
              :value="e.numero_serie"
              :disabled="e.estatus === 'Vendido'"
            />
            <span>
              <strong>{{ e.numero_serie }}</strong>
              <span class="etiqueta" :class="e.estatus === 'Vendido' ? 'etiqueta-vendido' : 'etiqueta-disponible'">
                {{ e.estatus }}
              </span>
            </span>
          </label>
          <button
            class="boton secundario chico"
            type="button"
            :aria-label="`Eliminar el equipo ${e.numero_serie}`"
            @click="dialogo = { tipo: 'equipo', serie: e.numero_serie }"
          >
            Eliminar
          </button>
        </li>
      </ul>

      <button
        class="boton"
        type="button"
        :disabled="seleccion.length === 0 || trabajando"
        @click="dialogo = { tipo: 'vender' }"
      >
        Marcar como vendidos ({{ seleccion.length }})
      </button>
    </template>

    <h2>Más opciones</h2>
    <router-link class="boton secundario" :to="{ name: 'modelo-editar', params: { codigo } }">
      Editar modelo y precio
    </router-link>

    <p v-if="modelo.total > 0" class="ayuda">
      Para eliminar este modelo, primero elimina todos sus equipos.
    </p>
    <button v-else class="boton secundario" type="button" @click="dialogo = { tipo: 'modelo' }">
      Eliminar este modelo
    </button>

    <router-link class="boton secundario" :to="{ name: 'inventario' }">Volver al inventario</router-link>
  </template>

  <template v-else>
    <Mensaje tipo="error">{{ error || 'No encontramos ese modelo.' }}</Mensaje>
    <router-link class="boton secundario" :to="{ name: 'inventario' }">Volver al inventario</router-link>
  </template>

  <Confirmar
    :abierto="dialogo !== null"
    :titulo="textoDialogo?.titulo || ''"
    :texto="textoDialogo?.texto || ''"
    :texto-si="textoDialogo?.si"
    :peligro="textoDialogo?.peligro"
    @si="confirmar"
    @no="dialogo = null"
  />
</template>
