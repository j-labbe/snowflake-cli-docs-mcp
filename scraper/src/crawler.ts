import { chromium, Browser, Page } from 'playwright';
import { CrawlResult } from './types';
import { ENTRY_POINTS, CLI_DOC_PATTERN, normalizeUrl } from './sitemap';

export class SnowflakeCLICrawler {
    private browser: Browser | null = null;
    private visited: Set<string> = new Set();
    private queue: string[] = [];
    private rateLimitMs: number;

    constructor(rateLimitMs: number = 500) {
        this.rateLimitMs = rateLimitMs;
    }

    async init(): Promise<void> {
        console.log('Launching browser...');
        this.browser = await chromium.launch({
            headless: true,
            args: ['--no-sandbox', '--disable-setuid-sandbox']
        });
    }

    async close(): Promise<void> {
        if (this.browser) {
            await this.browser.close();
            this.browser = null;
        }
    }

    async crawl(maxPages: number = 500): Promise<CrawlResult[]> {
        if (!this.browser) {
            throw new Error('Browser not initialized. Call init() first.');
        }

        const results: CrawlResult[] = [];
        this.queue = [...ENTRY_POINTS];
        this.visited.clear();

        console.log(`Starting crawl with ${this.queue.length} entry points, max ${maxPages} pages`);

        while (this.queue.length > 0 && results.length < maxPages) {
            const url = this.queue.shift()!;
            const normalizedUrl = normalizeUrl(url);

            if (this.visited.has(normalizedUrl)) {
                continue;
            }
            this.visited.add(normalizedUrl);

            try {
                console.log(`[${results.length + 1}/${maxPages}] Crawling: ${normalizedUrl}`);
                const result = await this.crawlPage(normalizedUrl);

                if (result) {
                    results.push(result);

                    // Add new CLI doc links to queue
                    for (const link of result.links) {
                        const normalizedLink = normalizeUrl(link);
                        if (CLI_DOC_PATTERN.test(normalizedLink) && !this.visited.has(normalizedLink)) {
                            this.queue.push(normalizedLink);
                        }
                    }
                }

                // Rate limiting
                await this.delay(this.rateLimitMs);

            } catch (error) {
                console.error(`Error crawling ${normalizedUrl}:`, error);
            }
        }

        console.log(`Crawl complete. Fetched ${results.length} pages.`);
        return results;
    }

    private async crawlPage(url: string): Promise<CrawlResult | null> {
        const page = await this.browser!.newPage();

        try {
            // Set a reasonable timeout
            await page.goto(url, {
                waitUntil: 'networkidle',
                timeout: 30000
            });

            // Wait for content to load
            await page.waitForSelector('article, .main-content, [role="main"], main', {
                timeout: 10000
            }).catch(() => {
                // Content might load differently, continue anyway
            });

            // Give a moment for any lazy loading
            await this.delay(500);

            const title = await page.title();
            const html = await page.content();

            // Extract all links
            const links = await page.evaluate(() => {
                const anchors = Array.from(document.querySelectorAll('a[href]'));
                return anchors
                    .map(a => (a as HTMLAnchorElement).href)
                    .filter(href => href.startsWith('https://docs.snowflake.com'));
            });

            return {
                url,
                title,
                html,
                links: [...new Set(links)]
            };

        } catch (error) {
            console.error(`Failed to crawl ${url}:`, error);
            return null;
        } finally {
            await page.close();
        }
    }

    private delay(ms: number): Promise<void> {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
}
