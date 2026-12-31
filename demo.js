import assert from 'node:assert/strict'

const base = 'http://127.0.0.1:' + (process.env.PORT || 3000)
async function post(path, data) {
  const response = await fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  })
  const result = await response.json()
  console.log(path, response.status, result)
  return { status: response.status, result }
}

const room = await post('/rooms', { name: 'Demo Room', location: 'Library', capacity: 4 })
assert.equal(room.status, 201)
const slot = {
  roomId: room.result.id,
  startAt: '2027-02-01T10:00:00Z',
  endAt: '2027-02-01T11:00:00Z'
}
const attempts = await Promise.all([
  post('/reservations', { ...slot, reservedBy: 'alex@example.com' }),
  post('/reservations', { ...slot, reservedBy: 'sam@example.com' })
])
assert.deepEqual(attempts.map(a => a.status).sort(), [201, 409])
console.log('One booking succeeded. One conflict was detected.')
