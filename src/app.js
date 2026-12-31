import express from 'express'
import swagger from 'swagger-ui-express'
import { ZodError } from 'zod'
import * as schema from './schemas.js'
import { apiSpec } from './docs.js'

function sendRecord(res, record) {
  if (!record) return res.status(404).json({ error: 'Record not found' })
  res.json(record)
}

export function createApp(db) {
  const app = express()
  app.use(express.json({ limit: '32kb' }))
  app.use('/docs', swagger.serve, swagger.setup(apiSpec))
  app.get('/health', async (req, res) => {
    await db.$queryRaw`SELECT 1`
    res.json({ status: 'ok' })
  })

  app.get('/rooms', async (req, res) => {
    const where = {}
    if (Object.keys(req.query).length) {
      const { startAt, endAt } = schema.reschedule.parse(req.query)
      where.reservations = {
        none: { status: 'active', startAt: { lt: endAt }, endAt: { gt: startAt } }
      }
    }
    res.json(await db.room.findMany({ where, orderBy: { id: 'asc' } }))
  })
  app.post('/rooms', async (req, res) => {
    const data = schema.room.parse(req.body)
    res.status(201).json(await db.room.create({ data }))
  })
  app.get('/rooms/:id', async (req, res) => {
    const id = schema.id.parse(req.params.id)
    sendRecord(res, await db.room.findUnique({ where: { id } }))
  })

  app.get('/reservations', async (req, res) => {
    const where = schema.filters.parse(req.query)
    res.json(await db.reservation.findMany({ where, orderBy: { startAt: 'asc' } }))
  })
  app.get('/reservations/:id', async (req, res) => {
    const id = schema.id.parse(req.params.id)
    sendRecord(res, await db.reservation.findUnique({ where: { id } }))
  })
  app.post('/reservations', async (req, res) => {
    const data = schema.reservation.parse(req.body)
    res.status(201).json(await db.reservation.create({ data }))
  })
  app.patch('/reservations/:id', async (req, res) => {
    const id = schema.id.parse(req.params.id)
    const data = schema.reschedule.parse(req.body)
    const where = { id, status: 'active' }
    res.json(await db.reservation.update({ where, data }))
  })
  app.delete('/reservations/:id', async (req, res) => {
    const id = schema.id.parse(req.params.id)
    await db.reservation.update({ where: { id }, data: { status: 'cancelled' } })
    res.sendStatus(204)
  })

  app.use((err, req, res, next) => {
    if (err instanceof ZodError) return res.status(422).json({ error: err.issues })
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' })
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Body too large' })
    if (err.code === 'P2003' || err.code === 'P2025') {
      return res.status(404).json({ error: 'Room or matching reservation not found' })
    }
    if (err.message.includes('no_overlapping_bookings')) {
      return res.status(409).json({ error: 'Room already booked for this interval' })
    }
    console.error({ method: req.method, path: req.path, code: err.code, name: err.name })
    res.status(500).json({ error: 'Internal server error' })
  })
  return app
}
