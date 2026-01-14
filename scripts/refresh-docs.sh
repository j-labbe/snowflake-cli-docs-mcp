#!/bin/bash
set -e

echo "=== Refreshing Snowflake CLI Documentation ==="
echo ""

# Get script directory
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

cd "$PROJECT_DIR"

# Check if services are running
if ! docker compose ps db --status running | grep -q "running"; then
    echo "Starting database service..."
    docker compose up -d db
    sleep 5
fi

if ! docker compose ps ollama --status running | grep -q "running"; then
    echo "Starting Ollama service..."
    docker compose up -d ollama
    sleep 5
fi

# Run scraper
echo ""
echo "Re-scraping Snowflake CLI documentation..."
echo "This will update any changed pages."
echo ""
docker compose --profile scrape run --rm scraper

# Restart MCP server to pick up changes
echo ""
echo "Restarting MCP server..."
docker compose restart mcp-server

echo ""
echo "=== Documentation Refresh Complete ==="
echo ""
