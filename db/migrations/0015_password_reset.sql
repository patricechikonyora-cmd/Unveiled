-- Password reset by email: single-use, time-limited links. Only a hash of each token is stored.
CREATE TABLE password_resets (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id  uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  token_hash  text NOT NULL UNIQUE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  CONSTRAINT reset_expiry_after_creation CHECK (expires_at > created_at)
);
CREATE INDEX password_resets_account_idx ON password_resets (account_id) WHERE used_at IS NULL;

-- Uses a reset token: sets the new password hash, marks every open link for that account used, and signs out
-- every session. Raises no_data_found when the token is unknown, used or expired.
CREATE FUNCTION use_password_reset(p_token_hash text, p_password_hash text) RETURNS uuid AS $$
DECLARE v_account uuid;
BEGIN
  SELECT r.account_id INTO v_account FROM password_resets r JOIN accounts a ON a.id = r.account_id
   WHERE r.token_hash = p_token_hash AND r.used_at IS NULL AND r.expires_at > now()
     AND a.status NOT IN ('deleted', 'suspended')
   FOR UPDATE OF r;
  IF v_account IS NULL THEN
    RAISE EXCEPTION 'This reset link has expired or was already used. Request a new one.' USING ERRCODE = 'P0002';
  END IF;
  UPDATE accounts SET password_hash = p_password_hash, updated_at = now() WHERE id = v_account;
  UPDATE password_resets SET used_at = now() WHERE account_id = v_account AND used_at IS NULL;
  UPDATE sessions SET revoked_at = now() WHERE account_id = v_account AND revoked_at IS NULL;
  INSERT INTO audit_events (actor_id, action, subject_type, subject_id, allowed)
    VALUES (v_account, 'password.reset', 'account', v_account::text, true);
  RETURN v_account;
END $$ LANGUAGE plpgsql;
