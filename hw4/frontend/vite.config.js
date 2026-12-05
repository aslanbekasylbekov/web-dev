import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// `npm run dev` (without Docker): the app calls /api/..., Vite forwards it to the backend
// and strips the /api prefix - the same thing nginx does in the Docker image.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.VITE_API_PROXY_TARGET || 'http://localhost:8000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
})
