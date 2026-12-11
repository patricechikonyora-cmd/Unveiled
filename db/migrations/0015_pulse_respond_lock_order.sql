-- Fixes a deadlock when two invitations to the same member are accepted at the same moment (found by CI).
CREATE OR REPLACE FUNCTION pulse_respond(p_invitation uuid, p_account uuid, p_action text) RETURNS uuid AS $$
DECLARE v pulse_invitations; v_moment uuid;
BEGIN
  -- Members first, rows second. Every Pulse action takes the two members' locks (in a fixed order) before it
  -- locks any invitation row, so two acceptances involving the same person queue instead of deadlocking.
  SELECT * INTO v FROM pulse_invitations WHERE id = p_invitation;
  IF NOT FOUND OR p_account NOT IN (v.from_id, v.to_id) THEN RAISE EXCEPTION 'invitation not found' USING ERRCODE = 'no_data_found'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('pulse:' || least(v.from_id, v.to_id)::text));
  PERFORM pg_advisory_xact_lock(hashtext('pulse:' || greatest(v.from_id, v.to_id)::text));
  PERFORM pulse_tick();
  SELECT * INTO v FROM pulse_invitations WHERE id = p_invitation FOR UPDATE;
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
  INSERT INTO pulse_moments (invitation_id, pair_key) VALUES (p_invitation, pulse_pair_key(v.from_id, v.to_id)) RETURNING id INTO v_moment;
  INSERT INTO pulse_moment_members (moment_id, account_id) VALUES (v_moment, v.from_id), (v_moment, v.to_id);
  UPDATE pulse_invitations SET status = 'cancelled', responded_at = now()
   WHERE status = 'pending' AND (from_id IN (v.from_id, v.to_id) OR to_id IN (v.from_id, v.to_id));
  INSERT INTO notifications (account_id, kind) VALUES (v.from_id, 'pulse_update');
  RETURN v_moment;
END;
$$ LANGUAGE plpgsql;
