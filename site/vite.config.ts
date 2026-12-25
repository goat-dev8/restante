import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // Prepared at the start. Otherwise the first visit to a page stops and loads itself again.
  optimizeDeps: { include: ['@stellar/stellar-sdk', 'framer-motion'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 700 },
});
