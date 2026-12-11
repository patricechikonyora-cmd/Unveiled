-- 0014: Adaptive Discovery, My Portrait, recipient-specific sharing, AI consent, mood-safe Pulse hardening,
-- account deletion support. (Owner brief: "Approved mood colors and personal discovery development".)
--
-- Privacy: answer text never enters audit logs, analytics or AI usage logs. Haven tables are not touched here and
-- are never joined with Discovery. Portraits are private; staff have no route to them.

-- ---------------------------------------------------------------------------------------------------------
-- Discovery bank metadata (room, subtopic, type, fingerprint, dependencies, origin and review)
-- ---------------------------------------------------------------------------------------------------------

ALTER TABLE content_items DROP CONSTRAINT content_items_status_check;
ALTER TABLE content_items ADD CONSTRAINT content_items_status_check CHECK (status IN ('draft', 'in_review', 'published', 'retired'));
ALTER TABLE content_items
  ADD COLUMN subtopic text CHECK (subtopic IS NULL OR subtopic ~ '^[a-z_]{2,30}$'),
  ADD COLUMN qtype text CHECK (qtype IS NULL OR qtype IN ('prompt', 'followup', 'scenario', 'reflection', 'exercise')),
  ADD COLUMN fingerprint text,
  ADD COLUMN depends_on text,
  ADD COLUMN origin text NOT NULL DEFAULT 'reviewed' CHECK (origin IN ('reviewed', 'generated')),
  ADD COLUMN generated_for uuid REFERENCES accounts(id) ON DELETE SET NULL,
  ADD COLUMN safety_note text CHECK (safety_note IS NULL OR char_length(safety_note) <= 500);
CREATE INDEX content_items_room_live ON content_items (room, status) WHERE kind = 'discovery_question';

-- Staff accounts can be deleted: detach their name from revisions without changing anything else.
CREATE OR REPLACE FUNCTION content_revisions_append_only() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.changed_by IS NULL AND OLD.changed_by IS NOT NULL
     AND NEW.item_id = OLD.item_id AND NEW.version = OLD.version AND NEW.body = OLD.body AND NEW.status = OLD.status THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'content revisions are append-only' USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------------------------------------
-- Answers, history and sessions (persisted, so sessions resume on any device)
-- ---------------------------------------------------------------------------------------------------------

ALTER TABLE discovery_answers ALTER COLUMN choice DROP NOT NULL;
ALTER TABLE discovery_answers
  ADD COLUMN id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  ADD COLUMN note text CHECK (note IS NULL OR char_length(note) <= 1000),
  ADD COLUMN shown_text text CHECK (shown_text IS NULL OR char_length(shown_text) <= 400),
  ADD COLUMN question_version int NOT NULL DEFAULT 1,
  ADD COLUMN crisis boolean NOT NULL DEFAULT false,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT answer_present CHECK (choice IS NOT NULL OR note IS NOT NULL);
COMMENT ON COLUMN discovery_answers.shared IS 'Deprecated by discovery_share_grants (recipient-specific consent).';
COMMENT ON COLUMN discovery_answers.crisis IS 'Free text suggesting crisis: shown support, excluded from portraits, AI and sharing.';

CREATE TABLE discovery_events (
  id            bigserial PRIMARY KEY,
  account_id    uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  question_key  text NOT NULL,
  event         text NOT NULL CHECK (event IN ('shown', 'skipped', 'answered', 'edited', 'deleted')),
  session_id    uuid,
  shown_text    text CHECK (shown_text IS NULL OR char_length(shown_text) <= 400),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX discovery_events_member ON discovery_events (account_id, question_key, created_at DESC);

CREATE TABLE discovery_sessions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id    uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  room          text NOT NULL CHECK (room = 'all' OR room ~ '^[a-z]{2,20}$'),
  target        smallint NOT NULL DEFAULT 10 CHECK (target BETWEEN 1 AND 50),
  seed          text NOT NULL DEFAULT md5(gen_random_uuid()::text),
  served        text[] NOT NULL DEFAULT '{}',
  current_key   text,
  current_text  text,
  answered      int NOT NULL DEFAULT 0,
  skipped       int NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  ended_at      timestamptz
);
CREATE UNIQUE INDEX discovery_one_open_session ON discovery_sessions (account_id, room) WHERE ended_at IS NULL;

ALTER TABLE discovery_settings
  ADD COLUMN ai_consent boolean NOT NULL DEFAULT false,
  ADD COLUMN ai_consented_at timestamptz,
  ADD COLUMN ai_revoked_at timestamptz;
COMMENT ON COLUMN discovery_settings.share_with_match IS 'Deprecated by discovery_share_grants.';

-- AI usage is logged without content, for cost control and transparency.
CREATE TABLE ai_usage (
  id          bigserial PRIMARY KEY,
  account_id  uuid REFERENCES accounts(id) ON DELETE SET NULL,
  purpose     text NOT NULL CHECK (purpose IN ('generate_questions')),
  provider    text NOT NULL,
  ok          boolean NOT NULL,
  accepted    int NOT NULL DEFAULT 0,
  rejected    int NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_usage_member ON ai_usage (account_id, created_at DESC);

-- ---------------------------------------------------------------------------------------------------------
-- Sharing: item by item, for one specific connection; revoking stops future access at once
-- ---------------------------------------------------------------------------------------------------------

CREATE TABLE discovery_share_grants (
  owner_id      uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  match_id      uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  question_key  text NOT NULL,
  granted_at    timestamptz NOT NULL DEFAULT now(),
  revoked_at    timestamptz,
  PRIMARY KEY (owner_id, match_id, question_key)
);
-- Grants die with the connection.
CREATE FUNCTION revoke_shares_on_close() RETURNS trigger AS $$
BEGIN
  IF NEW.stage = 'closed' AND OLD.stage <> 'closed' THEN
    UPDATE discovery_share_grants SET revoked_at = now() WHERE match_id = NEW.id AND revoked_at IS NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER matches_revoke_shares AFTER UPDATE OF stage ON matches FOR EACH ROW EXECUTE FUNCTION revoke_shares_on_close();
-- Editing or deleting an answer withdraws any share of it.
CREATE FUNCTION revoke_shares_on_answer_change() RETURNS trigger AS $$
BEGIN
  UPDATE discovery_share_grants SET revoked_at = now()
   WHERE owner_id = OLD.account_id AND question_key = OLD.question_key AND revoked_at IS NULL;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER discovery_answers_revoke_shares AFTER UPDATE OF choice, note OR DELETE ON discovery_answers
  FOR EACH ROW EXECUTE FUNCTION revoke_shares_on_answer_change();

-- ---------------------------------------------------------------------------------------------------------
-- My Portrait: private, versioned, with member feedback
-- ---------------------------------------------------------------------------------------------------------

CREATE TABLE portrait_versions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id  uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  version     int NOT NULL,
  state_hash  text NOT NULL,
  content     jsonb NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, version)
);
COMMENT ON TABLE portrait_versions IS 'Private to the member. No staff route reads this table.';

CREATE TABLE portrait_feedback (
  account_id   uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  insight_key  text NOT NULL CHECK (char_length(insight_key) <= 200),
  verdict      text NOT NULL CHECK (verdict IN ('fits', 'partly', 'not_quite')),
  note         text CHECK (note IS NULL OR char_length(note) <= 500),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, insight_key)
);

ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'match_offered', 'match_update', 'date_proposed', 'date_confirmed', 'date_changed', 'decision_open', 'unveiled',
  'feedback_received', 'match_closed', 'second_chance', 'milestone', 'new_message', 'pulse_invite', 'pulse_update', 'portrait_update'));

-- ---------------------------------------------------------------------------------------------------------
-- Pulse hardening: canonical pair keys, idempotent messages, serialised acceptance
-- ---------------------------------------------------------------------------------------------------------

ALTER TABLE pulse_moments ADD COLUMN pair_key text;
CREATE INDEX pulse_moments_pair ON pulse_moments (pair_key, started_at DESC);
CREATE FUNCTION pulse_pair_key(p_a uuid, p_b uuid) RETURNS text AS $$
  SELECT least(p_a, p_b)::text || ':' || greatest(p_a, p_b)::text;
$$ LANGUAGE sql IMMUTABLE;
UPDATE pulse_moments m SET pair_key = (SELECT pulse_pair_key(min(account_id::text)::uuid, max(account_id::text)::uuid) FROM pulse_moment_members WHERE moment_id = m.id);

CREATE OR REPLACE FUNCTION _pulse_met_recently(p_a uuid, p_b uuid) RETURNS boolean AS $$
  SELECT EXISTS (SELECT 1 FROM pulse_moments WHERE pair_key = pulse_pair_key(p_a, p_b) AND started_at > now() - interval '24 hours');
$$ LANGUAGE sql STABLE;

ALTER TABLE pulse_messages ADD COLUMN idempotency_key text CHECK (idempotency_key IS NULL OR idempotency_key ~ '^[A-Za-z0-9_-]{8,80}$');
CREATE UNIQUE INDEX pulse_messages_idempotent ON pulse_messages (sender_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE OR REPLACE FUNCTION pulse_respond(p_invitation uuid, p_account uuid, p_action text) RETURNS uuid AS $$
DECLARE v pulse_invitations; v_moment uuid;
BEGIN
  PERFORM pulse_tick();
  SELECT * INTO v FROM pulse_invitations WHERE id = p_invitation FOR UPDATE;
  IF NOT FOUND OR p_account NOT IN (v.from_id, v.to_id) THEN RAISE EXCEPTION 'invitation not found' USING ERRCODE = 'no_data_found'; END IF;
  -- Serialise every action involving either member (both devices, both directions), in a fixed order.
  PERFORM pg_advisory_xact_lock(hashtext('pulse:' || least(v.from_id, v.to_id)::text));
  PERFORM pg_advisory_xact_lock(hashtext('pulse:' || greatest(v.from_id, v.to_id)::text));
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

-- Five messages each, counted under the Moment's row lock so parallel sends cannot exceed it.
-- A retried send with the same idempotency key returns the original message instead of a second one.
CREATE FUNCTION pulse_send_once(p_moment uuid, p_sender uuid, p_body text, p_key text) RETURNS uuid AS $$
DECLARE v pulse_moments := _pulse_lock(p_moment, p_sender); v_id uuid;
BEGIN
  IF p_key IS NOT NULL THEN
    SELECT id INTO v_id FROM pulse_messages WHERE sender_id = p_sender AND idempotency_key = p_key;
    IF FOUND THEN RETURN v_id; END IF;
  END IF;
  IF v.status <> 'active' OR v.ends_at <= now() THEN RAISE EXCEPTION 'your time together has ended' USING ERRCODE = 'check_violation'; END IF;
  IF char_length(btrim(p_body)) > 250 THEN RAISE EXCEPTION 'keep each message under 250 characters' USING ERRCODE = 'check_violation'; END IF;
  IF (SELECT count(*) FROM pulse_messages WHERE moment_id = p_moment AND sender_id = p_sender) >= 5 THEN
    RAISE EXCEPTION 'your five messages are complete. Leave a little mystery' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO pulse_messages (moment_id, sender_id, body, idempotency_key) VALUES (p_moment, p_sender, btrim(p_body), p_key) RETURNING id INTO v_id;
  RETURN v_id;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------------------------------------
-- Account deletion: close anything live, then remove the account (reports and audit rows are detached, not lost)
-- ---------------------------------------------------------------------------------------------------------

CREATE FUNCTION delete_account(p_account uuid) RETURNS void AS $$
DECLARE v_match uuid; v_moment uuid;
BEGIN
  SELECT match_id INTO v_match FROM match_participants WHERE account_id = p_account AND is_active;
  IF v_match IS NOT NULL THEN PERFORM _close(v_match, 'withdrawn'); END IF;
  SELECT moment_id INTO v_moment FROM pulse_moment_members WHERE account_id = p_account AND is_active;
  IF v_moment IS NOT NULL THEN PERFORM _pulse_close(v_moment, 'left'); END IF;
  DELETE FROM accounts WHERE id = p_account;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------------------------------------
-- The reviewed Discovery bank: metadata for the existing 40 prompts and 48 new items
-- (follow-ups, scenarios, reflections and exercises). Target ~100 per room is grown in the Content Studio.
-- ---------------------------------------------------------------------------------------------------------
UPDATE content_items SET body = '{"text":"After a difficult day, what helps most?","choices":["Someone listening","Time alone","Practical help","Reassurance"],"tags":[["social:people"],["social:alone","enjoy:quiet"],["practical"],["reassurance"]],"insight":"Saying what you need makes it easier for someone to give it.","schema":"choice_text"}'::jsonb, subtopic = 'needs', qtype = 'prompt', fingerprint = 'hard help time' WHERE kind = 'discovery_question' AND key = 'emotional.after_hard_day';
UPDATE content_items SET body = '{"text":"What makes you feel emotionally safe?","choices":["Honesty","Consistency","Respect for boundaries","Acceptance"],"tags":[[],[],[],[]],"insight":"Trust grows through reliability and respect.","schema":"choice_text"}'::jsonb, subtopic = 'safety', qtype = 'prompt', fingerprint = 'emotional feel makes safe' WHERE kind = 'discovery_question' AND key = 'emotional.feel_safe';
UPDATE content_items SET body = '{"text":"When you are upset, what do you prefer?","choices":["Talk it through now","Reflect first","Write down my feelings","Seek another perspective"],"tags":[["conflict:now"],["conflict:pause"],["enjoy:writing"],["perspective"]],"insight":"Naming feelings can make hard conversations easier.","schema":"choice_text"}'::jsonb, subtopic = 'regulation', qtype = 'prompt', fingerprint = 'prefer upset' WHERE kind = 'discovery_question' AND key = 'emotional.when_upset';
UPDATE content_items SET body = '{"text":"What helps you feel most like yourself again?","choices":["Quiet time","Time with friends","Being outdoors","Doing something creative"],"tags":[["social:alone","enjoy:quiet"],["social:people","enjoy:friends"],["enjoy:outdoors"],["enjoy:creative"]],"insight":"Knowing how you recharge helps you ask for it.","schema":"choice_text"}'::jsonb, subtopic = 'recharge', qtype = 'prompt', fingerprint = 'again feel help like' WHERE kind = 'discovery_question' AND key = 'emotional.recharge';
UPDATE content_items SET body = '{"text":"When someone you love is hurting, you usually…","choices":["Listen closely","Offer practical help","Stay close and present","Encourage them gently"],"tags":[[],[],[],[]],"insight":"How you comfort others often mirrors what comforts you.","schema":"choice_text"}'::jsonb, subtopic = 'care', qtype = 'prompt', fingerprint = 'hurt love someone usual' WHERE kind = 'discovery_question' AND key = 'emotional.comfort';
UPDATE content_items SET body = '{"text":"What brings you to a relationship?","choices":["Building a life together","Companionship","A serious connection","Still figuring it out"],"tags":[[],[],[],[]],"insight":"Honest intentions help set shared expectations.","schema":"choice_text"}'::jsonb, subtopic = 'intentions', qtype = 'prompt', fingerprint = 'bring relationship' WHERE kind = 'discovery_question' AND key = 'ready.brings_you';
UPDATE content_items SET body = '{"text":"What pace feels right to you?","choices":["Build trust slowly","Regular dates","Discuss commitment early","Decide together"],"tags":[["pace:slow"],["pace:steady"],["pace:fast"],["pace:shared"]],"insight":"A comfortable pace is one you agree on.","schema":"choice_text"}'::jsonb, subtopic = 'pace', qtype = 'prompt', fingerprint = 'feel pace right' WHERE kind = 'discovery_question' AND key = 'ready.pace';
UPDATE content_items SET body = '{"text":"How much time can you give a relationship right now?","choices":["Regular quality time","Flexible availability","Mostly weekends","I am not sure yet"],"tags":[[],[],[],[]],"insight":"Being realistic about time is a kindness to you both.","schema":"choice_text"}'::jsonb, subtopic = 'availability', qtype = 'prompt', fingerprint = 'give now relationship right time' WHERE kind = 'discovery_question' AND key = 'ready.time';
UPDATE content_items SET body = '{"text":"What has a past relationship taught you?","choices":["What I need","What I can give","What to avoid","Still reflecting on it"],"tags":[[],[],[],[]],"insight":"Reflection turns experience into wisdom.","schema":"choice_text"}'::jsonb, subtopic = 'growth', qtype = 'prompt', fingerprint = 'has past relationship taught' WHERE kind = 'discovery_question' AND key = 'ready.learned';
UPDATE content_items SET body = '{"text":"How would you know you are ready for something serious?","choices":["I feel at peace with myself","My life has room for it","I know what I want","I would decide with them"],"tags":[[],[],[],[]],"insight":"Readiness looks different for everyone.","schema":"choice_text"}'::jsonb, subtopic = 'readiness', qtype = 'prompt', fingerprint = 'know ready seriou someth' WHERE kind = 'discovery_question' AND key = 'ready.sign';
UPDATE content_items SET body = '{"text":"Your partner goes quiet. What do you do?","choices":["Ask if they want to talk","Offer space","Offer to help","Ask what they need"],"tags":[[],[],[],[]],"insight":"Asking works better than assuming.","schema":"choice_text"}'::jsonb, subtopic = 'attunement', qtype = 'prompt', fingerprint = 'goes partner quiet' WHERE kind = 'discovery_question' AND key = 'communication.quiet_partner';
UPDATE content_items SET body = '{"text":"How do you prefer to have sensitive conversations?","choices":["Face to face","After some preparation","On a walk","In writing first"],"tags":[["conflict:now"],["conflict:pause"],["enjoy:outdoors"],["enjoy:writing"]],"insight":"Choose a way you can both take part in.","schema":"choice_text"}'::jsonb, subtopic = 'hard_talks', qtype = 'prompt', fingerprint = 'convers have prefer sensitive' WHERE kind = 'discovery_question' AND key = 'communication.sensitive';
UPDATE content_items SET body = '{"text":"When you feel misunderstood, you tend to…","choices":["Explain again","Ask for their perspective","Pause and come back to it","Look for common ground"],"tags":[[],[],[],[]],"insight":"Listening matters as much as explaining.","schema":"choice_text"}'::jsonb, subtopic = 'repair', qtype = 'prompt', fingerprint = 'feel misunderstood tend' WHERE kind = 'discovery_question' AND key = 'communication.misunderstood';
UPDATE content_items SET body = '{"text":"How often would you like to check in during a busy day?","choices":["A few messages","A call in the evening","Only when something matters","We would agree together"],"tags":[[],[],[],[]],"insight":"Shared expectations prevent small hurts.","schema":"choice_text"}'::jsonb, subtopic = 'rhythm', qtype = 'prompt', fingerprint = 'busy check like often time' WHERE kind = 'discovery_question' AND key = 'communication.checkin';
UPDATE content_items SET body = '{"text":"How do you prefer to hear appreciation?","choices":["Said out loud","Written down","Shown through actions","In front of people we love"],"tags":[[],[],[],[]],"insight":"Tell people what reaches you.","schema":"choice_text"}'::jsonb, subtopic = 'appreciation', qtype = 'prompt', fingerprint = 'appreciate hear prefer' WHERE kind = 'discovery_question' AND key = 'communication.praise';
UPDATE content_items SET body = '{"text":"What would you most like to build together?","choices":["A family","A shared purpose","A peaceful home","A life of adventure"],"tags":[[],[],[],[]],"insight":"Shared values can guide big decisions.","schema":"choice_text"}'::jsonb, subtopic = 'purpose', qtype = 'prompt', fingerprint = 'build like together' WHERE kind = 'discovery_question' AND key = 'values.build';
UPDATE content_items SET body = '{"text":"Which quality matters most to you in a partner?","choices":["Honesty","Kindness","Reliability","Curiosity"],"tags":[[],[],[],[]],"insight":"The qualities you value are worth practising too.","schema":"choice_text"}'::jsonb, subtopic = 'character', qtype = 'prompt', fingerprint = 'matter partner quality' WHERE kind = 'discovery_question' AND key = 'values.quality';
UPDATE content_items SET body = '{"text":"What guides your major decisions?","choices":["My principles or faith","Stability","Growth","The people I love"],"tags":[[],[],[],[]],"insight":"Talk about priorities early.","schema":"choice_text"}'::jsonb, subtopic = 'decisions', qtype = 'prompt', fingerprint = 'decision guid major' WHERE kind = 'discovery_question' AND key = 'values.decisions';
UPDATE content_items SET body = '{"text":"What role should community play in your life together?","choices":["Central to our life","Important but balanced","A small, close circle","We would find our own way"],"tags":[[],[],[],[]],"insight":"Community shapes how a couple lives.","schema":"choice_text"}'::jsonb, subtopic = 'community', qtype = 'prompt', fingerprint = 'community life play role together' WHERE kind = 'discovery_question' AND key = 'values.community';
UPDATE content_items SET body = '{"text":"How would you like faith or meaning to show up at home?","choices":["Shared daily practice","Shared values, own practice","Respect for different beliefs","Still exploring"],"tags":[[],[],[],[]],"insight":"Talk openly about meaning and belief.","schema":"choice_text"}'::jsonb, subtopic = 'meaning', qtype = 'prompt', fingerprint = 'faith home like mean show up' WHERE kind = 'discovery_question' AND key = 'values.faith_practice';
UPDATE content_items SET body = '{"text":"What makes you feel appreciated?","choices":["Thoughtful words","Quality time","Helpful actions","Affection"],"tags":[["love:words"],["love:time"],["love:acts"],["love:touch"]],"insight":"Preferences can change, so keep asking each other.","schema":"choice_text"}'::jsonb, subtopic = 'receiving', qtype = 'prompt', fingerprint = 'appreciate feel makes' WHERE kind = 'discovery_question' AND key = 'affection.appreciated';
UPDATE content_items SET body = '{"text":"How do you usually show appreciation?","choices":["With words","With actions","With my time","With surprises"],"tags":[[],[],[],[]],"insight":"Share how you give love as well as how you receive it.","schema":"choice_text"}'::jsonb, subtopic = 'giving', qtype = 'prompt', fingerprint = 'appreciate show usual' WHERE kind = 'discovery_question' AND key = 'affection.show';
UPDATE content_items SET body = '{"text":"Your ideal date is…","choices":["Dinner","A long walk","Something creative","A small adventure"],"tags":[["enjoy:dining"],["enjoy:outdoors"],["enjoy:creative"],["enjoy:adventure"]],"insight":"Make room for what you both enjoy.","schema":"choice_text"}'::jsonb, subtopic = 'dates', qtype = 'prompt', fingerprint = 'date ideal' WHERE kind = 'discovery_question' AND key = 'affection.ideal_date';
UPDATE content_items SET body = '{"text":"Which surprise would mean the most to you?","choices":["A handwritten note","A planned day together","A small gift","A favour done quietly"],"tags":[[],[],[],[]],"insight":"Small gestures carry big meaning.","schema":"choice_text"}'::jsonb, subtopic = 'gestures', qtype = 'prompt', fingerprint = 'mean surprise' WHERE kind = 'discovery_question' AND key = 'affection.surprise';
UPDATE content_items SET body = '{"text":"How do you feel about affection in public?","choices":["Love it","A little is lovely","I prefer privacy","It depends on the moment"],"tags":[[],[],[],[]],"insight":"Comfort levels differ; ask and respect them.","schema":"choice_text"}'::jsonb, subtopic = 'boundaries', qtype = 'prompt', fingerprint = 'feel love public' WHERE kind = 'discovery_question' AND key = 'affection.public';
UPDATE content_items SET body = '{"text":"What future do you imagine?","choices":["Family and home","A shared purpose","Travel","Peace and stability"],"tags":[["enjoy:family"],["enjoy:purpose"],["enjoy:travel","enjoy:adventure"],["enjoy:quiet"]],"insight":"Goals make good conversation starters.","schema":"choice_text"}'::jsonb, subtopic = 'vision', qtype = 'prompt', fingerprint = 'future imagine' WHERE kind = 'discovery_question' AND key = 'future.imagine';
UPDATE content_items SET body = '{"text":"How do you feel about moving for a relationship?","choices":["We would decide together","It depends on careers","I would prioritise stability","Open to distance for a while"],"tags":[[],[],[],[]],"insight":"Consider both people’s needs.","schema":"choice_text"}'::jsonb, subtopic = 'place', qtype = 'prompt', fingerprint = 'feel moving relationship' WHERE kind = 'discovery_question' AND key = 'future.relocation';
UPDATE content_items SET body = '{"text":"How should a couple set goals?","choices":["Plan regularly","Stay flexible","Keep individual and shared goals","Agree priorities together"],"tags":[[],[],[],[]],"insight":"A shared vision can hold two people’s ambitions.","schema":"choice_text"}'::jsonb, subtopic = 'goals', qtype = 'prompt', fingerprint = 'couple goals set' WHERE kind = 'discovery_question' AND key = 'future.goals';
UPDATE content_items SET body = '{"text":"What would your ideal home feel like?","choices":["Calm and peaceful","Full of people","Creative and lively","Simple and practical"],"tags":[["enjoy:quiet"],["social:people","enjoy:friends"],["enjoy:creative"],["practical"]],"insight":"A shared picture of home helps you build it.","schema":"choice_text"}'::jsonb, subtopic = 'home', qtype = 'prompt', fingerprint = 'feel home ideal like' WHERE kind = 'discovery_question' AND key = 'future.home';
UPDATE content_items SET body = '{"text":"In ten years, what would make you proud?","choices":["A loving family","A purpose fulfilled","A life well travelled","Peace of mind"],"tags":[[],[],[],[]],"insight":"Pride points to what you value most.","schema":"choice_text"}'::jsonb, subtopic = 'legacy', qtype = 'prompt', fingerprint = 'make proud ten years' WHERE kind = 'discovery_question' AND key = 'future.ten_years';
UPDATE content_items SET body = '{"text":"What helps you most during a disagreement?","choices":["A short break","Listening first","One issue at a time","Finding a compromise"],"tags":[["conflict:pause"],["listening"],["practical"],["compromise"]],"insight":"A respectful pause can help.","schema":"choice_text"}'::jsonb, subtopic = 'disagreement', qtype = 'prompt', fingerprint = 'conflict help' WHERE kind = 'discovery_question' AND key = 'conflict.helps';
UPDATE content_items SET body = '{"text":"When you make a mistake, you usually…","choices":["Apologise","Reflect and explain","Show the change","Ask how to make it right"],"tags":[[],[],[],[]],"insight":"Acknowledge the impact and help repair it.","schema":"choice_text"}'::jsonb, subtopic = 'accountability', qtype = 'prompt', fingerprint = 'make mistake usual' WHERE kind = 'discovery_question' AND key = 'conflict.mistake';
UPDATE content_items SET body = '{"text":"When you want different things, you…","choices":["Take turns","Look for a third option","Talk about why","Accept the difference"],"tags":[[],[],[],[]],"insight":"Not every difference needs resolving.","schema":"choice_text"}'::jsonb, subtopic = 'difference', qtype = 'prompt', fingerprint = 'different thing want' WHERE kind = 'discovery_question' AND key = 'conflict.different';
UPDATE content_items SET body = '{"text":"After an argument, what helps you reconnect?","choices":["A sincere apology","Time together","Talking it through","A kind gesture"],"tags":[[],[],[],[]],"insight":"Repair matters more than never disagreeing.","schema":"choice_text"}'::jsonb, subtopic = 'repair', qtype = 'prompt', fingerprint = 'conflict help reconnect' WHERE kind = 'discovery_question' AND key = 'conflict.repair';
UPDATE content_items SET body = '{"text":"When a partner points out something hard, you…","choices":["Listen first","Need time to think","Ask questions","Explain my side"],"tags":[[],[],[],[]],"insight":"Receiving feedback well is a gift to both of you.","schema":"choice_text"}'::jsonb, subtopic = 'feedback', qtype = 'prompt', fingerprint = 'hard out partner point someth' WHERE kind = 'discovery_question' AND key = 'conflict.feedback';
UPDATE content_items SET body = '{"text":"How would you like to manage money as a couple?","choices":["Separate, with shared bills","Joint finances","A combination","Decide together"],"tags":[["money:separate"],["money:joint"],["money:mixed"],["money:shared_decision"]],"insight":"Openness and agreement matter more than the method.","schema":"choice_text"}'::jsonb, subtopic = 'structure', qtype = 'prompt', fingerprint = 'couple like manage money' WHERE kind = 'discovery_question' AND key = 'money.manage';
UPDATE content_items SET body = '{"text":"One of you wants to save, the other to travel. You…","choices":["Budget for both","Talk about priorities","Set a savings target first","Find cheaper ways to travel"],"tags":[["money:both"],["talk"],["money:saver"],["enjoy:travel"]],"insight":"Shared planning can make room for both.","schema":"choice_text"}'::jsonb, subtopic = 'priorities', qtype = 'prompt', fingerprint = 'one other save travel wants' WHERE kind = 'discovery_question' AND key = 'money.save_or_travel';
UPDATE content_items SET body = '{"text":"When should couples discuss big financial commitments?","choices":["Early in a serious relationship","Before moving in","Before engagement","Before any major decision"],"tags":[[],[],[],[]],"insight":"Talk about expectations before commitments.","schema":"choice_text"}'::jsonb, subtopic = 'timing', qtype = 'prompt', fingerprint = 'big commit coupl money talk' WHERE kind = 'discovery_question' AND key = 'money.when_discuss';
UPDATE content_items SET body = '{"text":"How do you feel about giving to others?","choices":["Very important to me","Within a set budget","Case by case","We would decide together"],"tags":[[],[],[],[]],"insight":"Generosity is easier when you agree on it.","schema":"choice_text"}'::jsonb, subtopic = 'generosity', qtype = 'prompt', fingerprint = 'feel giving other' WHERE kind = 'discovery_question' AND key = 'money.generosity';
UPDATE content_items SET body = '{"text":"How would you approach a partner’s debt?","choices":["Face it together","Help them plan","Keep finances separate","Talk before deciding"],"tags":[[],[],[],[]],"insight":"Openness about debt builds trust.","schema":"choice_text"}'::jsonb, subtopic = 'openness', qtype = 'prompt', fingerprint = 'approach debt partner' WHERE kind = 'discovery_question' AND key = 'money.debt';
INSERT INTO content_items (kind, key, room, body, sort_order, subtopic, qtype, fingerprint, depends_on) VALUES
  ('discovery_question', 'emotional.fu_after_hard_day', 'emotional', '{"text":"You said “{answer}” helps most after a difficult day. How easy is it for you to ask for that?","choices":["Easy — I say it plainly","I hint and hope","I usually keep it to myself","It depends on the person"],"tags":[[],[],[],[]],"insight":"Noticing how you ask for care is a first step to receiving it more often.","schema":"choice_text"}'::jsonb, 540, 'needs', 'followup', 'answer ask easy hard help said time', 'emotional.after_hard_day'),
  ('discovery_question', 'emotional.fu_feel_safe', 'emotional', '{"text":"You value “{answer}” for feeling emotionally safe. How would you notice it early on with someone new?","choices":["How they keep small promises","How they react to my honesty","How they treat people around them","How they handle my boundaries"],"tags":[[],[],[],[]],"insight":"Early signals are worth noticing, gently and without rushing to conclusions.","schema":"choice_text"}'::jsonb, 541, 'safety', 'followup', 'answer early emotional feel new notice safe someone value', 'emotional.feel_safe'),
  ('discovery_question', 'emotional.sc_cancelled_plans', 'emotional', '{"text":"Someone you are getting to know cancels plans at the last minute. What is your first response?","choices":["Ask if they are okay","Feel disappointed but say nothing","Tell them it stung a little","Make other plans and move on"],"tags":[["care"],["conflict:pause"],["conflict:now"],["practical"]],"insight":"First reactions often show what we need — reassurance, honesty or flexibility.","schema":"choice_text"}'::jsonb, 542, 'regulation', 'scenario', 'cancel first gett know last minute plans response someone', NULL),
  ('discovery_question', 'emotional.sc_good_news', 'emotional', '{"text":"You get wonderful news on a busy weekday. How would you like to share it?","choices":["Call someone straight away","Save it for a quiet evening","Celebrate with a small treat","Keep it to myself for a while"],"tags":[["social:people"],["enjoy:quiet"],["enjoy:dining"],["social:alone"]],"insight":"How you share joy says something about the kind of closeness you enjoy.","schema":"choice_text"}'::jsonb, 543, 'care', 'scenario', 'busy get like news share weekday wonderful', NULL),
  ('discovery_question', 'emotional.re_feelings_home', 'emotional', '{"text":"How were feelings expressed in the home you grew up in, and what would you like to keep or change?","choices":["Openly","Quietly","Rarely","It varied"],"tags":[[],[],[],[]],"insight":"Reflecting on where we learned to feel can help us choose how we want to love.","schema":"text"}'::jsonb, 544, 'origins', 'reflection', 'change express feel grew home keep like up', NULL),
  ('discovery_question', 'emotional.ex_name_need', 'emotional', '{"text":"This week, try naming one feeling and one need in a private note — for example, “I feel tired; I need an early night.”","choices":["I’ll try it this week","I already do this","Not for me right now"],"tags":[[],[],[]],"insight":"Naming a need privately makes it easier to say out loud later.","schema":"exercise"}'::jsonb, 545, 'needs', 'exercise', 'early example feel naming need night note one private time tired try', NULL),
  ('discovery_question', 'ready.fu_pace', 'ready', '{"text":"You said “{answer}” feels like the right pace. What would help you say so early with someone new?","choices":["Saying it on a first date","Waiting until I feel comfortable","Letting actions show it","Asking about their pace first"],"tags":[[],[],[],[]],"insight":"A pace you can name is a pace you can protect.","schema":"choice_text"}'::jsonb, 546, 'pace', 'followup', 'answer early feel help like new pace right said say someone', 'ready.pace'),
  ('discovery_question', 'ready.fu_brings_you', 'ready', '{"text":"You are looking for “{answer}”. What would tell you a relationship is heading that way?","choices":["Consistent effort","Honest talk about the future","Meeting important people","Feeling at peace"],"tags":[[],[],[],[]],"insight":"Knowing your signposts helps you notice progress without forcing it.","schema":"choice_text"}'::jsonb, 547, 'intentions', 'followup', 'answer head look relationship tell way', 'ready.brings_you'),
  ('discovery_question', 'ready.sc_busy_month', 'ready', '{"text":"Work becomes very busy just as you start seeing someone. What would you do?","choices":["Explain and suggest a simple plan","Keep dates short but regular","Pause until things calm down","Ask what would work for them"],"tags":[[],[],[],[]],"insight":"Being honest about your capacity is a kindness to both of you.","schema":"choice_text"}'::jsonb, 548, 'availability', 'scenario', 'becom busy seeing someone start work', NULL),
  ('discovery_question', 'ready.sc_first_date_nerves', 'ready', '{"text":"You feel nervous before a first date. What helps you most?","choices":["A walk beforehand","Talking to a friend","Planning what to wear and say","Reminding myself it is just a conversation"],"tags":[["enjoy:outdoors"],["social:people"],["practical"],["reassurance"]],"insight":"Nerves often mean something matters to you.","schema":"choice_text"}'::jsonb, 549, 'readiness', 'scenario', 'date feel first help nervou', NULL),
  ('discovery_question', 'ready.re_open_heart', 'ready', '{"text":"What would help you feel open to love again — or for the first time?","choices":["Time","Trust","Self-acceptance","Someone patient"],"tags":[[],[],[],[]],"insight":"Openness grows at its own pace.","schema":"text"}'::jsonb, 550, 'growth', 'reflection', 'again feel first help love open time', NULL),
  ('discovery_question', 'ready.ex_intention', 'ready', '{"text":"Before your next date or conversation, write one intention for how you want to show up.","choices":["I’ll try it this week","I already do this","Not for me right now"],"tags":[[],[],[]],"insight":"Small intentions help us act from our values rather than our nerves.","schema":"exercise"}'::jsonb, 551, 'intentions', 'exercise', 'date intention next one show talk up want write', NULL),
  ('discovery_question', 'communication.fu_sensitive', 'communication', '{"text":"You prefer sensitive conversations “{answer}”. What could a partner do to make that easier?","choices":["Give me a heads-up","Choose a calm moment","Listen before responding","Check in afterwards"],"tags":[[],[],[],[]],"insight":"Telling someone how to reach you well is a generous thing to do.","schema":"choice_text"}'::jsonb, 552, 'hard_talks', 'followup', 'answer convers easier make partner prefer sensitive', 'communication.sensitive'),
  ('discovery_question', 'communication.fu_praise', 'communication', '{"text":"You like appreciation “{answer}”. How often would you like to hear it?","choices":["Little and often","On special occasions","When it is truly meant","I am still learning this"],"tags":[[],[],[],[]],"insight":"Frequency matters as much as form.","schema":"choice_text"}'::jsonb, 553, 'appreciation', 'followup', 'answer appreciate hear like often', 'communication.praise'),
  ('discovery_question', 'communication.sc_late_reply', 'communication', '{"text":"Someone you like takes a day to reply to a message. How do you read it?","choices":["They are probably busy","I wonder if they are less interested","I ask gently if all is well","I wait and see"],"tags":[["reassurance"],["care"],["conflict:now"],["conflict:pause"]],"insight":"The stories we tell ourselves about silence are worth checking kindly.","schema":"choice_text"}'::jsonb, 554, 'rhythm', 'scenario', 'like message read reply someone takes time', NULL),
  ('discovery_question', 'communication.sc_joke_landed_badly', 'communication', '{"text":"A joke you made hurt someone’s feelings. What do you do?","choices":["Apologise straight away","Ask what it felt like for them","Explain what I meant","Give them space, then check in"],"tags":[[],[],[],[]],"insight":"Repair begins with curiosity about the other person’s experience.","schema":"choice_text"}'::jsonb, 555, 'repair', 'scenario', 'feel hurt joke made someon', NULL),
  ('discovery_question', 'communication.re_heard', 'communication', '{"text":"Think of a time you felt truly heard. What did the other person do?","choices":["They asked questions","They stayed calm","They remembered later","They did not try to fix it"],"tags":[[],[],[],[]],"insight":"What made you feel heard is often what others need too.","schema":"text"}'::jsonb, 556, 'attunement', 'reflection', 'feel heard other person think time truly', NULL),
  ('discovery_question', 'communication.ex_question', 'communication', '{"text":"In your next real conversation, ask one clarifying question before sharing your view.","choices":["I’ll try it this week","I already do this","Not for me right now"],"tags":[[],[],[]],"insight":"A single question can change the tone of a whole conversation.","schema":"exercise"}'::jsonb, 557, 'attunement', 'exercise', 'ask clarify next one question real shar talk view', NULL),
  ('discovery_question', 'values.fu_quality', 'values', '{"text":"You chose “{answer}” as the quality that matters most. Where do you practise it in your own life?","choices":["With family","At work","With friends","Quietly, with myself"],"tags":[[],[],[],[]],"insight":"The qualities we value in others usually live in us too.","schema":"choice_text"}'::jsonb, 558, 'character', 'followup', 'answer chose life matter own practise quality', 'values.quality'),
  ('discovery_question', 'values.fu_build', 'values', '{"text":"You would most like to build “{answer}” together. What is one small step toward it you could take now?","choices":["Learn something new","Save toward it","Talk to someone who has it","Simply notice what I want"],"tags":[[],[],[],[]],"insight":"Purpose grows from small, repeated steps.","schema":"choice_text"}'::jsonb, 559, 'purpose', 'followup', 'answer build like now one small step take together toward', 'values.build'),
  ('discovery_question', 'values.sc_different_beliefs', 'values', '{"text":"You discover someone you like holds beliefs different from yours. What would you want to understand first?","choices":["What those beliefs mean to them","How they would shape family life","Whether we respect each other’s views","How important it is to each of us"],"tags":[[],[],[],[]],"insight":"Curiosity about difference can show you what is truly non-negotiable.","schema":"choice_text"}'::jsonb, 560, 'meaning', 'scenario', 'belief different discover first holds like someone understand want', NULL),
  ('discovery_question', 'values.sc_free_saturday', 'values', '{"text":"You have a completely free Saturday. How would you most like to spend it?","choices":["Helping in my community","Making or learning something","Outdoors","With people I love"],"tags":[["enjoy:service"],["enjoy:creative"],["enjoy:outdoors"],["social:people","enjoy:friends"]],"insight":"How you spend free time can reveal what restores you.","schema":"choice_text"}'::jsonb, 561, 'purpose', 'scenario', 'complete free have like saturday spend', NULL),
  ('discovery_question', 'values.re_legacy', 'values', '{"text":"What would you like the people closest to you to say you stood for?","choices":["Kindness","Faithfulness","Courage","Generosity"],"tags":[[],[],[],[]],"insight":"A sense of what you stand for can steady you in uncertain moments.","schema":"text"}'::jsonb, 562, 'purpose', 'reflection', 'closest like people say stood', NULL),
  ('discovery_question', 'values.ex_value_action', 'values', '{"text":"Choose one action this week that reflects a value you care about, however small.","choices":["I’ll try it this week","I already do this","Not for me right now"],"tags":[[],[],[]],"insight":"Values feel most real when we act on them.","schema":"exercise"}'::jsonb, 563, 'character', 'exercise', 'action care choose however one reflect small time value', NULL),
  ('discovery_question', 'affection.fu_appreciated', 'affection', '{"text":"You feel appreciated through “{answer}”. What is a small example that would mean a lot?","choices":["A message in the middle of the day","Undivided attention over dinner","Help with something on my list","A hug at the door"],"tags":[[],[],[],[]],"insight":"Specific examples make it easier for someone to love you well.","schema":"choice_text"}'::jsonb, 564, 'receiving', 'followup', 'answer appreciate example feel lot mean small through', 'affection.appreciated'),
  ('discovery_question', 'affection.fu_public', 'affection', '{"text":"You said “{answer}” about affection in public. How would you let someone know?","choices":["Tell them early","Show them gently","Wait for it to come up","Ask about their comfort first"],"tags":[[],[],[],[]],"insight":"Comfort levels differ — saying yours early is a form of care.","schema":"choice_text"}'::jsonb, 565, 'boundaries', 'followup', 'answer know let love public said someone', 'affection.public'),
  ('discovery_question', 'affection.sc_forgot_date', 'affection', '{"text":"Someone you are seeing forgets a date that matters to you. How do you respond?","choices":["Tell them how I feel","Let it go this time","Remind them kindly next time","Plan something together instead"],"tags":[[],[],[],[]],"insight":"How we handle small disappointments shapes how safe love feels.","schema":"choice_text"}'::jsonb, 566, 'gestures', 'scenario', 'date forget matter respond seeing someone', NULL),
  ('discovery_question', 'affection.sc_rainy_evening', 'affection', '{"text":"Your plans fall through on a rainy evening. What would make it lovely anyway?","choices":["Cooking together","A film and blankets","A board game","A long phone call"],"tags":[["enjoy:dining"],["enjoy:quiet"],["enjoy:games"],["love:time"]],"insight":"The best moments are often the unplanned ones.","schema":"choice_text"}'::jsonb, 567, 'dates', 'scenario', 'anyway fall love make plans rainy through time', NULL),
  ('discovery_question', 'affection.re_loved', 'affection', '{"text":"Describe a moment when you felt deeply cared for. What made it special?","choices":["It was unexpected","It was thoughtful","It was at the right time","It came from the right person"],"tags":[[],[],[],[]],"insight":"Memories of being cared for can guide what you ask for now.","schema":"text"}'::jsonb, 568, 'receiving', 'reflection', 'cared deep describe feel made moment special', NULL),
  ('discovery_question', 'affection.ex_gesture', 'affection', '{"text":"Notice which everyday gestures warm you this week — write down one.","choices":["I’ll try it this week","I already do this","Not for me right now"],"tags":[[],[],[]],"insight":"Paying attention to warmth helps you recognise it when it comes.","schema":"exercise"}'::jsonb, 569, 'giving', 'exercise', 'down everyday gestur notice one time warm write', NULL),
  ('discovery_question', 'future.fu_imagine', 'future', '{"text":"You imagine a future of “{answer}”. What would need to be true for it to feel real?","choices":["Stability at work","The right partner","Good health","Time and patience"],"tags":[[],[],[],[]],"insight":"Naming conditions turns a dream into a plan you can work toward.","schema":"choice_text"}'::jsonb, 570, 'vision', 'followup', 'answer feel future imagine need real true', 'future.imagine'),
  ('discovery_question', 'future.fu_home', 'future', '{"text":"You picture a home that feels “{answer}”. Which room or ritual would matter most?","choices":["The kitchen table","A quiet morning routine","A space for friends","A garden or balcony"],"tags":[[],[],[],[]],"insight":"Small rituals often matter more than big plans.","schema":"choice_text"}'::jsonb, 571, 'home', 'followup', 'answer feel home matter picture ritual room', 'future.home'),
  ('discovery_question', 'future.sc_job_offer', 'future', '{"text":"A dream job is offered in another city, early in a serious relationship. What would you do?","choices":["Talk it through before deciding","Take it and try distance","Stay for the relationship","Look for a middle path"],"tags":[[],[],[],[]],"insight":"Big decisions are easier when both people’s hopes are on the table.","schema":"choice_text"}'::jsonb, 572, 'place', 'scenario', 'another city dream early job offer relationship seriou', NULL),
  ('discovery_question', 'future.sc_family_traditions', 'future', '{"text":"Your family has a tradition your partner finds unfamiliar. How would you introduce it?","choices":["Explain what it means to me","Invite them gently","Let them watch first","Ask about their traditions too"],"tags":[[],[],[],[]],"insight":"Sharing traditions is a way of sharing where you come from.","schema":"choice_text"}'::jsonb, 573, 'legacy', 'scenario', 'fami finds has introduce partner tradition unfamiliar', NULL),
  ('discovery_question', 'future.re_five_years', 'future', '{"text":"In five years, what would make you feel your life is on the right track?","choices":["Peace of mind","Growth","Belonging","Adventure"],"tags":[[],[],[],[]],"insight":"Your own sense of “on track” is worth defining for yourself.","schema":"text"}'::jsonb, 574, 'goals', 'reflection', 'feel five life make right track years', NULL),
  ('discovery_question', 'future.ex_goal_step', 'future', '{"text":"Write down one personal goal for this year and one small step toward it.","choices":["I’ll try it this week","I already do this","Not for me right now"],"tags":[[],[],[]],"insight":"Your goals matter on their own, not only as part of a relationship.","schema":"exercise"}'::jsonb, 575, 'goals', 'exercise', 'down goal one personal small step toward write year', NULL),
  ('discovery_question', 'conflict.fu_helps', 'conflict', '{"text":"You said “{answer}” helps during disagreements. How would you ask for it in the moment?","choices":["“Can we take ten minutes?”","“Help me understand.”","“Let’s focus on one thing.”","“What would work for both of us?”"],"tags":[[],[],[],[]],"insight":"Having your words ready makes them easier to use under pressure.","schema":"choice_text"}'::jsonb, 576, 'disagreement', 'followup', 'answer ask conflict help moment said', 'conflict.helps'),
  ('discovery_question', 'conflict.fu_mistake', 'conflict', '{"text":"When you make a mistake you tend to “{answer}”. What do you need from the other person afterwards?","choices":["Forgiveness in words","Time","To move on together","Honesty about how they feel"],"tags":[[],[],[],[]],"insight":"Repair is a two-way conversation.","schema":"choice_text"}'::jsonb, 577, 'accountability', 'followup', 'afterward answer make mistake need other person tend', 'conflict.mistake'),
  ('discovery_question', 'conflict.sc_raised_voice', 'conflict', '{"text":"A discussion gets heated and voices rise. What would you do?","choices":["Suggest a pause","Lower my own voice","Name what is happening","Step away and come back"],"tags":[["conflict:pause"],["practical"],["conflict:now"],["conflict:pause"]],"insight":"A respectful pause can protect what matters while feelings settle.","schema":"choice_text"}'::jsonb, 578, 'disagreement', 'scenario', 'discussion gets heat rise voic', NULL),
  ('discovery_question', 'conflict.sc_unfair_criticism', 'conflict', '{"text":"You receive criticism that feels unfair. What is your first step?","choices":["Ask for an example","Take time to think","Share my side calmly","Look for what might be true"],"tags":[[],[],[],[]],"insight":"Even unfair feedback can contain something useful — and you can still disagree.","schema":"choice_text"}'::jsonb, 579, 'feedback', 'scenario', 'criticism feel first receive step unfair', NULL),
  ('discovery_question', 'conflict.re_grew', 'conflict', '{"text":"Think of a disagreement that brought you closer to someone. What made the difference?","choices":["Honesty","Patience","Humour","An apology"],"tags":[[],[],[],[]],"insight":"Conflict handled well can deepen trust.","schema":"text"}'::jsonb, 580, 'growth', 'reflection', 'brought closer conflict difference made someone think', NULL),
  ('discovery_question', 'conflict.ex_need_statement', 'conflict', '{"text":"Practise saying what you need without blame: “I feel ___ when ___, and I need ___.”","choices":["I’ll try it this week","I already do this","Not for me right now"],"tags":[[],[],[]],"insight":"A clear, kind request is easier to hear than a complaint.","schema":"exercise"}'::jsonb, 581, 'repair', 'exercise', 'blame feel need practise saying without', NULL),
  ('discovery_question', 'money.fu_manage', 'money', '{"text":"You would like money managed through “{answer}”. What would make that feel fair?","choices":["Contributing in proportion to income","Splitting equally","Regular check-ins","Shared goals we both chose"],"tags":[[],[],[],[]],"insight":"Fairness looks different to different people — it is worth defining together.","schema":"choice_text"}'::jsonb, 582, 'structure', 'followup', 'answer fair feel like make manag money through', 'money.manage'),
  ('discovery_question', 'money.fu_generosity', 'money', '{"text":"You said giving is “{answer}” to you. How would you want to handle it as a couple?","choices":["Decide together","Each give our own way","Set a shared amount","Talk about it case by case"],"tags":[[],[],[],[]],"insight":"Agreeing on generosity early prevents quiet resentment later.","schema":"choice_text"}'::jsonb, 583, 'generosity', 'followup', 'answer couple giving handle said want', 'money.generosity'),
  ('discovery_question', 'money.sc_big_purchase', 'money', '{"text":"Your partner wants a big purchase you think is unnecessary. What would you do?","choices":["Ask what it means to them","Suggest waiting a month","Share my concerns honestly","Look for a compromise"],"tags":[[],[],[],[]],"insight":"Money conversations are often conversations about values.","schema":"choice_text"}'::jsonb, 584, 'priorities', 'scenario', 'big partner purchase think unnecessary wants', NULL),
  ('discovery_question', 'money.sc_family_help', 'money', '{"text":"A family member asks you both for financial help. How would you approach it?","choices":["Decide together before answering","Help if we can afford it","Set a clear limit","Offer help that is not money"],"tags":[[],[],[],[]],"insight":"Deciding together protects both your relationship and your boundaries.","schema":"choice_text"}'::jsonb, 585, 'openness', 'scenario', 'approach asks fami help member money', NULL),
  ('discovery_question', 'money.re_money_story', 'money', '{"text":"What did you learn about money growing up, and how does it show up for you now?","choices":["To save carefully","To be generous","To worry about it","Not to talk about it"],"tags":[[],[],[],[]],"insight":"Our money stories often explain our money feelings.","schema":"text"}'::jsonb, 586, 'openness', 'reflection', 'grow learn money now show up', NULL),
  ('discovery_question', 'money.ex_budget_sketch', 'money', '{"text":"Sketch a simple monthly budget that reflects your own priorities — just for you.","choices":["I’ll try it this week","I already do this","Not for me right now"],"tags":[[],[],[]],"insight":"Clarity about your own priorities makes shared planning easier.","schema":"exercise"}'::jsonb, 587, 'structure', 'exercise', 'money month own priority reflect simple sketch', NULL);
