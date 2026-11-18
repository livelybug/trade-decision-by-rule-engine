import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // #92: '@config' → active 配置集. VITE_CONFIG_DIR comes from the shell or
  // spike/.env (shell wins), path relative to spike/; default spike/config.
  const { VITE_CONFIG_DIR } = loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)))
  const configDir = fileURLToPath(new URL(VITE_CONFIG_DIR || 'config', import.meta.url))
  return {
    plugins: [react()],
    server: {
      // allow the VS Code tunnel public URL to serve the dev server from the Mac
      allowedHosts: ['.devtunnels.ms'],
    },
    resolve: {
      alias: {
        '@config': configDir,
      },
    },
  }
})
