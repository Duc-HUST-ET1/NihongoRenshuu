# Infrastructure

This area describes platform operations and deployment concerns. It contains no product business logic. Containers, the reverse proxy and CI are in use. The other folders are still empty.

- **Containers:** define packaging boundaries for independently deployable components.
- **Orchestration:** coordinate service lifecycle and deployment on target environments.
- **Networking:** define connectivity and traffic boundaries between components.
- **Database:** document persistence operations and service isolation; each service owns its data.
- **Cache:** document shared or service-local caching responsibilities.
- **Storage:** document handling for files and other persistent objects.
- **Reverse proxy:** define the external traffic entry and forwarding boundary.
- **Monitoring:** describe health and operational visibility needs.
- **Logging:** describe collection and access to operational records.
- **Security:** document infrastructure security responsibilities and controls.
- **Deployment scripts:** support repeatable operations for independently deployable components.

## Containers

[`compose.yaml`](../compose.yaml) at the repository root starts six containers. [Commands](../README.md#run-with-docker-compose)

```text
browser ─ localhost:8080 ─ web (nginx) ─ gateway ─┬─ learning  ─ learning-data
                                                  ├─ listening ─ listening-data
                                                  ├─ auth      ─ auth-data
                                                  └─ progress  ─ progress-data

public network:   web, gateway
services network: gateway, learning, listening, auth, progress (Progress also calls Auth)
```

- **One image per component.** Each has a Dockerfile next to its code, built from the repository root because Progress also needs a file from `shared/`. [`.dockerignore`](../.dockerignore) keeps local databases, `.env` files and tests out of every build.
- **Web.** Vite builds the app in a first stage. The final image holds only nginx and the built files. [`web.conf.template`](reverse-proxy/web.conf.template) serves them and forwards `/api` to the Gateway.
- **Networks.** Only port 8080 is published, and only on this machine. Web can reach the Gateway but no service. The `services` network has no internet access.
- **Data.** Each service has its own volume and migrates its database before it starts. SQLite allows one container per service: do not scale them.
- **Health.** Every container answers `GET /health` about itself only. Services also read their database. A stopped service therefore does not make the Gateway or web unhealthy, and the app shows an error with a retry for the missing part. `/health` of the services is not reachable from outside.
- **Restarts.** Docker restarts a container that crashes. It does not restart one that is only unhealthy.
- **Hardening.** Containers run without root, without Linux capabilities and with a read-only file system apart from volumes and temporary folders. Each keeps at most 30 MB of logs.

Base image versions are pinned in the Dockerfiles. Update them there. `AUTH_COOKIE_SECURE=1` is required once the site is served over HTTPS.

## CI and published images

[`ci.yml`](../.github/workflows/ci.yml) runs on every pull request and on every push to `master`.

```text
frontend    unit tests, type check, build ──────────────────────────┐
backend     tests of each service ──────────────────────────────────┤
containers  build 6 images → start the stack → smoke → browsers ────┴─► publish (master only)
```

- **Build once.** `containers` saves the images it tested, and `publish` pushes those same files. It does not build again, so nothing untested can be published.
- **Names and tags.** `ghcr.io/duc-hust-et1/kotoba-<service>`, tagged with the full commit ID and with `latest`. A commit tag always means the same code. `latest` moves only after all six commit tags have been pushed.
- **Permissions.** Only `publish` may write packages. It signs in with the token GitHub creates for the run, so no password is stored. Pull requests never publish.
- **Order.** Runs on `master` wait for each other. When several wait, GitHub keeps the newest, so a commit in between may have no image.
- **Visibility.** The first packages of this public repository could be pulled without signing in. If one cannot, make it public once: package page → **Package settings** → **Change visibility**.
- **Browser suites.** [`browser-tests.mjs`](../scripts/browser-tests.mjs) runs all six against port 8080. With `--outages` the Progress suite stops and starts the real Progress, Learning and Auth containers. When something fails, the run page shows the first lines of the error, and the run keeps the logs and a screenshot as the `browser-tests` artifact for 7 days.
