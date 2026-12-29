-- Owner only. Select a verified target schema first. MySQL 8 InnoDB, enforced CHECK required.
-- DDL commits implicitly. Apply exactly once after a restorable backup.
CREATE TABLE Containment_Request (
  request_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  investigation_id INT UNSIGNED NOT NULL,
  transaction_id BIGINT UNSIGNED NOT NULL,
  original_amount DECIMAL(15,2) NOT NULL,
  account_number BIGINT UNSIGNED NOT NULL,
  maker_id INT UNSIGNED NOT NULL,
  action ENUM('HOLD','RESTRICT','RELEASE','RECOVER') NOT NULL,
  amount DECIMAL(15,2) NULL,
  target_id BIGINT UNSIGNED NULL,
  reason VARCHAR(500) NOT NULL,
  created_at DATETIME(6) NOT NULL,
  status ENUM('PENDING','EXECUTED','CANCELLED','REJECTED') NOT NULL DEFAULT 'PENDING',
  version INT UNSIGNED NOT NULL DEFAULT 1,
  idem CHAR(36) CHARACTER SET ascii NOT NULL,
  UNIQUE KEY uq_response_retry (maker_id,idem),
  KEY ix_response_case (investigation_id,request_id),
  KEY ix_response_account (account_number,request_id),
  KEY ix_response_queue (status,request_id),
  FOREIGN KEY (maker_id) REFERENCES users(user_id),
  FOREIGN KEY (investigation_id) REFERENCES Investigation(InvestigationID),
  FOREIGN KEY (transaction_id) REFERENCES `Transaction`(TransactionID),
  FOREIGN KEY (account_number) REFERENCES Account(AccountNumber),
  CHECK (original_amount>0 AND (amount IS NULL OR amount<=original_amount)),
  CHECK (CHAR_LENGTH(TRIM(reason)) > 0),
  CHECK ((action IN ('HOLD','RECOVER') AND amount IS NOT NULL AND amount>0)
      OR (action IN ('RESTRICT','RELEASE') AND amount IS NULL)),
  CHECK ((action IN ('HOLD','RESTRICT') AND target_id IS NULL)
      OR (action IN ('RECOVER','RELEASE') AND target_id IS NOT NULL)),
  CHECK ((version=1 AND status='PENDING') OR (version=2 AND status IN ('EXECUTED','CANCELLED','REJECTED')))
) ENGINE=InnoDB;

CREATE TABLE Action_Approval (
  request_id BIGINT UNSIGNED PRIMARY KEY,
  checker_id INT UNSIGNED NOT NULL,
  decision ENUM('APPROVED','REJECTED') NOT NULL,
  reason VARCHAR(500) NOT NULL,
  decided_at DATETIME(6) NOT NULL,
  FOREIGN KEY (request_id) REFERENCES Containment_Request(request_id),
  FOREIGN KEY (checker_id) REFERENCES users(user_id),
  CHECK (CHAR_LENGTH(TRIM(reason))>0 AND decision IN ('APPROVED','REJECTED'))
) ENGINE=InnoDB;

CREATE TABLE Response_Position (
  open_id BIGINT UNSIGNED PRIMARY KEY,
  restricted_account BIGINT UNSIGNED NULL,
  held_transaction BIGINT UNSIGNED NULL,
  activated_at DATETIME(6) NOT NULL,
  closed_by BIGINT UNSIGNED NULL UNIQUE,
  closed_at DATETIME(6) NULL,
  active_account BIGINT UNSIGNED GENERATED ALWAYS AS (IF(closed_by IS NULL,restricted_account,NULL)) STORED,
  active_transaction BIGINT UNSIGNED GENERATED ALWAYS AS (IF(closed_by IS NULL,held_transaction,NULL)) STORED,
  UNIQUE KEY uq_active_account (active_account),
  UNIQUE KEY uq_active_transaction (active_transaction),
  FOREIGN KEY (open_id) REFERENCES Containment_Request(request_id),
  FOREIGN KEY (restricted_account) REFERENCES Account(AccountNumber),
  FOREIGN KEY (held_transaction) REFERENCES `Transaction`(TransactionID),
  FOREIGN KEY (closed_by) REFERENCES Containment_Request(request_id),
  CHECK ((restricted_account IS NULL) <> (held_transaction IS NULL)),
  CHECK ((closed_by IS NULL AND closed_at IS NULL) OR
         (closed_by IS NOT NULL AND closed_at IS NOT NULL AND closed_at>=activated_at))
) ENGINE=InnoDB;
ALTER TABLE Containment_Request ADD CONSTRAINT fk_response_target
  FOREIGN KEY (target_id) REFERENCES Response_Position(open_id);

CREATE TABLE Fraud_Audit_Log (
  audit_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id BIGINT UNSIGNED NOT NULL,
  actor_id INT UNSIGNED NOT NULL,
  event VARCHAR(32) NOT NULL,
  previous_state VARCHAR(16) NULL,
  new_state VARCHAR(16) NOT NULL,
  reason VARCHAR(500) NOT NULL,
  occurred_at DATETIME(6) NOT NULL,
  UNIQUE KEY uq_log_request_event (request_id,event),
  KEY ix_log_request (request_id,occurred_at,audit_id),
  KEY ix_log_time (occurred_at,audit_id),
  KEY ix_log_actor (actor_id,occurred_at,audit_id),
  KEY ix_log_event (event,occurred_at,audit_id),
  FOREIGN KEY (request_id) REFERENCES Containment_Request(request_id),
  FOREIGN KEY (actor_id) REFERENCES users(user_id)
) ENGINE=InnoDB;

CREATE SQL SECURITY INVOKER VIEW Response_Resources AS
SELECT p.open_id, r.investigation_id, r.account_number, r.action, r.amount,
       r.transaction_id,r.original_amount,c.action AS settlement_action,
       p.activated_at,p.closed_by,p.closed_at,
       CASE WHEN p.closed_by IS NULL THEN 'ACTIVE'
            WHEN c.action='RECOVER' THEN 'RECOVERED' ELSE 'RELEASED' END AS status,
       IF(p.closed_by IS NULL,COALESCE(r.amount,0),0) AS outstanding,
       IF(c.action='RECOVER',r.amount,0) AS recovered,
       d.checker_id AS performed_by,d.reason AS settlement_reason
FROM Response_Position p JOIN Containment_Request r ON r.request_id=p.open_id
LEFT JOIN Containment_Request c ON c.request_id=p.closed_by
LEFT JOIN Action_Approval d ON d.request_id=p.closed_by;

DELIMITER $$
CREATE TRIGGER response_submission_guard BEFORE INSERT ON Containment_Request FOR EACH ROW
BEGIN
  IF NEW.status<>'PENDING' OR NEW.version<>1 OR NOT EXISTS (
      SELECT 1 FROM users WHERE user_id=NEW.maker_id AND is_active=1 AND status='APPROVED'
        AND (locked_until IS NULL OR locked_until<=UTC_TIMESTAMP()) AND role='FRAUD_ANALYST') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Invalid response submission';
  END IF;
END$$
CREATE TRIGGER response_decision_guard BEFORE INSERT ON Action_Approval FOR EACH ROW
BEGIN
  IF NOT EXISTS (SELECT 1 FROM Containment_Request r JOIN users u ON u.user_id=NEW.checker_id
      WHERE r.request_id=NEW.request_id AND r.maker_id<>NEW.checker_id AND r.status='PENDING'
        AND u.role='BANK_MANAGER' AND u.is_active=1 AND u.status='APPROVED'
        AND (u.locked_until IS NULL OR u.locked_until<=UTC_TIMESTAMP())) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Invalid response decision';
  END IF;
END$$
CREATE TRIGGER response_transition_guard BEFORE UPDATE ON Containment_Request FOR EACH ROW
BEGIN
  IF NOT ((OLD.request_id <=> NEW.request_id) AND
          (OLD.investigation_id <=> NEW.investigation_id) AND
          (OLD.transaction_id <=> NEW.transaction_id) AND
          (OLD.original_amount <=> NEW.original_amount) AND
          (OLD.account_number <=> NEW.account_number) AND
          (OLD.maker_id <=> NEW.maker_id) AND
          (OLD.action <=> NEW.action) AND
          (OLD.amount <=> NEW.amount) AND
          (OLD.target_id <=> NEW.target_id) AND
          (CAST(OLD.reason AS BINARY) <=> CAST(NEW.reason AS BINARY)) AND
          (OLD.created_at <=> NEW.created_at) AND
          (CAST(OLD.idem AS BINARY) <=> CAST(NEW.idem AS BINARY))) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Request payload is immutable';
  END IF;
  IF NEW.status='CANCELLED' AND NOT EXISTS (
      SELECT 1 FROM users WHERE user_id=OLD.maker_id AND role='FRAUD_ANALYST'
        AND status='APPROVED' AND is_active=1
        AND (locked_until IS NULL OR locked_until<=UTC_TIMESTAMP())) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Inactive or unauthorized maker';
  END IF;
  IF OLD.status<>'PENDING' OR NEW.status='PENDING' OR NEW.version<>OLD.version+1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Response transition is final';
  END IF;
  IF NEW.status='EXECUTED' AND NOT EXISTS (
      SELECT 1 FROM Action_Approval d JOIN Response_Position p
        ON p.open_id=d.request_id OR p.closed_by=d.request_id
      WHERE d.request_id=OLD.request_id AND d.decision='APPROVED') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Missing approval or simulated effect';
  END IF;
  IF NEW.status='REJECTED' AND NOT EXISTS (
      SELECT 1 FROM Action_Approval WHERE request_id=OLD.request_id AND decision='REJECTED') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Missing rejection';
  END IF;
  IF NEW.status='CANCELLED' AND EXISTS (
      SELECT 1 FROM Action_Approval WHERE request_id=OLD.request_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Cannot cancel a decided request';
  END IF;
END$$
CREATE TRIGGER response_log_no_update BEFORE UPDATE ON Fraud_Audit_Log FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Append-only response audit';
END$$
CREATE TRIGGER response_log_no_delete BEFORE DELETE ON Fraud_Audit_Log FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Append-only response audit';
END$$

-- Lock a single sender without giving the application write privileges on Account.
CREATE PROCEDURE sp_lock_response_sender(IN p_sender BIGINT UNSIGNED)
SQL SECURITY DEFINER
READS SQL DATA
BEGIN
  DECLARE locked_sender BIGINT UNSIGNED;
  SELECT AccountNumber INTO locked_sender FROM Account WHERE AccountNumber=p_sender FOR UPDATE;
  IF locked_sender IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Missing simulation sender';
  END IF;
END$$

-- Only the service calls this after locking the request and resources and inserting approval.
-- Grant EXECUTE instead of granting position DML. No transaction control here.
CREATE PROCEDURE sp_apply_response(IN p_id BIGINT UNSIGNED)
SQL SECURITY DEFINER
MODIFIES SQL DATA
BEGIN
  DECLARE act VARCHAR(10);
  DECLARE acct,txn,target BIGINT UNSIGNED;
  DECLARE case_id INT UNSIGNED;
  DECLARE amt,cap,spent DECIMAL(15,2);
  DECLARE moment DATETIME(6);
  SELECT r.action,r.account_number,r.target_id,r.investigation_id,r.amount,
         t.TransactionID,t.Amount,d.decided_at
    INTO act,acct,target,case_id,amt,txn,cap,moment
    FROM Containment_Request r JOIN Action_Approval d ON d.request_id=r.request_id
    JOIN Investigation i ON i.InvestigationID=r.investigation_id
    JOIN Fraud_Alert a ON a.AlertID=i.AlertID
    JOIN `Transaction` t ON t.TransactionID=a.TransactionID
    WHERE r.request_id=p_id AND r.status='PENDING' AND d.decision='APPROVED'
      AND r.account_number=t.SenderAccountNumber AND r.transaction_id=t.TransactionID
      AND r.original_amount=t.Amount
      AND (r.action='RELEASE' OR (i.ResolutionStatus='RESOLVED' AND i.Outcome='CONFIRMED_FRAUD'))
    FOR SHARE;
  IF act IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Ineligible response';
  END IF;
  IF act='HOLD' THEN
    SELECT COALESCE(SUM(o.amount),0) INTO spent
      FROM Response_Position p JOIN Containment_Request o ON o.request_id=p.open_id
      JOIN Containment_Request c ON c.request_id=p.closed_by
      WHERE p.held_transaction=txn AND c.action='RECOVER';
    IF spent+amt>cap THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Simulation limit exceeded';
    END IF;
    INSERT INTO Response_Position(open_id,held_transaction,activated_at) VALUES(p_id,txn,moment);
  ELSEIF act='RESTRICT' THEN
    INSERT INTO Response_Position(open_id,restricted_account,activated_at) VALUES(p_id,acct,moment);
  ELSE
    UPDATE Response_Position p JOIN Containment_Request o ON o.request_id=p.open_id
      SET p.closed_by=p_id,p.closed_at=moment
      WHERE p.open_id=target AND p.closed_by IS NULL AND o.investigation_id=case_id
        AND o.account_number=acct AND o.transaction_id=txn AND o.status='EXECUTED'
        AND (act='RELEASE' OR (p.held_transaction=txn AND o.amount=amt));
    IF ROW_COUNT()<>1 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Invalid settlement';
    END IF;
  END IF;
END$$
DELIMITER ;
