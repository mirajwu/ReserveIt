# ReserveIt

A JavaScript REST API for university study rooms. Search availability, book a room, change the time and cancel a reservation. PostgreSQL protects the schedule even when two clients submit competing requests.

## Run the project on Windows

Use Node.js 24 with npm and Docker Desktop running Linux containers. Open PowerShell in the folder containing package.json. These commands use the local development credentials in compose.yaml.

```powershell
Copy-Item .env.example .env
npm.cmd ci
docker compose up -d --wait
npm.cmd run generate
npm.cmd run migrate
npm.cmd start
```

Copy the environment file only on first setup. If you already have PostgreSQL 16, you can use two empty databases called reserveit and reserveit_test instead. Set the two URLs in .env to your own credentials and ports, skip Docker, and use a database role that can create btree_gist. The migration installs that extension.

Open [Swagger UI](http://127.0.0.1:3000/docs/) or [the health check](http://127.0.0.1:3000/health). A healthy server returns `{"status":"ok"}`. Keep the server running. In another PowerShell window in this directory run:

```powershell
node demo.js
```

The demo creates a room and sends two competing requests. Expect 201 for the room, then one 201 and one 409 in either order. Each run leaves a new room and one reservation for inspection. Try GET /reservations in Swagger UI. Press Ctrl+C in the server terminal to stop the API. Use `docker compose stop` to pause the databases.

## Run the integration suite

The tests clear both application tables in reserveit_test before each case. Use a dedicated disposable database. The following PowerShell block applies migrations to that database in a child process, leaving the development URL intact.

```powershell
node tests/migrate.js
npm.cmd test
```

The suite runs the Express app in process. It needs PostgreSQL running and does not require npm start. Repeat the test migration after adding migrations.

## How I built ReserveIt

### 1. Write down the rules before coding

I used two entities. A room has a name, location and positive capacity. A reservation belongs to one room and records an email, start, end and status. The email identifies the booking for filtering. Anyone with access to this local demo can view and change all bookings. Use sample data. Authentication and ownership checks are future work.

I defined a booking as a half-open interval [start, end). A 10–11 booking includes 10 and releases the room exactly at 11. Two active bookings conflict only when they share a room and each starts before the other ends. Cancelled rows stay in the history. Past dates are allowed for repeatable examples.

**Practice** — Draw a timeline for 09:00–12:00 and 10:00–11:00. Explain why checking only the new start time can miss an overlap.

### 2. Set up JavaScript and isolate the database

I used ES modules via `"type": "module"` in package.json. To reconstruct the dependencies in a separate empty folder, use the following commands. The existing project uses npm ci with its lockfile.

```powershell
npm.cmd init -y
npm.cmd pkg set type=module
npm.cmd install express@5 dotenv@17 zod@4 swagger-ui-express@5 @prisma/client@6.19.0
npm.cmd install -D prisma@6.19.0 vitest@4 supertest@7
```

Copy the scripts from package.json. Prisma CLI manages the schema and generates the client. The application imports that client at runtime. Keep both Prisma packages on matching versions.

I mapped the development database to localhost port 55432 and the test database to 55433. PostgreSQL listens on 5432 inside each container. The named volume keeps development data across container replacement. The .gitignore excludes dependencies and local credentials.

**Checkpoint** — Run `docker compose ps` and check both services are healthy when using Docker.

### 3. Model the relationship

Read [schema.prisma](prisma/schema.prisma). Room.id is the primary key. Reservation.roomId is a required foreign key. Many reservations can reference one room. A separate reservation ID lets a client reschedule without changing the resource URL.

I used PostgreSQL TIMESTAMPTZ with millisecond precision for time instants. Send an ISO timestamp with Z or an explicit offset. For example, 10:00Z and 12:00+02:00 represent the same instant.

Run `npm.cmd run generate` after changing the model. This generates the JavaScript database client. The migration step changes the actual database.

### 4. Make double booking impossible at write time

Read [the initial migration](prisma/migrations/202612300001_init/migration.sql). I wrote the table definitions and custom PostgreSQL constraints in the migration. The CHECK clauses protect capacity, time order and allowed statuses. The foreign key rejects missing rooms.

Two requests can both see an empty room before either writes. To close that race I added an exclusion constraint:

```sql
EXCLUDE USING gist (
  "roomId" WITH =,
  tstzrange("startAt", "endAt", '[)') WITH &&
) WHERE (status = 'active')
```

The btree_gist extension provides integer equality for the GiST index. The && operator checks whether ranges overlap. PostgreSQL rejects a new row or update when both conditions match an active reservation. Each write here is one atomic database operation. A rejected update leaves the previous times intact.

Apply the checked-in migration with `npm.cmd run migrate`. For future model changes, use `npx.cmd prisma migrate dev --create-only --name describe_change` on a development database, inspect the generated SQL, then apply it with `npx.cmd prisma migrate dev`. Preserve the custom constraints in migration history.

**AI review prompt** — “Show how two requests can pass an availability check at the same time. Walk through how this exclusion constraint deals with each write.”

### 5. Validate requests at the boundary

Read [schemas.js](src/schemas.js). HTTP route IDs arrive as strings. I reject malformed IDs before converting them to positive 32-bit integers. Strict request objects reject unexpected properties such as a client-supplied status. The time check compares instants after accounting for offsets. Both startAt and endAt are required for rescheduling.

**Practice** — Submit an end time equal to the start. Inspect the 422 response and locate the corresponding Zod rule.

### 6. Implement Express routes

Read [server.js](src/server.js) and [app.js](src/app.js). The server owns the database connection and listening socket. The app factory accepts a database client so the test suite can supply its own. Start by tracing POST /rooms from JSON parsing through validation, Prisma create and the 201 response.

| Method and path | Behavior |
| --- | --- |
| GET /health | Check PostgreSQL with SELECT 1 |
| POST /rooms | Create a room with name, location and capacity |
| GET /rooms | List rooms, optionally filtering with startAt and endAt |
| GET /rooms/{id} | Retrieve one room |
| POST /reservations | Book with roomId, reservedBy, startAt and endAt |
| GET /reservations | Filter by roomId, reservedBy or status |
| GET /reservations/{id} | Retrieve one reservation |
| PATCH /reservations/{id} | Replace both times on an active booking |
| DELETE /reservations/{id} | Mark cancelled and return 204 |

For availability I asked Prisma for rooms with zero active bookings satisfying `existingStart < requestedEnd && existingEnd > requestedStart`. Availability is a snapshot. A later POST can still return 409.

Express 5 forwards rejected async handlers to the error middleware. I mapped missing records to 404 and the named exclusion violation to 409. The conflict mapping depends on Prisma including the constraint name in its message. Rerun the conflict tests when upgrading Prisma.

### 7. Document and exercise the API

[docs.js](src/docs.js) builds the OpenAPI description using Zod for request bodies. In Swagger UI expand POST /rooms, choose **Try it out**, execute the example and record the returned id. Then POST /reservations with that roomId:

```json
{
  "roomId": 1,
  "reservedBy": "student@example.com",
  "startAt": "2027-02-01T10:00:00Z",
  "endAt": "2027-02-01T11:00:00Z"
}
```

Repeat it to see 409. Try 11:00–12:00 for a successful adjacent booking. Cancel the first reservation using its reservation ID and retry 10:00–11:00. Query status=cancelled to find the history.

### 8. Verify behavior with real PostgreSQL

Read [api.test.js](tests/api.test.js). Each case starts with an empty schedule and one room. Supertest issues HTTP requests and Vitest checks status codes and response contents. The race test launches requests together using Promise.all, checks both responses and counts active records. The live [demo](demo.js) repeats that scenario through a running server.

**Practice** — Write a test for a booking expressed in a different offset that conflicts with an existing UTC booking. Ask AI to review your test for false positives. Check that it fails if you change the expected status to 201.

### 9. Explain the project in an interview

Demonstrate the two competing requests, then show the SQL and the test assertion that counts stored rows. Explain why a read followed by a write can race, how adjacent time ranges work, and why retaining cancelled rows helps with history.

I used AI assistance for the implementation and tested it against local PostgreSQL 16. The ten integration tests passed. Docker Compose configuration validation passed. Docker Desktop was offline during verification, so the container startup path remains unverified.
