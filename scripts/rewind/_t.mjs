import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: process.env.HOME + '/Library/Caches/ms-playwright/chromium-1254/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing' });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto('http://localhost:4322/rewind/18/'); await p.waitForTimeout(7000);
await p.screenshot({ path: '/private/tmp/claude-501/-Users-andydavid-Coding-Intelligence-Snacks-Unwrapped/57540c55-765e-419e-b078-de6c3160d892/scratchpad/vs.png' });
await b.close();
