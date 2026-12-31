import { z } from 'zod'
import * as schemas from './schemas.js'

function operation(summary, status = 200, schema, example) {
  const endpoint = { summary, responses: { [status]: { description: 'Success' } } }
  if (schema) {
    endpoint.requestBody = {
      required: true,
      content: { 'application/json': { schema: z.toJSONSchema(schema), example } }
    }
    endpoint.responses[422] = { description: 'Validation failed' }
    if (schema !== schemas.room) endpoint.responses[409] = { description: 'Overlapping reservation' }
  }
  return endpoint
}
const parameters = [{ in: 'path', name: 'id', required: true, schema: { type: 'integer' } }]
const times = { startAt: '2027-02-01T10:00:00Z', endAt: '2027-02-01T11:00:00Z' }
export const apiSpec = {
  openapi: '3.1.0',
  info: { title: 'ReserveIt', version: '1.0.0' },
  paths: {
    '/health': { get: operation('Check database connectivity') },
    '/rooms': {
      get: {
        ...operation('List rooms or supply both timestamps to find available rooms'),
        parameters: ['startAt', 'endAt'].map(name => ({
          name, in: 'query', schema: { type: 'string', format: 'date-time' }
        }))
      },
      post: operation('Create a room', 201, schemas.room, {
        name: 'Study A', location: 'Library', capacity: 6
      })
    },
    '/rooms/{id}': { parameters, get: operation('Find a room') },
    '/reservations': {
      get: {
        ...operation('List reservations'),
        parameters: ['roomId', 'reservedBy', 'status'].map(name => ({
          name, in: 'query', schema: { type: name === 'roomId' ? 'integer' : 'string' }
        }))
      },
      post: operation('Book a room', 201, schemas.reservation, {
        roomId: 1, reservedBy: 'student@example.com', ...times
      })
    },
    '/reservations/{id}': {
      parameters,
      get: operation('Find a reservation'),
      patch: operation('Replace both times for an active booking', 200, schemas.reschedule, times),
      delete: operation('Cancel a reservation', 204)
    }
  }
}
