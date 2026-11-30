import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'JOBS_API_')
  const target = env.JOBS_API_PROXY_TARGET || 'http://localhost:3000'
  const hiringEnv = loadEnv(mode, process.cwd(), 'HIRING_')
  const hiringTarget = hiringEnv.HIRING_API_PROXY_TARGET || 'http://localhost:3000'

  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        '/api/company-jobs': { target, changeOrigin: true },
        '/api/cvs': { target: hiringTarget, changeOrigin: true },
        '/api/applications': { target: hiringTarget, changeOrigin: true },
      },
    },
  }
})
