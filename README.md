# KidzCart — Kids Marketplace

A microservices-based e-commerce platform for kids' products with donations, achievements, coupon rewards and an AI Gift Helper. Built as a learning project for DevOps students.

The shop has 300 products (100 books, 100 toys, 100 clothes) for ages 0–12. All product
names are invented: no real brands, titles or characters. Product photos are freely
licensed from Wikimedia Commons and credited on each product page (see
[Product Photos](#product-photos)).

---

## Architecture Overview

```
Browser
  └── http://frontend:4000
        └── Nginx (frontend VM)
              ├── /api/auth, /api/users, /api/orders, /api/coupon
              │     └── marketplace VM (Java Spring Boot :4001)
              │           └── MySQL (infra VM :3306)
              ├── /api/products, /api/donations, /api/notifications
              │     └── product VM (Node.js :4002)
              │           ├── MongoDB (infra VM :27017)
              │           ├── Redis   (infra VM :6379)
              │           └── RabbitMQ (infra VM :5672)
              ├── /api/achievements
              │     └── achievement VM (.NET 10 :4006)
              │           └── calls product VM for donation data
              └── /api/assistant
                    └── assistant VM (Python FastAPI :4008)
                          ├── Ollama + qwen2.5:1.5b (same VM :11434)
                          ├── calls product VM for matching products
                          └── Redis (infra VM :6379) answer cache
```

### Services

| Service              | Technology              | Port | VM          |
|----------------------|-------------------------|------|-------------|
| frontend             | Angular 22 + Nginx      | 4000 | frontend    |
| marketplace-service  | Java 21 / Spring Boot 4 | 4001 | marketplace |
| product-service      | Node.js / Express       | 4002 | product     |
| coupon-worker        | Node.js                 | —    | product     |
| notification-worker  | Node.js                 | —    | product     |
| achievements-service | .NET 10 / ASP.NET Core  | 4006 | achievement |
| assistant-service    | Python 3.12 / FastAPI   | 4008 | assistant   |
| Ollama (local LLM)   | qwen2.5:1.5b on CPU     | 11434| assistant   |
| MySQL 8.4            | MySQL                   | 3306 | infra       |
| MongoDB 8.0          | MongoDB                 | 27017| infra       |
| Redis 8              | Redis                   | 6379 | infra       |
| RabbitMQ 4           | RabbitMQ                | 5672 | infra       |

---

## VM Layout

| VM          | Hostname    | IP            | RAM   |
|-------------|-------------|---------------|-------|
| infra       | infra       | 192.168.56.14 | 2 GB  |
| marketplace | marketplace | 192.168.56.11 | 1 GB  |
| product     | product     | 192.168.56.12 | 768 MB|
| achievement | achievement | 192.168.56.13 | 512 MB|
| assistant   | assistant   | 192.168.56.15 | 2.5 GB|
| frontend    | frontend    | 192.168.56.10 | 512 MB|

All six VMs need about 7.75 GB of RAM, so use a 16 GB laptop. On an 8 GB laptop, leave out
the AI VM (`vagrant up infra marketplace product achievement frontend`): the shop works,
only the Gift Helper page shows an error.

---

## Prerequisites

- [Vagrant](https://developer.hashicorp.com/vagrant/downloads)
- [VirtualBox](https://www.virtualbox.org/) (AMD64) or VMware Desktop (ARM64/Apple Silicon)
- vagrant-hostmanager plugin:

```bash
vagrant plugin install vagrant-hostmanager
```

---

## Quick Start

### 1. Clone the repo

```bash
git clone https://github.com/hkhcoder/kidzcart.git
cd kidzcart
```

### 2. Start all VMs

```bash
vagrant up
```

First run takes several minutes — each VM downloads Ubuntu 24.04 and installs its tools.

### 3. Set up the applications

Follow **[docs/setup-guide.md](docs/setup-guide.md)** to initialise the databases and deploy each service.

### 4. Open the app

```
http://frontend:4000
# or http://192.168.56.10:4000
```

Nginx serves the app on port **4000** in every branch (Vagrant, Docker and AWS).
Port 80 is often taken on a laptop, 8080 is Jenkins/Tomcat, and 4200 is Angular's
development server (`ng serve`), which is not used here: Nginx serves the built app.

---

## Useful Commands

```bash
# SSH into a VM
vagrant ssh <vm-name>

# Start / stop individual VMs
vagrant up marketplace
vagrant halt product

# Re-run provisioning on a VM
vagrant provision infra

# Stop all VMs (keeps disk state)
vagrant halt

# Destroy everything and start fresh
vagrant destroy -f
```

---

## Project Structure

```
kidzcart/
├── Vagrantfile                         # 6-VM topology (infra, marketplace, product, achievement, assistant, frontend)
├── provision/
│   ├── infra.sh                        # MySQL 8.4, MongoDB 8.0, Redis 8, RabbitMQ 4
│   ├── marketplace.sh                  # Java 21, Maven 3.9, Tomcat 11
│   ├── product.sh                      # Node.js 24, PM2
│   ├── achievement.sh                  # .NET 10 SDK, Nginx
│   ├── assistant.sh                    # Python 3.12, Ollama + model
│   └── frontend.sh                     # Node.js 24, Nginx
├── docs/
│   └── setup-guide.md                  # Step-by-step application setup
│
├── frontend/
│   └── kids-marketplace-ui/            # Angular 22 source
│       └── scripts/product-photos/     # find, review and build the product photos
│
├── services/
│   ├── marketplace-service/            # Spring Boot (auth, orders, coupons)
│   ├── achievements-service/           # .NET 10 (achievements, PDF certificates)
│   ├── assistant-service/              # Python FastAPI (AI Gift Helper)
│   │   └── evals/                      # 20 fixed questions + checker
│   └── product-donation-service/       # Node.js (products, donations, workers)
│       └── ecosystem.config.js         # PM2 process definitions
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

Page: `http://frontend:4000/gift-helper`. A parent enters the child's age, a budget and
what the child likes; the helper suggests three products with a reason for each.

1. The product API filters by age, budget, category and stock (MongoDB query).
2. Simple keyword rules shortlist the 8 best matches.
3. The LLM chooses 3 and writes the reasons. Its answer is checked: it can only
   pick products from the shortlist.
4. If the LLM is slow or down, rule-based picks are returned instead (`"source":"fallback"`).
5. Redis caches answers for an hour, so a repeated question skips the LLM.

The LLM is configurable in `services/assistant-service/.env`: `LLM_PROVIDER=ollama`
(local, used on the VMs), `bedrock` (Amazon Bedrock on AWS) or `none` (rules only).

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
