import { PlaywrightFetcher } from './fetchers.js';
import { LIMITS } from './types.js';

// Share a browser process within one workspace. Cookies, storage, routes and pages
// live only in the fresh context that PlaywrightFetcher closes after each request.
export class BrowserPool {
    constructor(launcher = new PlaywrightFetcher('Call-a-Crawl','https://example.org'), idleMs = 30000) {
        this.launcher = launcher;
        this.idleMs = idleMs;
        this.waiting = [];
        this.active = 0;
    }
    async run(task) {
        if (this.closed || this.waiting.length >= 16) throw Error('Browser pool unavailable or busy');
        if (this.active >= (LIMITS.memoryBudgetMb < 2048 ? 1 : 2))
            await new Promise((resolve,reject) => this.waiting.push({ resolve, reject }));
        else this.active++;
        clearTimeout(this.timer);
        try {
            if (process.memoryUsage().rss > LIMITS.memoryBudgetMb * 1048576) throw Error('RAM budget reached');
            return await task(this.launcher);
        } finally {
            if (this.waiting.length) this.waiting.shift().resolve();
            else this.active--;
            if (this.active === 0 && !this.closed)
                this.timer = setTimeout(() => this.launcher.close().catch(() => {}), this.idleMs).unref();
        }
    }
    async close() {
        this.closed = true;
        clearTimeout(this.timer);
        for (const entry of this.waiting.splice(0)) entry.reject(Error('Browser pool closed'));
        await this.launcher.close();
    }
}
