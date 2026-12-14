# KidzCart — Kids Marketplace

A microservices-based e-commerce platform for kids' products with donations, achievements, and coupon rewards. Built as a learning project for DevOps students.

---

## Architecture Overview (Docker Compose)

```
Browser
  └── http://localhost:4000
        └── frontend container (Nginx serving the Angular build)
              ├── /api/auth, /api/users, /api/orders, /api/coupon
              │     └── marketplace (Java Spring Boot :4001) ── mysql
              ├── /api/products, /api/donations, /api/notifications, /api/health
              │     └── product (Node.js :4002) ── mongo, redis, rabbitmq
              └── /api/achievements
                    └── achievement (.NET 10 :4006) ── calls product for donation data

coupon-worker and notification-worker consume RabbitMQ queues.
```

### Containers

| Service              | Image / build                           | Port (host) |
|----------------------|-----------------------------------------|-------------|
| frontend             | Angular 22 build on `nginx:1.30-alpine` | 4000        |
| marketplace          | Java 21 / Spring Boot 4 (embedded Tomcat 11) | 4001   |
| product              | Node.js 24 / Express                    | 4002        |
| coupon-worker        | same image as product                   | —           |
| notification-worker  | same image as product                   | —           |
| achievement          | .NET 10 / ASP.NET Core                  | 4006        |
| mysql                | `mysql:8.4`                             | —           |
| mongo                | `mongo:8.0`                             | —           |
| redis                | `redis:8-alpine`                        | —           |
| rabbitmq             | `rabbitmq:4-management-alpine`          | 15672 (UI)  |

All containers share the `kidzcart-net` network and reach each other by service
name. Service addresses are passed in as environment variables in
`docker-compose.yml`; nothing is hardcoded in the application code.

---

## Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) or Docker Engine with the Compose plugin
- About 4 GB of free RAM for the full stack

---

## Quick Start

### 1. Clone the docker branch

```bash
git clone -b docker https://github.com/hkhcoder/kidzcart.git
cd kidzcart
```

### 2. Create your `.env`

```bash
cp .env.example .env
```

Keep `MYSQL_USER=admin`: the MySQL init script grants that user access to both databases.

### 3. Build and start everything

```bash
docker compose up -d --build
```

On first start MySQL and MongoDB load their seed data automatically
(`db/kids_marketplace_mysql_init.sql` and `db/mongo-init.sh`). The application
containers wait for their dependencies' health checks before starting.

### 4. Open the app

```
http://localhost:4000
```

Nginx serves the app on port **4000** in every branch (Vagrant, Docker and AWS),
and Compose publishes it on the same port (`4000:4000`). Port 80 is often taken on a
laptop, 8080 is Jenkins/Tomcat, and 4200 is Angular's development server (`ng serve`),
which is not used here: Nginx serves the built app.

RabbitMQ management UI: http://localhost:15672 (credentials from `.env`).

---

## Useful Commands

```bash
docker compose ps                        # status and health of every container
docker compose logs -f product           # follow one service's logs
docker compose up -d --build marketplace # rebuild and restart one service
docker compose down                      # stop and remove containers (data volumes kept)
docker compose down -v                   # also delete the data volumes (re-seeds on next start)
```

---

## Project Structure

```
kidzcart/
├── docker-compose.yml                  # all 10 containers, network and volumes
├── .env.example                        # credentials template (copy to .env)
│
├── frontend/
│   └── kids-marketplace-ui/            # Angular 22 source, Dockerfile, nginx.conf
│
├── services/
│   ├── marketplace-service/            # Spring Boot (auth, orders, coupons) + Dockerfile
│   ├── achievements-service/           # .NET 10 (achievements, PDF certificates) + Dockerfile
│   └── product-donation-service/       # Node.js (products, donations, workers) + Dockerfile
│
└── db/
    ├── kids_marketplace_mysql_init.sql  # MySQL schema + seed data
    ├── kids_marketplace_init.js         # MongoDB seed data
    └── mongo-init.sh                    # Shell wrapper for MongoDB seed
```

---

## Running the Tests

Each service has its own unit tests. None of them needs a database, Redis or
RabbitMQ: those are replaced with test doubles.

| Service | Framework | Command (run in the service folder) | Tests |
|---|---|---|---|
| marketplace-service | JUnit 5, Mockito, MockMvc | `mvn test` | 25 |
| product-donation-service | Node.js test runner | `npm ci && npm test` | 18 |
| achievements-service | xUnit v3, ASP.NET Core test host | `dotnet test --project AchievementsService.Tests` | 15 |
| frontend (kids-marketplace-ui) | Vitest + jsdom via `ng test` | `npm ci && npx ng test --watch=false` | 28 |

Reports for CI servers:

- **Maven:** JUnit XML in `target/surefire-reports/`
- **Node:** `npm run test:ci` writes JUnit XML to `test-results/junit.xml`
- **.NET:** `dotnet test --project AchievementsService.Tests -- --report-xunit-junit` writes JUnit XML under `TestResults/` (`--report-xunit-trx` for TRX)

No local toolchain? Run any of them in the official images, for example
`docker run --rm -v "$PWD:/app" -w /app maven:3.9-eclipse-temurin-21-alpine mvn test`.

---

## Demo Credentials

Two demo accounts are seeded in MySQL:

| Name         | Email              | Password   |
|-------------|-------------------|------------|
| Peter Parker | spidy@avengers.com | admin@1234 |
| Ben Helper   | ben@example.com    | password   |

> ⚠️ Passwords are stored in plain text in the seed data — this is a learning project only.
