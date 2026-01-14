#!/bin/bash
set -e

echo "=== Snowflake CLI Docs MCP Server Setup ==="
echo ""

# Get script directory
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

cd "$PROJECT_DIR"

# Check for Docker
if ! command -v docker &> /dev/null; then
    echo "Error: Docker is not installed. Please install Docker first."
    exit 1
fi

if ! command -v docker compose &> /dev/null; then
    echo "Error: Docker Compose is not installed. Please install Docker Compose first."
    exit 1
fi

# Copy .env if it doesn't exist
if [ ! -f .env ]; then
    echo "Creating .env file from .env.example..."
    cp .env.example .env
fi

# Check if Ollama is running locally
echo "Checking for local Ollama instance..."
if curl -s http://localhost:11434/api/tags > /dev/null 2>&1; then
    echo "Found Ollama running locally on port 11434"

    # Check if model is available
    if ! curl -s http://localhost:11434/api/tags | grep -q "nomic-embed-text"; then
        echo "Pulling embedding model (nomic-embed-text)..."
        ollama pull nomic-embed-text
    else
        echo "Model nomic-embed-text is already available"
    fi
else
    echo "Warning: Ollama not found on localhost:11434"
    echo "Please ensure Ollama is running: ollama serve"
    echo "Then pull the model: ollama pull nomic-embed-text"
    exit 1
fi

# Start database service
echo ""
echo "Starting database service..."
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
    echo "Waiting for database... ($RETRY_COUNT/$MAX_RETRIES)"
    sleep 2
done

if [ $RETRY_COUNT -eq $MAX_RETRIES ]; then
    echo "Error: Database did not become ready in time"
    exit 1
fi

# Run scraper
echo ""
echo "Scraping Snowflake CLI documentation..."
echo "This may take 10-20 minutes depending on your network speed."
echo ""
docker compose --profile scrape run --rm scraper

# Start MCP server
echo ""
echo "Starting MCP server..."
docker compose up -d mcp-server

echo ""
echo "=== Setup Complete ==="
echo ""
echo "MCP server is running. To use with Claude Desktop, add this to your config:"
echo ""
echo '{'
echo '  "mcpServers": {'
echo '    "snowflake-cli-docs": {'
echo '      "command": "docker",'
echo "      \"args\": [\"compose\", \"-f\", \"$PROJECT_DIR/docker-compose.yml\", \"exec\", \"-T\", \"mcp-server\", \"node\", \"dist/index.js\"]"
echo '    }'
echo '  }'
echo '}'
echo ""
echo "To view logs: docker compose logs -f mcp-server"
echo "To stop: docker compose down"
echo ""
