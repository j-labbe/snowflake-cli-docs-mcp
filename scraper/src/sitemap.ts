export const BASE_URL = 'https://docs.snowflake.com/en/developer-guide/snowflake-cli';

// Known top-level sections to crawl
export const ENTRY_POINTS = [
    `${BASE_URL}/index`,
    `${BASE_URL}/introduction/introduction`,
    `${BASE_URL}/installation/installation`,
    `${BASE_URL}/connecting/connect`,
    `${BASE_URL}/connecting/configure-cli`,
    `${BASE_URL}/bootstrap-project/bootstrap`,
    `${BASE_URL}/project-definitions/about`,
    `${BASE_URL}/objects/manage-objects`,
    `${BASE_URL}/stages/manage-stages`,
    `${BASE_URL}/services/overview`,
    `${BASE_URL}/snowpark/overview`,
    `${BASE_URL}/notebooks/use-notebooks`,
    `${BASE_URL}/streamlit-apps/overview`,
    `${BASE_URL}/native-apps/overview`,
    `${BASE_URL}/sql/execute-sql`,
    `${BASE_URL}/git/overview`,
    `${BASE_URL}/data-pipelines/data-pipelines`,
    `${BASE_URL}/cicd/integrate-ci-cd`,
    `${BASE_URL}/command-reference/overview`,
];

// Command reference sections
export const COMMAND_SECTIONS = [
    'snow',
    'bootstrap-commands',
    'connection-commands',
    'cortex-commands',
    'git-commands',
    'helpers-commands',
    'logs-commands',
    'notebook-commands',
    'native-apps-commands',
    'object-commands',
    'snowpark-commands',
    'spcs-commands',
    'sql-commands',
    'stage-commands',
    'streamlit-commands',
];

// URL pattern to identify English Snowflake CLI docs only
export const CLI_DOC_PATTERN = /docs\.snowflake\.com\/en\/developer-guide\/snowflake-cli\//;

// Pattern to identify command reference pages
export const COMMAND_REF_PATTERN = /\/command-reference\//;

// Normalize URL for consistency
export function normalizeUrl(url: string): string {
    // Remove trailing slashes
    let normalized = url.replace(/\/+$/, '');

    // Remove hash fragments
    normalized = normalized.split('#')[0];

    // Remove query parameters
    normalized = normalized.split('?')[0];

    return normalized;
}

// Check if URL is within Snowflake CLI docs
export function isCliDocUrl(url: string): boolean {
    return CLI_DOC_PATTERN.test(url);
}

// Check if URL is a command reference page
export function isCommandRefUrl(url: string): boolean {
    return COMMAND_REF_PATTERN.test(url);
}
