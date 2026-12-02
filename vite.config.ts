import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
function offlineManifest(native: boolean, base: string): Plugin {
  return {
    name: 'water-offline-manifest',
    enforce: 'post',
    generateBundle(_options, bundle) {
      if (native) return
      const core = new Set<string>(['index.html', 'manifest.json', 'icon-192.png', 'icon-512.png'])
      const visit = (name: string) => {
        if (core.has(name)) return
        core.add(name)
        const item = bundle[name]
        if (item?.type === 'chunk') item.imports.forEach(visit)
      }
      for (const [name, item] of Object.entries(bundle)) {
        if (item.type === 'chunk' && item.isEntry) visit(name)
        if (name.endsWith('.css')) core.add(name)
      }
      const template = readFileSync('scripts/sw-template.js', 'utf8')
      const entry = Object.values(bundle).find((item) => item.type === 'chunk' && item.isEntry)!.fileName
      const version = createHash('sha256')
        .update(template)
        .update(readFileSync('index.html'))
        .update(readFileSync('public/manifest.json'))
        .update(readFileSync('public/icon-192.png'))
        .update(readFileSync('public/icon-512.png'))
        .update([...Object.keys(bundle)].sort().join('|'))
        .digest('hex')
        .slice(0, 16)
      const source = template
        .replaceAll('__ENTRY_FILE__', JSON.stringify(base + entry))
        .replaceAll('__CACHE_NAME__', JSON.stringify(`health-water-v3-${version}`))
        .replaceAll('__BASE_PATH__', JSON.stringify(base))
        .replaceAll('__CORE_FILES__', JSON.stringify([...core].map((name) => base + name)))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
  }
}
export default defineConfig(({ mode, command }) => {
  const native = mode.startsWith('native')
  const cloud = mode.includes('cloud')
  const base = native ? './' : '/health-water-app/'
  const localEdition = mode.includes('vnext')
  const keys = [
    'VITE_FIREBASE_API_KEY',
    'VITE_FIREBASE_AUTH_DOMAIN',
    'VITE_FIREBASE_PROJECT_ID',
    'VITE_FIREBASE_APP_ID',
  ]
  const legacyImport = mode === 'legacy-import' || mode === 'native-legacy-import'
  const env = cloud || legacyImport ? loadEnv(mode, process.cwd(), 'VITE_FIREBASE_') : {}
  const configured = (cloud || legacyImport) && keys.every((key) => Boolean(env[key]))
  const poseBundled = [
    'public/models/movenet/model.json',
    ...Object.keys(JSON.parse(readFileSync('scripts/pose-assets.lock.json', 'utf8'))).map(
      (name) => 'public/models/movenet/' + name,
    ),
    ...['', '-simd', '-threaded-simd'].map((s) => 'public/wasm/tfjs-backend-wasm' + s + '.wasm'),
  ].every((file) => existsSync(file))
  if (command === 'build' && !localEdition && !poseBundled)
    throw new Error('缺少离线识别资源，请先运行 npm run assets:pose')
  return {
    base,
    plugins: [
      react(),
      offlineManifest(native, base),
      {
        name: 'water-edition',
        generateBundle() {
          this.emitFile({
            type: 'asset',
            fileName: '.vite/water-edition.json',
            source: JSON.stringify({ mode, poseBundled }),
          })
        },
      },
    ],
    define: {
      __CLOUD_ENABLED__: JSON.stringify(cloud),
      __LEGACY_IMPORT__: JSON.stringify(legacyImport),
      __CLOUD_CONFIGURED__: JSON.stringify(configured),
      __VNEXT_ENABLED__: JSON.stringify(localEdition),
      __POSE_BUNDLED__: JSON.stringify(poseBundled),
      ...Object.fromEntries(
        keys.map((key) => ['import.meta.env.' + key, JSON.stringify(configured ? env[key] : '')]),
      ),
    },

    resolve: { alias: { '@mediapipe/pose': path.resolve('src/mediapipe-pose-shim.js') } },
    build: { target: 'es2022', reportCompressedSize: true, manifest: true },
  }
})
