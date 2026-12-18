// BenchCraft Cloudflare Workers Configuration (`cf` CLI v1.0)
// Copy to project root as `cloudflare.config.ts` and set your D1 database UUID.
import { bindings, defineConfig, triggers } from 'cf/config';
import * as entrypoint from './deploy/cloudflare/worker.ts' with { type: 'cf-worker' };

export default defineConfig({
  worker: {
    name: 'benchcraft-makerspace',
    compatibilityDate: '2026-12-05',
    compatibilityFlags: ['nodejs_compat'],
    entrypoint,

    assets: {
      notFoundHandling: 'single-page-application',
      runWorkerFirst: [
        '/api/*',
        '/go/*',
        '/read/*',
        '/watch/*',
        '/community',
        '/community/*',
        '/ads.txt',
        '/robots.txt',
        '/sitemap.xml',
        '/about',
        '/contact',
        '/privacy-policy',
        '/affiliate-disclosure',
        '/terms',
      ],
    },

    observability: {
      enabled: true,
      traces: {
        enabled: true,
      },
    },

    triggers: [triggers.scheduled({ schedule: '*/30 * * * *' })],

    env: {
      DB: bindings.d1({
        name: 'benchcraft-db',
        // Paste the UUID returned by `cf d1 create --name benchcraft-db`:
        // id: '<YOUR_D1_DATABASE_UUID>',
      }),
      ASSETS: bindings.assets(),
    },
  },
});
