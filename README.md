# KidzCart — Kids Marketplace

A microservices-based e-commerce platform for kids' products with donations, achievements, coupon rewards and an AI Gift Helper. Built as a learning project for DevOps students.

The shop has 300 products (100 books, 100 toys, 100 clothes) for ages 0–12. All product
names are invented: no real brands, titles or characters. Product photos are freely
licensed from Wikimedia Commons and credited on each product page (see
[Product Photos](#product-photos)).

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
              ├── /api/achievements
              │     └── achievement (.NET 10 :4006) ── calls product for donation data
              └── /api/assistant
                    └── assistant (Python FastAPI :4008) ── product, redis (answer cache)
                          └── ollama (local LLM :11434, model qwen2.5:1.5b)

coupon-worker and notification-worker consume RabbitMQ queues. ollama-pull is a
one-off job that downloads the model into the ollama-data volume and exits.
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
| assistant            | Python 3.12 / FastAPI (AI Gift Helper)  | 4008        |
| ollama               | `ollama/ollama:0.40.22` (CPU)           | —           |
| ollama-pull          | same image as ollama, runs once         | —           |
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
- About 6 GB of free RAM for the full stack (the Gift Helper's model uses about 1.5 GB)
- About 1 GB of disk for the model, downloaded on first start

---

## Quick Start

### 1. Clone the aws branch

```bash
git clone -b aws https://github.com/hkhcoder/kidzcart.git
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
(`db/kids_marketplace_mysql_init.sql`, `db/kids_marketplace_mysql_local_user.sql` and
`db/mongo-init.sh`). The application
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

Coming from the `docker` branch with existing volumes? The products seed only runs on a
new volume, so load the 300-product catalogue into the running database once:

```bash
docker compose exec mongo mongosh kids_marketplace --quiet --file /docker-seed/kids_marketplace_init.js
```

---

## Running on AWS (manual setup)

This branch is ready for a manual AWS deployment (ECS Fargate, RDS MySQL, DocumentDB,
ElastiCache, Amazon MQ, S3 + CloudFront). The application code is the same as in Docker
Compose; only the settings change.

### Images for both platforms

Every image builds for `linux/amd64` (Windows / Intel) and `linux/arm64` (Apple Silicon,
AWS Graviton). The compile steps (Maven, .NET, npm, Angular) run on your own machine's
platform, so builds stay fast; only the runtime layers differ. All images run as a
non-root user.

```bash
ECR=<account-id>.dkr.ecr.us-east-1.amazonaws.com
aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin $ECR
docker buildx create --name kidzcart-multi --use     # once: a builder that can build several platforms

docker buildx build --platform linux/amd64,linux/arm64 -t $ECR/kidzcart/marketplace:v1 --push services/marketplace-service
docker buildx build --platform linux/amd64,linux/arm64 -t $ECR/kidzcart/product:v1     --push services/product-donation-service
docker buildx build --platform linux/amd64,linux/arm64 -t $ECR/kidzcart/achievement:v1 --push services/achievements-service
# Gift Helper with Amazon Bedrock (adds boto3):
docker buildx build --platform linux/amd64,linux/arm64 --build-arg REQUIREMENTS=requirements-bedrock.txt \
  -t $ECR/kidzcart/assistant:v1 --push services/assistant-service
```

ECS then runs either platform: set the task definition's CPU architecture to `X86_64` or
`ARM64` (Graviton is cheaper).

### What differs on AWS

| Setting | Docker Compose | AWS |
|---|---|---|
| MySQL seed | both SQL files run automatically | run only `db/kids_marketplace_mysql_init.sql` as the RDS master user |
| `SPRING_DATASOURCE_URL` | `jdbc:mysql://mysql:3306/...` | `jdbc:mysql://<rds-endpoint>:3306/kids_marketplace_auth?useSSL=true&serverTimezone=UTC` |
| `MONGO_URI` | `mongodb://mongo:27017/kids_marketplace` | `mongodb://<user>:<pwd>@<docdb-endpoint>:27017/kids_marketplace?tls=true&tlsCAFile=/app/certs/global-bundle.pem&replicaSet=rs0&readPreference=secondaryPreferred&retryWrites=false` |
| `REDIS_URL` | `redis://redis:6379` | `redis://<elasticache-endpoint>:6379` |
| `RABBITMQ_URL` | `amqp://...@rabbitmq:5672` | `amqps://<user>:<pwd>@<broker-id>.mq.us-east-1.on.aws:5671` |
| Gift Helper LLM | `LLM_PROVIDER=ollama` | `LLM_PROVIDER=bedrock`, `BEDROCK_MODEL_ID=amazon.nova-micro-v1:0`, `AWS_REGION=us-east-1` |
| Frontend | Nginx container on port 4000 | `npx ng build`, upload `dist/kids-marketplace-ui/browser/` to S3 |

- The product image already contains the DocumentDB CA bundle at `/app/certs/global-bundle.pem`.
- Seed DocumentDB with the same file: `mongosh "<MONGO_URI with tlsCAFile=global-bundle.pem>" --file db/kids_marketplace_init.js`
  (download the bundle first: `curl -fsSLO https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem`).
- Each service has a `/health` endpoint for the load balancer target groups: marketplace :4001,
  product :4002, achievement :4006, assistant :4008. The workers have no port.
- The frontend calls everything under `/api/...`. Route `/api/*` to the services and strip
  the `/api` prefix (as `nginx.conf` does locally).

---

## Project Structure

```
kidzcart/
├── docker-compose.yml                  # all containers, network and volumes
├── .env.example                        # credentials template (copy to .env)
│
├── frontend/
│   └── kids-marketplace-ui/            # Angular 22 source, Dockerfile, nginx.conf
│       └── scripts/product-photos/     # find, review and build the product photos
│
├── services/
│   ├── marketplace-service/            # Spring Boot (auth, orders, coupons) + Dockerfile
│   ├── achievements-service/           # .NET 10 (achievements, PDF certificates) + Dockerfile
│   ├── assistant-service/              # Python FastAPI (AI Gift Helper) + Dockerfile
│   │   └── evals/                      # 20 fixed questions + checker
│   └── product-donation-service/       # Node.js (products, donations, workers) + Dockerfile
│
└── db/
    ├── kids_marketplace_mysql_init.sql  # MySQL schema + seed data (also used on Amazon RDS)
    ├── kids_marketplace_mysql_local_user.sql  # app user grants, Docker Compose only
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
| product-donation-service | Node.js test runner | `npm ci && npm test` | 38 |
| achievements-service | xUnit v3, ASP.NET Core test host | `dotnet test --project AchievementsService.Tests` | 15 |
| assistant-service | pytest, FastAPI TestClient | `pip install -r requirements-dev.txt && pytest` | 32 |
| frontend (kids-marketplace-ui) | Vitest + jsdom via `ng test` | `npm ci && npx ng test --watch=false` | 36 |

Reports for CI servers:

- **Maven:** JUnit XML in `target/surefire-reports/`
- **Node:** `npm run test:ci` writes JUnit XML to `test-results/junit.xml`
- **.NET:** `dotnet test --project AchievementsService.Tests -- --report-xunit-junit` writes JUnit XML under `TestResults/` (`--report-xunit-trx` for TRX)

The Gift Helper also has **evals**: `python3 evals/run_evals.py --url http://localhost:4008`
asks the running service 20 fixed questions and fails if any pick breaks the age, budget
or category, or if too few picks match the child's interests.

No local toolchain? Run any of them in the official images, for example
`docker run --rm -v "$PWD:/app" -w /app maven:3.9-eclipse-temurin-21-alpine mvn test`.

---

## AI Gift Helper

Page: `http://localhost:4000/gift-helper`. A parent enters the child's age, a budget and
what the child likes; the helper suggests three products with a reason for each.

1. The product API filters by age, budget, category and stock (MongoDB query).
2. Simple keyword rules shortlist the 8 best matches.
3. The LLM chooses 3 and writes the reasons. Its answer is checked: it can only
   pick products from the shortlist.
4. If the LLM is slow or down, rule-based picks are returned instead (`"source":"fallback"`).
5. Redis caches answers for an hour, so a repeated question skips the LLM.

The LLM is set by the `assistant` service's environment in `docker-compose.yml`:
`LLM_PROVIDER=ollama` (local, the default here), `bedrock` (Amazon Bedrock on AWS) or
`none` (rules only).

On the first `docker compose up`, the `ollama-pull` job downloads the model (about 1 GB).
Until it finishes, the Gift Helper answers with rule-based picks. Check progress with
`docker compose logs -f ollama-pull`. On CPU the first answer takes longer while the model
loads; later answers take several seconds.

---

## Product Photos

Each product has a photo in `frontend/kids-marketplace-ui/src/assets/products/catalog/<id>.jpg`
(480×538, about 40 KB). They come from Wikimedia Commons under CC0, public domain, CC BY or
CC BY-SA licences. Because the product names are invented, a photo shows a similar item,
not the exact product. Book photos get a cover treatment (spine, title band, age label).

The product page shows the author and licence of its photo (from `credits.json` in the same
folder), and `scripts/product-photos/CREDITS.md` lists every photo. The images are committed,
so nothing has to be downloaded during setup. To change or add photos (Python 3 + Pillow):

```bash
cd frontend/kids-marketplace-ui/scripts/product-photos
python find_photos.py ty-101          # search Commons (query from queries.json)
python make_sheets.py options ty-101  # contact sheet of the candidates in .cache/sheets/
# copy the chosen candidate into photos.json, then:
python build_images.py ty-101         # writes the .jpg and updates the credits
```

The search skips photos that are not freely licensed, are too small, are marked as
trademarked or showing a person, or mention a brand. Every pick was also checked by eye.

---

## Demo Credentials

Two demo accounts are seeded in MySQL:

| Name         | Email              | Password   |
|-------------|-------------------|------------|
| Asha Rao | asha@kidzcart.test | admin@1234 |
| Ben Helper   | ben@example.com    | password   |

> ⚠️ Passwords are stored in plain text in the seed data — this is a learning project only.
