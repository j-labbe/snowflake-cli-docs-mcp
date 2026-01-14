# Snowflake CLI Documentation MCP Server

A local MCP (Model Context Protocol) server that provides RAG (Retrieval Augmented Generation) access to the complete Snowflake CLI documentation. Uses entirely local infrastructure - no external API dependencies.

## Architecture

```
┌────────────────────────────────────────────────────────────────────────-─┐
│                         Docker Compose                                   │
│                                                                          │
│  ┌──────────────┐   ┌──────────────┐   ┌──────────────────────────────-┐ │
│  │   Scraper    │   │    Ollama    │   │   PostgreSQL + pgvector       │ │
│  │  (one-time)  │   │              │   │                               │ │
│  │              │──►│ nomic-embed  │──►│  docs, chunks, embeddings     │ │
│  └──────────────┘   │   -text      │   │                               │ │
│                     └──────────────┘   └──────────────┬───────────────-┘ │
│                            ▲                          │                  │
│                            │                          │                  │
│  ┌─────────────────────────┴──────────────────────────▼───────────────-┐ │
│  │                        MCP Server (Node.js)                         │ │
│  │                                                                     │ │
│  │   Tools:                                                            │ │
│  │   • search_snowflake_cli_docs - Semantic search across all docs     │ │
│  │   • get_command_help          - Get full help for a specific cmd    │ │
│  │   • list_commands             - List all available snow commands    │ │
│  │   • get_examples              - Get usage examples for a topic      │ │
│  │                                                                     │ │
│  └─────────────────────────────────────────────────────────────────────┘ │
└───────────────────────────────────────────────────────────────────────-──┘
```

## Prerequisites

- Docker
- Docker Compose

## Quick Start

```bash
# Clone the repository
git clone <repo-url>
cd snowflake-cli-docs-mcp

# Copy environment file
cp .env.example .env

# Run setup (this will take 10-20 minutes to scrape all docs)
./scripts/setup.sh
```

## Claude Desktop Integration

Add this to your Claude Desktop configuration file:

**macOS**: `~/Library/Application Support/Claude/claude_desktop_config.json`
**Windows**: `%APPDATA%\Claude\claude_desktop_config.json`
**Linux**: `~/.config/Claude/claude_desktop_config.json`

```json
{
  "mcpServers": {
    "snowflake-cli-docs": {
      "command": "docker",
      "args": ["compose", "-f", "/path/to/snowflake-cli-docs-mcp/docker-compose.yml", "exec", "-T", "mcp-server", "node", "dist/index.js"]
    }
  }
}
```

Replace `/path/to/snowflake-cli-docs-mcp` with the actual path to this project.

## Claude Code Integration

For Claude Code, use the stdio transport directly:

```bash
# Add to Claude Code settings
claude mcp add snowflake-cli-docs "docker compose -f /path/to/snowflake-cli-docs-mcp/docker-compose.yml exec -T mcp-server node dist/index.js"
```

## Available Tools

### 1. search_snowflake_cli_docs

Semantic search across all Snowflake CLI documentation.

**Parameters:**
- `query` (required): Natural language search query
- `category` (optional): Filter by category (overview, installation, configuration, command_reference, guide, tutorial, release_notes, troubleshooting)
- `command_group` (optional): Filter by command group (app, connection, cortex, git, notebook, object, snowpark, spcs, sql, stage, streamlit, helpers, logs, bootstrap)
- `limit` (optional): Number of results (default: 5, max: 20)

**Example queries:**
- "How do I copy files to a Snowflake stage?"
- "Configure MFA authentication for CLI"
- "Deploy a Streamlit app"

### 2. get_command_help

Get complete documentation for a specific Snowflake CLI command.

**Parameters:**
- `command` (required): The full command (e.g., 'snow stage copy', 'snow app deploy')
- `section` (optional): Get only a specific section (all, syntax, options, arguments, examples, usage_notes)

**Examples:**
- `get_command_help("snow stage copy")`
- `get_command_help("snow app deploy", section="examples")`

### 3. list_commands

List all available Snowflake CLI commands.

**Parameters:**
- `group` (optional): Command group to list (default: 'all')
- `include_synopsis` (optional): Include short descriptions (default: true)

**Examples:**
- `list_commands()` - List all commands
- `list_commands(group="stage")` - List only stage commands

### 4. get_examples

Get usage examples for Snowflake CLI commands or topics.

**Parameters:**
- `topic` (required): Command or topic to get examples for
- `limit` (optional): Maximum number of examples (default: 5)

**Examples:**
- `get_examples("snow stage copy")`
- `get_examples("authentication")`

## Usage Examples

Once integrated with Claude, you can ask questions like:

- "How do I copy files to a Snowflake stage?"
- "What are all the options for snow app deploy?"
- "Show me examples of using snow sql"
- "How do I configure MFA for Snowflake CLI?"
- "List all stage-related commands"
- "What's the syntax for snow snowpark function create?"

## Refreshing Documentation

To update the documentation (e.g., after Snowflake releases new CLI features):

```bash
./scripts/refresh-docs.sh
```

This will re-scrape the documentation and update any changed pages.

## Managing the Server

```bash
# Start all services
docker compose up -d

# Stop all services
docker compose down

# View logs
docker compose logs -f mcp-server

# View scraper logs
docker compose --profile scrape logs scraper

# Restart MCP server
docker compose restart mcp-server

# Check service status
docker compose ps
```

## Configuration

Environment variables can be set in `.env`:

| Variable | Default | Description |
|----------|---------|-------------|
| `DATABASE_URL` | `postgresql://postgres:postgres@db:5432/snowflake_docs` | PostgreSQL connection string |
| `EMBEDDING_PROVIDER` | `ollama` | Embedding provider (ollama or openai) |
| `OLLAMA_URL` | `http://ollama:11434` | Ollama API URL |
| `OLLAMA_MODEL` | `nomic-embed-text` | Ollama embedding model |
| `SCRAPE_RATE_LIMIT_MS` | `500` | Delay between page requests |
| `SCRAPE_MAX_PAGES` | `500` | Maximum pages to scrape |

## Using OpenAI Embeddings (Alternative)

If you prefer OpenAI embeddings instead of local Ollama:

1. Set in `.env`:
   ```
   EMBEDDING_PROVIDER=openai
   OPENAI_API_KEY=sk-...
   ```

2. Note: OpenAI's `text-embedding-3-small` is configured to use 768 dimensions to match the database schema.

## Database Schema

The database uses PostgreSQL with pgvector extension for vector similarity search:

- **documents**: One row per documentation page
- **chunks**: Multiple chunks per document with embeddings
- **commands**: Quick lookup table for CLI commands

## Troubleshooting

### Ollama model not loading

```bash
# Manually pull the model
docker compose exec ollama ollama pull nomic-embed-text
```

### Database connection issues

```bash
# Check if database is running
docker compose ps db

# View database logs
docker compose logs db

# Reset database
docker compose down -v
docker compose up -d db
```

### Scraper failing

```bash
# Check scraper logs
docker compose --profile scrape logs scraper

# Re-run scraper
docker compose --profile scrape run --rm scraper
```

### MCP server not connecting

1. Ensure all services are running: `docker compose ps`
2. Check MCP server logs: `docker compose logs mcp-server`
3. Verify the path in your Claude configuration is correct

## Development

### Building from source

```bash
# Build scraper
cd scraper
npm install
npm run build

# Build MCP server
cd ../mcp-server
npm install
npm run build
```

### Running locally (without Docker)

1. Start PostgreSQL with pgvector
2. Start Ollama and pull nomic-embed-text
3. Set environment variables
4. Run: `npm start` in mcp-server directory

## License

MIT

## Contributing

Contributions welcome! Please open an issue or PR.
