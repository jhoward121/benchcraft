import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { cloudflare } from '@cloudflare/vite-plugin';

// Activate Cloudflare Vite plugin automatically when invoked by `cf dev`, `cf build`, or `cf deploy`
// (which sets CLOUDFLARE_CF_AUTH=true) or explicitly via CF_TARGET=true.
// Standard `npm run build` / `npm run dev` builds cleanly to `dist/` for Express / Docker / AWS.
const isCloudflareTarget =
  process.env.CLOUDFLARE_CF_AUTH === 'true' || process.env.CF_TARGET === 'true';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    ...(isCloudflareTarget ? [cloudflare()] : []),
  ],
  server: {
    port: 5173,
    proxy: !isCloudflareTarget
      ? {
          '/api': { target: 'http://127.0.0.1:4100', changeOrigin: true },
          '/go': { target: 'http://127.0.0.1:4100', changeOrigin: true },
          '/ads.txt': { target: 'http://127.0.0.1:4100', changeOrigin: true },
          '/robots.txt': { target: 'http://127.0.0.1:4100', changeOrigin: true },
          '/sitemap.xml': { target: 'http://127.0.0.1:4100', changeOrigin: true },
        }
      : undefined,
  },
});
