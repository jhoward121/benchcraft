/**
 * BenchCraft Live D1 -> Neon Serverless PostgreSQL Migration Script
 *
 * Usage:
 *   $env:DATABASE_URL="postgresql://neondb_owner:...@ep-xxx.neon.tech/neondb?sslmode=require"
 *   npx tsx scripts/migrate-d1-to-neon.ts
 *
 * What it does:
 *   1. Reads all 21 live tables from Cloudflare D1 (`benchcraft-db`) via `npx cf d1 execute`
 *      (or from an already-exported JSON directory via `--from-dir <path>`).
 *   2. Applies `deploy/cloudflare/neon_schema.sql` cleanly on Neon PostgreSQL.
 *   3. Migrates every row in foreign-key dependency order preserving exact primary keys.
 *   4. Resets every BIGSERIAL sequence (`setval`) so future inserts continue seamlessly.
 *   5. Verifies exact row count parity table-by-table between D1 and Neon.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { neon } from '@neondatabase/serverless';

const DEFAULT_D1_DATABASE_ID = '645a1813-2baf-434b-98ba-05fe7098d415';

const TABLES_IN_FK_ORDER = [
  { name: 'topics', pkCols: ['id'], hasSerialId: true },
  { name: 'content_items', pkCols: ['id'], hasSerialId: true },
  { name: 'affiliate_offers', pkCols: ['id'], hasSerialId: true },
  { name: 'ad_campaigns', pkCols: ['id'], hasSerialId: true },
  { name: 'content_ad_matches', pkCols: ['id'], hasSerialId: true },
  { name: 'ad_events', pkCols: ['id'], hasSerialId: true },
  { name: 'automation_runs', pkCols: ['id'], hasSerialId: true },
  { name: 'settings', pkCols: ['key'], hasSerialId: false },
  { name: 'contact_messages', pkCols: ['id'], hasSerialId: true },
  { name: 'community_rooms', pkCols: ['id'], hasSerialId: true },
  { name: 'community_messages', pkCols: ['id'], hasSerialId: true },
  { name: 'community_users', pkCols: ['discord_user_id'], hasSerialId: false },
  { name: 'community_media', pkCols: ['id'], hasSerialId: false },
  { name: 'community_events', pkCols: ['id'], hasSerialId: true },
  { name: 'spotlight_channels', pkCols: ['id'], hasSerialId: true },
  { name: 'spotlight_videos', pkCols: ['id'], hasSerialId: true },
  { name: 'creator_profiles', pkCols: ['channel_row_id'], hasSerialId: false },
  { name: 'creator_channel_owners', pkCols: ['channel_row_id', 'discord_user_id'], hasSerialId: false },
  { name: 'creator_claim_requests', pkCols: ['id'], hasSerialId: true },
  { name: 'creator_posts', pkCols: ['id'], hasSerialId: true },
  { name: 'channel_suggestions', pkCols: ['id'], hasSerialId: true },
] as const;

type D1QueryResultBlock = {
  results?: Array<Record<string, unknown>>;
  success?: boolean;
};

function runLiveD1SqlStatements(
  sqlStatements: string[],
  databaseId = DEFAULT_D1_DATABASE_ID
): Array<Array<Record<string, unknown>>> {
  if (sqlStatements.length === 0) return [];
  const combinedSql = sqlStatements.join('; ');
  const localCfScript = path.resolve(process.cwd(), 'node_modules', 'cf', 'bin', 'cf');
  const raw = fs.existsSync(localCfScript)
    ? execFileSync(
        process.execPath,
        [localCfScript, 'd1', 'query', databaseId, '-q', '--sql', combinedSql],
        { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, shell: false }
      )
    : execFileSync(
        process.platform === 'win32' ? 'npx.cmd' : 'npx',
        ['cf', 'd1', 'query', databaseId, '-q', '--sql', combinedSql],
        { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, shell: process.platform === 'win32' }
      );
  const firstBracket = raw.indexOf('[');
  const firstBrace = raw.indexOf('{');
  const start =
    firstBracket !== -1 && (firstBrace === -1 || firstBracket < firstBrace)
      ? firstBracket
      : firstBrace;
  if (start === -1) {
    throw new Error(`Unexpected cf d1 query output (no JSON): ${raw.slice(0, 300)}`);
  }
  const parsed = JSON.parse(raw.slice(start)) as
    | D1QueryResultBlock[]
    | { result?: D1QueryResultBlock[]; results?: Array<Record<string, unknown>> };
  if (Array.isArray(parsed)) {
    return parsed.map((block) => block?.results || []);
  }
  if (Array.isArray(parsed.result)) {
    return parsed.result.map((block) => block?.results || []);
  }
  if (Array.isArray(parsed.results)) {
    return [parsed.results];
  }
  return [];
}

function exportAllTablesFromD1(databaseId = DEFAULT_D1_DATABASE_ID): Record<string, Array<Record<string, unknown>>> {
  // 1. Fetch row counts for all 21 tables in one fast multi-statement call
  console.log('  [1/5] Counting rows across all 21 live D1 tables...');
  const countBlocks = runLiveD1SqlStatements(
    TABLES_IN_FK_ORDER.map((t) => `SELECT COUNT(*) AS cnt FROM ${t.name}`),
    databaseId
  );
  const counts = new Map<string, number>();
  TABLES_IN_FK_ORDER.forEach((t, idx) => {
    counts.set(t.name, Number(countBlocks[idx]?.[0]?.cnt || 0));
  });

  const exported: Record<string, Array<Record<string, unknown>>> = {};
  for (const tbl of TABLES_IN_FK_ORDER) {
    exported[tbl.name] = [];
  }

  // Group into compact batches to minimize CLI startup overhead while staying well under D1 response limits
  const batches: Array<{ label: string; tables: string[] }> = [
    {
      label: '[2/5] Exporting core config, community, creators & spotlight channels...',
      tables: [
        'topics',
        'settings',
        'contact_messages',
        'community_rooms',
        'community_users',
        'community_messages',
        'community_events',
        'spotlight_channels',
        'creator_profiles',
        'creator_channel_owners',
        'creator_claim_requests',
        'creator_posts',
        'channel_suggestions',
      ],
    },
    {
      label: '[3/5] Exporting affiliate offers, campaigns, automation runs & media...',
      tables: ['affiliate_offers', 'ad_campaigns', 'automation_runs', 'community_media'],
    },
    {
      label: '[4/5] Exporting curated content items & spotlight videos...',
      tables: ['content_items', 'spotlight_videos'],
    },
    {
      label: '[5/5] Exporting contextual matches & ad events...',
      tables: ['content_ad_matches', 'ad_events'],
    },
  ];

  for (const batch of batches) {
    const nonEmpty = batch.tables.filter((name) => (counts.get(name) || 0) > 0);
    if (nonEmpty.length === 0) continue;
    console.log(`  ${batch.label}`);
    const sqls: string[] = [];
    const mapping: string[] = [];
    for (const name of nonEmpty) {
      const total = counts.get(name) || 0;
      const pageSize = name === 'community_media' ? 5 : name === 'content_items' ? 250 : 1200;
      for (let offset = 0; offset < total; offset += pageSize) {
        sqls.push(`SELECT * FROM ${name} LIMIT ${pageSize} OFFSET ${offset}`);
        mapping.push(name);
      }
    }
    const blocks = runLiveD1SqlStatements(sqls, databaseId);
    blocks.forEach((rows, idx) => {
      const tblName = mapping[idx];
      if (tblName && rows.length > 0) {
        exported[tblName].push(...rows);
      }
    });
  }

  return exported;
}

function splitSqlStatements(sqlFile: string): string[] {
  return sqlFile
    .split(/;\s*(?:\r?\n|$)/)
    .map((chunk) =>
      chunk
        .split(/\r?\n/)
        .filter((line) => !line.trim().startsWith('--'))
        .join('\n')
        .trim()
    )
    .filter((s) => s.length > 0);
}

function loadDatabaseUrl(): string {
  if (process.env.DATABASE_URL && process.env.DATABASE_URL.trim()) {
    return process.env.DATABASE_URL.trim();
  }
  const secretsPath = path.resolve(process.cwd(), '.secrets');
  if (fs.existsSync(secretsPath)) {
    const lines = fs.readFileSync(secretsPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const m = line.match(/^\s*DATABASE_URL\s*=\s*(.+?)\s*$/);
      if (m && m[1]) {
        return m[1].replace(/^["']|["']$/g, '').trim();
      }
    }
  }
  return '';
}

async function main() {
  const databaseUrl = loadDatabaseUrl();
  const exportOnlyIdx = process.argv.indexOf('--export-only');
  const fromDirIdx = process.argv.indexOf('--from-dir');
  const dumpDir =
    fromDirIdx !== -1 && process.argv[fromDirIdx + 1]
      ? process.argv[fromDirIdx + 1]
      : exportOnlyIdx !== -1 && process.argv[exportOnlyIdx + 1]
        ? process.argv[exportOnlyIdx + 1]
        : null;

  // Step 1: Load rows either from cached JSON export or directly from live D1
  let exported: Record<string, Array<Record<string, unknown>>> = {};

  if (fromDirIdx !== -1 && dumpDir) {
    console.log(`Reading exported D1 snapshot from ${dumpDir}...`);
    for (const tbl of TABLES_IN_FK_ORDER) {
      const p = path.join(dumpDir, `${tbl.name}.json`);
      exported[tbl.name] = fs.existsSync(p) ? (JSON.parse(fs.readFileSync(p, 'utf8')) as Array<Record<string, unknown>>) : [];
      console.log(`  loaded ${tbl.name}: ${exported[tbl.name].length} rows`);
    }
  } else {
    console.log('Exporting all tables from live Cloudflare D1 (benchcraft-db)...');
    if (dumpDir) fs.mkdirSync(dumpDir, { recursive: true });
    exported = exportAllTablesFromD1();
    for (const tbl of TABLES_IN_FK_ORDER) {
      const rows = exported[tbl.name] || [];
      console.log(`  D1 ${tbl.name}: ${rows.length} rows`);
      if (dumpDir) {
        fs.writeFileSync(path.join(dumpDir, `${tbl.name}.json`), JSON.stringify(rows, null, 2));
      }
    }
  }

  if (exportOnlyIdx !== -1) {
    console.log('Export-only mode complete.');
    return;
  }

  if (!databaseUrl) {
    console.error('ERROR: Set DATABASE_URL to your Neon PostgreSQL connection string first.');
    process.exit(1);
  }

  const sql = neon(databaseUrl, { fullResults: true });

  // Step 2: Apply Neon schema
  const schemaPath = path.resolve(process.cwd(), 'deploy/cloudflare/neon_schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  const ddlStmts = splitSqlStatements(schemaSql);
  console.log(`\nApplying ${ddlStmts.length} DDL statements from neon_schema.sql to Neon...`);
  for (const stmt of ddlStmts) {
    await sql.query(stmt);
  }
  console.log('Schema applied successfully.');

  // Step 3: Insert rows table-by-table in FK order
  console.log('\nImporting rows into Neon PostgreSQL...');
  for (const tbl of TABLES_IN_FK_ORDER) {
    const rows = exported[tbl.name] || [];
    if (rows.length === 0) continue;

    const cols = Object.keys(rows[0]);
    const colList = cols.map((c) => `"${c}"`).join(', ');
    const conflictTarget = tbl.pkCols.map((c) => `"${c}"`).join(', ');
    const updateCols = cols.filter((c) => !(tbl.pkCols as readonly string[]).includes(c));
    const onConflictSql =
      updateCols.length > 0
        ? `ON CONFLICT (${conflictTarget}) DO UPDATE SET ${updateCols
            .map((c) => `"${c}" = EXCLUDED."${c}"`)
            .join(', ')}`
        : `ON CONFLICT (${conflictTarget}) DO NOTHING`;

    const batchSize = tbl.name === 'community_media' ? 5 : 40;
    for (let i = 0; i < rows.length; i += batchSize) {
      const slice = rows.slice(i, i + batchSize);
      await sql.transaction((txn) =>
        slice.map((row) => {
          const vals = cols.map((c) => (row[c] === undefined ? null : row[c]));
          const placeholders = cols.map((_c, idx) => `$${idx + 1}`).join(', ');
          return txn.query(
            `INSERT INTO "${tbl.name}" (${colList}) VALUES (${placeholders}) ${onConflictSql}`,
            vals
          );
        })
      );
    }

    // Reset BIGSERIAL sequence cleanly so future inserts never collide
    if (tbl.hasSerialId) {
      await sql.query(
        `SELECT setval(pg_get_serial_sequence('${tbl.name}', 'id'), COALESCE((SELECT MAX(id) FROM "${tbl.name}"), 1), true)`
      );
    }

    const pgCntRes = await sql.query(`SELECT COUNT(*) AS cnt FROM "${tbl.name}"`);
    const pgCnt = Number((pgCntRes.rows[0] as { cnt?: string | number })?.cnt || 0);
    console.log(`  [MIGRATED] ${tbl.name}: D1=${rows.length} -> Neon=${pgCnt}`);
  }

  // Ensure existing verified creator_profiles owners are synced into creator_channel_owners
  await sql.query(
    `INSERT INTO creator_channel_owners (channel_row_id, discord_user_id, discord_handle)
     SELECT channel_row_id, owner_discord_user_id, COALESCE(owner_discord_handle, '')
     FROM creator_profiles
     WHERE owner_discord_user_id IS NOT NULL AND TRIM(owner_discord_user_id) != ''
     ON CONFLICT (channel_row_id, discord_user_id) DO NOTHING`
  );

  console.log('\n=== NEON POSTGRES MIGRATION COMPLETE ===');
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
