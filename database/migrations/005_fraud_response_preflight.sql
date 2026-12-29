-- SELECT only. Verify selected schema, exact engine/version, referenced keys and name collisions.
SELECT DATABASE(), VERSION(), @@version_comment, @@sql_mode, @@transaction_isolation, @@lower_case_table_names,
       @@foreign_key_checks, @@unique_checks, UTC_TIMESTAMP(6);
SELECT table_name,engine FROM information_schema.tables WHERE table_schema=DATABASE();
SELECT table_name,column_name,column_type,column_key,is_nullable FROM information_schema.columns
 WHERE table_schema=DATABASE() AND table_name IN ('Account','Transaction','Investigation','Fraud_Alert','users','auth_sessions')
 ORDER BY table_name,ordinal_position;
SELECT routine_name,routine_type,security_type,routine_definition IS NOT NULL AS definition_visible
 FROM information_schema.routines WHERE routine_schema=DATABASE();
SELECT specific_name,ordinal_position,parameter_mode,dtd_identifier FROM information_schema.parameters
 WHERE specific_schema=DATABASE() AND specific_name='sp_validate_transaction_category' ORDER BY ordinal_position;
SELECT trigger_name,event_object_table,action_timing,event_manipulation
 FROM information_schema.triggers WHERE trigger_schema=DATABASE();
SELECT table_name,constraint_name,column_name,referenced_table_name,referenced_column_name
 FROM information_schema.key_column_usage WHERE table_schema=DATABASE()
 ORDER BY table_name,constraint_name,ordinal_position;
SELECT role,COUNT(*) FROM users WHERE is_active=1 AND status='APPROVED'
 AND (locked_until IS NULL OR locked_until<=UTC_TIMESTAMP())
 AND role IN ('FRAUD_ANALYST','BANK_MANAGER') GROUP BY role;
SELECT table_name,constraint_name,constraint_type,enforced FROM information_schema.table_constraints
 WHERE table_schema=DATABASE();
SELECT table_name,column_name,column_type,is_nullable FROM information_schema.columns
 WHERE table_schema=DATABASE() AND table_name IN ('Customer','audit_logs','audit_chain_head',
 'migration_004_owned_objects','users_legacy_role_backup_004','password_reset_tokens');
SELECT @@log_bin,@@log_bin_trust_function_creators,@@partial_revokes,@@time_zone,@@collation_database;
SELECT table_name,index_name,non_unique,seq_in_index,column_name,is_visible
 FROM information_schema.statistics WHERE table_schema=DATABASE() ORDER BY table_name,index_name,seq_in_index;
SELECT table_name,constraint_name,update_rule,delete_rule FROM information_schema.referential_constraints
 WHERE constraint_schema=DATABASE();
SELECT @@character_set_database,@@default_storage_engine,@@session.time_zone,@@system_time_zone;
