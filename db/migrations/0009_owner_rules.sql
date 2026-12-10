-- 0009: rules settled by the owner's master product instructions (docs/master-product-instructions.md).
--   §8  Exactly three love-letter questions each; the decision to meet opens only after all six are answered.
--   §10 Date preferences include preferred activity, accessibility and dietary requirements.
--   §13 A connection with a safety report can be reopened only after administrative review.
-- (§9 — a "yes" to meeting is visible to the other person — is applied in the API's match view.)

-- §8: no early exit from love letters. Withdrawal remains available at any time.
CREATE OR REPLACE FUNCTION _maybe_finish_letters(p_match uuid) RETURNS match_stage AS $$
BEGIN
  IF (SELECT count(*) FROM love_letters WHERE match_id = p_match AND answer IS NOT NULL) = 6 THEN
    PERFORM _advance(p_match, 'first_date_decision');
    RETURN 'first_date_decision';
  END IF;
  RETURN 'love_letters';
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION mark_ready_to_decide(p_match uuid, p_account uuid) RETURNS match_stage AS $$
BEGIN
  PERFORM _lock_for_participant(p_match, p_account);
  RAISE EXCEPTION 'you will decide about meeting once you have both asked and answered all three questions'
    USING ERRCODE = 'check_violation';
END;
$$ LANGUAGE plpgsql;

-- §10: richer date preferences.
ALTER TABLE date_availability
  ADD COLUMN preferred_activity text CHECK (preferred_activity IN ('coffee', 'lunch', 'dinner', 'picnic', 'museum', 'open')),
  ADD COLUMN accessibility_needs text CHECK (char_length(accessibility_needs) <= 300),
  ADD COLUMN dietary_needs text CHECK (char_length(dietary_needs) <= 300);

CREATE FUNCTION submit_date_preferences(p_match uuid, p_account uuid, p_windows jsonb, p_budget text, p_area text,
                                        p_activity text, p_access text, p_diet text) RETURNS void AS $$
BEGIN
  PERFORM submit_availability(p_match, p_account, p_windows, p_budget, p_area);
  UPDATE date_availability
     SET preferred_activity = p_activity, accessibility_needs = nullif(trim(p_access), ''), dietary_needs = nullif(trim(p_diet), '')
   WHERE match_id = p_match AND account_id = p_account;
END;
$$ LANGUAGE plpgsql;

-- §13: safety review before a reported connection can be offered for a second chance.
CREATE TABLE second_chance_clearances (
  match_id    uuid PRIMARY KEY REFERENCES matches(id) ON DELETE CASCADE,
  cleared_by  uuid REFERENCES accounts(id) ON DELETE SET NULL,
  notes       text NOT NULL CHECK (char_length(notes) BETWEEN 5 AND 2000),
  cleared_at  timestamptz NOT NULL DEFAULT now()
);

-- Blocks always make a connection ineligible. Reports, safety alerts and safety closures do so unless the
-- safety team has reviewed this specific connection and recorded a clearance.
CREATE OR REPLACE FUNCTION _reconnect_restricted(p_match uuid, p_a uuid, p_b uuid) RETURNS boolean AS $$
  SELECT EXISTS (SELECT 1 FROM blocks WHERE (blocker_id = p_a AND blocked_id = p_b) OR (blocker_id = p_b AND blocked_id = p_a))
      OR (NOT EXISTS (SELECT 1 FROM second_chance_clearances WHERE match_id = p_match) AND (
            EXISTS (SELECT 1 FROM reports WHERE (reporter_id = p_a AND reported_id = p_b) OR (reporter_id = p_b AND reported_id = p_a))
         OR EXISTS (SELECT 1 FROM safety_alerts WHERE match_id = p_match AND kind IN ('report', 'emergency', 'feedback_concern', 'code_mismatch'))
         OR EXISTS (SELECT 1 FROM matches WHERE id = p_match AND close_reason = 'safety')));
$$ LANGUAGE sql STABLE;

CREATE FUNCTION clear_for_second_chance(p_match uuid, p_staff uuid, p_notes text) RETURNS void AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM matches WHERE id = p_match AND stage = 'closed') THEN
    RAISE EXCEPTION 'only closed connections can be reviewed' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM blocks b JOIN match_participants x ON x.account_id = b.blocker_id
               JOIN match_participants y ON y.account_id = b.blocked_id
              WHERE x.match_id = p_match AND y.match_id = p_match) THEN
    RAISE EXCEPTION 'blocked connections can never be reopened' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO second_chance_clearances (match_id, cleared_by, notes) VALUES (p_match, p_staff, p_notes);
  PERFORM _audit(p_staff, 'second_chance:safety_cleared', p_match);
END;
$$ LANGUAGE plpgsql;
