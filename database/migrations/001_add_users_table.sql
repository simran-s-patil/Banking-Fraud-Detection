-- =====================================================================
-- Migration 001: Add Authentication Tables (users, auth_sessions)
-- Target: MySQL 8.x, InnoDB, utf8mb4
-- Additive & safe to re-run: does NOT alter or drop any existing tables.
-- Keeps authentication accounts strictly separate from Customer records.
-- =====================================================================

USE banking_fraud_detection;

CREATE TABLE IF NOT EXISTS users (
    user_id       INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    username      VARCHAR(50)  NOT NULL,
    email         VARCHAR(100) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role          ENUM('Analyst', 'Investigator') NOT NULL DEFAULT 'Analyst',
    is_active     BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_users_username UNIQUE (username),
    CONSTRAINT uq_users_email    UNIQUE (email)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS auth_sessions (
    session_id CHAR(64)     PRIMARY KEY,
    user_id    INT UNSIGNED NOT NULL,
    csrf_token CHAR(64)     NOT NULL,
    expires_at DATETIME     NOT NULL,
    revoked_at DATETIME     NULL,
    created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_auth_sessions_user
        FOREIGN KEY (user_id) REFERENCES users(user_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    INDEX idx_auth_sessions_user    (user_id),
    INDEX idx_auth_sessions_expires (expires_at)
) ENGINE=InnoDB;
