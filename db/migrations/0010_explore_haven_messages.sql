-- 0010: Explore (Discovery Rooms, private writing, Conversation Room), The Haven, and messages after the unveiling.
--
-- Privacy boundaries enforced here:
--  * Discovery answers are self-reported preferences. They are never read by the matching engine.
--    Each answer is private until its owner marks it shared AND turns on sharing; then only a current,
--    mutually accepted match can see it. Turning sharing off hides everything immediately.
--  * Haven entries live in their own table. No staff route, report, export or analytics query may read it.
--    Members can delete any entry at any time, and deletion is a hard delete.
--  * Messages are only possible between two people who have both been unveiled to each other in an active match.

ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'match_offered', 'match_update', 'date_proposed', 'date_confirmed', 'date_changed', 'decision_open', 'unveiled',
  'feedback_received', 'match_closed', 'second_chance', 'milestone', 'new_message'));

CREATE TABLE discovery_answers (
  account_id    uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  question_key  text NOT NULL CHECK (question_key ~ '^[a-z]{2,20}\.[a-z_]{2,40}$'),
  choice        smallint NOT NULL CHECK (choice BETWEEN 0 AND 9),
  shared        boolean NOT NULL DEFAULT false,
  answered_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, question_key)
);

CREATE TABLE discovery_settings (
  account_id        uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  share_with_match  boolean NOT NULL DEFAULT false,
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE private_writings (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id  uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('daily_reflection', 'future_letter', 'date_reflection')),
  prompt      text CHECK (prompt IS NULL OR length(prompt) <= 300),
  body        text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 5000),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX private_writings_owner ON private_writings (account_id, created_at DESC);

CREATE TABLE haven_entries (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id  uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('guided', 'unsent', 'journal')),
  prompt      text CHECK (prompt IS NULL OR length(prompt) <= 300),
  body        text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 5000),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX haven_entries_owner ON haven_entries (account_id, created_at DESC);
COMMENT ON TABLE haven_entries IS
  'Private emotional-support writing. Owner-only. Never used for matching, discovery, analytics, exports or staff access.';

CREATE TABLE poll_responses (
  account_id  uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  poll_key    text NOT NULL CHECK (poll_key ~ '^[a-z_]{2,40}$'),
  choice      smallint NOT NULL CHECK (choice BETWEEN 0 AND 9),
  answered_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, poll_key)
);

CREATE TABLE messages (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id    uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  sender_id   uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  body        text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 2000),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX messages_by_match ON messages (match_id, created_at);

-- Messages only between two members who are unveiled to each other in an active match.
CREATE FUNCTION send_message(p_sender uuid, p_body text) RETURNS uuid AS $$
DECLARE
  v_match uuid; v_other uuid; v_stage match_stage; v_id uuid;
BEGIN
  SELECT m.id, o.account_id, m.stage INTO v_match, v_other, v_stage
    FROM match_participants me JOIN matches m ON m.id = me.match_id
    JOIN match_participants o ON o.match_id = m.id AND o.account_id <> me.account_id
   WHERE me.account_id = p_sender AND me.is_active
   FOR UPDATE OF m;
  IF v_match IS NULL THEN
    RAISE EXCEPTION 'no active match' USING ERRCODE = 'P0002';
  END IF;
  IF v_stage NOT IN ('unveiled', 'relationship')
     OR (SELECT count(*) FROM profile_access_grants g
          WHERE g.match_id = v_match AND g.revoked_at IS NULL
            AND ((g.viewer_id = p_sender AND g.subject_id = v_other) OR (g.viewer_id = v_other AND g.subject_id = p_sender))) < 2 THEN
    RAISE EXCEPTION 'messages open after you are both unveiled' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO messages (match_id, sender_id, body) VALUES (v_match, p_sender, btrim(p_body)) RETURNING id INTO v_id;
  -- Content-free notification, so nothing private appears on a lock screen.
  INSERT INTO notifications (account_id, kind) VALUES (v_other, 'new_message');
  RETURN v_id;
END;
$$ LANGUAGE plpgsql;
