import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  // never publish a build that cannot reach its database
  if (command === 'build' && !(env.VITE_SUPABASE_URL && env.VITE_SUPABASE_KEY)) {
    throw new Error('Set VITE_SUPABASE_URL and VITE_SUPABASE_KEY before building')
  }
  const build = process.env.WORKERS_CI_COMMIT_SHA || String(Date.now())
  return {
    define: { __BUILD__: JSON.stringify(build) },
    plugins: [react(), {
      name: 'version-file',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build }) })
      },
    }],
  }
})
