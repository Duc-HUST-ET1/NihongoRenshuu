import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'GATEWAY_API_TARGET');
  const proxy = {
    '^/api(?:[/?]|$)': { target: env.GATEWAY_API_TARGET || 'http://127.0.0.1:3000', changeOrigin: true },
  };
  return {
    plugins: [react(), tailwindcss()],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    server: { proxy }, preview: { proxy },
  };
});
