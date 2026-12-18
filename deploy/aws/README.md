# Deploying BenchCraft on AWS

BenchCraft ships with two ready-to-use AWS deployment paths:

## Option 1: AWS Lightsail (Fastest — Zero Rewrite, \$5–\$10/mo)

Runs the exact Node 22 + SQLite (`data/benchcraft.db`) application with automatic Let's Encrypt HTTPS via Caddy and process supervision via PM2.

1. Create an **AWS Lightsail** Ubuntu 24.04 LTS instance (1 GB or 2 GB RAM), attach a **Static IP**, and open ports **80** and **443** in the Lightsail networking tab.
2. Point `A` DNS records for `yourdomain.com` and `www.yourdomain.com` to your Static IP.
3. Push this project to your Git repo (or `scp` it to `/var/www/benchcraft`), SSH into the instance, and run:
   ```bash
   sudo DOMAIN=yourdomain.com REPO_URL=https://github.com/your-org/benchcraft.git bash deploy/aws/lightsail-setup.sh
   ```
4. The script automatically generates a strong `ADMIN_PASSWORD`, `SESSION_SECRET`, and `ADMIN_API_TOKEN`, builds the app, enables HTTPS, and installs a daily SQLite backup cron job.
5. Sign in at `https://yourdomain.com/studio` and enter your approved Affiliate & AdSense IDs.

## Option 2: AWS App Runner (Managed Container Auto-Scaling)

1. Push your Docker image (built from the root `Dockerfile`) to **Amazon ECR**, OR connect your GitHub repository directly to **AWS App Runner** using `deploy/aws/apprunner.yaml`.
2. In App Runner **Configuration → Environment variables / Secrets**, configure:
   - `SITE_URL=https://yourdomain.com`
   - `ADMIN_USERNAME=admin`
   - `ADMIN_PASSWORD=<strong-password>`
   - `ADMIN_API_TOKEN=<random-hex-token>`
   - `SESSION_SECRET=<64-char-hex>`
3. Optionally create an **Amazon EventBridge Scheduler** rule (`rate(30 minutes)`) targeting `POST https://yourdomain.com/api/automation/run` with header `Authorization: Bearer <ADMIN_API_TOKEN>`.

> Note: App Runner containers have ephemeral local disks. For multi-instance persistence on App Runner/ECS, back SQLite with an EFS mount or swap `server/db.ts` to Amazon RDS PostgreSQL / Turso.
