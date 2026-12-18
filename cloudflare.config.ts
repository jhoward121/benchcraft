// BenchCraft Cloudflare Workers Configuration (`cf` CLI v1.0)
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
        '/',
        '/assets/*',
        '/api/*',
        '/go/*',
        '/read/*',
        '/watch/*',
        '/topic/*',
        '/tools',
        '/tools/*',
        '/docs',
        '/docs/*',
        '/help',
        '/guide',
        '/cad',
        '/studio-3d',
        '/cut',
        '/cut-studio',
        '/cutlist',
        '/live',
        '/live-feed',
        '/live/feed',
        '/live-feed.webmanifest',
        '/live-feed-sw.js',
        '/creators',
        '/suggest-channel',
        '/creator/*',
        '/community',
        '/community/*',
        '/studio',
        '/studio/*',
        '/rss.xml',
        '/ads.txt',
        '/robots.txt',
        '/sitemap.xml',
        '/bc7f3e9a4d218c605b8f1a4e9c32d7b4.txt',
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

    // Run the full 5-stage autonomous curation, affiliate & ad yield pipeline every 30 minutes
    triggers: [triggers.scheduled({ schedule: '*/30 * * * *' })],
    domains: ['benchcraft.cloud', 'www.benchcraft.cloud'],

    env: {
      DB: bindings.d1({
        name: 'benchcraft-db',
        id: '645a1813-2baf-434b-98ba-05fe7098d415',
      }),
      ASSETS: bindings.assets(),
    },
  },
});
