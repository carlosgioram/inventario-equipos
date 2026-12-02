import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { pluginCSP } from './src/csp.js'

export default defineConfig({
  plugins: [vue(), pluginCSP()],
  // Rutas relativas: funciona en GitHub Pages aunque el sitio viva en una subcarpeta.
  base: './',
  test: {
    environment: 'jsdom',
    globals: false,
  },
})
