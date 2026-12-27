-- PostgreSQL init script: create per-service databases for new VEDO Core services.
-- Each service owns its database; migrations live in the owning service directory.
-- Idempotent: POSTGRES_DB already creates vedo_versioning, and volumes may be reused.

SELECT 'CREATE DATABASE vedo_versioning WITH ENCODING ''UTF8'' LC_COLLATE ''en_US.utf8'' LC_CTYPE ''en_US.utf8'' TEMPLATE template0'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'vedo_versioning')\gexec

SELECT 'CREATE DATABASE vedo_social WITH ENCODING ''UTF8'' LC_COLLATE ''en_US.utf8'' LC_CTYPE ''en_US.utf8'' TEMPLATE template0'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'vedo_social')\gexec

SELECT 'CREATE DATABASE vedo_support WITH ENCODING ''UTF8'' LC_COLLATE ''en_US.utf8'' LC_CTYPE ''en_US.utf8'' TEMPLATE template0'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'vedo_support')\gexec

SELECT 'CREATE DATABASE vedo_queries WITH ENCODING ''UTF8'' LC_COLLATE ''en_US.utf8'' LC_CTYPE ''en_US.utf8'' TEMPLATE template0'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'vedo_queries')\gexec

SELECT 'CREATE DATABASE vedo_gateway WITH ENCODING ''UTF8'' LC_COLLATE ''en_US.utf8'' LC_CTYPE ''en_US.utf8'' TEMPLATE template0'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'vedo_gateway')\gexec

SELECT 'CREATE DATABASE vedo_comments WITH ENCODING ''UTF8'' LC_COLLATE ''en_US.utf8'' LC_CTYPE ''en_US.utf8'' TEMPLATE template0'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'vedo_comments')\gexec

SELECT 'CREATE DATABASE vedo_mcp WITH ENCODING ''UTF8'' LC_COLLATE ''en_US.utf8'' LC_CTYPE ''en_US.utf8'' TEMPLATE template0'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'vedo_mcp')\gexec

SELECT 'CREATE DATABASE vedo_publisher WITH ENCODING ''UTF8'' LC_COLLATE ''en_US.utf8'' LC_CTYPE ''en_US.utf8'' TEMPLATE template0'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'vedo_publisher')\gexec
