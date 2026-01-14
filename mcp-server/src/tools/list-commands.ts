import { query } from '../db/client';
import { formatCommandList, CommandSummary } from '../utils/formatting';

export interface ListCommandsArgs {
    group?: string;
    include_synopsis?: boolean;
}

export async function listCommands(args: ListCommandsArgs): Promise<string> {
    const { group = 'all', include_synopsis = true } = args;

    let sql = `
        SELECT
            full_command,
            synopsis,
            command_group,
            has_examples
        FROM commands
    `;

    const params: unknown[] = [];

    if (group && group !== 'all') {
        sql += ` WHERE command_group = $1::command_group`;
        params.push(group);
    }

    sql += ` ORDER BY command_group, full_command`;

    const results = await query<CommandSummary>(sql, params);

    if (results.length === 0) {
        if (group && group !== 'all') {
            return `No commands found in group "${group}". Valid groups are: app, connection, cortex, git, notebook, object, snowpark, spcs, sql, stage, streamlit, helpers, logs, bootstrap`;
        }
        return 'No commands found in the database. Run the scraper to populate the documentation.';
    }

    // If not including synopsis, clear them
    if (!include_synopsis) {
        for (const result of results) {
            result.synopsis = null;
        }
    }

    return formatCommandList(results, group === 'all');
}
