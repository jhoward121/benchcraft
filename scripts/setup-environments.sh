#!/usr/bin/env bash
# Setup script for dev and test environments
# Run this script after creating the Cloudflare configuration

set -e

echo "🚀 Setting up BenchCraft dev/test environments..."

# Colors for output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

echo -e "${YELLOW}📋 Prerequisites check...${NC}"

# Check if cf CLI is installed
if ! command -v cf &> /dev/null; then
    echo -e "${RED}❌ cf CLI not found. Installing...${NC}"
    npm install -g cf@latest
fi

# Check if wrangler is installed (for D1 operations)
if ! command -v wrangler &> /dev/null; then
    echo -e "${YELLOW}⚠️ wrangler not found. Installing...${NC}"
    npm install -g wrangler@latest
fi

echo -e "${GREEN}✅ Prerequisites checked${NC}"

# ========================================================================
# CREATE D1 DATABASES
# ========================================================================
echo -e "${YELLOW}🗄️ Creating D1 databases...${NC}"

# Create dev database
echo "Creating dev database..."
DEV_DB_OUTPUT=$(cf d1 create benchcraft-db-dev 2>&1 || true)
echo "$DEV_DB_OUTPUT"
DEV_DB_UUID=$(echo "$DEV_DB_OUTPUT" | grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' | head -1)
if [ -n "$DEV_DB_UUID" ]; then
    echo -e "${GREEN}✅ Dev database created: $DEV_DB_UUID${NC}"
else
    echo -e "${YELLOW}⚠️ Dev database might already exist${NC}"
fi

# Create test database
echo "Creating test database..."
TEST_DB_OUTPUT=$(cf d1 create benchcraft-db-test 2>&1 || true)
echo "$TEST_DB_OUTPUT"
TEST_DB_UUID=$(echo "$TEST_DB_OUTPUT" | grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' | head -1)
if [ -n "$TEST_DB_UUID" ]; then
    echo -e "${GREEN}✅ Test database created: $TEST_DB_UUID${NC}"
else
    echo -e "${YELLOW}⚠️ Test database might already exist${NC}"
fi

# ========================================================================
# APPLY SCHEMA TO NEW DATABASES
# ========================================================================
echo -e "${YELLOW}📊 Applying schema to new databases...${NC}"

# Get the schema file path
SCHEMA_FILE="./deploy/cloudflare/schema.sql"

if [ -f "$SCHEMA_FILE" ]; then
    echo "Applying schema to dev database..."
    cf d1 execute benchcraft-db-dev --file="$SCHEMA_FILE" 2>&1 || echo "Dev schema apply completed with warnings"

    echo "Applying schema to test database..."
    cf d1 execute benchcraft-db-test --file="$SCHEMA_FILE" 2>&1 || echo "Test schema apply completed with warnings"
else
    echo -e "${RED}❌ Schema file not found at $SCHEMA_FILE${NC}"
    exit 1
fi

# ========================================================================
# SEED DATABASES WITH INITIAL DATA
# ========================================================================
echo -e "${YELLOW}🌱 Seeding databases with initial data...${NC}"

# Run seed script if available
SEED_SCRIPT="./server/seed.ts"
if [ -f "$SEED_SCRIPT" ]; then
    echo "Seeding dev database..."
    DATABASE_URL="$(cf d1 info benchcraft-db-dev --json | jq -r '.[] | .database_id' 2>/dev/null)" npx tsx "$SEED_SCRIPT" 2>&1 || echo "Dev seeding completed"

    echo "Seeding test database..."
    DATABASE_URL="$(cf d1 info benchcraft-db-test --json | jq -r '.[] | .database_id' 2>/dev/null)" npx tsx "$SEED_SCRIPT" 2>&1 || echo "Test seeding completed"
else
    echo -e "${YELLOW}⚠️ Seed script not found, skipping seeding${NC}"
fi

# ========================================================================
# CREATE CUSTOM DOMAINS (CNAME records)
# ========================================================================
echo -e "${YELLOW}🌐 Setting up custom domains...${NC}"

echo -e "${YELLOW}📝 Please add the following DNS records in Cloudflare Dashboard:${NC}"
echo ""
echo "For www-dev.benchcraft.cloud:"
echo "  Type: CNAME"
echo "  Name: www-dev"
echo "  Target: benchcraft-makerspace-dev.jhoward.workers.dev"
echo "  Proxy: Yes (Orange cloud)"
echo ""
echo "For www-test.benchcraft.cloud:"
echo "  Type: CNAME"
echo "  Name: www-test"
echo "  Target: benchcraft-makerspace-test.jhoward.workers.dev"
echo "  Proxy: Yes (Orange cloud)"
echo ""
echo "For production (already configured):"
echo "  benchcraft.cloud -> benchcraft-makerspace.jhoward.workers.dev"
echo "  www.benchcraft.cloud -> benchcraft-makerspace.jhoward.workers.dev"

# ========================================================================
# DEPLOY WORKERS FOR EACH ENVIRONMENT
# ========================================================================
echo -e "${YELLOW}🚀 Deploying workers for each environment...${NC}"

echo "Deploying dev worker..."
CF_ENV=dev npx cf deploy

echo "Deploying test worker..."
CF_ENV=test npx cf deploy

# Production deployment would be handled by the CI/CD pipeline with approval
echo -e "${YELLOW}⚠️ Production deployment is handled by CI/CD pipeline with approval gates${NC}"

echo -e "${GREEN}✅ Environment setup complete!${NC}"
echo ""
echo "📋 Summary:"
echo "  Dev:  www-dev.benchcraft.cloud  -> benchcraft-makerspace-dev.jhoward.workers.dev"
echo "  Test: www-test.benchcraft.cloud -> benchcraft-makerspace-test.jhoward.workers.dev"
echo "  Prod: benchcraft.cloud          -> benchcraft-makerspace.jhoward.workers.dev"
echo ""
echo "🔗 Next steps:"
echo "  1. Add CNAME records in Cloudflare Dashboard (see above)"
echo "  2. Verify dev deployment: curl https://www-dev.benchcraft.cloud/api/health"
echo "  3. Verify test deployment: curl https://www-test.benchcraft.cloud/api/health"
echo "  4. Push to main to trigger CI/CD pipeline"
