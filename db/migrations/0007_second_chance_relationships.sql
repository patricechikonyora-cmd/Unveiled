-- 0007: Phase 4 — relationship mode, cooling-off, milestones, success-story consent, EverVow Weddings referrals,
-- and Second Chance (reconnecting with a past match) with limits, expiry, safety restrictions and stage-based resume.

ALTER TYPE staff_role ADD VALUE IF NOT EXISTS 'weddings';  -- EverVow Weddings team: consented referrals only

ALTER TABLE accounts ADD COLUMN matching_paused_until timestamptz;                       -- cooling-off after a relationship ends
ALTER TABLE accounts ADD COLUMN second_chance_notify_while_matched boolean NOT NULL DEFAULT false;
ALTER TABLE matches ADD COLUMN reopened_from uuid REFERENCES matches(id) ON DELETE SET NULL;
ALTER TABLE match_participants ADD COLUMN wants_relationship_mode boolean NOT NULL DEFAULT false;

ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'match_offered', 'match_update', 'date_proposed', 'date_confirmed', 'date_changed', 'decision_open', 'unveiled',
  'feedback_received', 'match_closed', 'second_chance', 'milestone'));

CREATE FUNCTION _is_available(p_account uuid) RETURNS boolean AS $$
  SELECT EXISTS (SELECT 1 FROM accounts WHERE id = p_account AND status = 'active')
     AND NOT EXISTS (SELECT 1 FROM match_participants WHERE account_id = p_account AND is_active);
$$ LANGUAGE sql STABLE;

-- Relationship mode -------------------------------------------------------------------------------------------

-- Both members must ask; matching then stays paused for both until either leaves.
CREATE FUNCTION request_relationship_mode(p_match uuid, p_account uuid) RETURNS match_stage AS $$
BEGIN
  IF _lock_for_participant(p_match, p_account) <> 'unveiled' THEN
    RAISE EXCEPTION 'relationship mode is available after you are unveiled' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE match_participants SET wants_relationship_mode = true WHERE match_id = p_match AND account_id = p_account;
  PERFORM _audit(p_account, 'relationship:requested', p_match);
  IF (SELECT count(*) FROM match_participants WHERE match_id = p_match AND wants_relationship_mode) = 2 THEN
    PERFORM _advance(p_match, 'relationship');
    PERFORM _notify_match(p_match, 'match_update');
    RETURN 'relationship';
  END IF;
  RETURN 'unveiled';
END;
$$ LANGUAGE plpgsql;

-- Either member can end alone (proposed). Ending a relationship starts a 7-day cooling-off before new matches;
-- a member can choose to resume sooner.
CREATE OR REPLACE FUNCTION end_connection(p_match uuid, p_account uuid) RETURNS void AS $$
DECLARE v_stage match_stage := _lock_for_participant(p_match, p_account);
BEGIN
  IF v_stage NOT IN ('unveiled', 'relationship') THEN
    RAISE EXCEPTION 'there is no revealed connection to end' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM _close(p_match, 'ended');
  IF v_stage = 'relationship' THEN
    UPDATE accounts SET matching_paused_until = now() + interval '7 days'
     WHERE id IN (SELECT account_id FROM match_participants WHERE match_id = p_match);
  END IF;
  -- Ending withdraws any pending wedding referral and success-story consent.
  UPDATE wedding_consents SET withdrawn_at = now() WHERE match_id = p_match AND withdrawn_at IS NULL;
  UPDATE wedding_referrals SET status = 'withdrawn' WHERE match_id = p_match AND status <> 'withdrawn';
  UPDATE story_consents SET withdrawn_at = now() WHERE match_id = p_match AND withdrawn_at IS NULL;
  PERFORM _audit(p_account, 'match:ended', p_match);
END;
$$ LANGUAGE plpgsql;

-- Milestones (blueprint §2.9): proposed by one, confirmed by the other before it counts. Private by default.
CREATE TABLE milestones (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id      uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  kind          text NOT NULL CHECK (kind IN ('exclusive', 'engaged', 'married', 'anniversary', 'other')),
  occurred_on   date NOT NULL,
  note          text CHECK (char_length(note) <= 500),
  proposed_by   uuid REFERENCES accounts(id) ON DELETE SET NULL,
  confirmed_by  uuid REFERENCES accounts(id) ON DELETE SET NULL,
  confirmed_at  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT confirmed_consistent CHECK ((confirmed_by IS NULL) = (confirmed_at IS NULL)),
  CONSTRAINT confirmer_differs CHECK (confirmed_by IS NULL OR confirmed_by <> proposed_by)
);
CREATE UNIQUE INDEX one_engagement_one_marriage ON milestones (match_id, kind) WHERE kind IN ('exclusive', 'engaged', 'married');

CREATE FUNCTION propose_milestone(p_match uuid, p_account uuid, p_kind text, p_on date, p_note text) RETURNS uuid AS $$
DECLARE v_id uuid;
BEGIN
  IF _lock_for_participant(p_match, p_account) NOT IN ('unveiled', 'relationship') THEN
    RAISE EXCEPTION 'milestones can be recorded once you are unveiled' USING ERRCODE = 'check_violation';
  END IF;
  IF p_on > current_date + 1 THEN  -- one day of leeway for members in time zones ahead of the server
    RAISE EXCEPTION 'milestones cannot be in the future' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO milestones (match_id, kind, occurred_on, note, proposed_by) VALUES (p_match, p_kind, p_on, nullif(trim(p_note), ''), p_account)
  RETURNING id INTO v_id;
  INSERT INTO notifications (account_id, kind) VALUES (_other_participant(p_match, p_account), 'milestone');
  PERFORM _audit(p_account, 'milestone:proposed', p_match, jsonb_build_object('kind', p_kind));
  RETURN v_id;
END;
$$ LANGUAGE plpgsql;

CREATE FUNCTION confirm_milestone(p_milestone uuid, p_account uuid) RETURNS void AS $$
DECLARE v_match uuid; v_proposer uuid;
BEGIN
  SELECT match_id, proposed_by INTO v_match, v_proposer FROM milestones WHERE id = p_milestone AND confirmed_at IS NULL;
  IF v_match IS NULL THEN RAISE EXCEPTION 'milestone not found' USING ERRCODE = 'no_data_found'; END IF;
  PERFORM _lock_for_participant(v_match, p_account);
  IF v_proposer = p_account THEN
    RAISE EXCEPTION 'your partner needs to confirm this milestone' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE milestones SET confirmed_by = p_account, confirmed_at = now() WHERE id = p_milestone;
  PERFORM _audit(p_account, 'milestone:confirmed', v_match);
END;
$$ LANGUAGE plpgsql;

-- Success-story consent: both must agree; either can withdraw at any time, even after the match has ended.
CREATE TABLE story_consents (
  match_id      uuid NOT NULL,
  account_id    uuid NOT NULL,
  granted_at    timestamptz NOT NULL DEFAULT now(),
  withdrawn_at  timestamptz,
  PRIMARY KEY (match_id, account_id),
  FOREIGN KEY (match_id, account_id) REFERENCES match_participants(match_id, account_id) ON DELETE CASCADE
);

CREATE FUNCTION set_story_consent(p_match uuid, p_account uuid, p_consent boolean) RETURNS boolean AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM match_participants WHERE match_id = p_match AND account_id = p_account) THEN
    RAISE EXCEPTION 'match not found' USING ERRCODE = 'no_data_found';
  END IF;
  IF NOT p_consent THEN
    UPDATE story_consents SET withdrawn_at = now() WHERE match_id = p_match AND account_id = p_account AND withdrawn_at IS NULL;
    PERFORM _audit(p_account, 'story:consent_withdrawn', p_match);
    RETURN false;
  END IF;
  IF (SELECT stage FROM matches WHERE id = p_match) <> 'relationship' THEN
    RAISE EXCEPTION 'stories can be shared while you are in relationship mode' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO story_consents (match_id, account_id) VALUES (p_match, p_account)
  ON CONFLICT (match_id, account_id) DO UPDATE SET granted_at = now(), withdrawn_at = NULL;
  PERFORM _audit(p_account, 'story:consent_granted', p_match);
  RETURN (SELECT count(*) = 2 FROM story_consents WHERE match_id = p_match AND withdrawn_at IS NULL);
END;
$$ LANGUAGE plpgsql;

-- EverVow Weddings referrals: shared only when BOTH members consent; either can withdraw.
CREATE TABLE wedding_consents (
  match_id            uuid NOT NULL,
  account_id          uuid NOT NULL,
  contact_preference  text NOT NULL CHECK (contact_preference IN ('email', 'phone')),
  granted_at          timestamptz NOT NULL DEFAULT now(),
  withdrawn_at        timestamptz,
  PRIMARY KEY (match_id, account_id),
  FOREIGN KEY (match_id, account_id) REFERENCES match_participants(match_id, account_id) ON DELETE CASCADE
);

CREATE TABLE wedding_referrals (
  match_id    uuid PRIMARY KEY REFERENCES matches(id) ON DELETE CASCADE,
  status      text NOT NULL CHECK (status IN ('ready', 'contacted', 'withdrawn')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE FUNCTION set_wedding_consent(p_match uuid, p_account uuid, p_consent boolean, p_pref text) RETURNS text AS $$
BEGIN
  IF NOT p_consent THEN
    IF NOT EXISTS (SELECT 1 FROM match_participants WHERE match_id = p_match AND account_id = p_account) THEN
      RAISE EXCEPTION 'match not found' USING ERRCODE = 'no_data_found';
    END IF;
    UPDATE wedding_consents SET withdrawn_at = now() WHERE match_id = p_match AND account_id = p_account AND withdrawn_at IS NULL;
    UPDATE wedding_referrals SET status = 'withdrawn', updated_at = now() WHERE match_id = p_match;
    PERFORM _audit(p_account, 'weddings:consent_withdrawn', p_match);
    RETURN 'withdrawn';
  END IF;
  IF _lock_for_participant(p_match, p_account) <> 'relationship' THEN
    RAISE EXCEPTION 'EverVow Weddings is available in relationship mode' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO wedding_consents (match_id, account_id, contact_preference) VALUES (p_match, p_account, p_pref)
  ON CONFLICT (match_id, account_id) DO UPDATE SET contact_preference = EXCLUDED.contact_preference, granted_at = now(), withdrawn_at = NULL;
  PERFORM _audit(p_account, 'weddings:consent_granted', p_match);
  IF (SELECT count(*) FROM wedding_consents WHERE match_id = p_match AND withdrawn_at IS NULL) = 2 THEN
    INSERT INTO wedding_referrals (match_id, status) VALUES (p_match, 'ready')
    ON CONFLICT (match_id) DO UPDATE SET status = 'ready', updated_at = now();
    RETURN 'referred';
  END IF;
  RETURN 'waiting_for_partner';
END;
$$ LANGUAGE plpgsql;

-- Second Chance ------------------------------------------------------------------------------------------------

CREATE TABLE retry_requests (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id              uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,   -- the past connection
  requester_id          uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  recipient_id          uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  note                  text CHECK (char_length(note) <= 300),
  status                text NOT NULL DEFAULT 'pending'
                          CHECK (status IN ('pending', 'accepted_waiting', 'reconnected', 'declined', 'expired', 'withdrawn')),
  created_at            timestamptz NOT NULL DEFAULT now(),
  expires_at            timestamptz NOT NULL DEFAULT now() + interval '90 days',
  responded_at          timestamptz,
  recipient_notified_at timestamptz,
  new_match_id          uuid REFERENCES matches(id) ON DELETE SET NULL,
  -- Anti-harassment (blueprint §3): one request per member per past connection, ever. A decline is final.
  UNIQUE (match_id, requester_id)
);

-- Blocked, reported or safety-closed connections can never be reopened through Second Chance.
CREATE FUNCTION _reconnect_restricted(p_match uuid, p_a uuid, p_b uuid) RETURNS boolean AS $$
  SELECT EXISTS (SELECT 1 FROM blocks WHERE (blocker_id = p_a AND blocked_id = p_b) OR (blocker_id = p_b AND blocked_id = p_a))
      OR EXISTS (SELECT 1 FROM reports WHERE (reporter_id = p_a AND reported_id = p_b) OR (reporter_id = p_b AND reported_id = p_a))
      OR EXISTS (SELECT 1 FROM safety_alerts WHERE match_id = p_match AND kind IN ('report', 'emergency', 'feedback_concern', 'code_mismatch'))
      OR EXISTS (SELECT 1 FROM matches WHERE id = p_match AND close_reason = 'safety');
$$ LANGUAGE sql STABLE;

-- Reopens a past connection at the stage the blueprint's resume rules give (§3, proposed):
--   unveiled before            → relationship mode, profile access restored
--   declined after a date      → first-date decision (another date?)
--   declined before a date     → love letters with a fresh allowance
--   closed earlier / expired   → love letters
CREATE FUNCTION _reopen(p_request uuid) RETURNS uuid AS $$
DECLARE r retry_requests; v_old matches; v_stage match_stage; v_new uuid;
BEGIN
  SELECT * INTO r FROM retry_requests WHERE id = p_request FOR UPDATE;
  SELECT * INTO v_old FROM matches WHERE id = r.match_id;
  IF EXISTS (SELECT 1 FROM profile_access_grants WHERE match_id = r.match_id) THEN v_stage := 'relationship';
  ELSIF EXISTS (SELECT 1 FROM stage_decisions WHERE match_id = r.match_id AND stage = 'post_date_decision') THEN v_stage := 'first_date_decision';
  ELSE v_stage := 'love_letters';
  END IF;
  INSERT INTO matches (stage, stage_deadline, introduction, reopened_from)
  VALUES (v_stage, stage_deadline(v_stage), v_old.introduction, v_old.id) RETURNING id INTO v_new;
  -- Participant triggers still enforce: both active, neither in another active match, not blocked.
  INSERT INTO match_participants (match_id, account_id, wants_relationship_mode)
  VALUES (v_new, r.requester_id, v_stage = 'relationship'), (v_new, r.recipient_id, v_stage = 'relationship');
  IF v_stage = 'relationship' THEN
    INSERT INTO profile_access_grants (viewer_id, subject_id, match_id)
    VALUES (r.requester_id, r.recipient_id, v_new), (r.recipient_id, r.requester_id, v_new);
  END IF;
  UPDATE retry_requests SET status = 'reconnected', new_match_id = v_new, responded_at = coalesce(responded_at, now())
   WHERE id = p_request;
  -- A mutual pair of requests reconnects once; close the other side's request too.
  UPDATE retry_requests SET status = 'reconnected', new_match_id = v_new, responded_at = now()
   WHERE match_id = r.match_id AND id <> p_request AND status IN ('pending', 'accepted_waiting');
  UPDATE accounts SET matching_paused_until = NULL WHERE id IN (r.requester_id, r.recipient_id);
  INSERT INTO notifications (account_id, kind) VALUES (r.requester_id, 'second_chance'), (r.recipient_id, 'second_chance');
  PERFORM _audit(NULL, 'second_chance:reconnected', v_new, jsonb_build_object('from', r.match_id, 'stage', v_stage));
  RETURN v_new;
END;
$$ LANGUAGE plpgsql;

-- Returns 'sent' (recipient will see it now), 'held' (recipient unavailable; shown later) or 'reconnected'
-- (the other member had already asked — mutual interest).
CREATE FUNCTION request_second_chance(p_match uuid, p_requester uuid, p_note text) RETURNS text AS $$
DECLARE v_recipient uuid; v_request uuid; v_theirs uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM matches m JOIN match_participants p ON p.match_id = m.id
                  WHERE m.id = p_match AND p.account_id = p_requester AND m.stage = 'closed') THEN
    RAISE EXCEPTION 'past connection not found' USING ERRCODE = 'no_data_found';
  END IF;
  v_recipient := _other_participant(p_match, p_requester);
  IF _reconnect_restricted(p_match, p_requester, v_recipient)
     OR EXISTS (SELECT 1 FROM retry_requests WHERE match_id = p_match AND requester_id = v_recipient AND status = 'declined')
     OR EXISTS (SELECT 1 FROM retry_requests WHERE match_id = p_match AND requester_id = p_requester AND status = 'declined')
     OR EXISTS (SELECT 1 FROM matches WHERE reopened_from = p_match) THEN
    RAISE EXCEPTION 'this connection cannot be reopened' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT _is_available(p_requester) THEN
    RAISE EXCEPTION 'you can ask for a second chance when you are not in a match' USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO retry_requests (match_id, requester_id, recipient_id, note)
  VALUES (p_match, p_requester, v_recipient, nullif(trim(p_note), '')) RETURNING id INTO v_request;
  PERFORM _audit(p_requester, 'second_chance:requested', p_match);

  -- Mutual interest: the other member already asked. Reconnect if they are available.
  SELECT id INTO v_theirs FROM retry_requests WHERE match_id = p_match AND requester_id = v_recipient AND status IN ('pending', 'accepted_waiting');
  IF v_theirs IS NOT NULL THEN
    UPDATE retry_requests SET status = 'accepted_waiting', responded_at = now() WHERE id IN (v_request, v_theirs);
    IF _is_available(v_recipient) THEN
      PERFORM _reopen(v_theirs);
      RETURN 'reconnected';
    END IF;
    RETURN 'held';
  END IF;

  IF _is_available(v_recipient) OR (SELECT second_chance_notify_while_matched FROM accounts WHERE id = v_recipient) THEN
    UPDATE retry_requests SET recipient_notified_at = now() WHERE id = v_request;
    INSERT INTO notifications (account_id, kind) VALUES (v_recipient, 'second_chance');
    RETURN CASE WHEN _is_available(v_recipient) THEN 'sent' ELSE 'held' END;
  END IF;
  RETURN 'held';
END;
$$ LANGUAGE plpgsql;

CREATE FUNCTION respond_second_chance(p_request uuid, p_account uuid, p_action text) RETURNS text AS $$
DECLARE r retry_requests;
BEGIN
  SELECT * INTO r FROM retry_requests WHERE id = p_request FOR UPDATE;
  IF r.id IS NULL OR r.recipient_id <> p_account OR r.recipient_notified_at IS NULL THEN
    RAISE EXCEPTION 'request not found' USING ERRCODE = 'no_data_found';
  END IF;
  IF r.status <> 'pending' OR r.expires_at < now() THEN
    RAISE EXCEPTION 'this request is no longer open' USING ERRCODE = 'check_violation';
  END IF;
  IF p_action = 'decline' THEN
    UPDATE retry_requests SET status = 'declined', responded_at = now() WHERE id = p_request;
    PERFORM _audit(p_account, 'second_chance:declined', r.match_id);
    RETURN 'declined';
  END IF;
  IF p_action <> 'accept' THEN RAISE EXCEPTION 'unknown action' USING ERRCODE = 'check_violation'; END IF;
  IF NOT _is_available(p_account) THEN
    RAISE EXCEPTION 'you can accept when you are not in a match' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE retry_requests SET status = 'accepted_waiting', responded_at = now() WHERE id = p_request;
  PERFORM _audit(p_account, 'second_chance:accepted', r.match_id);
  IF _is_available(r.requester_id) THEN
    PERFORM _reopen(p_request);
    RETURN 'reconnected';
  END IF;
  RETURN 'waiting';  -- reconnects automatically when both are available
END;
$$ LANGUAGE plpgsql;

CREATE FUNCTION withdraw_second_chance(p_request uuid, p_account uuid) RETURNS void AS $$
BEGIN
  UPDATE retry_requests SET status = 'withdrawn', responded_at = now()
   WHERE id = p_request AND requester_id = p_account AND status IN ('pending', 'accepted_waiting');
  IF NOT FOUND THEN RAISE EXCEPTION 'request not found' USING ERRCODE = 'no_data_found'; END IF;
END;
$$ LANGUAGE plpgsql;

-- Job: expire old requests, reconnect accepted pairs who are now both free, deliver held requests.
CREATE FUNCTION process_second_chance() RETURNS jsonb AS $$
DECLARE r record; v_expired int; v_reconnected int := 0; v_delivered int := 0;
BEGIN
  UPDATE retry_requests SET status = 'expired' WHERE status IN ('pending', 'accepted_waiting') AND expires_at < now();
  GET DIAGNOSTICS v_expired = ROW_COUNT;
  FOR r IN SELECT id, requester_id, recipient_id FROM retry_requests WHERE status = 'accepted_waiting' ORDER BY responded_at LOOP
    IF _is_available(r.requester_id) AND _is_available(r.recipient_id)
       AND (SELECT status FROM retry_requests WHERE id = r.id) = 'accepted_waiting' THEN
      PERFORM _reopen(r.id);
      v_reconnected := v_reconnected + 1;
    END IF;
  END LOOP;
  FOR r IN SELECT id, recipient_id FROM retry_requests WHERE status = 'pending' AND recipient_notified_at IS NULL LOOP
    IF _is_available(r.recipient_id) THEN
      UPDATE retry_requests SET recipient_notified_at = now() WHERE id = r.id;
      INSERT INTO notifications (account_id, kind) VALUES (r.recipient_id, 'second_chance');
      v_delivered := v_delivered + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('expired', v_expired, 'reconnected', v_reconnected, 'delivered', v_delivered);
END;
$$ LANGUAGE plpgsql;
