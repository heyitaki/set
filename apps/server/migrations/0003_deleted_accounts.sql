-- DELETE /me: each deleted account and when. The trigger refuses a result started (capped by when it was received) at or before deleted_at, such as another device's queued game or a retry of an erased one. Games started later store, since the same Firebase user can sign in again.
CREATE TABLE deleted_accounts (
  uid TEXT PRIMARY KEY,
  deleted_at INTEGER NOT NULL
);
CREATE TRIGGER results_deleted_account BEFORE INSERT ON results
WHEN MIN(NEW.received_at, NEW.started_at) <= (SELECT deleted_at FROM deleted_accounts WHERE uid = NEW.uid)
BEGIN
  SELECT RAISE(ABORT, 'account_deleted');
END;
