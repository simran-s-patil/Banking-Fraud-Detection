-- Read-only. Expect four base tables, one view, five triggers and two procedures.
SELECT table_name,table_type,engine FROM information_schema.tables WHERE table_schema=DATABASE()
 AND table_name IN ('Containment_Request','Action_Approval','Response_Position','Fraud_Audit_Log','Response_Resources');
SELECT table_name,constraint_name,constraint_type,enforced FROM information_schema.table_constraints
 WHERE table_schema=DATABASE() AND table_name IN ('Containment_Request','Action_Approval','Response_Position','Fraud_Audit_Log');
SELECT table_name,index_name,column_name,seq_in_index FROM information_schema.statistics
 WHERE table_schema=DATABASE() AND table_name IN ('Containment_Request','Action_Approval','Response_Position','Fraud_Audit_Log');
SELECT trigger_name,event_object_table,action_timing,event_manipulation
 FROM information_schema.triggers WHERE trigger_schema=DATABASE() AND trigger_name LIKE 'response%';
SELECT column_name,generation_expression FROM information_schema.columns
 WHERE table_schema=DATABASE() AND table_name='Response_Position' AND extra LIKE '%GENERATED%';
SELECT table_name,security_type FROM information_schema.views
 WHERE table_schema=DATABASE() AND table_name='Response_Resources';
SELECT routine_name,security_type FROM information_schema.routines WHERE routine_schema=DATABASE()
 AND routine_name IN ('sp_apply_response','sp_lock_response_sender');
SELECT transaction_id FROM Response_Resources GROUP BY transaction_id
 HAVING SUM(outstanding+recovered)>MAX(original_amount);
SELECT r.request_id FROM Containment_Request r LEFT JOIN Action_Approval d USING(request_id)
 LEFT JOIN Response_Position p ON p.open_id=r.request_id OR p.closed_by=r.request_id
 WHERE r.maker_id=d.checker_id OR (r.status='EXECUTED' AND (p.open_id IS NULL OR d.decision IS NULL OR d.decision<>'APPROVED'))
 OR (r.status='REJECTED' AND NOT (d.decision <=> 'REJECTED'))
 OR (r.status IN ('PENDING','CANCELLED') AND d.request_id IS NOT NULL)
 OR NOT EXISTS (SELECT 1 FROM Fraud_Audit_Log l WHERE l.request_id=r.request_id AND l.event='SUBMITTED');
-- All following queries must return zero rows.
SELECT r.request_id FROM Containment_Request r
 JOIN Investigation i ON i.InvestigationID=r.investigation_id
 JOIN Fraud_Alert a ON a.AlertID=i.AlertID
 JOIN `Transaction` t ON t.TransactionID=a.TransactionID
 WHERE r.transaction_id<>a.TransactionID OR r.original_amount<>t.Amount OR r.account_number<>t.SenderAccountNumber;
SELECT p.open_id FROM Response_Position p JOIN Containment_Request o ON o.request_id=p.open_id
 LEFT JOIN Containment_Request c ON c.request_id=p.closed_by
 WHERE o.status<>'EXECUTED' OR o.action NOT IN ('HOLD','RESTRICT')
 OR (o.action='HOLD' AND NOT (p.held_transaction <=> o.transaction_id))
 OR (o.action='RESTRICT' AND NOT (p.restricted_account <=> o.account_number))
 OR (c.request_id IS NOT NULL AND (c.status<>'EXECUTED' OR NOT (c.target_id <=> p.open_id)
   OR c.investigation_id<>o.investigation_id OR c.transaction_id<>o.transaction_id
   OR c.account_number<>o.account_number OR (c.action='RECOVER' AND NOT (c.amount <=> o.amount))));
SELECT r.request_id FROM Containment_Request r LEFT JOIN Fraud_Audit_Log l USING(request_id)
 GROUP BY r.request_id,r.status
 HAVING COUNT(l.audit_id)<>CASE r.status WHEN 'EXECUTED' THEN 4 WHEN 'PENDING' THEN 1 ELSE 2 END
 OR SUM(l.event=IF(r.status='PENDING','SUBMITTED',r.status))<>1;

-- Verify actor attribution and event order without assuming today's role held in the past.
SELECT r.request_id FROM Containment_Request r
 JOIN Fraud_Audit_Log l USING(request_id)
 LEFT JOIN Action_Approval d USING(request_id)
 GROUP BY r.request_id,r.status,r.action
 HAVING SUM(l.event='SUBMITTED' AND l.actor_id=r.maker_id AND l.occurred_at=r.created_at)<>1
 OR SUM(l.event='CANCELLED' AND l.actor_id=r.maker_id)<>(r.status='CANCELLED')
 OR SUM(l.event='REJECTED' AND l.actor_id=d.checker_id AND l.occurred_at=d.decided_at)<>(r.status='REJECTED')
 OR SUM(l.event='APPROVED' AND l.actor_id=d.checker_id AND l.occurred_at=d.decided_at)<>(r.status='EXECUTED')
 OR SUM(l.event='EXECUTED' AND l.actor_id=d.checker_id AND l.occurred_at=d.decided_at)<>(r.status='EXECUTED')
 OR SUM(l.new_state IN ('ACTIVE','RELEASED','RECOVERED') AND l.actor_id=d.checker_id
        AND l.occurred_at=d.decided_at)<>(r.status='EXECUTED');
SELECT audit_id FROM (
 SELECT audit_id,occurred_at,LAG(occurred_at) OVER (PARTITION BY request_id ORDER BY audit_id) AS prior_time
 FROM Fraud_Audit_Log
) sequence_check WHERE occurred_at<prior_time;
