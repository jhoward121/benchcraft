// BenchCraft Cloudflare Workers Multi-Environment Configuration (`cf` CLI v1.0)
// Supports dev, test, and production environments with separate configurations
import { bindings, defineConfig, triggers } from 'cf/config';
import * as entrypoint from './deploy/cloudflare/worker.ts' with { type: 'cf-worker' };

// Environment detection from CF_ENV or default to 'dev'
const env = (process.env.CF_ENV || 'dev').toLowerCase();
const isProd = env === 'prod';
const isTest = env === 'test';
const isDev = env === 'dev';

// Environment-specific configuration
const envConfig = {
  dev: {
    workerName: 'benchcraft-makerspace-dev',
    domain: 'www-dev.benchcraft.cloud',
    zoneName: 'benchcraft.cloud',
    compatibilityDate: '2026-12-05',
    scheduledCron: '*/30 * * * *', // Every 30 minutes for dev
    d1Database: 'benchcraft-db-dev', // Separate dev database
  },
  test: {
    workerName: 'benchcraft-makerspace-test',
    domain: 'www-test.benchcraft.cloud',
    zoneName: 'benchcraft.cloud',
    compatibilityDate: '2026-12-05',
    scheduledCron: '*/30 * * * *', // Every 30 minutes for test
    d1Database: 'benchcraft-db-test', // Separate test database
  },
  prod: {
    workerName: 'benchcraft-makerspace',
    domain: 'benchcraft.cloud',
    zoneName: 'benchcraft.cloud',
    wwwDomain: 'www.benchcraft.cloud',
    compatibilityDate: '2026-12-05',
    scheduledCron: '*/30 * * * *', // Every 30 minutes for prod
    d1Database: 'benchcraft-db', // Production database
  },
};

const currentEnv = envConfig[env] || envConfig.dev;

// Helper to get D1 database binding with correct ID per environment
function getD1Binding(envName: string) {
  // In production, these would be set via Cloudflare dashboard or wrangler secrets
  // For now, using the existing database IDs as reference
  const dbIds: Record<string, string> = {
    dev: '9a1b86ea-e61c-4a57-b65e-df787f612131', // benchcraft-db-dev
    test: 'd26f9848-be92-4fc7-9f53-646d9fcbdaa5', // benchcraft-db-test
    prod: '645a1813-2baf-434b-98ba-05fe7098d415', // Existing production DB
  };
  return dbIds[envName] || '';
}

export default defineConfig({
  worker: {
    name: currentEnv.workerName,
    compatibilityDate: currentEnv.compatibilityDate,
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

    triggers: [triggers.scheduled({ schedule: currentEnv.scheduledCron })],

    env: {
      DB: bindings.d1({
        name: currentEnv.d1Database,
        id: getD1Binding(env),
      }),
      ASSETS: bindings.assets(),
      SITE_URL: bindings.text(isProd ? 'https://benchcraft.cloud' : `https://${currentEnv.domain}`),
      ENVIRONMENT: bindings.text(env),
    },

    domains: isProd
      ? ['benchcraft.cloud', 'www.benchcraft.cloud']
      : isTest
        ? ['www-test.benchcraft.cloud']
        : ['www-dev.benchcraft.cloud'],
  },
});