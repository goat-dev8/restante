import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

import vercel from './vercel.json' with { type: 'json' };

export default defineConfig({
  plugins: [react()],
  // Prepared at the start. Otherwise the first visit to a page stops and loads itself again.
  optimizeDeps: { include: ['@stellar/stellar-sdk', 'framer-motion'] },
  // Nothing is put inside of other files, because the security policy of the page allows no fonts from there.
  build: { target: 'es2022', chunkSizeWarningLimit: 700, assetsInlineLimit: 0 },
  // The preview answers with the headers of the live site, so that the tests meet the same policy.
  preview: { headers: Object.fromEntries(vercel.headers[0]!.headers.map((h) => [h.key, h.value])) },
});
