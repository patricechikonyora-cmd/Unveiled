-- 0011: Romantic lifecycle correction, live synchronisation, identity-protection counters and Pulse.
--
-- 1. Any "no" (Not now, Decline, No) closes the connection immediately for both members and frees both
--    matchmaking slots. No feedback is required. Closed matches can never be acted on again
--    (_lock_for_participant already refuses closed matches; the API also refuses requests aimed at a
--    match other than the member's current one).
-- 2. Every member has a state version that rises whenever something they can see changes. The API streams
--    it to open apps (Server-Sent Events) so every screen and device refreshes. pg_notify is emitted too,
--    so a production server can LISTEN instead of polling.
-- 3. Pulse: mood sharing, presence, private invitations, timed Moments and independent closing decisions.
--    Pulse never creates or changes a romantic match by itself; the romantic path only begins through
--    create_match after both members choose it AND pass matchmaking eligibility in the API.

-- ---------------------------------------------------------------------------------------------------------
-- 1. Lifecycle
-- ---------------------------------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION decide(p_match uuid, p_account uuid, p_decision text) RETURNS match_stage AS $$
DECLARE
  v_stage match_stage := _lock_for_participant(p_match, p_account);
  v_yes int; v_other uuid;
BEGIN
  IF v_stage NOT IN ('offered', 'first_date_decision', 'post_date_decision') THEN
    RAISE EXCEPTION 'no decision is open at this stage' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO stage_decisions (match_id, account_id, stage, decision) VALUES (p_match, p_account, v_stage, p_decision);
  PERFORM _audit(p_account, 'match:decision_recorded', p_match, jsonb_build_object('stage', v_stage));

  -- A single "no" ends the connection for both members straight away. No feedback is required.
  IF p_decision = 'no' THEN
    PERFORM _close(p_match, 'declined');
    PERFORM _audit(NULL, 'match:closed', p_match, jsonb_build_object('reason', 'declined', 'stage', v_stage));
    RETURN 'closed';
  END IF;

  SELECT count(*) FILTER (WHERE decision = 'yes') INTO v_yes FROM stage_decisions WHERE match_id = p_match AND stage = v_stage;
  IF v_yes < 2 THEN RETURN v_stage; END IF;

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

-- ---------------------------------------------------------------------------------------------------------
-- 2. Live synchronisation
-- ---------------------------------------------------------------------------------------------------------

CREATE TABLE account_versions (
  account_id  uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  version     bigint NOT NULL DEFAULT 1,
  changed_at  timestamptz NOT NULL DEFAULT now()
);

CREATE FUNCTION _bump(p_accounts uuid[]) RETURNS void AS $$
DECLARE v uuid;
BEGIN
  FOREACH v IN ARRAY coalesce(p_accounts, '{}') LOOP
    INSERT INTO account_versions (account_id) VALUES (v)
      ON CONFLICT (account_id) DO UPDATE SET version = account_versions.version + 1, changed_at = now();
    PERFORM pg_notify('account_changed', v::text);
  END LOOP;
END;
$$ LANGUAGE plpgsql;

CREATE FUNCTION _bump_match_participants() RETURNS trigger AS $$
BEGIN
  PERFORM _bump(ARRAY(SELECT account_id FROM match_participants WHERE match_id = NEW.id));
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER matches_bump AFTER UPDATE ON matches FOR EACH ROW EXECUTE FUNCTION _bump_match_participants();

CREATE FUNCTION _bump_by_match_id() RETURNS trigger AS $$
BEGIN
  PERFORM _bump(ARRAY(SELECT account_id FROM match_participants WHERE match_id = NEW.match_id));
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER love_letters_bump AFTER INSERT OR UPDATE ON love_letters FOR EACH ROW EXECUTE FUNCTION _bump_by_match_id();
CREATE TRIGGER messages_bump AFTER INSERT ON messages FOR EACH ROW EXECUTE FUNCTION _bump_by_match_id();

CREATE FUNCTION _bump_account_id() RETURNS trigger AS $$
BEGIN
  PERFORM _bump(ARRAY[NEW.account_id]);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER notifications_bump AFTER INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION _bump_account_id();
CREATE TRIGGER match_participants_bump AFTER INSERT OR UPDATE ON match_participants FOR EACH ROW EXECUTE FUNCTION _bump_account_id();

-- ---------------------------------------------------------------------------------------------------------
-- 3. Identity protection: counts only, never the text
-- ---------------------------------------------------------------------------------------------------------

CREATE TABLE identity_interceptions (
  id          bigserial PRIMARY KEY,
  account_id  uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  context     text NOT NULL CHECK (context IN ('love_letter', 'pulse_message', 'pulse_mood', 'second_chance_note', 'feedback_note')),
  kinds       text[] NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX identity_interceptions_recent ON identity_interceptions (account_id, created_at DESC);

ALTER TABLE safety_alerts DROP CONSTRAINT safety_alerts_kind_check;
ALTER TABLE safety_alerts ADD CONSTRAINT safety_alerts_kind_check CHECK (kind IN (
  'emergency', 'missed_check_in', 'report', 'feedback_concern', 'code_mismatch', 'identity_attempts', 'pulse_report'));
ALTER TABLE safety_alerts ADD COLUMN pulse_moment_id uuid;

-- Five interceptions in a day raise one moderation alert (no content is attached).
CREATE FUNCTION record_identity_interception(p_account uuid, p_context text, p_kinds text[]) RETURNS void AS $$
BEGIN
  INSERT INTO identity_interceptions (account_id, context, kinds) VALUES (p_account, p_context, p_kinds);
  IF (SELECT count(*) FROM identity_interceptions WHERE account_id = p_account AND created_at > now() - interval '1 day') = 5
     AND NOT EXISTS (SELECT 1 FROM safety_alerts WHERE account_id = p_account AND kind = 'identity_attempts'
                      AND created_at > now() - interval '1 day') THEN
    INSERT INTO safety_alerts (account_id, kind, priority, notes)
      VALUES (p_account, 'identity_attempts', 'normal', 'Repeated attempts to share contact details before unveiling.');
  END IF;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------------------------------------
-- 4. Pulse
-- ---------------------------------------------------------------------------------------------------------

ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'match_offered', 'match_update', 'date_proposed', 'date_confirmed', 'date_changed', 'decision_open', 'unveiled',
  'feedback_received', 'match_closed', 'second_chance', 'milestone', 'new_message', 'pulse_invite', 'pulse_update'));

CREATE TABLE pulse_presence (
  account_id    uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  public_ref    uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,  -- what other members see; changes every post
  mood          text NOT NULL CHECK (mood IN ('happy', 'reflective', 'talkative', 'hopeful', 'relaxed', 'inspired', 'playful', 'curious')),
  status_text   text CHECK (status_text IS NULL OR char_length(status_text) <= 140),
  posted_at     timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL DEFAULT now() + interval '2 hours',
  last_seen_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE pulse_invitations (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_id       uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  to_id         uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled', 'expired')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL DEFAULT now() + interval '2 minutes',
  responded_at  timestamptz,
  CONSTRAINT not_self CHECK (from_id <> to_id)
);
CREATE UNIQUE INDEX pulse_one_pending_invite_each ON pulse_invitations (from_id) WHERE status = 'pending';

CREATE TABLE pulse_moments (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invitation_id           uuid REFERENCES pulse_invitations(id) ON DELETE SET NULL,
  status                  text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deciding', 'closed')),
  started_at              timestamptz NOT NULL DEFAULT now(),
  ends_at                 timestamptz NOT NULL DEFAULT now() + interval '30 minutes',
  extensions              smallint NOT NULL DEFAULT 0 CHECK (extensions BETWEEN 0 AND 2),
  extension_requested_by  uuid REFERENCES accounts(id) ON DELETE SET NULL,
  outcome                 text CHECK (outcome IN ('closed', 'again', 'romantic_pending', 'matched', 'not_eligible', 'left', 'blocked')),
  match_id                uuid REFERENCES matches(id) ON DELETE SET NULL,
  closed_at               timestamptz
);

CREATE TABLE pulse_moment_members (
  moment_id     uuid NOT NULL REFERENCES pulse_moments(id) ON DELETE CASCADE,
  account_id    uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  is_active     boolean NOT NULL DEFAULT true,
  choice        text CHECK (choice IN ('leave', 'again', 'romantic')),
  outcome_seen  boolean NOT NULL DEFAULT false,
  PRIMARY KEY (moment_id, account_id)
);
-- INVARIANT: one live Moment per member.
CREATE UNIQUE INDEX pulse_one_moment_each ON pulse_moment_members (account_id) WHERE is_active;

CREATE TABLE pulse_messages (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  moment_id   uuid NOT NULL REFERENCES pulse_moments(id) ON DELETE CASCADE,
  sender_id   uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  body        text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 1000),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX pulse_messages_by_moment ON pulse_messages (moment_id, created_at);
COMMENT ON TABLE pulse_messages IS 'Hidden from members once a Moment closes; kept 30 days for safety reports, then purged by pulse_purge().';

CREATE TABLE pulse_saved (
  account_id  uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  other_id    uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, other_id)
);

-- Live updates for Pulse.
CREATE FUNCTION _bump_invitation() RETURNS trigger AS $$
BEGIN PERFORM _bump(ARRAY[NEW.from_id, NEW.to_id]); RETURN NEW; END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER pulse_invitations_bump AFTER INSERT OR UPDATE ON pulse_invitations FOR EACH ROW EXECUTE FUNCTION _bump_invitation();

CREATE FUNCTION _bump_moment() RETURNS trigger AS $$
BEGIN PERFORM _bump(ARRAY(SELECT account_id FROM pulse_moment_members WHERE moment_id = NEW.id)); RETURN NEW; END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER pulse_moments_bump AFTER UPDATE ON pulse_moments FOR EACH ROW EXECUTE FUNCTION _bump_moment();

CREATE FUNCTION _bump_moment_message() RETURNS trigger AS $$
BEGIN PERFORM _bump(ARRAY(SELECT account_id FROM pulse_moment_members WHERE moment_id = NEW.moment_id)); RETURN NEW; END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER pulse_messages_bump AFTER INSERT ON pulse_messages FOR EACH ROW EXECUTE FUNCTION _bump_moment_message();

CREATE FUNCTION _pulse_blocked(p_a uuid, p_b uuid) RETURNS boolean AS $$
  SELECT EXISTS (SELECT 1 FROM blocks WHERE (blocker_id = p_a AND blocked_id = p_b) OR (blocker_id = p_b AND blocked_id = p_a));
$$ LANGUAGE sql STABLE;

-- Who is reachable right now: posted a mood that has not expired, and the app was open in the last 5 minutes.
CREATE FUNCTION _pulse_online(p_account uuid) RETURNS boolean AS $$
  SELECT EXISTS (SELECT 1 FROM pulse_presence WHERE account_id = p_account AND expires_at > now()
                    AND last_seen_at > now() - interval '5 minutes');
$$ LANGUAGE sql STABLE;

-- Housekeeping, run lazily by the API and by the ops job.
CREATE FUNCTION pulse_tick() RETURNS void AS $$
BEGIN
  UPDATE pulse_invitations SET status = 'expired', responded_at = now() WHERE status = 'pending' AND expires_at <= now();
  UPDATE pulse_moments SET status = 'deciding', extension_requested_by = NULL WHERE status = 'active' AND ends_at <= now();
END;
$$ LANGUAGE plpgsql;

CREATE FUNCTION pulse_purge() RETURNS int AS $$
DECLARE n int;
BEGIN
  DELETE FROM pulse_messages m USING pulse_moments p
   WHERE m.moment_id = p.id AND p.status = 'closed' AND p.closed_at < now() - interval '30 days';
  GET DIAGNOSTICS n = ROW_COUNT;
  DELETE FROM pulse_presence WHERE expires_at < now() - interval '1 day';
  RETURN n;
END;
$$ LANGUAGE plpgsql;

CREATE FUNCTION pulse_invite(p_from uuid, p_to uuid) RETURNS uuid AS $$
DECLARE v_id uuid;
BEGIN
  PERFORM pulse_tick();
  -- Serialise invitations that involve either member.
  PERFORM pg_advisory_xact_lock(hashtext('pulse:' || least(p_from, p_to)::text));
  PERFORM pg_advisory_xact_lock(hashtext('pulse:' || greatest(p_from, p_to)::text));
  IF NOT EXISTS (SELECT 1 FROM accounts WHERE id = p_from AND status = 'active')
     OR NOT EXISTS (SELECT 1 FROM accounts WHERE id = p_to AND status = 'active') THEN
    RAISE EXCEPTION 'Pulse is open to verified members' USING ERRCODE = 'check_violation';
  END IF;
  IF _pulse_blocked(p_from, p_to) THEN RAISE EXCEPTION 'this member is not available' USING ERRCODE = 'no_data_found'; END IF;
  IF NOT _pulse_online(p_from) THEN RAISE EXCEPTION 'share your mood first' USING ERRCODE = 'check_violation'; END IF;
  IF NOT _pulse_online(p_to) THEN RAISE EXCEPTION 'this member is not available right now' USING ERRCODE = 'check_violation'; END IF;
  IF EXISTS (SELECT 1 FROM pulse_moment_members WHERE account_id IN (p_from, p_to) AND is_active) THEN
    RAISE EXCEPTION 'one of you is already in a Moment' USING ERRCODE = 'check_violation';
  END IF;
  IF (SELECT count(*) FROM pulse_invitations WHERE from_id = p_from AND created_at > now() - interval '1 day') >= 20 THEN
    RAISE EXCEPTION 'you have reached today''s invitation limit' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO pulse_invitations (from_id, to_id) VALUES (p_from, p_to) RETURNING id INTO v_id;
  INSERT INTO notifications (account_id, kind) VALUES (p_to, 'pulse_invite');
  RETURN v_id;
END;
$$ LANGUAGE plpgsql;

-- action: accept | decline (invitee) or cancel (sender). Returns the Moment id when accepted.
CREATE FUNCTION pulse_respond(p_invitation uuid, p_account uuid, p_action text) RETURNS uuid AS $$
DECLARE v pulse_invitations; v_moment uuid;
BEGIN
  PERFORM pulse_tick();
  SELECT * INTO v FROM pulse_invitations WHERE id = p_invitation FOR UPDATE;
  IF NOT FOUND OR p_account NOT IN (v.from_id, v.to_id) THEN RAISE EXCEPTION 'invitation not found' USING ERRCODE = 'no_data_found'; END IF;
  IF v.status <> 'pending' THEN RAISE EXCEPTION 'this invitation is no longer active' USING ERRCODE = 'check_violation'; END IF;
  IF p_action = 'cancel' THEN
    IF p_account <> v.from_id THEN RAISE EXCEPTION 'only the sender can cancel' USING ERRCODE = 'insufficient_privilege'; END IF;
    UPDATE pulse_invitations SET status = 'cancelled', responded_at = now() WHERE id = p_invitation;
    RETURN NULL;
  END IF;
  IF p_account <> v.to_id THEN RAISE EXCEPTION 'only the invited member can respond' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF p_action = 'decline' THEN
    UPDATE pulse_invitations SET status = 'declined', responded_at = now() WHERE id = p_invitation;
    RETURN NULL;
  END IF;
  IF p_action <> 'accept' THEN RAISE EXCEPTION 'unknown action' USING ERRCODE = 'check_violation'; END IF;
  IF _pulse_blocked(v.from_id, v.to_id) THEN RAISE EXCEPTION 'this invitation is no longer active' USING ERRCODE = 'check_violation'; END IF;
  UPDATE pulse_invitations SET status = 'accepted', responded_at = now() WHERE id = p_invitation;
  INSERT INTO pulse_moments (invitation_id) VALUES (p_invitation) RETURNING id INTO v_moment;
  INSERT INTO pulse_moment_members (moment_id, account_id) VALUES (v_moment, v.from_id), (v_moment, v.to_id); -- unique index: one Moment each
  UPDATE pulse_invitations SET status = 'cancelled', responded_at = now()
   WHERE status = 'pending' AND (from_id IN (v.from_id, v.to_id) OR to_id IN (v.from_id, v.to_id));
  INSERT INTO notifications (account_id, kind) VALUES (v.from_id, 'pulse_update');
  RETURN v_moment;
END;
$$ LANGUAGE plpgsql;

CREATE FUNCTION _pulse_lock(p_moment uuid, p_account uuid) RETURNS pulse_moments AS $$
DECLARE v pulse_moments;
BEGIN
  PERFORM pulse_tick();
  SELECT * INTO v FROM pulse_moments WHERE id = p_moment FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM pulse_moment_members WHERE moment_id = p_moment AND account_id = p_account) THEN
    RAISE EXCEPTION 'Moment not found' USING ERRCODE = 'no_data_found';
  END IF;
  IF v.status = 'closed' THEN RAISE EXCEPTION 'this Moment has closed' USING ERRCODE = 'check_violation'; END IF;
  RETURN v;
END;
$$ LANGUAGE plpgsql;

CREATE FUNCTION pulse_send(p_moment uuid, p_sender uuid, p_body text) RETURNS uuid AS $$
DECLARE v pulse_moments := _pulse_lock(p_moment, p_sender); v_id uuid;
BEGIN
  IF v.status <> 'active' OR v.ends_at <= now() THEN RAISE EXCEPTION 'your time together has ended' USING ERRCODE = 'check_violation'; END IF;
  INSERT INTO pulse_messages (moment_id, sender_id, body) VALUES (p_moment, p_sender, btrim(p_body)) RETURNING id INTO v_id;
  RETURN v_id;
END;
$$ LANGUAGE plpgsql;

-- action: request | accept | decline. Both must agree; at most two extensions of 15 minutes.
CREATE FUNCTION pulse_extension(p_moment uuid, p_account uuid, p_action text) RETURNS timestamptz AS $$
DECLARE v pulse_moments := _pulse_lock(p_moment, p_account);
BEGIN
  IF v.status <> 'active' THEN RAISE EXCEPTION 'your time together has ended' USING ERRCODE = 'check_violation'; END IF;
  IF p_action = 'request' THEN
    IF v.extensions >= 2 THEN RAISE EXCEPTION 'this Moment cannot be extended again' USING ERRCODE = 'check_violation'; END IF;
    UPDATE pulse_moments SET extension_requested_by = p_account WHERE id = p_moment;
  ELSIF p_action IN ('accept', 'decline') THEN
    IF v.extension_requested_by IS NULL OR v.extension_requested_by = p_account THEN
      RAISE EXCEPTION 'there is no request to answer' USING ERRCODE = 'check_violation';
    END IF;
    UPDATE pulse_moments SET extension_requested_by = NULL,
           ends_at = CASE WHEN p_action = 'accept' THEN ends_at + interval '15 minutes' ELSE ends_at END,
           extensions = CASE WHEN p_action = 'accept' THEN extensions + 1 ELSE extensions END
     WHERE id = p_moment;
  ELSE
    RAISE EXCEPTION 'unknown action' USING ERRCODE = 'check_violation';
  END IF;
  RETURN (SELECT ends_at FROM pulse_moments WHERE id = p_moment);
END;
$$ LANGUAGE plpgsql;

CREATE FUNCTION pulse_finish(p_moment uuid, p_account uuid) RETURNS void AS $$
DECLARE v pulse_moments := _pulse_lock(p_moment, p_account);
BEGIN
  UPDATE pulse_moments SET status = 'deciding', extension_requested_by = NULL WHERE id = p_moment AND status = 'active';
END;
$$ LANGUAGE plpgsql;

CREATE FUNCTION _pulse_close(p_moment uuid, p_outcome text) RETURNS void AS $$
BEGIN
  UPDATE pulse_moments SET status = 'closed', outcome = p_outcome, closed_at = now(), extension_requested_by = NULL WHERE id = p_moment;
  UPDATE pulse_moment_members SET is_active = false WHERE moment_id = p_moment;
END;
$$ LANGUAGE plpgsql;

-- Leaving or blocking ends the Moment at once for both members.
CREATE FUNCTION pulse_leave(p_moment uuid, p_account uuid, p_block boolean DEFAULT false) RETURNS void AS $$
DECLARE v pulse_moments := _pulse_lock(p_moment, p_account); v_other uuid;
BEGIN
  SELECT account_id INTO v_other FROM pulse_moment_members WHERE moment_id = p_moment AND account_id <> p_account;
  IF p_block THEN
    INSERT INTO blocks (blocker_id, blocked_id) VALUES (p_account, v_other) ON CONFLICT DO NOTHING;
    DELETE FROM pulse_saved WHERE (account_id = p_account AND other_id = v_other) OR (account_id = v_other AND other_id = p_account);
  END IF;
  PERFORM _pulse_close(p_moment, CASE WHEN p_block THEN 'blocked' ELSE 'left' END);
  -- The leaver has already seen their outcome; the other member sees a gentle close.
  UPDATE pulse_moment_members SET outcome_seen = true WHERE moment_id = p_moment AND account_id = p_account;
  INSERT INTO notifications (account_id, kind) VALUES (v_other, 'pulse_update');
END;
$$ LANGUAGE plpgsql;

-- Independent, private closing decision. Returns the outcome once both have chosen, otherwise NULL.
-- Only mutual choices are ever revealed: leave+anything → closed; again/romantic mixed → again;
-- romantic+romantic → romantic_pending (the API then checks eligibility and may call create_match).
CREATE FUNCTION pulse_decide(p_moment uuid, p_account uuid, p_choice text) RETURNS text AS $$
DECLARE v pulse_moments := _pulse_lock(p_moment, p_account); v_choices text[]; v_outcome text; a uuid; b uuid;
BEGIN
  IF v.status <> 'deciding' THEN RAISE EXCEPTION 'finish your Moment first' USING ERRCODE = 'check_violation'; END IF;
  IF p_choice NOT IN ('leave', 'again', 'romantic') THEN RAISE EXCEPTION 'unknown choice' USING ERRCODE = 'check_violation'; END IF;
  UPDATE pulse_moment_members SET choice = p_choice WHERE moment_id = p_moment AND account_id = p_account AND choice IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'you have already chosen' USING ERRCODE = 'check_violation'; END IF;
  SELECT array_agg(choice ORDER BY account_id) INTO v_choices FROM pulse_moment_members WHERE moment_id = p_moment AND choice IS NOT NULL;
  IF cardinality(v_choices) < 2 THEN RETURN NULL; END IF;
  v_outcome := CASE WHEN 'leave' = ANY (v_choices) THEN 'closed'
                    WHEN v_choices = ARRAY['romantic', 'romantic'] THEN 'romantic_pending'
                    ELSE 'again' END;
  SELECT min(account_id::text)::uuid, max(account_id::text)::uuid INTO a, b FROM pulse_moment_members WHERE moment_id = p_moment;
  IF v_outcome IN ('again', 'romantic_pending') THEN
    INSERT INTO pulse_saved (account_id, other_id) VALUES (a, b), (b, a) ON CONFLICT DO NOTHING;
  END IF;
  PERFORM _pulse_close(p_moment, v_outcome);
  INSERT INTO notifications (account_id, kind) SELECT account_id, 'pulse_update' FROM pulse_moment_members WHERE moment_id = p_moment;
  RETURN v_outcome;
END;
$$ LANGUAGE plpgsql;
