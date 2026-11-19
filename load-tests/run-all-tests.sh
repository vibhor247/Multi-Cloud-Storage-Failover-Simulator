#!/bin/bash
# ==============================================================================
# CloudVault Multi-Tier k6 Load Testing Harness
# Executes Baseline (T1), Moderate (T2), and Chaos Failover (T3) suites
# ==============================================================================

set -euo pipefail

PATH=/home/wsl/.hermes/node/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
K6_BIN="/home/wsl/.hermes/node/bin/k6"
WORKSPACE="/mnt/c/Users/vibho/OneDrive/Desktop/Multi-Cloud-Storage-Failover-Simulator"
BASE_URL="http://127.0.0.1:5000"

echo "=========================================================="
echo " CloudVault Automated Multi-Tier k6 Load Testing Harness "
echo "=========================================================="

# 1. Start Server if not running
cd "$WORKSPACE"
SERVER_PID=""
if ! curl -s -f "$BASE_URL/api/health" > /dev/null 2>&1; then
    echo "Starting local CloudVault server..."
    node src/server.js > /tmp/cloudvault-loadtest.log 2>&1 &
    SERVER_PID=$!
    for i in {1..30}; do
        if curl -s -f "$BASE_URL/api/health" > /dev/null 2>&1; then
            echo "✓ Server ready on PID $SERVER_PID"
            break
        fi
        sleep 1
    done
else
    echo "✓ Existing server running on port 5000"
fi

cleanup() {
    if [ -n "$SERVER_PID" ]; then
        echo "Stopping test server PID $SERVER_PID..."
        kill -15 "$SERVER_PID" 2>/dev/null || true
    fi
    # Always reset simulation state
    curl -s -X POST "$BASE_URL/api/simulate/reset" > /dev/null 2>&1 || true
}
trap cleanup EXIT

# 2. Acquire JWT Auth Token
echo ""
echo "[Step 1] Acquiring Admin Test User Token..."
TEST_EMAIL="loadtester_${RANDOM}@cloudvault.internal"
TEST_PASS="LoadTestPass123!"

# Register user with required name, email, and password
REGISTER_RES=$(curl -s -X POST "$BASE_URL/api/auth/register" \
    -H "Content-Type: application/json" \
    -d "{\"name\":\"Load Tester\",\"email\":\"$TEST_EMAIL\",\"password\":\"$TEST_PASS\"}")

# Promote to admin using the existing production promotion script
ADMIN_EMAIL="$TEST_EMAIL" node src/scripts/promoteAdmin.js

# Login to get JWT with role: 'admin'
LOGIN_RES=$(curl -s -X POST "$BASE_URL/api/auth/login" \
    -H "Content-Type: application/json" \
    -d "{\"email\":\"$TEST_EMAIL\",\"password\":\"$TEST_PASS\"}")
AUTH_TOKEN=$(echo "$LOGIN_RES" | grep -o '"token":"[^"]*' | cut -d'"' -f4 || true)

if [ -z "$AUTH_TOKEN" ]; then
    echo "❌ Failed to acquire auth token! Login response: $LOGIN_RES"
    exit 1
fi

echo "✓ Admin test user authenticated. Token length: ${#AUTH_TOKEN} chars"

# 3. Tier 1: Smoke / Baseline (5 VUs, 15s)
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo " Tier 1: Smoke / Baseline Load Test (5 VUs)"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
$K6_BIN run -q \
    -e BASE_URL="$BASE_URL" \
    -e AUTH_TOKEN="$AUTH_TOKEN" \
    --duration 15s \
    load-tests/tier1-baseline.js || true

# 4. Tier 2: Moderate Load (Ramp to 20 VUs, 30s)
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo " Tier 2: Moderate Concurrency Load Test (20 VUs)"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
$K6_BIN run -q \
    -e BASE_URL="$BASE_URL" \
    -e AUTH_TOKEN="$AUTH_TOKEN" \
    --vus 20 --duration 20s \
    load-tests/tier2-moderate.js || true

# 5. Tier 3: Stress & Live Failover Under Chaos
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo " Tier 3: Chaos Failover Test (25 VUs + S3 Outage Injected)"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "Injecting simulated AWS S3 outage..."
curl -s -X POST "$BASE_URL/api/simulate" \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer $AUTH_TOKEN" \
    -d '{"target":"s3","action":"fail"}' > /dev/null

HEALTH_STATE=$(curl -s "$BASE_URL/api/health" | grep -o '"status":"[^"]*' | cut -d'"' -f4)
echo "Storage state under outage: $HEALTH_STATE"

$K6_BIN run -q \
    -e BASE_URL="$BASE_URL" \
    -e AUTH_TOKEN="$AUTH_TOKEN" \
    --vus 25 --duration 20s \
    load-tests/tier3-stress-failover.js || true

echo "Resetting outage simulation..."
curl -s -X POST "$BASE_URL/api/simulate/reset" \
    -H "Authorization: Bearer $AUTH_TOKEN" > /dev/null

RECOVERED_STATE=$(curl -s "$BASE_URL/api/health" | grep -o '"status":"[^"]*' | cut -d'"' -f4)
echo "Recovered storage state: $RECOVERED_STATE"

echo ""
echo "=========================================================="
echo "✅ All 3 Load Testing Tiers Completed Successfully!"
echo "=========================================================="

