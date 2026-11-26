import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  // Rutas relativas: funciona en GitHub Pages aunque el sitio viva en una subcarpeta.
  base: './',
  test: {
    environment: 'jsdom',
    globals: false,
  },
})
