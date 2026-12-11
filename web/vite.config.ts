import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'

export default defineConfig(({ mode }) => {
  // API_PROXY_TARGET (e.g. in web/.env.local) points the dev server's /api proxy
  // at another API, such as a deployed one. The browser still calls localhost,
  // so the API's CORS settings don't matter in dev.
  const env = loadEnv(mode, import.meta.dirname, '')
  const apiTarget = env.API_PROXY_TARGET || 'http://localhost:8080'

  return {
    plugins: [
      // File-based routes in src/routes; must run before the React plugin.
      tanstackRouter({ target: 'react', autoCodeSplitting: true, generatedRouteTree: './src/app/route-tree.gen.ts' }),
      tailwindcss(),
      react(),
    ],
    resolve: {
      alias: {
        '@': import.meta.dirname + '/src',
      },
    },
    server: {
      port: 3000,
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
          // The browser's Origin is localhost, which a deployed API's CORS
          // list rejects (403). The proxy is a server-to-server call, so it
          // goes without one.
          configure: (proxy) => {
            proxy.on('proxyReq', (req) => req.removeHeader('origin'))
          },
        },
      },
    },
  }
})
