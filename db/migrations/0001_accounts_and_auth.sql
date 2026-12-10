-- 0001: accounts, roles and sessions
-- Synthetic data only in development. Never load real member data into non-production databases.

CREATE TYPE account_status AS ENUM (
  'pending_verification', -- registered, identity/age not yet verified
  'active',               -- eligible to be matched
  'paused',               -- member paused matching
  'suspended',            -- restricted by staff (safety or policy)
  'deleted'               -- deletion requested; personal data removed by retention job
);

CREATE TYPE staff_role AS ENUM ('member', 'scheduler', 'moderator', 'verifier', 'safety', 'admin');

CREATE TABLE accounts (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email          text NOT NULL,
  password_hash  text NOT NULL,
  status         account_status NOT NULL DEFAULT 'pending_verification',
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  deleted_at     timestamptz,
  CONSTRAINT email_shape CHECK (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  CONSTRAINT email_lowercase CHECK (email = lower(email)),
  CONSTRAINT deleted_consistent CHECK ((status = 'deleted') = (deleted_at IS NOT NULL))
);
CREATE UNIQUE INDEX accounts_email_unique ON accounts (email) WHERE status <> 'deleted';

CREATE TABLE account_roles (
  account_id  uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  role        staff_role NOT NULL,
  granted_by  uuid REFERENCES accounts(id),
  granted_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, role)
);

CREATE TABLE sessions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id  uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  token_hash  text NOT NULL UNIQUE,          -- SHA-256(pepper || token); raw token never stored
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz,
  CONSTRAINT expiry_after_creation CHECK (expires_at > created_at)
);
CREATE INDEX sessions_account_idx ON sessions (account_id) WHERE revoked_at IS NULL;

-- Suspending or deleting an account revokes all of its sessions.
CREATE FUNCTION revoke_sessions_on_restriction() RETURNS trigger AS $$
BEGIN
  IF NEW.status IN ('suspended', 'deleted') AND OLD.status IS DISTINCT FROM NEW.status THEN
    UPDATE sessions SET revoked_at = now() WHERE account_id = NEW.id AND revoked_at IS NULL;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER accounts_status_change
  BEFORE UPDATE ON accounts
  FOR EACH ROW EXECUTE FUNCTION revoke_sessions_on_restriction();
