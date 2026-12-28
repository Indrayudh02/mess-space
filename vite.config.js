import { readFileSync } from 'node:fs'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  // never publish a build that cannot reach its database
  if (command === 'build' && !(env.VITE_SUPABASE_URL && env.VITE_SUPABASE_KEY)) {
    throw new Error('Set VITE_SUPABASE_URL and VITE_SUPABASE_KEY before building')
  }
  const build = process.env.WORKERS_CI_COMMIT_SHA || String(Date.now())
  // the version name people see: raise it in package.json for every release
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
  return {
    define: { __BUILD__: JSON.stringify(build), __APP_VERSION__: JSON.stringify(version) },
    plugins: [react(), {
      name: 'version-file',
      generateBundle(_, bundle) {
        const files = ['/', '/manifest.webmanifest', '/icon-192.png', ...Object.keys(bundle)
          .filter((f) => f !== 'index.html' && !/html2canvas|purify|index\.es/.test(f)).map((f) => '/' + f)]
        const sw = readFileSync('src/sw.template.js', 'utf8')
          .replace('__FILES__', JSON.stringify(files)).replace('__VERSION__', build)
        this.emitFile({ type: 'asset', fileName: 'sw.js', source: sw })
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build, version }) })
      },
    }],
  }
})
