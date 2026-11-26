<script setup>
import { nombreModelo, formatoMXN, textoConteo } from '../lib/formato.js'

defineProps({ modelo: { type: Object, required: true } })
</script>

<template>
  <router-link
    class="tarjeta enlace"
    :to="{ name: 'modelo-detalle', params: { codigo: modelo.codigo_barras } }"
  >
    <div class="nombre">{{ nombreModelo(modelo) }}</div>
    <div class="detalle">{{ formatoMXN(modelo.precio_venta) }}</div>
    <div class="conteo">{{ textoConteo(modelo.disponibles, modelo.vendidos) }}</div>
    <div v-if="modelo.series_coincidentes && modelo.series_coincidentes.length" class="detalle">
      Serie: {{ modelo.series_coincidentes.join(', ') }}
    </div>
  </router-link>
</template>
