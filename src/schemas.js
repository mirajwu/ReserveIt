import { z } from 'zod'

const positiveId = z.int32().positive()
export const id = z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(positiveId)
const text = z.string().trim().min(1).max(120)
export const room = z.strictObject({ name: text, location: text, capacity: positiveId })

const timestamp = z.iso.datetime({ offset: true })
const times = { startAt: timestamp, endAt: timestamp }
function ordered(schema) {
  return schema.refine(data => Date.parse(data.startAt) < Date.parse(data.endAt), {
    message: 'endAt must be later than startAt'
  })
}

export const reschedule = ordered(z.strictObject(times))
export const reservation = ordered(z.strictObject({
  roomId: positiveId, reservedBy: z.email(), ...times
}))
export const filters = z.strictObject({
  roomId: id.optional(),
  reservedBy: z.email().optional(),
  status: z.enum(['active', 'cancelled']).optional()
})
