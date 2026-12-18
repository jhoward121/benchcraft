# Deploying BenchCraft on Cloudflare (Workers + D1 + Cron Triggers + Access)

This kit uses the official Cloudflare **`cf` CLI** and typed `cloudflare.config.ts` (verified against `cf` CLI flags).

## Prerequisites
- Node.js **22.18+** (recommended for latest `cf`)
- Cloudflare account + domain managed on Cloudflare DNS

## 1. Install / Update `cf` and Sign In
```powershell
npm install --global cf@latest
cf auth login
cf auth whoami
```

## 2. Create the Cloudflare D1 Database
In `cf`, the database name is passed with `--name` (not as a positional argument):
```powershell
cf d1 create --name benchcraft-db
```
Copy the `uuid` returned in the JSON output (`<YOUR_D1_DATABASE_UUID>`).

## 3. Apply the D1 Schema Migration
Run from `c:\Users\James Howard\Desktop\Woodcrafts` (remote by default; add `--local` to test locally):
```powershell
cf d1 migrations apply <YOUR_D1_DATABASE_UUID> --dir deploy/cloudflare/migrations
```

## 4. Configure `cloudflare.config.ts` & Deploy
1. Copy `deploy/cloudflare/cloudflare.config.ts` to the project root as `cloudflare.config.ts` and paste your `id: '<YOUR_D1_DATABASE_UUID>'`.
2. Build the frontend and deploy (optionally uploading secrets from a `.env` or `.secrets` file):
   ```powershell
   npm run build
   cf deploy --secrets-file .secrets
   ```
   *(Or preview first without uploading using `cf deploy --dry-run`.)*

## 5. Secrets & Cloudflare Zero Trust Access
Put these keys in `.secrets` (never commit to Git) or upload individually with `npx wrangler secret put <NAME> --name benchcraft-makerspace`:
- `ADMIN_USERNAME=admin`
- `ADMIN_PASSWORD=<strong-password>`
- `ADMIN_API_TOKEN=<random-hex-token>`
- `SESSION_SECRET=<64-char-hex>`
- `YOUTUBE_API_KEY=<optional>`

Then lock `/studio` at the edge in **Cloudflare Dashboard → Zero Trust → Access → Applications → Add Application → Self-hosted** protecting `yourdomain.com/studio` and `yourdomain.com/api/settings`, restricted to your email, and set `TRUST_CF_ACCESS=true`.

## Tip: Want Full Express + Live RSS Curation With Zero Porting?
Run the root `Dockerfile` on **Cloudflare Containers** (or **AWS Lightsail** via `deploy/aws/lightsail-setup.sh`) so the entire Node 22 Express + `node:sqlite` + 5-stage RSS/YouTube/Books pipeline runs identically to local development.
