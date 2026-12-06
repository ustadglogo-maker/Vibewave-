import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

function manualChunks(id) {
  if (!id.includes('node_modules')) return
  if (id.includes('/@supabase/')) return 'supabase'
  if (id.includes('/lucide-react/')) return 'icons'
  if (id.includes('/react-router')) return 'router'
  if (id.includes('/react-dom/') || id.includes('/react/')) return 'framework'
  return 'vendor'
}

export default defineConfig({
  plugins: [react()],
  server: { host: true },
  build: {
    rollupOptions: {
      output: { manualChunks },
    },
  },
})
