-- Run this script in MySQL Workbench while connected to the cloud MySQL server
-- as its administrator. Do not put the administrator password in this file.
--
-- Replace APP_DB_PASSWORD with a unique, strong password. Use only URL-safe
-- characters so it can be used in DATABASE_URL without percent encoding.
-- If your provider supports source-host restrictions, replace '%' with the
-- backend server's static outbound IP and allow that IP in the provider panel.

CREATE DATABASE IF NOT EXISTS godocumento
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE USER IF NOT EXISTS 'godoc_app'@'%'
  IDENTIFIED BY 'APP_DB_PASSWORD';

ALTER USER 'godoc_app'@'%'
  IDENTIFIED BY 'APP_DB_PASSWORD';

GRANT ALL PRIVILEGES ON godocumento.* TO 'godoc_app'@'%';

FLUSH PRIVILEGES;
