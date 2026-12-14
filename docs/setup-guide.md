# KidzCart — Setup Guide (Vagrant)

> **This guide covers application-level setup only.**
> All tools (Java, Maven, Tomcat, Node.js, PM2, .NET SDK, Python, Ollama, Nginx,
> MySQL, MongoDB, Redis, RabbitMQ) are installed by the Vagrant provisioning scripts when you run
> `vagrant up`. Application configuration (Nginx site configs, .env files, etc.)
> is done manually following the steps below.
>
> **Prerequisites:**
> - `vagrant plugin install vagrant-hostmanager` (one-time, on your host)
> - `vagrant up` — brings up all 6 VMs and runs provisioning scripts
> - About **8 GB of free RAM** for the VMs (16 GB laptop). On an 8 GB laptop, skip the
>   AI Gift Helper VM: `vagrant up infra marketplace product achievement frontend`
> - Wait for all VMs to finish provisioning before starting the steps below

---

## VM Quick Reference

| VM          | Hostname    | IP             | What's pre-installed                      |
|-------------|-------------|----------------|-------------------------------------------|
| infra       | infra       | 192.168.56.14  | MySQL 8.4, MongoDB 8.0, Redis 8, RabbitMQ 4   |
| marketplace | marketplace | 192.168.56.11  | Java 21, Maven 3.9, Tomcat 11 (port 4001) |
| product     | product     | 192.168.56.12  | Node.js 24, PM2                           |
| achievement | achievement | 192.168.56.13  | .NET 10 SDK, Nginx                         |
| assistant   | assistant   | 192.168.56.15  | Python 3.12, Ollama + qwen2.5:1.5b model  |
| frontend    | frontend    | 192.168.56.10  | Node.js 24, Nginx                         |

```bash
vagrant ssh <vm-name>   # e.g. vagrant ssh marketplace
```

---

## Application Setup Order

```
Step 0 — infra VM        MySQL init script + MongoDB seed
Step 1 — marketplace VM  Build WAR → Deploy to Tomcat
Step 2 — product VM      Configure .env → Start PM2
Step 3 — achievement VM  Publish .NET → Start Kestrel + Nginx
Step 4 — assistant VM    Python venv → Start the Gift Helper (FastAPI + Ollama)
Step 5 — frontend VM     npm ci → ng build → Start Nginx
```

---

## Step 0 — infra VM: Initialise the databases

The infra provisioning script installs MySQL, MongoDB, Redis and RabbitMQ and
creates the MySQL `admin` user and empty databases. The schema, tables and seed
data must be loaded manually.

```bash
vagrant ssh infra
```

### Clone the repository

```bash
sudo git clone -b vagrant-ai https://github.com/hkhcoder/kidzcart.git /opt/kidzcart
sudo chown -R vagrant:vagrant /opt/kidzcart
```

### Run the MySQL schema + seed script

Run as root — the script grants privileges, which `admin` is not allowed to do:

```bash
sudo mysql < /opt/kidzcart/db/kids_marketplace_mysql_init.sql
```

Verify:

```bash
mysql -u admin -p'Admin@1234' -e "USE kids_marketplace_auth; SHOW TABLES;"
# Expected: coupons, users

mysql -u admin -p'Admin@1234' -e "USE kids_marketplace_order; SHOW TABLES;"
# Expected: coupons, orders
```

### Run the MongoDB seed script

```bash
mongosh "mongodb://127.0.0.1:27017/kids_marketplace" \
    --file /opt/kidzcart/db/kids_marketplace_init.js
```

Verify:

```bash
mongosh "mongodb://127.0.0.1:27017/kids_marketplace" \
    --eval "db.products.countDocuments()"
# Expected: 300  (100 books, 100 toys, 100 clothes)
```

---

## Step 1 — marketplace VM: Deploy the Java service

```bash
vagrant ssh marketplace
```

### Clone the repository

```bash
sudo git clone -b vagrant-ai https://github.com/hkhcoder/kidzcart.git /opt/kidzcart
sudo chown -R vagrant:vagrant /opt/kidzcart
```

### Build the WAR

```bash
cd /opt/kidzcart/services/marketplace-service
mvn package -DskipTests
```

This produces `target/marketplace-service-0.0.1-SNAPSHOT.war`.

### Deploy to Tomcat

Remove Tomcat's default ROOT webapp first, then deploy the WAR as ROOT.
`/opt/tomcat/webapps` is readable only by the `tomcat` user, so the delete must
run inside `sudo sh -c` (a plain `sudo rm -rf .../ROOT*` silently does nothing,
the default ROOT app stays, and every API call returns 404):

```bash
sudo systemctl stop tomcat
sudo sh -c 'rm -rf /opt/tomcat/webapps/ROOT /opt/tomcat/webapps/ROOT.war /opt/tomcat/work/Catalina'
sudo cp target/marketplace-service-0.0.1-SNAPSHOT.war \
        /opt/tomcat/webapps/ROOT.war
sudo chown tomcat:tomcat /opt/tomcat/webapps/ROOT.war
sudo systemctl start tomcat
```

### Watch the startup log

```bash
sudo tail -f /opt/tomcat/logs/catalina.out
# Wait for: Started MarketplaceApplication in [X] seconds
```

### Verify

```bash
curl http://localhost:4001/health
# Expected: {"ok":true,"service":"marketplace-service"}
```

---

## Step 2 — product VM: Start the Node.js service

```bash
vagrant ssh product
```

### Clone the repository

```bash
sudo git clone -b vagrant-ai https://github.com/hkhcoder/kidzcart.git /opt/kidzcart
sudo chown -R vagrant:vagrant /opt/kidzcart
```

### Copy the environment config

The `.env.example` file already has all VM hostnames configured. Just copy it:

```bash
cp /opt/kidzcart/services/product-donation-service/.env.example \
   /opt/kidzcart/services/product-donation-service/.env
```

### Install dependencies

```bash
cd /opt/kidzcart/services/product-donation-service
npm install
```

### Start with PM2 and enable on boot

The `ecosystem.config.js` is already in the repo — it starts the API server,
coupon worker and notification worker as three separate PM2 processes.

> **Important:** Run all PM2 commands as `root` (via `sudo -i`). PM2 saves the
> process list to `/root/.pm2`. The systemd startup hook must run as the same
> user — otherwise PM2 won't restore processes on reboot.

```bash
sudo -i
cd /opt/kidzcart/services/product-donation-service
pm2 start ecosystem.config.js
pm2 save
```

After `pm2 save`, run the startup hook command:

```bash
pm2 startup systemd -u root --hp /root
```

> PM2 will print a `sudo env PATH=...` command. Copy it and run it exactly as shown.

### Verify

```bash
pm2 status
curl http://localhost:4002/health
```

---

## Step 3 — achievement VM: Start the .NET service

```bash
vagrant ssh achievement
```

### Clone the repository

```bash
sudo git clone -b vagrant-ai https://github.com/hkhcoder/kidzcart.git /opt/kidzcart
sudo chown -R vagrant:vagrant /opt/kidzcart
```

### Publish the application

```bash
cd /opt/kidzcart/services/achievements-service/AchievementsService
dotnet publish AchievementsService.csproj -c Release -o /tmp/achievements
sudo cp -r /tmp/achievements/* /opt/achievements/
sudo chown -R achievements:achievements /opt/achievements
```

### Enable and start the Kestrel systemd service

```bash
sudo systemctl enable --now achievements
```

### Configure Nginx

```bash
sudo tee /etc/nginx/sites-available/achievements <<'EOF'
server {
    listen 4006;
    server_name achievement;

    location / {
        proxy_pass http://127.0.0.1:5006;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
EOF

sudo ln -sf /etc/nginx/sites-available/achievements \
            /etc/nginx/sites-enabled/achievements
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl restart nginx
```

### Verify

```bash
curl http://achievement:4006/health
# Expected: {"ok":true,"service":"achievements"}

sudo journalctl -u achievements -n 30
```

---

## Step 4 — assistant VM: Start the AI Gift Helper

The provisioning script installed Python 3.12 and Ollama, downloaded the
`qwen2.5:1.5b` model and created the `assistant` systemd unit (not started yet).

```bash
vagrant ssh assistant
```

### Clone the repository

```bash
sudo git clone -b vagrant-ai https://github.com/hkhcoder/kidzcart.git /opt/kidzcart
sudo chown -R vagrant:vagrant /opt/kidzcart
```

### Check that Ollama and the model are ready

```bash
systemctl status ollama --no-pager | head -3
ollama list
# Expected: qwen2.5:1.5b
```

### Copy the environment config

`.env.example` already points at the product VM, local Ollama and Redis on infra:

```bash
cd /opt/kidzcart/services/assistant-service
cp .env.example .env
```

### Install the Python dependencies in a virtual environment

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
```

### Enable and start the service

```bash
sudo systemctl enable --now assistant
sudo journalctl -u assistant -n 20 --no-pager
# Expected: started: provider=ollama model=qwen2.5:1.5b products=http://product:4002 cache=on
```

### Verify

```bash
curl -s http://localhost:4008/health
# Expected: {"ok":true,"service":"assistant-service","provider":"ollama","model":"qwen2.5:1.5b"}

curl -s http://localhost:4008/health/deps
# Expected: "ok":true, with products, llm and redis each "ok":true

curl -s -X POST http://localhost:4008/assistant/gift-ideas \
     -H 'content-type: application/json' \
     -d '{"age":7,"budget":1500,"interests":"space and building","category":"any"}'
# The first answer takes longer (the model loads into RAM); "source":"llm" means
# the model chose the picks, "source":"fallback" means it timed out and simple
# rules chose them instead.
```

### Run the evals (optional)

Twenty fixed questions; checks every pick fits the age, budget and category:

```bash
python3 evals/run_evals.py
# Ends with: RESULT: PASS
```

---

## Step 5 — frontend VM: Build and serve the Angular app (v22)

> **Node.js requirement:** Angular 22.3.x requires Node.js 24.15.0 or later on the Node 24 line. Check `node -v` on the frontend VM before running `npm ci` or `ng build`.

```bash
vagrant ssh frontend
```

### Clone the repository

```bash
sudo git clone -b vagrant-ai https://github.com/hkhcoder/kidzcart.git /opt/kidzcart
sudo chown -R vagrant:vagrant /opt/kidzcart
```

### Install dependencies

```bash
cd /opt/kidzcart/frontend/kids-marketplace-ui
npm install
```

### Build for production

The frontend VM has 512 MB RAM — set the Node heap limit to avoid OOM:

```bash
node --max-old-space-size=400 \
    ./node_modules/@angular/cli/bin/ng.js build
# Output: dist/kids-marketplace-ui/browser/
```

### Configure Nginx

```bash
sudo tee /etc/nginx/sites-available/kidzcart <<'EOF'
server {
    # Port 4000 in every branch: 80 is often taken, 8080 is Jenkins/Tomcat,
    # 4200 is Angular's development server (ng serve).
    listen 4000;
    server_name frontend;

    root /opt/kidzcart/frontend/kids-marketplace-ui/dist/kids-marketplace-ui/browser;
    index index.html;

    # Angular routing — serve index.html for all non-file routes
    location / {
        try_files $uri $uri/ /index.html =404;
    }

    # /api/products  /api/donations  /api/notifications  /api/health* → product VM
    location ~ ^/api/(products|donations|notifications|health) {
        rewrite ^/api/(.*)$ /$1 break;
        proxy_pass http://product:4002;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    # /api/auth  /api/users  /api/orders  /api/coupon → marketplace VM
    location ~ ^/api/(auth|users|orders|coupon) {
        rewrite ^/api/(.*)$ /$1 break;
        proxy_pass http://marketplace:4001;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    # /api/achievements → achievement VM
    location /api/achievements {
        rewrite ^/api/(.*)$ /$1 break;
        proxy_pass http://achievement:4006;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    # /api/assistant → assistant VM (AI Gift Helper)
    # The local model can take up to ~90 s on CPU: wait longer than Nginx's
    # default 60 s, or the browser gets a 504 before the answer arrives.
    location /api/assistant {
        rewrite ^/api/(.*)$ /$1 break;
        proxy_pass http://assistant:4008;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_read_timeout 150s;
    }
}
EOF

sudo ln -sf /etc/nginx/sites-available/kidzcart \
            /etc/nginx/sites-enabled/kidzcart
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl restart nginx
```

### Verify

Open a browser on your host:

```
http://frontend:4000
# or http://192.168.56.10:4000
```

---

## Post-Setup Verification

```bash
# infra
vagrant ssh infra -c "mysql -u admin -p'Admin@1234' -e 'SHOW DATABASES;'"
vagrant ssh infra -c "mongosh --quiet 'mongodb://127.0.0.1:27017/kids_marketplace' --eval 'db.products.countDocuments()'"
vagrant ssh infra -c "redis-cli ping"

# backend services
vagrant ssh marketplace -c "curl -s http://localhost:4001/health"
vagrant ssh product -c "curl -s http://localhost:4002/health"
vagrant ssh achievement -c "curl -s http://localhost:4006/health"
vagrant ssh assistant -c "curl -s http://localhost:4008/health/deps"

# RabbitMQ UI — open in browser
# http://infra:15672  (admin / admin)

# Frontend — open in browser
# http://frontend:4000  or  http://192.168.56.10:4000
```

---

## Restarting Services After a Reboot

```bash
# infra — all services start automatically via systemd

# marketplace
vagrant ssh marketplace -c "sudo systemctl start tomcat"

# product
vagrant ssh product -c "sudo -i pm2 resurrect"

# achievement — Kestrel and Nginx start automatically via systemd

# assistant — Ollama and the Gift Helper start automatically via systemd

# frontend — Nginx starts automatically via systemd
```

---

## Troubleshooting

### `vagrant up` times out at "Waiting for machine to boot" (Windows)

Check the VM's log, e.g. `%USERPROFILE%\VirtualBox VMs\kidzcart-infra\Logs\VBox.log`:

```
HM: HMR3Init: Attempting fall back to NEM: VT-x is not available
NEM: NEMR3Init: Snail execution mode is active!
```

Windows is using the CPU's virtualization itself, so VirtualBox runs in a slow mode.
The usual cause is **Memory integrity** (Windows Security → Device security →
Core isolation), which Windows updates can switch on. Turn it off and restart.
With WSL2 / Docker Desktop installed, VirtualBox still runs in the slower mode
after that, but the VMs boot and work.

### Tomcat starts but Spring fails (datasource error)

Check `application.properties` has the correct infra hostname and credentials:

```bash
vagrant ssh marketplace
cat /opt/tomcat/webapps/ROOT/WEB-INF/classes/application.properties
sudo tail -50 /opt/tomcat/logs/catalina.out
```

### PM2 process keeps restarting

```bash
vagrant ssh product
pm2 logs product-server --lines 50
```

Confirm `.env` exists and all hostnames are reachable from the product VM.

### .NET service not reachable

```bash
vagrant ssh achievement
sudo systemctl status achievements nginx
sudo journalctl -u achievements -n 50
```

### Angular build fails — out of memory

```bash
node --max-old-space-size=400 \
    ./node_modules/@angular/cli/bin/ng.js build
```

### MySQL connection refused from marketplace VM

```bash
vagrant ssh infra
sudo ss -tlnp | grep 3306
mysql -u admin -p'Admin@1234' -e "SELECT user, host FROM mysql.user WHERE user='admin';"
```

### Gift Helper is slow or says "the AI helper was busy"

The model runs on the assistant VM's CPU. Check each hop from the assistant VM:

```bash
vagrant ssh assistant
curl -s http://localhost:4008/health/deps        # products, llm, redis
systemctl status ollama --no-pager | head -3
ollama ps                                        # is the model loaded? how much RAM?
free -m                                          # is the VM out of memory?
sudo journalctl -u assistant -n 30 --no-pager    # "LLM unavailable, using rule-based picks: ..."
```

- `"llm":{"ok":false,... "model not pulled"}` → `ollama pull qwen2.5:1.5b`
- `"products":{"ok":false}` → the product VM is down or `PRODUCT_API_URL` in `.env` is wrong
- 504 in the browser → the `proxy_read_timeout 150s;` line is missing from the frontend Nginx config
