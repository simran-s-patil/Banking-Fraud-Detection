-- DANGER: permanently destroys ALL response history and audit evidence.
-- Owner only after backup, retention approval and disabling both flags. DDL implicitly commits.
DROP PROCEDURE sp_apply_response;
DROP PROCEDURE sp_lock_response_sender;
DROP VIEW Response_Resources;
DROP TRIGGER response_transition_guard;
ALTER TABLE Containment_Request DROP FOREIGN KEY fk_response_target;
DROP TABLE Fraud_Audit_Log;
DROP TABLE Response_Position;
DROP TABLE Action_Approval;
DROP TABLE Containment_Request;
-- Table drops also remove their triggers.
