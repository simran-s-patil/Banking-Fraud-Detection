-- =====================================================================
-- Rollback 001: Remove Authentication Tables (auth_sessions, users)
--
-- WARNING: Executing this script will PERMANENTLY DELETE all analyst
-- and investigator authentication accounts and active/historical sessions.
-- Existing banking tables (Customer, Account, Transaction, Fraud_Alert,
-- Investigation, etc.) are NOT affected.
-- =====================================================================

USE banking_fraud_detection;

DROP TABLE IF EXISTS auth_sessions;
DROP TABLE IF EXISTS users;
