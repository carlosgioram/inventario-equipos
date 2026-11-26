<template>
  <h1>¿Qué quieres hacer?</h1>
  <router-link class="boton enorme" :to="{ name: 'escanear' }">Escanear equipo</router-link>
  <router-link class="boton enorme" :to="{ name: 'inventario' }">Ver inventario</router-link>
  <router-link class="boton enorme" :to="{ name: 'buscar' }">Buscar</router-link>
  <router-link class="boton secundario" :to="{ name: 'respaldo' }">Copia de seguridad</router-link>
</template>
