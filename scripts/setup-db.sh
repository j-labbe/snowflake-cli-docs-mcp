#!/bin/bash
set -e

echo "=== Setting up Database ==="
echo ""

# Get script directory
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

cd "$PROJECT_DIR"

# Start database
echo "Starting PostgreSQL with pgvector..."
docker compose up -d db

# Wait for database
echo "Waiting for database to be ready..."
MAX_RETRIES=30
RETRY_COUNT=0
while [ $RETRY_COUNT -lt $MAX_RETRIES ]; do
    if docker compose exec -T db pg_isready -U postgres &> /dev/null; then
        echo "Database is ready"
        break
    fi
    RETRY_COUNT=$((RETRY_COUNT + 1))
    echo "Waiting... ($RETRY_COUNT/$MAX_RETRIES)"
    sleep 2
done

if [ $RETRY_COUNT -eq $MAX_RETRIES ]; then
    echo "Error: Database did not become ready in time"
    exit 1
fi

# Apply schema (already done via init script, but can be re-run)
echo ""
echo "Applying schema..."
docker compose exec -T db psql -U postgres -d snowflake_docs -f /docker-entrypoint-initdb.d/schema.sql 2>/dev/null || {
    echo "Schema already applied or initial setup complete"
}

echo ""
echo "=== Database Setup Complete ==="
echo ""
echo "Connection string: postgresql://postgres:postgres@localhost:5432/snowflake_docs"
echo ""
