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
