// node tools/hand/browser.mjs   keeps a headless browser warm for shot.ts; stop it with its pid
import { chromium } from 'playwright'
import { rmSync, writeFileSync } from 'node:fs'
const s = await chromium.launchServer({ channel: 'chromium', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
writeFileSync('/private/tmp/hand-shot.ws', s.wsEndpoint())
process.on('SIGTERM', async () => { rmSync('/private/tmp/hand-shot.ws', { force: true }); await s.close(); process.exit(0) })
