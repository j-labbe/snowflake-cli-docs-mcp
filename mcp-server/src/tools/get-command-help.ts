import { query } from '../db/client';
import { formatCommandHelp, CommandDetail } from '../utils/formatting';

export interface GetCommandHelpArgs {
    command: string;
    section?: 'all' | 'syntax' | 'options' | 'arguments' | 'examples' | 'usage_notes';
}

export async function getCommandHelp(args: GetCommandHelpArgs): Promise<string> {
    const { command, section = 'all' } = args;

    // Normalize command (lowercase, single spaces)
    const normalizedCommand = command.toLowerCase().trim().replace(/\s+/g, ' ');

    let sql = `
        SELECT
            d.full_command AS command,
            cmd.synopsis,
            cmd.syntax,
            c.chunk_type,
            c.content,
            c.heading_path
        FROM documents d
        JOIN chunks c ON c.document_id = d.id
        LEFT JOIN commands cmd ON cmd.document_id = d.id
        WHERE LOWER(d.full_command) = $1
    `;

    const params: unknown[] = [normalizedCommand];

    // Filter by section if specified
    if (section !== 'all') {
        const sectionMapping: Record<string, string> = {
            'syntax': 'syntax',
            'options': 'options',
            'arguments': 'arguments',
            'examples': 'example',
            'usage_notes': 'usage_notes'
        };
        const chunkType = sectionMapping[section] || section;
        sql += ` AND c.chunk_type = $2`;
        params.push(chunkType);
    }

    sql += ` ORDER BY c.chunk_index`;

    const results = await query<CommandDetail>(sql, params);

    if (results.length === 0) {
        // Try partial match
        return await searchForCommand(normalizedCommand);
    }

    return formatCommandHelp(results);
}

async function searchForCommand(command: string): Promise<string> {
    // Try to find similar commands
    const sql = `
        SELECT
            full_command,
            synopsis,
            command_group,
            has_examples
        FROM commands
        WHERE LOWER(full_command) LIKE $1
        ORDER BY full_command
        LIMIT 10
    `;

    interface CommandMatch {
        full_command: string;
        synopsis: string | null;
        command_group: string;
        has_examples: boolean;
    }

    const pattern = `%${command.replace(/\s+/g, '%')}%`;
    const results = await query<CommandMatch>(sql, [pattern]);

    if (results.length === 0) {
        return `Command "${command}" not found. Use list_commands to see available commands.`;
    }

    if (results.length === 1) {
        // Found exact match, get full details
        return await getCommandHelp({ command: results[0].full_command });
    }

    // Multiple matches, show suggestions
    let output = `Command "${command}" not found. Did you mean one of these?\n\n`;
    for (const cmd of results) {
        output += `- \`${cmd.full_command}\``;
        if (cmd.synopsis) {
            output += `: ${cmd.synopsis}`;
        }
        output += '\n';
    }

    return output;
}
