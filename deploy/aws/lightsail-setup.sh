#!/usr/bin/env bash
set -euo pipefail

# BenchCraft — Turnkey AWS Lightsail (Ubuntu 24.04 LTS) Provisioning Script
# Usage:
#   sudo DOMAIN=yourdomain.com REPO_URL=https://github.com/you/benchcraft.git bash lightsail-setup.sh

DOMAIN="${DOMAIN:-}"
REPO_URL="${REPO_URL:-}"
APP_DIR="/var/www/benchcraft"

if [[ -z "$DOMAIN" ]]; then
  echo "Error: Set DOMAIN=yourdomain.com before running."
  exit 1
fi

echo "==> 1. Installing Node.js 22, Caddy (Auto-HTTPS), SQLite3, and PM2..."
apt-get update -y
apt-get install -y curl git sqlite3 debian-keyring debian-archive-keyring apt-transport-https

if ! command -v node >/dev/null 2>&1; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

if ! command -v caddy >/dev/null 2>&1; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
fi

npm install -g pm2

echo "==> 2. Preparing application directory ($APP_DIR)..."
mkdir -p "$APP_DIR"
if [[ -n "$REPO_URL" && ! -d "$APP_DIR/.git" ]]; then
  git clone "$REPO_URL" "$APP_DIR"
fi

cd "$APP_DIR"

if [[ ! -f ".env" ]]; then
  ADMIN_PASS=$(openssl rand -base64 18 | tr -d '/+=')
  API_TOKEN=$(openssl rand -hex 24)
  SESS_SECRET=$(openssl rand -hex 32)
  cat > .env <<EOF
NODE_ENV=production
HOST=127.0.0.1
PORT=4100
SITE_URL=https://${DOMAIN}
ADMIN_USERNAME=admin
ADMIN_PASSWORD=${ADMIN_PASS}
ADMIN_API_TOKEN=${API_TOKEN}
SESSION_SECRET=${SESS_SECRET}
AMAZON_AFFILIATE_TAG=benchcraft-20
BOOKSHOP_AFFILIATE_ID=benchcraft
WOODCRAFT_AFFILIATE_ID=bc-wood
ROCKLER_AFFILIATE_ID=bc-rockler
MATTERHACKERS_AFFILIATE_ID=bc-3dp
IMPACT_PARTNER_ID=bc-impact
AUTOMATION_INTERVAL_MINUTES=30
EOF
  chmod 600 .env
  echo "============================================================"
  echo " GENERATED OWNER CREDENTIALS (SAVE THESE NOW!):"
  echo "   Studio URL:      https://${DOMAIN}/studio"
  echo "   ADMIN_USERNAME:  admin"
  echo "   ADMIN_PASSWORD:  ${ADMIN_PASS}"
  echo "   ADMIN_API_TOKEN: ${API_TOKEN}"
  echo "============================================================"
fi

echo "==> 3. Installing dependencies and building BenchCraft..."
npm ci
npm run build

echo "==> 4. Starting BenchCraft via PM2..."
pm2 delete benchcraft >/dev/null 2>&1 || true
pm2 start dist-server/index.js --name benchcraft --node-args="--env-file=.env"
pm2 save
pm2 startup systemd -u root --hp /root || true

echo "==> 5. Configuring Caddy HTTPS reverse proxy for ${DOMAIN}..."
cat > /etc/caddy/Caddyfile <<EOF
${DOMAIN}, www.${DOMAIN} {
    encode zstd gzip
    header {
        X-Content-Type-Options nosniff
        X-Frame-Options SAMEORIGIN
        Referrer-Policy strict-origin-when-cross-origin
    }
    reverse_proxy 127.0.0.1:4100
}
EOF
systemctl enable caddy
systemctl reload caddy

echo "==> 6. Adding daily local SQLite snapshot backup cron..."
mkdir -p /var/backups/benchcraft
cat > /etc/cron.daily/benchcraft-sqlite-backup <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
STAMP=$(date +%F)
sqlite3 /var/www/benchcraft/data/benchcraft.db ".backup '/var/backups/benchcraft/benchcraft-${STAMP}.db'"
find /var/backups/benchcraft -name 'benchcraft-*.db' -mtime +14 -delete
EOF
chmod +x /etc/cron.daily/benchcraft-sqlite-backup

echo "==> Deployment complete! Visit https://${DOMAIN} and https://${DOMAIN}/studio"
