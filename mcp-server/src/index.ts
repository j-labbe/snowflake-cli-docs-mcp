import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
    CallToolRequestSchema,
    ListToolsRequestSchema,
    ErrorCode,
    McpError
} from '@modelcontextprotocol/sdk/types.js';

import { searchDocs, SearchDocsArgs } from './tools/search-docs';
import { getCommandHelp, GetCommandHelpArgs } from './tools/get-command-help';
import { listCommands, ListCommandsArgs } from './tools/list-commands';
import { getExamples, GetExamplesArgs } from './tools/get-examples';
import { closePool } from './db/client';

// Create server
const server = new Server(
    {
        name: 'snowflake-cli-docs',
        version: '1.0.0',
    },
    {
        capabilities: {
            tools: {},
        },
    }
);

// Tool definitions
const TOOLS = [
    {
        name: 'search_snowflake_cli_docs',
        description: 'Semantic search across all Snowflake CLI documentation. Use this to find information about commands, configuration, troubleshooting, and best practices.',
        inputSchema: {
            type: 'object' as const,
            properties: {
                query: {
                    type: 'string',
                    description: "Natural language search query (e.g., 'how to copy files to a stage', 'configure MFA authentication', 'deploy streamlit app')"
                },
                category: {
                    type: 'string',
                    enum: ['overview', 'installation', 'configuration', 'command_reference', 'guide', 'tutorial', 'release_notes', 'troubleshooting'],
                    description: 'Optional: filter by documentation category'
                },
                command_group: {
                    type: 'string',
                    enum: ['app', 'connection', 'cortex', 'git', 'notebook', 'object', 'snowpark', 'spcs', 'sql', 'stage', 'streamlit', 'helpers', 'logs', 'bootstrap'],
                    description: "Optional: filter by command group (e.g., 'stage' for snow stage commands)"
                },
                limit: {
                    type: 'number',
                    description: 'Number of results to return (default: 5, max: 20)'
                }
            },
            required: ['query']
        }
    },
    {
        name: 'get_command_help',
        description: 'Get complete documentation for a specific Snowflake CLI command, including syntax, options, arguments, and examples.',
        inputSchema: {
            type: 'object' as const,
            properties: {
                command: {
                    type: 'string',
                    description: "The full command (e.g., 'snow stage copy', 'snow app deploy', 'snow sql'). Use 'snow' for global options."
                },
                section: {
                    type: 'string',
                    enum: ['all', 'syntax', 'options', 'arguments', 'examples', 'usage_notes'],
                    description: "Optional: get only a specific section (default: 'all')"
                }
            },
            required: ['command']
        }
    },
    {
        name: 'list_commands',
        description: 'List all available Snowflake CLI commands, optionally filtered by group.',
        inputSchema: {
            type: 'object' as const,
            properties: {
                group: {
                    type: 'string',
                    enum: ['all', 'app', 'connection', 'cortex', 'git', 'notebook', 'object', 'snowpark', 'spcs', 'sql', 'stage', 'streamlit', 'helpers', 'logs', 'bootstrap'],
                    description: "Command group to list (default: 'all')"
                },
                include_synopsis: {
                    type: 'boolean',
                    description: 'Include short description for each command (default: true)'
                }
            },
            required: []
        }
    },
    {
        name: 'get_examples',
        description: 'Get usage examples for Snowflake CLI commands or topics.',
        inputSchema: {
            type: 'object' as const,
            properties: {
                topic: {
                    type: 'string',
                    description: "Command or topic to get examples for (e.g., 'snow stage copy', 'authentication', 'deploying apps')"
                },
                limit: {
                    type: 'number',
                    description: 'Maximum number of examples to return (default: 5)'
                }
            },
            required: ['topic']
        }
    }
];

// Handle list tools request
server.setRequestHandler(ListToolsRequestSchema, async () => {
    return { tools: TOOLS };
});

// Handle tool calls
server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;

    try {
        let result: string;

        switch (name) {
            case 'search_snowflake_cli_docs':
                result = await searchDocs(args as unknown as SearchDocsArgs);
                break;

            case 'get_command_help':
                result = await getCommandHelp(args as unknown as GetCommandHelpArgs);
                break;

            case 'list_commands':
                result = await listCommands(args as unknown as ListCommandsArgs);
                break;

            case 'get_examples':
                result = await getExamples(args as unknown as GetExamplesArgs);
                break;

            default:
                throw new McpError(
                    ErrorCode.MethodNotFound,
                    `Unknown tool: ${name}`
                );
        }

        return {
            content: [
                {
                    type: 'text',
                    text: result
                }
            ]
        };

    } catch (error) {
        if (error instanceof McpError) {
            throw error;
        }

        const errorMessage = error instanceof Error ? error.message : String(error);
        console.error(`Error executing tool ${name}:`, error);

        return {
            content: [
                {
                    type: 'text',
                    text: `Error: ${errorMessage}`
                }
            ],
            isError: true
        };
    }
});

// Cleanup on exit
process.on('SIGINT', async () => {
    await closePool();
    process.exit(0);
});

process.on('SIGTERM', async () => {
    await closePool();
    process.exit(0);
});

// Start server
async function main() {
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error('Snowflake CLI Docs MCP Server running on stdio');
}

main().catch((error) => {
    console.error('Fatal error:', error);
    process.exit(1);
});
