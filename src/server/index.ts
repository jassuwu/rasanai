// bun src/server/index.ts   (PORT, HOST, NODE_ENV=production, ORIGIN=a,b, TRUST_PROXY=1, DB_PATH)
import { start } from './app.ts'

const env = process.env
const app = start({
  port: Number(env.PORT) || 5223,
  host: env.HOST || '127.0.0.1',
  db: env.DB_PATH,
  production: env.NODE_ENV === 'production',
  origins: env.ORIGIN?.split(',').map((s) => s.trim()).filter(Boolean),
  trustProxy: env.TRUST_PROXY === '1',
})
console.log(`rooms on ${app.url}`)

const quit = () => app.stop().then(() => process.exit(0))
process.on('SIGINT', quit)
process.on('SIGTERM', quit)
