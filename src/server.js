import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import { createApp } from './app.js'

const db = new PrismaClient()
await db.$connect()
const port = Number(process.env.PORT || 3000)
const server = createApp(db).listen(port, '127.0.0.1', () => {
  console.log(`ReserveIt running at http://127.0.0.1:${port}/docs/`)
})
function shutdown() {
  server.close(() => db.$disconnect())
}
process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
