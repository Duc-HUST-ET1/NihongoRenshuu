import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', ['LEARNING_API_TARGET', 'LISTENING_API_TARGET']);
  const learningProxy = { target: env.LEARNING_API_TARGET || 'http://127.0.0.1:3001', changeOrigin: true };
  const listeningProxy = { target: env.LISTENING_API_TARGET || 'http://127.0.0.1:3002', changeOrigin: true };
  const proxy = { '/api/lessons': learningProxy, '/api/practice': learningProxy, '/api/listening': listeningProxy };
  return { plugins: [react()], server: { proxy }, preview: { proxy } };
});
