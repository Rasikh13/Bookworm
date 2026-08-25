# Bookworm — Docker Deployment Guide

Detailed documentation for running the Bookworm project (REST API + microservice + React frontend + MySQL) inside Docker containers.

---

## 1. Project Overview

Bookworm is an online bookstore system with:

| Component | Technology | Description |
|---|---|---|
| `Bookworm.API` | ASP.NET Core (.NET 8) | Main REST API (`/api/v1`) — auth, catalog, cart, checkout, borrow, admin, invoices |
| `Bookworm.NotificationService` | ASP.NET Core (.NET 8) | Microservice on `:8082` that logs notifications |
| `frontend` | React 19 + Vite 7 + TypeScript | Customer store + admin dashboard UI |
| `mysql` | MySQL 8.0 | Database `bookworm_dotnet` |

### Solution layout

```
Final DOT NET WITH GENERIC AND MICROSERVICES Modified\
└── Final DOT NET WITH GENERIC AND MICROSERVICES\
    ├── docker-compose.yml              # orchestrates all containers
    ├── bookworm-dotnet\
    │   ├── Bookworm.slnx
    │   ├── Bookworm.API\
    │   │   ├── Dockerfile
    │   │   ├── appsettings.json
    │   │   └── ...
    │   ├── Bookworm.NotificationService\
    │   │   └── Dockerfile
    │   └── Bookworm.API.Tests\
    └── frontend-updated\
        └── frontend-updated\
            ├── Dockerfile
            ├── nginx.conf
            └── src\...
```

---

## 2. Why Docker?

- **One command** runs the whole system: `docker compose up -d`.
- **No manual setup** — no .NET SDK, Node.js, or MySQL install needed on the target machine.
- **Identical environment** everywhere — versions are pinned inside images, so no "works on my machine".
- **Isolation** — each service runs in its own container; MySQL is not exposed to the host.
- **Data persistence** — database and uploads live in named volumes and survive restarts.

---

## 3. Architecture

```
                            Browser
                               │
                               ▼
                       ┌──────────────────┐      :8080
                       │    frontend      │  Nginx serves React SPA
                       │  (Nginx)         │
                       └────────┬─────────┘
                    /api/        │         /uploads/
                 proxy_pass      ▼         proxy_pass
                       ┌──────────────────┐      :8081
                       │   bookworm-api   │  ASP.NET Core (JWT auth)
                       └───┬──────────┬───┘
                           │          │
                    MySQL (3306)      └──── HTTP ───► bookworm-notification (:8082)
                    bookworm_dotnet                    logs notifications
```

All containers share one private Docker network and talk to each other by **service name** (`mysql`, `bookworm-api`, `bookworm-notification`).

---

## 4. Containers & Ports

| Container | Image / Build | Host Port | Container Port | Purpose |
|---|---|---|---|---|
| `bookworm-frontend` | built from `frontend-updated\frontend-updated\Dockerfile` | **8080** | 80 | Serves the React app, proxies `/api` and `/uploads` |
| `bookworm-api` | built from `bookworm-dotnet\Bookworm.API\Dockerfile` | **8081** | 8081 | REST API |
| `bookworm-notification` | built from `bookworm-dotnet\Bookworm.NotificationService\Dockerfile` | **8082** | 8082 | Notification microservice |
| `bookworm-mysql` | `mysql:8.0` | *(not exposed)* | 3306 | Database |

> MySQL is intentionally **not** exposed to the host to avoid conflicts with a locally installed MySQL. Containers reach it via the service name `mysql`.

---

## 5. Demo Accounts

Seeded automatically by `DataSeeder` on first startup:

| Role | Email | Password |
|---|---|---|
| ADMIN | `admin@bookworm.com` | `Admin@123` |
| CUSTOMER | `customer@bookworm.com` | `Customer@123` |

---

## 6. Files Created for Dockerization

| File | Purpose |
|---|---|
| `bookworm-dotnet\Bookworm.API\Dockerfile` | Multi-stage build + runtime image for the API |
| `bookworm-dotnet\Bookworm.NotificationService\Dockerfile` | Multi-stage build + runtime image for the microservice |
| `bookworm-dotnet\.dockerignore` | Excludes `bin/`, `obj/`, tests from the build context |
| `frontend-updated\frontend-updated\Dockerfile` | Node build stage + Nginx runtime stage |
| `frontend-updated\frontend-updated\nginx.conf` | Serves SPA, proxies `/api` and `/uploads` to the API |
| `frontend-updated\frontend-updated\.dockerignore` | Excludes `node_modules`, `dist` from the build context |
| `docker-compose.yml` | Orchestrates all 4 services, volumes, health checks |

---

## 7. How It Works Internally

### 7.1 API Dockerfile (multi-stage)

```dockerfile
FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build     # stage 1: build
COPY . .
RUN dotnet restore Bookworm.API/Bookworm.API.csproj
RUN dotnet publish -c Release -o /app/publish /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:8.0 AS final  # stage 2: runtime only
COPY --from=build /app/publish .
ENV ASPNETCORE_URLS=http://+:8081
EXPOSE 8081
ENTRYPOINT ["dotnet", "Bookworm.API.dll"]
```

The runtime stage contains only the compiled app — no SDK, no source, smaller image.

### 7.2 Frontend Dockerfile + Nginx

```dockerfile
FROM node:22-alpine AS build
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG VITE_API_BASE_URL=/api/v1
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
RUN npm run build

FROM nginx:alpine AS runtime
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
```

The frontend is built with `VITE_API_BASE_URL=/api/v1` so all API calls are **same-origin**. Nginx proxies:

```nginx
location /api/     { proxy_pass http://bookworm-api:8081; }
location /uploads/ { proxy_pass http://bookworm-api:8081; }
location /         { try_files $uri $uri/ /index.html; }
```

Because the browser only ever talks to `localhost:8080`, **CORS issues are eliminated**.

### 7.3 Configuration via environment variables

No code changes were needed. ASP.NET Core lets environment variables override `appsettings.json` using `Section__Key` syntax (double underscore):

```yaml
environment:
  ConnectionStrings__DefaultConnection: "Server=mysql;Port=3306;Database=bookworm_dotnet;User=root;Password=1212;"
  Bookworm__UploadDir: uploads
  Bookworm__NotificationServiceUrl: http://bookworm-notification:8082
  Bookworm__FrontendOrigin: http://localhost:8080
```

### 7.4 Volumes

| Volume | Mount | What it persists |
|---|---|---|
| `mysql-data` | `/var/lib/mysql` | All database data |
| `bookworm-uploads` | `/app/uploads` | Uploaded book covers/content |

Volumes survive `docker compose down` and container deletion.

### 7.5 Health checks & startup order

- `mysql` runs a `mysqladmin ping` healthcheck.
- `bookworm-api` uses `depends_on: mysql: condition: service_healthy`, so it only starts once MySQL is ready.
- On first boot, `Program.cs` calls `EnsureCreated()` (creates schema) + `SchemaEnsurer` (adds new columns) + `DataSeeder` (roles, accounts, catalog, beneficiaries, library packages).

---

## 8. Running the Project

### Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) installed and running.
- Internet connection **on first run** (pulls base images + NuGet/npm packages).

### Start

```powershell
cd "D:\Desktop\Modified Bookworm Project\Final DOT NET WITH GENERIC AND MICROSERVICES Modified\Final DOT NET WITH GENERIC AND MICROSERVICES"
docker compose up -d
```

### Verify

| Check | Command / URL |
|---|---|
| App | http://localhost:8080 |
| API health | http://localhost:8081/api/v1/health |
| Notification health | http://localhost:8082/api/v1/health |
| Container status | `docker compose ps` |
| Logs | `docker compose logs -f <service>` |

### Stop / Clean

```powershell
docker compose stop        # stop containers (data kept)
docker compose down        # remove containers (data kept in volumes)
docker compose down -v     # remove containers AND volumes (fresh DB + uploads)
```

### Rebuild after code changes

```powershell
docker compose up -d --build
```

---

## 9. Common Commands Cheat-Sheet

```powershell
docker compose up -d                 # build (if needed) + start everything
docker compose up -d --build         # force rebuild + start
docker compose ps                    # list containers + status
docker compose logs -f bookworm-api  # follow API logs
docker compose exec mysql mysql -uroot -p1212 bookworm_dotnet   # open MySQL shell
docker compose down                  # stop + remove containers
docker compose down -v               # stop + remove containers + volumes
docker image prune                   # clean unused images
```

---

## 10. Troubleshooting

| Problem | Likely cause | Fix |
|---|---|---|
| `no configuration file provided: not found` | Wrong working directory | `cd` into the folder that contains `docker-compose.yml` |
| `port is already allocated` | Local dev server / another container on 8080/8081/8082 | Stop local servers (`npm run dev`, `dotnet run`) or change the `ports:` mapping |
| `failed to connect to the docker daemon` | Docker Desktop not running | Start Docker Desktop and wait for the engine |
| API down but others up | MySQL still starting / seed running | `docker compose logs bookworm-api`; MySQL healthcheck must pass first |
| CORS / network error in browser | Accessing a non-allowed port | Use `http://localhost:8080` (Nginx proxies everything) |
| Old data reappearing | Volumes persist data | `docker compose down -v && docker compose up -d` for a clean start |

---

## 11. FAQ

**Q: Do I need .NET, Node, or MySQL installed?**
No. Docker images contain everything needed.

**Q: Will my data (users, books, purchases) be there on another laptop?**
Only the **seeded base data** (admin/customer accounts, 8 seed books, beneficiaries, library packages). Runtime data (registrations, purchases, borrows, uploads) is stored in the local MySQL volume and does **not** travel. To move real data, export it (`mysqldump`) from the container and import it on the other machine.

**Q: Does it need internet to run?**
Only the first time (pulling images/packages). Afterwards it runs offline.

**Q: Can it run on Windows / macOS / Linux?**
Yes — any machine with Docker Desktop (Windows/macOS) or Docker Engine (Linux). Images are multi-architecture.

**Q: How do I change MySQL credentials?**
Update the `ConnectionStrings__DefaultConnection` env var and `MYSQL_ROOT_PASSWORD` in `docker-compose.yml`, then run `docker compose down -v && docker compose up -d`.

**Q: Google OAuth isn't working in Docker.**
OAuth still requires real `ClientId`/`ClientSecret` in `appsettings.json` (or as env vars), plus a `RedirectUri` reachable from the browser.

---

## 12. Summary

The project was containerized without changing application code:

1. Added multi-stage `Dockerfile` for the .NET API and the notification microservice.
2. Added a `Dockerfile` + `nginx.conf` that builds the React app and serves it via Nginx with reverse-proxy to the API.
3. Wired everything in `docker-compose.yml`: MySQL with health checks, env-var configuration, named volumes, and correct startup order.
4. Verified end-to-end: frontend serves the SPA, API login works, products load through the Nginx proxy.

**Result:** one command (`docker compose up -d`) runs the entire Bookworm system on any laptop with Docker.
