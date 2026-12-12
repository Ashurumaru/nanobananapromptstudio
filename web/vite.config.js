import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const core = process.env.NANO_BANANA_CORE_BUILD === '1'

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: '/',
  publicDir: 'public',
  esbuild: { jsx: 'automatic' },
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: { '/api': 'http://127.0.0.1:4318' },
  },
  preview: {
    host: '127.0.0.1',
    port: 4321,
    proxy: { '/api': 'http://127.0.0.1:4318' },
  },
  build: {
    outDir: core ? '../dist/ashura-core' : 'dist',
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      onwarn(warning, warn) {
        if (warning.code === 'MODULE_LEVEL_DIRECTIVE') return
        warn(warning)
      },
    },
  },
})
