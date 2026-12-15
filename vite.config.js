import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import path from 'path'
import fs from 'fs'

// One id per build. It is shown on the Account page, written to /version.json, and put into the service worker's cache name.
const BUILD_ID = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC'

// After the build: write dist/version.json (the app compares it with its own id to find out it is old)
// and give the service worker a cache name that changes with every build.
function buildVersionFiles() {
  return {
    name: 'meditrust-build-version-files',
    apply: 'build',
    closeBundle() {
      const dist = path.resolve(__dirname, 'dist')
      if (!fs.existsSync(dist)) return
      fs.writeFileSync(path.join(dist, 'version.json'), JSON.stringify({ build: BUILD_ID }))
      const swPath = path.join(dist, 'sw.js')
      if (fs.existsSync(swPath)) {
        const id = BUILD_ID.replace(/[^0-9]/g, '')
        fs.writeFileSync(swPath, fs.readFileSync(swPath, 'utf8').replace(/__BUILD_ID__/g, id))
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const useMock = mode === 'development' && env.VITE_USE_MOCK === 'true'
  const hasSupabaseConfig = env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY
  const apiClient = useMock
    ? './src/api/devMockClient.js'
    : hasSupabaseConfig
      ? './src/api/supabaseClient.js'
      : './src/api/stubClient.js'

  return {
  logLevel: 'info',
  // Shown on the Account page so we can tell which build a phone is really running.
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
  plugins: [
    react(),
    buildVersionFiles(),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@api-client': path.resolve(__dirname, apiClient),
    },
  },
  server: {
    port: 5173,
    host: true,
  },
  }
})
