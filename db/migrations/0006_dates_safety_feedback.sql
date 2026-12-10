-- 0006: Phase 3 — date coordination, meeting codes, safety check-ins and alerts, feedback moderation,
-- profile reveal and ending a connection, and lock-screen-safe notifications.

-- Trusted contact (blueprint §7.1, proposed): receives date time and venue only, never the other member's identity.
CREATE TABLE trusted_contacts (
  account_id  uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  phone       text CHECK (phone ~ '^\+?[0-9 ()-]{7,20}$'),
  email       text CHECK (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reachable CHECK (phone IS NOT NULL OR email IS NOT NULL)
);

-- Each member's availability for the date. Staff schedulers see this and the general area only.
CREATE TABLE date_availability (
  match_id      uuid NOT NULL,
  account_id    uuid NOT NULL,
  windows       jsonb NOT NULL CHECK (jsonb_typeof(windows) = 'array' AND jsonb_array_length(windows) BETWEEN 1 AND 10),
  budget        text NOT NULL CHECK (budget IN ('low', 'medium', 'high')),
  general_area  text NOT NULL CHECK (char_length(general_area) BETWEEN 2 AND 80),
  submitted_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, account_id),
  FOREIGN KEY (match_id, account_id) REFERENCES match_participants(match_id, account_id)
);

CREATE TABLE date_plans (
  match_id      uuid PRIMARY KEY REFERENCES matches(id) ON DELETE CASCADE,
  venue_name    text NOT NULL CHECK (char_length(venue_name) BETWEEN 2 AND 120),
  venue_address text NOT NULL CHECK (char_length(venue_address) BETWEEN 5 AND 200),
  activity      text NOT NULL CHECK (char_length(activity) BETWEEN 2 AND 80),
  booking_name  text NOT NULL CHECK (char_length(booking_name) BETWEEN 2 AND 60), -- neutral name held by EverVow
  starts_at     timestamptz NOT NULL,
  ends_at       timestamptz NOT NULL,
  status        text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'confirmed', 'completed')),
  proposed_by   uuid REFERENCES accounts(id) ON DELETE SET NULL,
  proposed_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sensible_length CHECK (ends_at > starts_at AND ends_at - starts_at <= interval '6 hours')
);

CREATE TABLE date_responses (
  match_id     uuid NOT NULL,
  account_id   uuid NOT NULL,
  response     text NOT NULL CHECK (response IN ('confirm', 'cannot_attend')),
  responded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, account_id),
  FOREIGN KEY (match_id, account_id) REFERENCES match_participants(match_id, account_id)
);

-- One-time meeting codes (blueprint §2.5, proposed). Each member is shown their own code and enters the other's
-- on arrival, confirming they have met the right, verified person. Deleted once the date is over.
CREATE TABLE meeting_codes (
  match_id     uuid NOT NULL,
  account_id   uuid NOT NULL,          -- owner of the code
  code         text NOT NULL CHECK (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  confirmed_by_other_at timestamptz,
  PRIMARY KEY (match_id, account_id),
  FOREIGN KEY (match_id, account_id) REFERENCES match_participants(match_id, account_id)
);

CREATE TABLE check_ins (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  match_id    uuid NOT NULL,
  account_id  uuid NOT NULL,
  kind        text NOT NULL CHECK (kind IN ('arrived', 'mid_date_ok', 'safe', 'emergency')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (match_id, account_id) REFERENCES match_participants(match_id, account_id)
);

-- Safety queue. Retained after account deletion.
CREATE TABLE safety_alerts (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id     uuid REFERENCES matches(id) ON DELETE SET NULL,
  account_id   uuid REFERENCES accounts(id) ON DELETE SET NULL,  -- member the alert concerns
  kind         text NOT NULL CHECK (kind IN ('emergency', 'missed_check_in', 'report', 'feedback_concern', 'code_mismatch')),
  priority     text NOT NULL CHECK (priority IN ('urgent', 'high', 'normal')),
  status       text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'resolved')),
  notes        text CHECK (char_length(notes) <= 4000),
  created_at   timestamptz NOT NULL DEFAULT now(),
  resolved_by  uuid REFERENCES accounts(id) ON DELETE SET NULL,
  resolved_at  timestamptz
);
CREATE INDEX safety_alerts_open_idx ON safety_alerts (priority, created_at) WHERE status <> 'resolved';
CREATE UNIQUE INDEX one_missed_check_in_alert ON safety_alerts (match_id, account_id) WHERE kind = 'missed_check_in';

-- Respectful closure feedback (blueprint §3). Preset categories are delivered at once; free text waits for review.
CREATE TABLE feedback (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id      uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  author_id     uuid REFERENCES accounts(id) ON DELETE SET NULL,
  recipient_id  uuid REFERENCES accounts(id) ON DELETE CASCADE,
  stage         match_stage NOT NULL CHECK (stage IN ('first_date_decision', 'post_date_decision')),
  category      text NOT NULL CHECK (category IN ('different_relationship_goals', 'different_values', 'different_family_plans', 'no_connection', 'prefer_not_to_say')),
  free_text     text CHECK (char_length(free_text) BETWEEN 1 AND 600),
  text_status   text CHECK (text_status IN ('pending_review', 'approved', 'rejected', 'routed_to_safety')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  reviewed_by   uuid REFERENCES accounts(id) ON DELETE SET NULL,
  reviewed_at   timestamptz,
  UNIQUE (match_id, author_id),
  CONSTRAINT text_needs_status CHECK ((free_text IS NULL) = (text_status IS NULL))
);

-- Notifications carry a kind only. Clients render neutral wording (e.g., "You have an update on Unveiled"),
-- so nothing sensitive appears on lock screens or shared devices.
CREATE TABLE notifications (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id  uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('match_offered', 'match_update', 'date_proposed', 'date_confirmed',
                                            'date_changed', 'decision_open', 'unveiled', 'feedback_received', 'match_closed')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  read_at     timestamptz
);
CREATE INDEX notifications_unread_idx ON notifications (account_id) WHERE read_at IS NULL;

-- Helpers ---------------------------------------------------------------------------------------------------

CREATE FUNCTION _notify_match(p_match uuid, p_kind text) RETURNS void AS $$
  INSERT INTO notifications (account_id, kind) SELECT account_id, p_kind FROM match_participants WHERE match_id = p_match;
$$ LANGUAGE sql;

-- Closing a match now also revokes any revealed profile access and removes meeting codes.
CREATE OR REPLACE FUNCTION _close(p_match uuid, p_reason text) RETURNS void AS $$
BEGIN
  UPDATE matches SET stage = 'closed', stage_deadline = NULL, closed_at = now(), close_reason = p_reason
   WHERE id = p_match;
  UPDATE profile_access_grants SET revoked_at = now() WHERE match_id = p_match AND revoked_at IS NULL;
  DELETE FROM meeting_codes WHERE match_id = p_match;
  UPDATE accounts SET matching_eligible_since = now()
   WHERE id IN (SELECT account_id FROM match_participants WHERE match_id = p_match) AND status = 'active';
  PERFORM _notify_match(p_match, 'match_closed');
END;
$$ LANGUAGE plpgsql;

CREATE FUNCTION _new_meeting_code() RETURNS text AS $$
  -- 6 characters from an unambiguous alphabet (no 0/O, 1/I).
  SELECT string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + (get_byte(b, i) % 32), 1), '')
    FROM (SELECT decode(replace(gen_random_uuid()::text, '-', ''), 'hex') AS b) s, generate_series(0, 5) i;
$$ LANGUAGE sql VOLATILE;

-- Member: availability ----------------------------------------------------------------------------------------

CREATE FUNCTION submit_availability(p_match uuid, p_account uuid, p_windows jsonb, p_budget text, p_area text) RETURNS void AS $$
BEGIN
  IF _lock_for_participant(p_match, p_account) <> 'date_scheduling' THEN
    RAISE EXCEPTION 'availability can only be shared while your date is being arranged' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO date_availability (match_id, account_id, windows, budget, general_area)
  VALUES (p_match, p_account, p_windows, p_budget, p_area)
  ON CONFLICT (match_id, account_id) DO UPDATE
    SET windows = EXCLUDED.windows, budget = EXCLUDED.budget, general_area = EXCLUDED.general_area, submitted_at = now();
  PERFORM _audit(p_account, 'date:availability_submitted', p_match);
END;
$$ LANGUAGE plpgsql;

-- Staff: propose a date ---------------------------------------------------------------------------------------

CREATE FUNCTION propose_date(p_match uuid, p_staff uuid, p_venue text, p_address text, p_activity text,
                             p_booking_name text, p_starts timestamptz, p_ends timestamptz) RETURNS void AS $$
DECLARE v_stage match_stage;
BEGIN
  SELECT stage INTO v_stage FROM matches WHERE id = p_match FOR UPDATE;
  IF v_stage IS DISTINCT FROM 'date_scheduling' THEN
    RAISE EXCEPTION 'this match is not waiting for a date' USING ERRCODE = 'check_violation';
  END IF;
  IF (SELECT count(*) FROM date_availability WHERE match_id = p_match) < 2 THEN
    RAISE EXCEPTION 'both members must share availability first' USING ERRCODE = 'check_violation';
  END IF;
  IF p_starts < now() + interval '12 hours' THEN
    RAISE EXCEPTION 'dates must be proposed at least 12 hours ahead' USING ERRCODE = 'check_violation';
  END IF;
  DELETE FROM date_responses WHERE match_id = p_match;
  INSERT INTO date_plans (match_id, venue_name, venue_address, activity, booking_name, starts_at, ends_at, proposed_by)
  VALUES (p_match, p_venue, p_address, p_activity, p_booking_name, p_starts, p_ends, p_staff)
  ON CONFLICT (match_id) DO UPDATE SET venue_name = EXCLUDED.venue_name, venue_address = EXCLUDED.venue_address,
    activity = EXCLUDED.activity, booking_name = EXCLUDED.booking_name, starts_at = EXCLUDED.starts_at,
    ends_at = EXCLUDED.ends_at, status = 'proposed', proposed_by = EXCLUDED.proposed_by, proposed_at = now();
  PERFORM _audit(p_staff, 'date:proposed', p_match);
  PERFORM _notify_match(p_match, 'date_proposed');
END;
$$ LANGUAGE plpgsql;

-- Member: confirm or decline the proposed date. Both confirming schedules it and issues meeting codes.
CREATE FUNCTION respond_to_date(p_match uuid, p_account uuid, p_response text) RETURNS match_stage AS $$
DECLARE v_confirms int;
BEGIN
  IF _lock_for_participant(p_match, p_account) <> 'date_scheduling' THEN
    RAISE EXCEPTION 'there is no date waiting for your reply' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM date_plans WHERE match_id = p_match AND status = 'proposed') THEN
    RAISE EXCEPTION 'there is no date waiting for your reply' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO date_responses (match_id, account_id, response) VALUES (p_match, p_account, p_response)
  ON CONFLICT (match_id, account_id) DO UPDATE SET response = EXCLUDED.response, responded_at = now();
  PERFORM _audit(p_account, 'date:responded', p_match, jsonb_build_object('response', p_response));

  IF p_response = 'cannot_attend' THEN
    -- Back to the scheduler; the other member is told only that the plan is changing.
    PERFORM _notify_match(p_match, 'date_changed');
    RETURN 'date_scheduling';
  END IF;

  SELECT count(*) INTO v_confirms FROM date_responses WHERE match_id = p_match AND response = 'confirm';
  IF v_confirms < 2 THEN RETURN 'date_scheduling'; END IF;

  UPDATE date_plans SET status = 'confirmed' WHERE match_id = p_match;
  PERFORM _advance(p_match, 'date_scheduled');
  INSERT INTO meeting_codes (match_id, account_id, code)
    SELECT p_match, account_id, _new_meeting_code() FROM match_participants WHERE match_id = p_match;
  PERFORM _notify_match(p_match, 'date_confirmed');
  RETURN 'date_scheduled';
END;
$$ LANGUAGE plpgsql;

-- Member: cancel a confirmed date to reschedule (withdrawal remains available separately).
CREATE FUNCTION cancel_date(p_match uuid, p_account uuid) RETURNS void AS $$
BEGIN
  IF _lock_for_participant(p_match, p_account) <> 'date_scheduled' THEN
    RAISE EXCEPTION 'there is no confirmed date to cancel' USING ERRCODE = 'check_violation';
  END IF;
  DELETE FROM meeting_codes WHERE match_id = p_match;
  DELETE FROM date_responses WHERE match_id = p_match;
  UPDATE date_plans SET status = 'proposed' WHERE match_id = p_match;
  PERFORM _advance(p_match, 'date_scheduling');
  PERFORM _audit(p_account, 'date:cancelled', p_match);
  PERFORM _notify_match(p_match, 'date_changed');
END;
$$ LANGUAGE plpgsql;

-- Member: enter the other member's meeting code on arrival. Codes work from 1 hour before the start to the end.
-- A wrong code raises a safety alert after three attempts (recorded via check_ins-style audit).
CREATE FUNCTION confirm_meeting_code(p_match uuid, p_account uuid, p_code text) RETURNS boolean AS $$
DECLARE v_plan date_plans; v_ok boolean; v_fails int;
BEGIN
  IF _lock_for_participant(p_match, p_account) <> 'date_scheduled' THEN
    RAISE EXCEPTION 'there is no confirmed date' USING ERRCODE = 'check_violation';
  END IF;
  SELECT * INTO v_plan FROM date_plans WHERE match_id = p_match;
  IF now() < v_plan.starts_at - interval '1 hour' OR now() > v_plan.ends_at THEN
    RAISE EXCEPTION 'meeting codes only work around the time of your date' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE meeting_codes SET confirmed_by_other_at = coalesce(confirmed_by_other_at, now())
   WHERE match_id = p_match AND account_id = _other_participant(p_match, p_account) AND code = upper(trim(p_code))
   RETURNING true INTO v_ok;
  IF v_ok THEN
    PERFORM _audit(p_account, 'date:code_confirmed', p_match);
    RETURN true;
  END IF;
  PERFORM _audit(p_account, 'date:code_mismatch', p_match);
  SELECT count(*) INTO v_fails FROM audit_events
   WHERE subject_id = p_match::text AND actor_id = p_account AND action = 'date:code_mismatch';
  IF v_fails = 3 THEN
    INSERT INTO safety_alerts (match_id, account_id, kind, priority, notes)
    VALUES (p_match, p_account, 'code_mismatch', 'high', 'Member could not confirm the other person''s meeting code three times.');
  END IF;
  RETURN false;
END;
$$ LANGUAGE plpgsql;

-- Member: safety check-ins. 'emergency' raises an urgent alert immediately.
CREATE FUNCTION check_in(p_match uuid, p_account uuid, p_kind text) RETURNS void AS $$
BEGIN
  IF _lock_for_participant(p_match, p_account) NOT IN ('date_scheduled', 'post_date_decision') THEN
    RAISE EXCEPTION 'check-ins are for your date' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO check_ins (match_id, account_id, kind) VALUES (p_match, p_account, p_kind);
  IF p_kind = 'emergency' THEN
    INSERT INTO safety_alerts (match_id, account_id, kind, priority) VALUES (p_match, p_account, 'emergency', 'urgent');
  END IF;
  PERFORM _audit(p_account, 'date:check_in', p_match, jsonb_build_object('kind', p_kind));
END;
$$ LANGUAGE plpgsql;

-- Job: after each confirmed date —
--   1 hour after the end, raise a missed-check-in alert for anyone who has not confirmed they are safe;
--   3 hours after the end, open the post-date decision (members decide privately, apart from each other).
CREATE FUNCTION process_dates() RETURNS jsonb AS $$
DECLARE r record; v_alerts int := 0; v_opened int := 0; v_n int;
BEGIN
  FOR r IN SELECT m.id, p.ends_at FROM matches m JOIN date_plans p ON p.match_id = m.id
            WHERE m.stage = 'date_scheduled' AND p.status = 'confirmed' AND p.ends_at < now() - interval '1 hour'
            FOR UPDATE OF m SKIP LOCKED LOOP
    INSERT INTO safety_alerts (match_id, account_id, kind, priority, notes)
      SELECT r.id, mp.account_id, 'missed_check_in', 'high', 'No "I''m safe" check-in within an hour of the date ending.'
        FROM match_participants mp
       WHERE mp.match_id = r.id
         AND NOT EXISTS (SELECT 1 FROM check_ins c WHERE c.match_id = r.id AND c.account_id = mp.account_id AND c.kind = 'safe')
      ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_alerts := v_alerts + v_n;
    IF r.ends_at < now() - interval '3 hours' THEN
      UPDATE date_plans SET status = 'completed' WHERE match_id = r.id;
      DELETE FROM meeting_codes WHERE match_id = r.id;
      PERFORM _advance(r.id, 'post_date_decision');
      PERFORM _notify_match(r.id, 'decision_open');
      PERFORM _audit(NULL, 'date:completed', r.id);
      v_opened := v_opened + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('missed_check_in_alerts', v_alerts, 'decisions_opened', v_opened);
END;
$$ LANGUAGE plpgsql;

-- Feedback -----------------------------------------------------------------------------------------------------

-- Only a member who declined at a date decision may leave feedback, once, for that match.
CREATE FUNCTION give_feedback(p_match uuid, p_author uuid, p_category text, p_text text) RETURNS text AS $$
DECLARE v_stage match_stage; v_recipient uuid;
BEGIN
  SELECT stage INTO v_stage FROM stage_decisions
   WHERE match_id = p_match AND account_id = p_author AND decision = 'no'
     AND stage IN ('first_date_decision', 'post_date_decision');
  IF v_stage IS NULL THEN
    RAISE EXCEPTION 'feedback can only follow a date decision you declined' USING ERRCODE = 'check_violation';
  END IF;
  v_recipient := _other_participant(p_match, p_author);
  -- Never send feedback to someone who blocked the author or whom the author blocked.
  IF EXISTS (SELECT 1 FROM blocks WHERE (blocker_id = p_author AND blocked_id = v_recipient)
                                   OR (blocker_id = v_recipient AND blocked_id = p_author)) THEN
    RETURN 'not_sent';
  END IF;
  INSERT INTO feedback (match_id, author_id, recipient_id, stage, category, free_text, text_status)
  VALUES (p_match, p_author, v_recipient, v_stage, p_category, nullif(trim(p_text), ''),
          CASE WHEN nullif(trim(p_text), '') IS NULL THEN NULL ELSE 'pending_review' END);
  IF p_category <> 'prefer_not_to_say' THEN
    INSERT INTO notifications (account_id, kind) VALUES (v_recipient, 'feedback_received');
  END IF;
  PERFORM _audit(p_author, 'feedback:given', p_match);
  RETURN CASE WHEN nullif(trim(p_text), '') IS NULL THEN 'delivered' ELSE 'category_delivered_text_in_review' END;
END;
$$ LANGUAGE plpgsql;

CREATE FUNCTION moderate_feedback(p_feedback uuid, p_staff uuid, p_action text) RETURNS void AS $$
DECLARE v_match uuid; v_author uuid;
BEGIN
  IF p_action NOT IN ('approved', 'rejected', 'routed_to_safety') THEN
    RAISE EXCEPTION 'unknown moderation action' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE feedback SET text_status = p_action, reviewed_by = p_staff, reviewed_at = now()
   WHERE id = p_feedback AND text_status = 'pending_review'
   RETURNING match_id, author_id INTO v_match, v_author;
  IF v_match IS NULL THEN
    RAISE EXCEPTION 'this feedback is not waiting for review' USING ERRCODE = 'check_violation';
  END IF;
  IF p_action = 'routed_to_safety' THEN
    INSERT INTO safety_alerts (match_id, account_id, kind, priority, notes)
    VALUES (v_match, v_author, 'feedback_concern', 'high', 'Feedback text describes a possible safety concern; offer the author the reporting path.');
  END IF;
  PERFORM _audit(p_staff, 'feedback:' || p_action, v_match);
END;
$$ LANGUAGE plpgsql;

-- Ending a revealed connection (blueprint §2.7, §2.8 proposed): either member, any time; access revoked for both.
CREATE FUNCTION end_connection(p_match uuid, p_account uuid) RETURNS void AS $$
BEGIN
  IF _lock_for_participant(p_match, p_account) NOT IN ('unveiled', 'relationship') THEN
    RAISE EXCEPTION 'there is no revealed connection to end' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM _close(p_match, 'ended');
  PERFORM _audit(p_account, 'match:ended', p_match);
END;
$$ LANGUAGE plpgsql;

-- Notify on unveiling and on new offers (wrap existing functions' outcomes via triggers on stage changes).
CREATE FUNCTION notify_on_stage_change() RETURNS trigger AS $$
BEGIN
  IF NEW.stage = OLD.stage THEN RETURN NEW; END IF;
  IF NEW.stage = 'unveiled' THEN PERFORM _notify_match(NEW.id, 'unveiled');
  ELSIF NEW.stage IN ('love_letters', 'first_date_decision', 'date_scheduling') THEN PERFORM _notify_match(NEW.id, 'match_update');
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER matches_notify_stage
  AFTER UPDATE OF stage ON matches
  FOR EACH ROW EXECUTE FUNCTION notify_on_stage_change();

CREATE FUNCTION notify_on_offer() RETURNS trigger AS $$
BEGIN
  INSERT INTO notifications (account_id, kind) VALUES (NEW.account_id, 'match_offered');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER match_participants_notify
  AFTER INSERT ON match_participants
  FOR EACH ROW EXECUTE FUNCTION notify_on_offer();
