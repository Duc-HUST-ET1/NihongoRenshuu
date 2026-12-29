# Infrastructure

This area describes platform operations and deployment concerns. It contains no product business logic. Containers and the reverse proxy are in use. The other folders are still empty.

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

- **One image per component.** Each has a Dockerfile next to its code, built from the repository root because Progress also needs two files from `shared/`. [`.dockerignore`](../.dockerignore) keeps local databases, `.env` files and tests out of every build.
- **Web.** Vite builds the app in a first stage. The final image holds only nginx and the built files. [`web.conf.template`](reverse-proxy/web.conf.template) serves them and forwards `/api` to the Gateway.
- **Networks.** Only port 8080 is published, and only on this machine. Web can reach the Gateway but no service. The `services` network has no internet access.
- **Data.** Each service has its own volume and migrates its database before it starts. SQLite allows one container per service: do not scale them.
- **Health.** Every container answers `GET /health` about itself only. Services also read their database. A stopped service therefore does not make the Gateway or web unhealthy, and the app shows an error with a retry for the missing part. `/health` of the services is not reachable from outside.
- **Restarts.** Docker restarts a container that crashes. It does not restart one that is only unhealthy.
- **Hardening.** Containers run without root, without Linux capabilities and with a read-only file system apart from volumes and temporary folders. Each keeps at most 30 MB of logs.

Image versions are pinned in the Dockerfiles. Update them there. `AUTH_COOKIE_SECURE=1` is required once the site is served over HTTPS.
