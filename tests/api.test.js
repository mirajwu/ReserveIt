import 'dotenv/config'
import { afterAll, beforeEach, expect, test } from 'vitest'
import { PrismaClient } from '@prisma/client'
import request from 'supertest'
import { createApp } from '../src/app.js'

const url = process.env.TEST_DATABASE_URL
if (!url || new URL(url).pathname !== '/reserveit_test') {
  throw new Error('Set TEST_DATABASE_URL to a dedicated reserveit_test database')
}
const db = new PrismaClient({ datasourceUrl: url })
const api = request(createApp(db))
const room = { name: 'A', location: 'Library', capacity: 4 }
const at = hour => '2027-02-01T' + hour + ':00:00Z'
let booking
const book = (changes = {}) => api.post('/reservations').send({ ...booking, ...changes })

beforeEach(async () => {
  await db.reservation.deleteMany()
  await db.room.deleteMany()
  const result = await api.post('/rooms').send(room).expect(201)
  booking = {
    roomId: result.body.id, reservedBy: 'student@example.com',
    startAt: at(10), endAt: at(11)
  }
})
afterAll(() => db.$disconnect())

test('health and interactive documentation', async () => {
  await api.get('/health').expect(200, { status: 'ok' })
  await api.get('/docs/').expect(200, /swagger-ui/)
})
test('list and retrieve rooms', async () => {
  await api.get('/rooms').expect(200, [{ ...room, id: booking.roomId }])
  await api.get('/rooms/' + booking.roomId).expect(200)
})
test('missing records', async () => {
  await api.get('/reservations/2147483647').expect(404)
  await book({ roomId: 2147483647 }).expect(404)
})
test('reject invalid times, email and capacity', async () => {
  await book({ startAt: at(11) }).expect(422)
  await book({ startAt: at(12) }).expect(422)
  await book({ endAt: '2027-02-01T11:00:00' }).expect(422)
  await book({ reservedBy: 'invalid' }).expect(422)
  await api.post('/rooms').send({ ...room, capacity: 0 }).expect(422)
})
test('reject partial overlap and allow adjacent bookings', async () => {
  await book().expect(201)
  await book({ startAt: '2027-02-01T10:30:00Z', endAt: at(12) }).expect(409)
  await book({ startAt: at(11), endAt: at(12) }).expect(201)
})
test('availability excludes occupied rooms only during overlap', async () => {
  await book().expect(201)
  await api.get('/rooms').query({ startAt: at(10), endAt: at(11) }).expect(200, [])
  const free = await api.get('/rooms').query({ startAt: at(11), endAt: at(12) }).expect(200)
  expect(free.body[0].id).toBe(booking.roomId)
  await api.get('/rooms').query({ startAt: at(10) }).expect(422)
})
test('independent rooms', async () => {
  const other = await db.room.create({ data: { ...room, name: 'B' } })
  await book().expect(201)
  await book({ roomId: other.id }).expect(201)
})
test('failed reschedule preserves existing time', async () => {
  await book().expect(201)
  const second = await book({ startAt: at(12), endAt: at(13) }).expect(201)
  const path = '/reservations/' + second.body.id
  await api.patch(path).send({ startAt: at(10), endAt: at(11) }).expect(409)
  await api.get(path).expect(200, second.body)
  await api.patch(path).send({ startAt: at(13), endAt: at(14) }).expect(200)
})
test('cancel, filter history and reuse slot', async () => {
  const first = await book().expect(201)
  const path = '/reservations/' + first.body.id
  await api.delete(path).expect(204)
  await api.get('/reservations?status=active').expect(200, [])
  await api.get('/reservations?status=cancelled').expect(200, [{ ...first.body, status: 'cancelled' }])
  await book().expect(201)
})
test('two competing requests leave exactly one active booking', async () => {
  const results = await Promise.all([book(), book({ reservedBy: 'other@example.com' })])
  expect(results.map(r => r.status).sort()).toEqual([201, 409])
  expect(await db.reservation.count({ where: { status: 'active' } })).toBe(1)
})
