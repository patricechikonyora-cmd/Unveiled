-- 0003: matching foundation — tables and database-level invariants only.
-- Matching logic, scheduling and timeouts arrive in Phase 2–3; the constraints are laid down now
-- so that later application code cannot violate them, even under concurrency.

CREATE TYPE match_stage AS ENUM (
  'offered',            -- awaiting both members' acceptance (proposed)
  'love_letters',       -- structured Q&A, up to three questions each
  'first_date_decision',
  'date_scheduling',
  'date_scheduled',
  'post_date_decision',
  'unveiled',           -- profiles revealed, direct contact enabled
  'relationship',       -- matchmaking paused by mutual choice
  'closed'
);

CREATE TABLE matches (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  stage         match_stage NOT NULL DEFAULT 'offered',
  stage_deadline timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  closed_at     timestamptz,
  close_reason  text CHECK (close_reason IN ('declined', 'withdrawn', 'expired', 'safety', 'ended', 'admin')),
  CONSTRAINT closed_consistent CHECK ((stage = 'closed') = (closed_at IS NOT NULL AND close_reason IS NOT NULL))
);

CREATE TABLE match_participants (
  match_id    uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  account_id  uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  is_active   boolean NOT NULL DEFAULT true,
  joined_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, account_id)
);

-- INVARIANT: one active match per member (blueprint §2.2, §5). Enforced transactionally by the database,
-- so two concurrent match or retry requests cannot both succeed.
CREATE UNIQUE INDEX one_active_match_per_member
  ON match_participants (account_id) WHERE is_active;

-- INVARIANT: exactly two participants per match, never blocked pairs, never the same person twice.
CREATE FUNCTION enforce_match_participants() RETURNS trigger AS $$
DECLARE
  existing_count int;
  other_id uuid;
BEGIN
  -- Serialize concurrent inserts into the same match so the two-participant count cannot race.
  PERFORM 1 FROM matches WHERE id = NEW.match_id FOR UPDATE;
  SELECT count(*), max(account_id::text)::uuid INTO existing_count, other_id
    FROM match_participants WHERE match_id = NEW.match_id;
  IF existing_count >= 2 THEN
    RAISE EXCEPTION 'a match has exactly two participants' USING ERRCODE = 'check_violation';
  END IF;
  IF existing_count = 1 AND EXISTS (
       SELECT 1 FROM blocks
        WHERE (blocker_id = NEW.account_id AND blocked_id = other_id)
           OR (blocker_id = other_id AND blocked_id = NEW.account_id)) THEN
    RAISE EXCEPTION 'blocked members cannot be matched' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM accounts WHERE id = NEW.account_id AND status = 'active') THEN
    RAISE EXCEPTION 'only active, verified accounts can be matched' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER match_participants_guard
  BEFORE INSERT ON match_participants
  FOR EACH ROW EXECUTE FUNCTION enforce_match_participants();

-- Closing a match releases both members.
CREATE FUNCTION release_participants_on_close() RETURNS trigger AS $$
BEGIN
  IF NEW.stage = 'closed' AND OLD.stage <> 'closed' THEN
    UPDATE match_participants SET is_active = false WHERE match_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER matches_release_on_close
  AFTER UPDATE OF stage ON matches
  FOR EACH ROW EXECUTE FUNCTION release_participants_on_close();

-- Love letters. INVARIANT: up to three questions per participant per match (blueprint §2.3, §5).
CREATE TABLE love_letters (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id         uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  asker_id         uuid NOT NULL,
  question_number  smallint NOT NULL CHECK (question_number BETWEEN 1 AND 3),
  question         text NOT NULL CHECK (char_length(question) BETWEEN 1 AND 500),
  answer           text CHECK (char_length(answer) BETWEEN 1 AND 1500),
  asked_at         timestamptz NOT NULL DEFAULT now(),
  answered_at      timestamptz,
  UNIQUE (match_id, asker_id, question_number),
  FOREIGN KEY (match_id, asker_id) REFERENCES match_participants(match_id, account_id),
  CONSTRAINT answered_consistent CHECK ((answer IS NULL) = (answered_at IS NULL))
);

-- Sequencing: a member may only ask question n after their question n-1 has been answered.
CREATE FUNCTION enforce_question_sequence() RETURNS trigger AS $$
BEGIN
  IF NEW.question_number > 1 AND NOT EXISTS (
       SELECT 1 FROM love_letters
        WHERE match_id = NEW.match_id AND asker_id = NEW.asker_id
          AND question_number = NEW.question_number - 1 AND answer IS NOT NULL) THEN
    RAISE EXCEPTION 'previous question must be answered first' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM matches WHERE id = NEW.match_id AND stage = 'love_letters') THEN
    RAISE EXCEPTION 'questions can only be asked during the love-letter stage' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER love_letters_sequence
  BEFORE INSERT ON love_letters
  FOR EACH ROW EXECUTE FUNCTION enforce_question_sequence();

-- Stage decisions are sealed: the API must not return the other member's decision until both are recorded
-- or the window expires (proposed sealed reveal). Stored here; reveal logic lives in the application.
CREATE TABLE stage_decisions (
  match_id    uuid NOT NULL,
  account_id  uuid NOT NULL,
  stage       match_stage NOT NULL CHECK (stage IN ('offered', 'first_date_decision', 'post_date_decision')),
  decision    text NOT NULL CHECK (decision IN ('yes', 'no')),
  decided_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, account_id, stage),
  FOREIGN KEY (match_id, account_id) REFERENCES match_participants(match_id, account_id)
);

-- The only route to seeing another member's private profile. Granted at unveiling, revocable.
CREATE TABLE profile_access_grants (
  viewer_id   uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  subject_id  uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  match_id    uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  granted_at  timestamptz NOT NULL DEFAULT now(),
  revoked_at  timestamptz,
  PRIMARY KEY (viewer_id, subject_id, match_id),
  CONSTRAINT no_self_grant CHECK (viewer_id <> subject_id)
);

-- Blocking revokes any profile access between the two members immediately.
CREATE FUNCTION revoke_access_on_block() RETURNS trigger AS $$
BEGIN
  UPDATE profile_access_grants SET revoked_at = now()
   WHERE revoked_at IS NULL
     AND ((viewer_id = NEW.blocker_id AND subject_id = NEW.blocked_id)
       OR (viewer_id = NEW.blocked_id AND subject_id = NEW.blocker_id));
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER blocks_revoke_access
  AFTER INSERT ON blocks
  FOR EACH ROW EXECUTE FUNCTION revoke_access_on_block();
