-- KidzCart — app user for local MySQL (Docker Compose). Not for Amazon RDS.
-- Runs after kids_marketplace_mysql_init.sql.

-- =============================================================================
-- Local only (Docker Compose): grant the 'admin' user access to both databases
--    Must come AFTER CREATE DATABASE so the grants succeed.
--    Run this file as root (sudo mysql) — granting requires root.
-- =============================================================================
CREATE USER IF NOT EXISTS 'admin'@'%' IDENTIFIED BY 'Admin@1234';
GRANT ALL PRIVILEGES ON kids_marketplace_auth.* TO 'admin'@'%';
GRANT ALL PRIVILEGES ON kids_marketplace_order.* TO 'admin'@'%';
FLUSH PRIVILEGES;
