# KidzCart — Kids Marketplace

A microservices-based e-commerce platform for kids' products with donations, achievements, and coupon rewards. Built as a learning project for DevOps students.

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
              └── /api/achievements
                    └── achievement VM (.NET 10 :4006)
                          └── calls product VM for donation data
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
| frontend    | frontend    | 192.168.56.10 | 512 MB|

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
├── Vagrantfile                         # 5-VM topology (infra, marketplace, product, achievement, frontend)
├── provision/
│   ├── infra.sh                        # MySQL 8.4, MongoDB 8.0, Redis 8, RabbitMQ 4
│   ├── marketplace.sh                  # Java 21, Maven 3.9, Tomcat 11
│   ├── product.sh                      # Node.js 24, PM2
│   ├── achievement.sh                  # .NET 10 SDK, Nginx
│   └── frontend.sh                     # Node.js 24, Nginx
├── docs/
│   └── setup-guide.md                  # Step-by-step application setup
│
├── frontend/
│   └── kids-marketplace-ui/            # Angular 22 source
│
├── services/
│   ├── marketplace-service/            # Spring Boot (auth, orders, coupons)
│   ├── achievements-service/           # .NET 10 (achievements, PDF certificates)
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
