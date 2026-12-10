-- 0002: private profiles, verification, preferences, consent, blocks and reports
-- Profiles are private by default. No table here is ever exposed through a public directory.

CREATE TYPE verification_kind AS ENUM ('age', 'identity', 'liveness');
CREATE TYPE verification_status AS ENUM ('pending', 'verified', 'rejected', 'expired');
CREATE TYPE relationship_intent AS ENUM ('marriage', 'long_term');

CREATE TABLE profiles (
  account_id          uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  first_name          text NOT NULL CHECK (char_length(first_name) BETWEEN 1 AND 50),
  date_of_birth       date NOT NULL,
  gender              text NOT NULL CHECK (char_length(gender) BETWEEN 1 AND 40),
  seeking_genders     text[] NOT NULL CHECK (cardinality(seeking_genders) >= 1),
  city                text NOT NULL,
  region              text,
  country_code        char(2) NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  intent              relationship_intent NOT NULL,
  about               text CHECK (char_length(about) <= 2000),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

-- Adults only (blueprint §2.1). A CHECK cannot use current_date, so a trigger enforces it.
CREATE FUNCTION enforce_adult_profile() RETURNS trigger AS $$
BEGIN
  IF NEW.date_of_birth > (current_date - interval '18 years')::date THEN
    RAISE EXCEPTION 'member must be at least 18 years old' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.date_of_birth < (current_date - interval '120 years')::date THEN
    RAISE EXCEPTION 'implausible date of birth' USING ERRCODE = 'check_violation';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER profiles_adult_only
  BEFORE INSERT OR UPDATE OF date_of_birth ON profiles
  FOR EACH ROW EXECUTE FUNCTION enforce_adult_profile();

-- Photos: only storage keys live here; media sits in protected storage with short-lived signed URLs.
CREATE TABLE profile_photos (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id         uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  storage_key        text NOT NULL UNIQUE,
  position           smallint NOT NULL CHECK (position BETWEEN 1 AND 6),
  moderation_status  text NOT NULL DEFAULT 'pending' CHECK (moderation_status IN ('pending', 'approved', 'rejected')),
  created_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, position)
);

-- Verification results only; documents stay with the verification provider where possible.
CREATE TABLE verifications (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id    uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  kind          verification_kind NOT NULL,
  status        verification_status NOT NULL DEFAULT 'pending',
  provider      text,
  provider_ref  text,
  decided_at    timestamptz,
  expires_at    timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT decided_when_final CHECK ((status IN ('verified', 'rejected')) = (decided_at IS NOT NULL) OR status = 'expired')
);
CREATE INDEX verifications_account_idx ON verifications (account_id, kind);

CREATE TABLE match_preferences (
  account_id       uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  age_min          smallint NOT NULL CHECK (age_min >= 18),
  age_max          smallint NOT NULL CHECK (age_max <= 120),
  max_distance_km  integer CHECK (max_distance_km > 0),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT age_range_valid CHECK (age_min <= age_max)
);

-- Self-declared non-negotiables (e.g., faith, children). Race/ethnicity keys are not permitted (blueprint §4 proposed policy).
CREATE TABLE non_negotiables (
  account_id  uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  key         text NOT NULL CHECK (key ~ '^[a-z_]{2,40}$' AND key NOT IN ('race', 'ethnicity', 'skin_colour', 'skin_color')),
  value       jsonb NOT NULL,
  PRIMARY KEY (account_id, key)
);

-- Consent is versioned and withdrawable (e.g., sensitive-data processing, success-story publication).
CREATE TABLE consent_records (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id    uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  purpose       text NOT NULL,
  policy_version text NOT NULL,
  granted_at    timestamptz NOT NULL DEFAULT now(),
  withdrawn_at  timestamptz,
  CONSTRAINT withdrawn_after_grant CHECK (withdrawn_at IS NULL OR withdrawn_at >= granted_at)
);
CREATE UNIQUE INDEX consent_one_active_per_purpose ON consent_records (account_id, purpose) WHERE withdrawn_at IS NULL;

CREATE TABLE blocks (
  blocker_id  uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  blocked_id  uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CONSTRAINT no_self_block CHECK (blocker_id <> blocked_id)
);

-- Safety reports are retained after account deletion (reporter/reported set to NULL) per blueprint §7.2.
CREATE TABLE reports (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id  uuid REFERENCES accounts(id) ON DELETE SET NULL,
  reported_id  uuid REFERENCES accounts(id) ON DELETE SET NULL,
  category     text NOT NULL CHECK (category IN ('safety', 'harassment', 'scam', 'impersonation', 'inappropriate_content', 'underage', 'other')),
  details      text CHECK (char_length(details) <= 5000),
  status       text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'actioned', 'dismissed')),
  created_at   timestamptz NOT NULL DEFAULT now()
);
