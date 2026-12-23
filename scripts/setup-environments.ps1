#!/usr/bin/env powershell
<#
.SYNOPSIS
    Setup script for BenchCraft dev/test environments on Windows
.DESCRIPTION
    Creates D1 databases, applies schema, seeds data, and deploys workers for dev/test/prod environments
#>

param(
    [switch]$SkipDatabaseCreation,
    [switch]$SkipDeployment,
    [string]$Environment = "all" # dev, test, prod, all
)

$ErrorActionPreference = "Stop"

# Colors for output
$GREEN = [Console]::ForegroundColor = "Green"
$YELLOW = [Console]::ForegroundColor = "Yellow"
$RED = [Console]::ForegroundColor = "Red"
$NC = [Console]::ForegroundColor = "Gray"

Write-Host "${YELLOW}🚀 Setting up BenchCraft dev/test environments...${NC}"

# Check if cf CLI is installed
if (-not (Get-Command cf -ErrorAction SilentlyContinue)) {
    Write-Host "${YELLOW}⚠️ cf CLI not found. Installing...${NC}"
    npm install -g cf@latest
}

if (-not (Get-Command wrangler -ErrorAction SilentlyContinue)) {
    Write-Host "${YELLOW}⚠️ wrangler not found. Installing...${NC}"
    npm install -g wrangler@latest
}

Write-Host "${GREEN}✅ Prerequisites checked${NC}"

# ========================================================================
# CREATE D1 DATABASES
# ========================================================================
Write-Host "${YELLOW}🗄️ Creating D1 databases...${NC}"

if (-not $SkipDatabaseCreation) {
    # Create dev database
    Write-Host "Creating dev database..."
    $DEV_DB_OUTPUT = cf d1 create benchcraft-db-dev 2>&1
    Write-Host $DEV_DB_OUTPUT
    $DEV_DB_UUID = ($DEV_DB_OUTPUT | Select-String -Pattern '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' -AllMatches).Matches[0].Value
    if ($DEV_DB_UUID) {
        Write-Host "${GREEN}✅ Dev database created: $DEV_DB_UUID${NC}"
    } else {
        Write-Host "${YELLOW}⚠️ Dev database might already exist${NC}"
    }

    # Create test database
    Write-Host "Creating test database..."
    $TEST_DB_OUTPUT = cf d1 create benchcraft-db-test 2>&1
    Write-Host $TEST_DB_OUTPUT
    $TEST_DB_UUID = ($TEST_DB_OUTPUT | Select-String -Pattern '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' -AllMatches).Matches[0].Value
    if ($TEST_DB_UUID) {
        Write-Host "${GREEN}✅ Test database created: $TEST_DB_UUID${NC}"
    } else {
        Write-Host "${YELLOW}⚠️ Test database might already exist${NC}"
    }
} else {
    Write-Host "${YELLOW}⏭️ Skipping database creation${NC}"
}

# ========================================================================
# APPLY SCHEMA TO NEW DATABASES
# ========================================================================
Write-Host "${YELLOW}📊 Applying schema to new databases...${NC}"

$SCHEMA_FILE = "./deploy/cloudflare/schema.sql"

if (Test-Path $SCHEMA_FILE) {
    Write-Host "Applying schema to dev database..."
    cf d1 execute benchcraft-db-dev --file=$SCHEMA_FILE 2>&1 | Write-Host

    Write-Host "Applying schema to test database..."
    cf d1 execute benchcraft-db-test --file=$SCHEMA_FILE 2>&1 | Write-Host
} else {
    Write-Host "${RED}❌ Schema file not found at $SCHEMA_FILE${NC}"
    exit 1
}

# ========================================================================
# SEED DATABASES WITH INITIAL DATA
# ========================================================================
Write-Host "${YELLOW}🌱 Seeding databases with initial data...${NC}"

$SEED_SCRIPT = "./server/seed.ts"
if (Test-Path $SEED_SCRIPT) {
    Write-Host "Seeding dev database..."
    $DEV_DB_INFO = cf d1 info benchcraft-db-dev --json 2>&1 | ConvertFrom-Json
    $DEV_DB_ID = $DEV_DB_INFO[0].database_id
    $env:DATABASE_URL = $DEV_DB_ID
    npx tsx "$SEED_SCRIPT" 2>&1 | Write-Host

    Write-Host "Seeding test database..."
    $TEST_DB_INFO = cf d1 info benchcraft-db-test --json 2>&1 | ConvertFrom-Json
    $TEST_DB_ID = $TEST_DB_INFO[0].database_id
    $env:DATABASE_URL = $TEST_DB_ID
    npx tsx "$SEED_SCRIPT" 2>&1 | Write-Host
} else {
    Write-Host "${YELLOW}⚠️ Seed script not found, skipping seeding${NC}"
}

# ========================================================================
# CREATE CUSTOM DOMAINS (CNAME records) - Manual step
# ========================================================================
Write-Host "${YELLOW}🌐 Setting up custom domains...${NC}"

Write-Host "${YELLOW}📝 Please add the following DNS records in Cloudflare Dashboard:${NC}"
Write-Host ""
Write-Host "For www-dev.benchcraft.cloud:"
Write-Host "  Type: CNAME"
Write-Host "  Name: www-dev"
Write-Host "  Target: benchcraft-makerspace-dev.jhoward.workers.dev"
Write-Host "  Proxy: Yes (Orange cloud)"
Write-Host ""
Write-Host "For www-test.benchcraft.cloud:"
Write-Host "  Type: CNAME"
Write-Host "  Name: www-test"
Write-Host "  Target: benchcraft-makerspace-test.jhoward.workers.dev"
Write-Host "  Proxy: Yes (Orange cloud)"
Write-Host ""
Write-Host "For production (already configured):"
Write-Host "  benchcraft.cloud -> benchcraft-makerspace.jhoward.workers.dev"
Write-Host "  www.benchcraft.cloud -> benchcraft-makerspace.jhoward.workers.dev"

# ========================================================================
# DEPLOY WORKERS FOR EACH ENVIRONMENT
# ========================================================================
if (-not $SkipDeployment) {
    Write-Host "${YELLOW}🚀 Deploying workers for each environment...${NC}"

    Write-Host "Deploying dev worker..."
    $env:CF_ENV = "dev"
    npx cf deploy

    Write-Host "Deploying test worker..."
    $env:CF_ENV = "test"
    npx cf deploy

    Write-Host "${YELLOW}⚠️ Production deployment is handled by CI/CD pipeline with approval gates${NC}"
} else {
    Write-Host "${YELLOW}⏭️ Skipping deployment${NC}"
}

Write-Host "${GREEN}✅ Environment setup complete!${NC}"
Write-Host ""
Write-Host "📋 Summary:"
Write-Host "  Dev:  www-dev.benchcraft.cloud  -> benchcraft-makerspace-dev.jhoward.workers.dev"
Write-Host "  Test: www-test.benchcraft.cloud -> benchcraft-makerspace-test.jhoward.workers.dev"
Write-Host "  Prod: benchcraft.cloud          -> benchcraft-makerspace.jhoward.workers.dev"
Write-Host ""
Write-Host "🔗 Next steps:"
Write-Host "  1. Add CNAME records in Cloudflare Dashboard (see above)"
Write-Host "  2. Verify dev deployment: curl https://www-dev.benchcraft.cloud/api/health"
Write-Host "  3. Verify test deployment: curl https://www-test.benchcraft.cloud/api/health"
Write-Host "  4. Push to main to trigger CI/CD pipeline"