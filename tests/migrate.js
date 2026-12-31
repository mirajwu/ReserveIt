import 'dotenv/config'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const url = process.env.TEST_DATABASE_URL
if (!url || new URL(url).pathname !== '/reserveit_test') {
  throw new Error('Set TEST_DATABASE_URL to a dedicated reserveit_test database')
}
const cli = fileURLToPath(new URL('../node_modules/prisma/build/index.js', import.meta.url))
execFileSync(process.execPath, [cli, 'migrate', 'deploy'], {
  stdio: 'inherit',
  env: { ...process.env, DATABASE_URL: url }
})
