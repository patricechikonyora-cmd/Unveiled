-- Deleting an account must always work. These tables blocked it once a member had taken part in a connection.
ALTER TABLE love_letters DROP CONSTRAINT love_letters_match_id_asker_id_fkey,
  ADD CONSTRAINT love_letters_match_id_asker_id_fkey FOREIGN KEY (match_id, asker_id)
    REFERENCES match_participants(match_id, account_id) ON DELETE CASCADE;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT c.conname, c.conrelid::regclass AS tbl FROM pg_constraint c
            WHERE c.contype = 'f' AND c.confrelid = 'match_participants'::regclass AND c.confdeltype = 'a' LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I, ADD CONSTRAINT %I FOREIGN KEY (match_id, account_id)
      REFERENCES match_participants(match_id, account_id) ON DELETE CASCADE', r.tbl, r.conname, r.conname);
  END LOOP;
END $$;

-- Letters the member wrote go with them, and so do the answers they wrote to the other person's questions.
CREATE OR REPLACE FUNCTION delete_account(p_account uuid) RETURNS void AS $$
DECLARE v_match uuid; v_moment uuid;
BEGIN
  SELECT match_id INTO v_match FROM match_participants WHERE account_id = p_account AND is_active;
  IF v_match IS NOT NULL THEN PERFORM _close(v_match, 'withdrawn'); END IF;
  SELECT moment_id INTO v_moment FROM pulse_moment_members WHERE account_id = p_account AND is_active;
  IF v_moment IS NOT NULL THEN PERFORM _pulse_close(v_moment, 'left'); END IF;
  UPDATE love_letters l SET answer = NULL, answered_at = NULL
    FROM match_participants mp
   WHERE mp.account_id = p_account AND mp.match_id = l.match_id AND l.asker_id <> p_account AND l.answer IS NOT NULL;
  DELETE FROM accounts WHERE id = p_account;
END;
$$ LANGUAGE plpgsql;

-- Regular housekeeping: sign-ins and reset links that can no longer be used are removed.
CREATE FUNCTION purge_expired_credentials() RETURNS int AS $$
DECLARE v_a int; v_b int;
BEGIN
  DELETE FROM sessions WHERE expires_at < now() - interval '7 days' OR revoked_at < now() - interval '7 days';
  GET DIAGNOSTICS v_a = ROW_COUNT;
  DELETE FROM password_resets WHERE expires_at < now() - interval '7 days';
  GET DIAGNOSTICS v_b = ROW_COUNT;
  RETURN v_a + v_b;
END;
$$ LANGUAGE plpgsql;
