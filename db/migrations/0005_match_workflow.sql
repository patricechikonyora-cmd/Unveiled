-- 0005: match workflow (Phase 2). Every member action is one atomic function call that locks the match row,
-- validates the actor and stage, applies the change and writes an audit event. Clients cannot bypass it.

-- Matching inputs -------------------------------------------------------------------------------------------

-- Self-declared attributes that other members' non-negotiables are checked against (e.g., faith, has_children).
CREATE TABLE member_attributes (
  account_id  uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  key         text NOT NULL CHECK (key ~ '^[a-z_]{2,40}$' AND key NOT IN ('race', 'ethnicity', 'skin_colour', 'skin_color')),
  value       text NOT NULL CHECK (char_length(value) BETWEEN 1 AND 100),
  PRIMARY KEY (account_id, key)
);

-- Compatibility questionnaire: self-reported answers on a 1–5 scale with personal importance 1–3.
CREATE TABLE compatibility_answers (
  account_id    uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  question_key  text NOT NULL CHECK (question_key ~ '^[a-z0-9_]{2,60}$'),
  dimension     text NOT NULL CHECK (dimension IN ('core_values', 'future_alignment', 'emotional_communication', 'lifestyle')),
  value         smallint NOT NULL CHECK (value BETWEEN 1 AND 5),
  importance    smallint NOT NULL DEFAULT 2 CHECK (importance BETWEEN 1 AND 3),
  PRIMARY KEY (account_id, question_key)
);

ALTER TABLE accounts ADD COLUMN matching_eligible_since timestamptz;  -- start of current wait, for fairness

-- Workflow state ---------------------------------------------------------------------------------------------

ALTER TABLE matches ADD COLUMN introduction jsonb NOT NULL DEFAULT '{}'::jsonb;  -- non-identifying themes only
ALTER TABLE match_participants ADD COLUMN ready_to_decide boolean NOT NULL DEFAULT false;

-- Response windows (blueprint §2.1, proposed starting values). Editable without a code change.
CREATE TABLE stage_windows (
  stage   match_stage PRIMARY KEY,
  response_window  interval NOT NULL CHECK (response_window > interval '0')
);
INSERT INTO stage_windows (stage, response_window) VALUES
  ('offered', '72 hours'), ('love_letters', '72 hours'), ('first_date_decision', '72 hours'),
  ('date_scheduling', '7 days'), ('post_date_decision', '5 days');

CREATE FUNCTION stage_deadline(p_stage match_stage) RETURNS timestamptz AS $$
  SELECT now() + response_window FROM stage_windows WHERE stage = p_stage;
$$ LANGUAGE sql STABLE;

-- Transition guard: mirrors packages/domain/src/match-stages.ts. Any UPDATE that changes stage illegally fails.
CREATE FUNCTION enforce_stage_transition() RETURNS trigger AS $$
BEGIN
  IF NEW.stage = OLD.stage THEN RETURN NEW; END IF;
  IF OLD.stage = 'closed' THEN
    RAISE EXCEPTION 'closed matches cannot change stage' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.stage = 'closed' OR (OLD.stage, NEW.stage) IN (
       ('offered', 'love_letters'), ('love_letters', 'first_date_decision'),
       ('first_date_decision', 'date_scheduling'), ('date_scheduling', 'date_scheduled'),
       ('date_scheduled', 'post_date_decision'), ('date_scheduled', 'date_scheduling'),
       ('post_date_decision', 'unveiled'), ('unveiled', 'relationship')) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'illegal match stage transition: % -> %', OLD.stage, NEW.stage USING ERRCODE = 'check_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER matches_stage_guard
  BEFORE UPDATE OF stage ON matches
  FOR EACH ROW EXECUTE FUNCTION enforce_stage_transition();

-- Helpers ----------------------------------------------------------------------------------------------------

CREATE FUNCTION _audit(p_actor uuid, p_action text, p_match uuid, p_meta jsonb DEFAULT '{}'::jsonb) RETURNS void AS $$
  INSERT INTO audit_events (actor_id, action, subject_type, subject_id, allowed, metadata)
  VALUES (p_actor, p_action, 'match', p_match::text, true, p_meta);
$$ LANGUAGE sql;

-- Locks the match and confirms the caller is one of its two participants. Returns the current stage.
CREATE FUNCTION _lock_for_participant(p_match uuid, p_account uuid) RETURNS match_stage AS $$
DECLARE v_stage match_stage;
BEGIN
  SELECT stage INTO v_stage FROM matches WHERE id = p_match FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (
       SELECT 1 FROM match_participants WHERE match_id = p_match AND account_id = p_account) THEN
    RAISE EXCEPTION 'match not found' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_stage = 'closed' THEN
    RAISE EXCEPTION 'this match has ended' USING ERRCODE = 'check_violation';
  END IF;
  RETURN v_stage;
END;
$$ LANGUAGE plpgsql;

CREATE FUNCTION _other_participant(p_match uuid, p_account uuid) RETURNS uuid AS $$
  SELECT account_id FROM match_participants WHERE match_id = p_match AND account_id <> p_account;
$$ LANGUAGE sql STABLE;

CREATE FUNCTION _advance(p_match uuid, p_to match_stage) RETURNS void AS $$
  UPDATE matches SET stage = p_to, stage_deadline = stage_deadline(p_to) WHERE id = p_match;
$$ LANGUAGE sql;

CREATE FUNCTION _close(p_match uuid, p_reason text) RETURNS void AS $$
BEGIN
  UPDATE matches SET stage = 'closed', stage_deadline = NULL, closed_at = now(), close_reason = p_reason
   WHERE id = p_match;
  UPDATE accounts SET matching_eligible_since = now()
   WHERE id IN (SELECT account_id FROM match_participants WHERE match_id = p_match) AND status = 'active';
END;
$$ LANGUAGE plpgsql;

-- Member actions ---------------------------------------------------------------------------------------------

-- Creates a match between two members (called by the matching job). Database triggers enforce: both active,
-- neither already in an active match, not blocked. Pairs who have matched before are left to Second Chance.
CREATE FUNCTION create_match(p_a uuid, p_b uuid, p_introduction jsonb DEFAULT '{}'::jsonb) RETURNS uuid AS $$
DECLARE v_match uuid;
BEGIN
  IF p_a = p_b THEN RAISE EXCEPTION 'cannot match a member with themselves' USING ERRCODE = 'check_violation'; END IF;
  IF EXISTS (SELECT 1 FROM match_participants x JOIN match_participants y ON x.match_id = y.match_id
              WHERE x.account_id = p_a AND y.account_id = p_b) THEN
    RAISE EXCEPTION 'these members have been matched before' USING ERRCODE = 'unique_violation';
  END IF;
  INSERT INTO matches (stage, stage_deadline, introduction)
    VALUES ('offered', stage_deadline('offered'), p_introduction) RETURNING id INTO v_match;
  INSERT INTO match_participants (match_id, account_id) VALUES (v_match, p_a), (v_match, p_b);
  PERFORM _audit(NULL, 'match:created', v_match);
  RETURN v_match;
END;
$$ LANGUAGE plpgsql;

-- Records a sealed decision for the current decision stage. When both have decided: mutual yes advances,
-- anything else closes as 'declined'. Returns the (possibly new) stage.
CREATE FUNCTION decide(p_match uuid, p_account uuid, p_decision text) RETURNS match_stage AS $$
DECLARE
  v_stage match_stage := _lock_for_participant(p_match, p_account);
  v_yes int; v_total int; v_other uuid;
BEGIN
  IF v_stage NOT IN ('offered', 'first_date_decision', 'post_date_decision') THEN
    RAISE EXCEPTION 'no decision is open at this stage' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO stage_decisions (match_id, account_id, stage, decision) VALUES (p_match, p_account, v_stage, p_decision);
  PERFORM _audit(p_account, 'match:decision_recorded', p_match, jsonb_build_object('stage', v_stage));

  SELECT count(*) FILTER (WHERE decision = 'yes'), count(*) INTO v_yes, v_total
    FROM stage_decisions WHERE match_id = p_match AND stage = v_stage;
  IF v_total < 2 THEN RETURN v_stage; END IF;

  IF v_yes < 2 THEN
    PERFORM _close(p_match, 'declined');
    PERFORM _audit(NULL, 'match:closed', p_match, jsonb_build_object('reason', 'declined', 'stage', v_stage));
    RETURN 'closed';
  END IF;

  IF v_stage = 'offered' THEN
    PERFORM _advance(p_match, 'love_letters');
  ELSIF v_stage = 'first_date_decision' THEN
    PERFORM _advance(p_match, 'date_scheduling');
  ELSE
    PERFORM _advance(p_match, 'unveiled');
    v_other := _other_participant(p_match, p_account);
    INSERT INTO profile_access_grants (viewer_id, subject_id, match_id)
      VALUES (p_account, v_other, p_match), (v_other, p_account, p_match);
    PERFORM _audit(NULL, 'match:unveiled', p_match);
  END IF;
  RETURN (SELECT stage FROM matches WHERE id = p_match);
END;
$$ LANGUAGE plpgsql;

-- Ask the next love-letter question (up to three, one at a time; table constraints enforce both).
CREATE FUNCTION ask_question(p_match uuid, p_account uuid, p_question text) RETURNS smallint AS $$
DECLARE
  v_stage match_stage := _lock_for_participant(p_match, p_account);
  v_next smallint;
BEGIN
  IF v_stage <> 'love_letters' THEN
    RAISE EXCEPTION 'questions can only be asked during the love-letter stage' USING ERRCODE = 'check_violation';
  END IF;
  IF (SELECT ready_to_decide FROM match_participants WHERE match_id = p_match AND account_id = p_account) THEN
    RAISE EXCEPTION 'you have already chosen to move to the date decision' USING ERRCODE = 'check_violation';
  END IF;
  SELECT coalesce(max(question_number), 0) + 1 INTO v_next FROM love_letters WHERE match_id = p_match AND asker_id = p_account;
  INSERT INTO love_letters (match_id, asker_id, question_number, question) VALUES (p_match, p_account, v_next, p_question);
  UPDATE matches SET stage_deadline = stage_deadline('love_letters') WHERE id = p_match;
  PERFORM _audit(p_account, 'match:question_asked', p_match, jsonb_build_object('n', v_next));
  RETURN v_next;
END;
$$ LANGUAGE plpgsql;

CREATE FUNCTION _maybe_finish_letters(p_match uuid) RETURNS match_stage AS $$
DECLARE v_answered int; v_ready int;
BEGIN
  SELECT count(*) INTO v_answered FROM love_letters WHERE match_id = p_match AND answer IS NOT NULL;
  SELECT count(*) INTO v_ready FROM match_participants WHERE match_id = p_match AND ready_to_decide;
  IF v_answered = 6 OR v_ready = 2 THEN
    PERFORM _advance(p_match, 'first_date_decision');
    RETURN 'first_date_decision';
  END IF;
  RETURN 'love_letters';
END;
$$ LANGUAGE plpgsql;

-- Answer the other member's open question.
CREATE FUNCTION answer_question(p_match uuid, p_account uuid, p_answer text) RETURNS match_stage AS $$
DECLARE
  v_stage match_stage := _lock_for_participant(p_match, p_account);
  v_letter uuid;
BEGIN
  IF v_stage <> 'love_letters' THEN
    RAISE EXCEPTION 'answers can only be given during the love-letter stage' USING ERRCODE = 'check_violation';
  END IF;
  SELECT id INTO v_letter FROM love_letters
   WHERE match_id = p_match AND asker_id = _other_participant(p_match, p_account) AND answer IS NULL;
  IF v_letter IS NULL THEN
    RAISE EXCEPTION 'there is no question waiting for your answer' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE love_letters SET answer = p_answer, answered_at = now() WHERE id = v_letter;
  UPDATE matches SET stage_deadline = stage_deadline('love_letters') WHERE id = p_match;
  PERFORM _audit(p_account, 'match:question_answered', p_match);
  RETURN _maybe_finish_letters(p_match);
END;
$$ LANGUAGE plpgsql;

-- Proposed rule: either member may stop asking and move on; the stage ends when both have done so
-- (or all six questions are answered). A member who still owes an answer must answer first.
CREATE FUNCTION mark_ready_to_decide(p_match uuid, p_account uuid) RETURNS match_stage AS $$
DECLARE v_stage match_stage := _lock_for_participant(p_match, p_account);
BEGIN
  IF v_stage <> 'love_letters' THEN
    RAISE EXCEPTION 'this is only possible during the love-letter stage' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM love_letters WHERE match_id = p_match
               AND asker_id = _other_participant(p_match, p_account) AND answer IS NULL) THEN
    RAISE EXCEPTION 'please answer the open question first' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE match_participants SET ready_to_decide = true WHERE match_id = p_match AND account_id = p_account;
  PERFORM _audit(p_account, 'match:ready_to_decide', p_match);
  RETURN _maybe_finish_letters(p_match);
END;
$$ LANGUAGE plpgsql;

-- Withdrawal is always permitted at any open stage (blueprint §2, §2.2).
CREATE FUNCTION withdraw_from_match(p_match uuid, p_account uuid) RETURNS void AS $$
BEGIN
  PERFORM _lock_for_participant(p_match, p_account);
  PERFORM _close(p_match, 'withdrawn');
  PERFORM _audit(p_account, 'match:withdrawn', p_match);
END;
$$ LANGUAGE plpgsql;

-- Background job: close matches whose response window has passed (blueprint §2.1).
-- During love letters, a member who left a question unanswered is paused until they confirm they are active.
CREATE FUNCTION expire_due_matches() RETURNS int AS $$
DECLARE r record; v_count int := 0; v_owing uuid;
BEGIN
  FOR r IN SELECT id, stage FROM matches
            WHERE stage IN ('offered', 'love_letters', 'first_date_decision', 'date_scheduling', 'post_date_decision')
              AND stage_deadline < now()
            FOR UPDATE SKIP LOCKED LOOP
    IF r.stage = 'love_letters' THEN
      SELECT p.account_id INTO v_owing FROM love_letters l
        JOIN match_participants p ON p.match_id = l.match_id AND p.account_id <> l.asker_id
       WHERE l.match_id = r.id AND l.answer IS NULL LIMIT 1;
      IF v_owing IS NOT NULL THEN
        UPDATE accounts SET status = 'paused' WHERE id = v_owing AND status = 'active';
      END IF;
    END IF;
    PERFORM _close(r.id, 'expired');
    PERFORM _audit(NULL, 'match:expired', r.id, jsonb_build_object('stage', r.stage));
    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END;
$$ LANGUAGE plpgsql;
