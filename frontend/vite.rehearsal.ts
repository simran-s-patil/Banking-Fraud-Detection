import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Separate from normal development. Never proxy to the default application port.
export default defineConfig({
  plugins: [react()],
  envDir: false,
  define: { 'import.meta.env.VITE_SENTINEL_RESPONSE': JSON.stringify('1') },
  server: {
    host: '127.0.0.1', port: 5185, strictPort: true,
    proxy: { '/api': { target: 'http://127.0.0.1:18005' } },
  },
})
