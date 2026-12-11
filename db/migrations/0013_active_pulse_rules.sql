-- 0013: Active Pulse rules (docs/design/active-pulse-reference.html).
--
--  * A Moment lasts up to 15 minutes, with five short messages (≤250 characters) each. No extensions.
--  * Up to three Moments per member in any 24 hours, and no repeat Moment with the same member within 24 hours.
--  * Closing is "Propose a match" or "Leave it here" — proposing is possible during the conversation too,
--    which ends the conversation and asks the other member to decide privately.
--  * People who have had a romantic connection together never meet again in Pulse (Second Chance is the
--    only route back), so Pulse cannot be used to get around a closed connection.

ALTER TABLE pulse_moments ALTER COLUMN ends_at SET DEFAULT now() + interval '15 minutes';
ALTER TABLE pulse_messages ADD CONSTRAINT pulse_messages_short CHECK (char_length(btrim(body)) <= 250) NOT VALID;

-- Members who were ever in a match together.
CREATE FUNCTION _ever_matched(p_a uuid, p_b uuid) RETURNS boolean AS $$
  SELECT EXISTS (SELECT 1 FROM match_participants x JOIN match_participants y ON x.match_id = y.match_id
                  WHERE x.account_id = p_a AND y.account_id = p_b);
$$ LANGUAGE sql STABLE;

CREATE FUNCTION _pulse_moments_today(p_account uuid) RETURNS int AS $$
  SELECT count(*)::int FROM pulse_moment_members mm JOIN pulse_moments m ON m.id = mm.moment_id
   WHERE mm.account_id = p_account AND m.started_at > now() - interval '24 hours';
$$ LANGUAGE sql STABLE;

CREATE FUNCTION _pulse_met_recently(p_a uuid, p_b uuid) RETURNS boolean AS $$
  SELECT EXISTS (SELECT 1 FROM pulse_moment_members x JOIN pulse_moment_members y ON x.moment_id = y.moment_id
                   JOIN pulse_moments m ON m.id = x.moment_id
                  WHERE x.account_id = p_a AND y.account_id = p_b AND m.started_at > now() - interval '24 hours');
$$ LANGUAGE sql STABLE;

-- Shared checks for inviting and accepting.
CREATE FUNCTION _pulse_can_meet(p_a uuid, p_b uuid) RETURNS void AS $$
BEGIN
  IF _pulse_blocked(p_a, p_b) OR _ever_matched(p_a, p_b) THEN
    RAISE EXCEPTION 'this member is not available' USING ERRCODE = 'no_data_found';
  END IF;
  IF _pulse_met_recently(p_a, p_b) THEN
    RAISE EXCEPTION 'you can have another Moment with this member after 24 hours' USING ERRCODE = 'check_violation';
  END IF;
  IF _pulse_moments_today(p_a) >= 3 THEN
    RAISE EXCEPTION 'you have had three Moments in the last 24 hours. Pulse will be ready again soon' USING ERRCODE = 'check_violation';
  END IF;
  IF _pulse_moments_today(p_b) >= 3 THEN
    RAISE EXCEPTION 'this member is not available right now' USING ERRCODE = 'check_violation';
  END IF;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION pulse_invite(p_from uuid, p_to uuid) RETURNS uuid AS $$
DECLARE v_id uuid;
BEGIN
  PERFORM pulse_tick();
  PERFORM pg_advisory_xact_lock(hashtext('pulse:' || least(p_from, p_to)::text));
  PERFORM pg_advisory_xact_lock(hashtext('pulse:' || greatest(p_from, p_to)::text));
  IF NOT EXISTS (SELECT 1 FROM accounts WHERE id = p_from AND status = 'active')
     OR NOT EXISTS (SELECT 1 FROM accounts WHERE id = p_to AND status = 'active') THEN
    RAISE EXCEPTION 'Pulse is open to verified members' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM _pulse_can_meet(p_from, p_to);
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

CREATE OR REPLACE FUNCTION pulse_respond(p_invitation uuid, p_account uuid, p_action text) RETURNS uuid AS $$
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
  PERFORM _pulse_can_meet(v.to_id, v.from_id);
  UPDATE pulse_invitations SET status = 'accepted', responded_at = now() WHERE id = p_invitation;
  INSERT INTO pulse_moments (invitation_id) VALUES (p_invitation) RETURNING id INTO v_moment;
  INSERT INTO pulse_moment_members (moment_id, account_id) VALUES (v_moment, v.from_id), (v_moment, v.to_id);
  UPDATE pulse_invitations SET status = 'cancelled', responded_at = now()
   WHERE status = 'pending' AND (from_id IN (v.from_id, v.to_id) OR to_id IN (v.from_id, v.to_id));
  INSERT INTO notifications (account_id, kind) VALUES (v.from_id, 'pulse_update');
  RETURN v_moment;
END;
$$ LANGUAGE plpgsql;

-- Five short messages each.
CREATE OR REPLACE FUNCTION pulse_send(p_moment uuid, p_sender uuid, p_body text) RETURNS uuid AS $$
DECLARE v pulse_moments := _pulse_lock(p_moment, p_sender); v_id uuid;
BEGIN
  IF v.status <> 'active' OR v.ends_at <= now() THEN RAISE EXCEPTION 'your time together has ended' USING ERRCODE = 'check_violation'; END IF;
  IF char_length(btrim(p_body)) > 250 THEN RAISE EXCEPTION 'keep each message under 250 characters' USING ERRCODE = 'check_violation'; END IF;
  IF (SELECT count(*) FROM pulse_messages WHERE moment_id = p_moment AND sender_id = p_sender) >= 5 THEN
    RAISE EXCEPTION 'your five messages are complete. Leave a little mystery' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO pulse_messages (moment_id, sender_id, body) VALUES (p_moment, p_sender, btrim(p_body)) RETURNING id INTO v_id;
  RETURN v_id;
END;
$$ LANGUAGE plpgsql;

-- Moments are not extended.
CREATE OR REPLACE FUNCTION pulse_extension(p_moment uuid, p_account uuid, p_action text) RETURNS timestamptz AS $$
BEGIN
  RAISE EXCEPTION 'Moments are not extended' USING ERRCODE = 'check_violation';
END;
$$ LANGUAGE plpgsql;

-- Private closing choice: "romantic" (Propose a match) or "leave" (Leave it here). Proposing during the
-- conversation ends it for both and asks the other member to decide. Only a mutual proposal is revealed.
CREATE OR REPLACE FUNCTION pulse_decide(p_moment uuid, p_account uuid, p_choice text) RETURNS text AS $$
DECLARE v pulse_moments := _pulse_lock(p_moment, p_account); v_choices text[]; v_outcome text;
BEGIN
  IF p_choice NOT IN ('leave', 'romantic') THEN RAISE EXCEPTION 'unknown choice' USING ERRCODE = 'check_violation'; END IF;
  IF v.status = 'active' THEN
    UPDATE pulse_moments SET status = 'deciding', extension_requested_by = NULL WHERE id = p_moment;
  END IF;
  UPDATE pulse_moment_members SET choice = p_choice WHERE moment_id = p_moment AND account_id = p_account AND choice IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'you have already chosen' USING ERRCODE = 'check_violation'; END IF;
  -- Leaving needs no answer from the other member.
  IF p_choice = 'leave' THEN
    PERFORM _pulse_close(p_moment, 'closed');
    UPDATE pulse_moment_members SET outcome_seen = true WHERE moment_id = p_moment AND account_id = p_account;
    INSERT INTO notifications (account_id, kind)
      SELECT account_id, 'pulse_update' FROM pulse_moment_members WHERE moment_id = p_moment AND account_id <> p_account;
    RETURN 'closed';
  END IF;
  SELECT array_agg(choice) INTO v_choices FROM pulse_moment_members WHERE moment_id = p_moment AND choice IS NOT NULL;
  IF cardinality(v_choices) < 2 THEN
    INSERT INTO notifications (account_id, kind)
      SELECT account_id, 'pulse_update' FROM pulse_moment_members WHERE moment_id = p_moment AND account_id <> p_account;
    RETURN NULL;
  END IF;
  v_outcome := 'romantic_pending';
  PERFORM _pulse_close(p_moment, v_outcome);
  INSERT INTO notifications (account_id, kind) SELECT account_id, 'pulse_update' FROM pulse_moment_members WHERE moment_id = p_moment;
  RETURN v_outcome;
END;
$$ LANGUAGE plpgsql;
