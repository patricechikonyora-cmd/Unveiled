-- 0012: Content Studio (managed, versioned content with rotation), international support resources,
-- the Content Studio staff role, and native-app device registration.
--
-- Content is edited by staff with the 'content' or 'admin' role. Every change writes an immutable revision
-- and an audit event. Members only ever see published items. Retiring a Discovery question keeps members'
-- existing answers (they remain theirs) but stops it being offered.

ALTER TYPE staff_role ADD VALUE IF NOT EXISTS 'content';

CREATE TABLE discovery_rooms (
  id          text PRIMARY KEY CHECK (id ~ '^[a-z]{2,20}$'),
  name        text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 40),
  tagline     text NOT NULL CHECK (char_length(tagline) BETWEEN 2 AND 60),
  sort_order  int NOT NULL DEFAULT 0
);

CREATE TABLE content_items (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind          text NOT NULL CHECK (kind IN ('discovery_question', 'daily_prompt', 'date_prompt', 'lab_scenario', 'support_resource')),
  key           text NOT NULL CHECK (key ~ '^[a-z0-9_.]{2,60}$'),
  room          text REFERENCES discovery_rooms(id) DEFERRABLE INITIALLY DEFERRED,
  body          jsonb NOT NULL,
  status        text NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'retired')),
  version       int NOT NULL DEFAULT 1,
  sort_order    int NOT NULL DEFAULT 0,
  updated_by    uuid REFERENCES accounts(id) ON DELETE SET NULL,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  published_at  timestamptz DEFAULT now(),
  UNIQUE (kind, key),
  CONSTRAINT room_only_for_questions CHECK ((kind = 'discovery_question') = (room IS NOT NULL))
);
CREATE INDEX content_items_live ON content_items (kind, status, sort_order);

CREATE TABLE content_revisions (
  id          bigserial PRIMARY KEY,
  item_id     uuid NOT NULL REFERENCES content_items(id) ON DELETE CASCADE,
  version     int NOT NULL,
  body        jsonb NOT NULL,
  status      text NOT NULL,
  changed_by  uuid REFERENCES accounts(id) ON DELETE SET NULL,
  changed_at  timestamptz NOT NULL DEFAULT now()
);

CREATE FUNCTION content_revision() RETURNS trigger AS $$
BEGIN
  INSERT INTO content_revisions (item_id, version, body, status, changed_by) VALUES (NEW.id, NEW.version, NEW.body, NEW.status, NEW.updated_by);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER content_items_revision AFTER INSERT OR UPDATE ON content_items FOR EACH ROW EXECUTE FUNCTION content_revision();

CREATE FUNCTION content_revisions_append_only() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'content revisions are append-only' USING ERRCODE = 'insufficient_privilege'; END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER content_revisions_immutable BEFORE UPDATE OR DELETE ON content_revisions FOR EACH ROW EXECUTE FUNCTION content_revisions_append_only();

-- Keys created in the studio carry a short unique suffix, which may include digits.
ALTER TABLE discovery_answers DROP CONSTRAINT discovery_answers_question_key_check;
ALTER TABLE discovery_answers ADD CONSTRAINT discovery_answers_question_key_check CHECK (question_key ~ '^[a-z0-9_.]{2,60}$');

-- Native apps register for push notifications. Sending is not wired up until APNs/FCM credentials exist.
CREATE TABLE device_tokens (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id    uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  platform      text NOT NULL CHECK (platform IN ('ios', 'android', 'web')),
  token         text NOT NULL UNIQUE CHECK (char_length(token) BETWEEN 10 AND 4096),
  app_version   text CHECK (app_version IS NULL OR char_length(app_version) <= 40),
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX device_tokens_owner ON device_tokens (account_id);

-- Seed content (reviewed copy; editable in the Content Studio).
INSERT INTO discovery_rooms (id, name, tagline, sort_order) VALUES
  ('emotional', 'Emotional World', 'Know your heart', 0),
  ('ready', 'Ready for Love', 'Your intentions', 1),
  ('communication', 'Communication', 'How you connect', 2),
  ('values', 'Values & Purpose', 'What guides you', 3),
  ('affection', 'Love & Affection', 'Feeling cherished', 4),
  ('future', 'Our Future', 'Dreams ahead', 5),
  ('conflict', 'Conflict & Growth', 'Growing through it', 6),
  ('money', 'Money & Partnership', 'Building together', 7);

INSERT INTO content_items (kind, key, room, body, sort_order) VALUES
  ('discovery_question', 'emotional.after_hard_day', 'emotional', '{"text":"After a difficult day, what helps most?","choices":["Someone listening","Time alone","Practical help","Reassurance"],"insight":"Saying what you need makes it easier for someone to give it."}'::jsonb, 0),
  ('discovery_question', 'emotional.feel_safe', 'emotional', '{"text":"What makes you feel emotionally safe?","choices":["Honesty","Consistency","Respect for boundaries","Acceptance"],"insight":"Trust grows through reliability and respect."}'::jsonb, 1),
  ('discovery_question', 'emotional.when_upset', 'emotional', '{"text":"When you are upset, what do you prefer?","choices":["Talk it through now","Reflect first","Write down my feelings","Seek another perspective"],"insight":"Naming feelings can make hard conversations easier."}'::jsonb, 2),
  ('discovery_question', 'emotional.recharge', 'emotional', '{"text":"What helps you feel most like yourself again?","choices":["Quiet time","Time with friends","Being outdoors","Doing something creative"],"insight":"Knowing how you recharge helps you ask for it."}'::jsonb, 3),
  ('discovery_question', 'emotional.comfort', 'emotional', '{"text":"When someone you love is hurting, you usually…","choices":["Listen closely","Offer practical help","Stay close and present","Encourage them gently"],"insight":"How you comfort others often mirrors what comforts you."}'::jsonb, 4),
  ('discovery_question', 'ready.brings_you', 'ready', '{"text":"What brings you to a relationship?","choices":["Building a life together","Companionship","A serious connection","Still figuring it out"],"insight":"Honest intentions help set shared expectations."}'::jsonb, 100),
  ('discovery_question', 'ready.pace', 'ready', '{"text":"What pace feels right to you?","choices":["Build trust slowly","Regular dates","Discuss commitment early","Decide together"],"insight":"A comfortable pace is one you agree on."}'::jsonb, 101),
  ('discovery_question', 'ready.time', 'ready', '{"text":"How much time can you give a relationship right now?","choices":["Regular quality time","Flexible availability","Mostly weekends","I am not sure yet"],"insight":"Being realistic about time is a kindness to you both."}'::jsonb, 102),
  ('discovery_question', 'ready.learned', 'ready', '{"text":"What has a past relationship taught you?","choices":["What I need","What I can give","What to avoid","Still reflecting on it"],"insight":"Reflection turns experience into wisdom."}'::jsonb, 103),
  ('discovery_question', 'ready.sign', 'ready', '{"text":"How would you know you are ready for something serious?","choices":["I feel at peace with myself","My life has room for it","I know what I want","I would decide with them"],"insight":"Readiness looks different for everyone."}'::jsonb, 104),
  ('discovery_question', 'communication.quiet_partner', 'communication', '{"text":"Your partner goes quiet. What do you do?","choices":["Ask if they want to talk","Offer space","Offer to help","Ask what they need"],"insight":"Asking works better than assuming."}'::jsonb, 200),
  ('discovery_question', 'communication.sensitive', 'communication', '{"text":"How do you prefer to have sensitive conversations?","choices":["Face to face","After some preparation","On a walk","In writing first"],"insight":"Choose a way you can both take part in."}'::jsonb, 201),
  ('discovery_question', 'communication.misunderstood', 'communication', '{"text":"When you feel misunderstood, you tend to…","choices":["Explain again","Ask for their perspective","Pause and come back to it","Look for common ground"],"insight":"Listening matters as much as explaining."}'::jsonb, 202),
  ('discovery_question', 'communication.checkin', 'communication', '{"text":"How often would you like to check in during a busy day?","choices":["A few messages","A call in the evening","Only when something matters","We would agree together"],"insight":"Shared expectations prevent small hurts."}'::jsonb, 203),
  ('discovery_question', 'communication.praise', 'communication', '{"text":"How do you prefer to hear appreciation?","choices":["Said out loud","Written down","Shown through actions","In front of people we love"],"insight":"Tell people what reaches you."}'::jsonb, 204),
  ('discovery_question', 'values.build', 'values', '{"text":"What would you most like to build together?","choices":["A family","A shared purpose","A peaceful home","A life of adventure"],"insight":"Shared values can guide big decisions."}'::jsonb, 300),
  ('discovery_question', 'values.quality', 'values', '{"text":"Which quality matters most to you in a partner?","choices":["Honesty","Kindness","Reliability","Curiosity"],"insight":"The qualities you value are worth practising too."}'::jsonb, 301),
  ('discovery_question', 'values.decisions', 'values', '{"text":"What guides your major decisions?","choices":["My principles or faith","Stability","Growth","The people I love"],"insight":"Talk about priorities early."}'::jsonb, 302),
  ('discovery_question', 'values.community', 'values', '{"text":"What role should community play in your life together?","choices":["Central to our life","Important but balanced","A small, close circle","We would find our own way"],"insight":"Community shapes how a couple lives."}'::jsonb, 303),
  ('discovery_question', 'values.faith_practice', 'values', '{"text":"How would you like faith or meaning to show up at home?","choices":["Shared daily practice","Shared values, own practice","Respect for different beliefs","Still exploring"],"insight":"Talk openly about meaning and belief."}'::jsonb, 304),
  ('discovery_question', 'affection.appreciated', 'affection', '{"text":"What makes you feel appreciated?","choices":["Thoughtful words","Quality time","Helpful actions","Affection"],"insight":"Preferences can change, so keep asking each other."}'::jsonb, 400),
  ('discovery_question', 'affection.show', 'affection', '{"text":"How do you usually show appreciation?","choices":["With words","With actions","With my time","With surprises"],"insight":"Share how you give love as well as how you receive it."}'::jsonb, 401),
  ('discovery_question', 'affection.ideal_date', 'affection', '{"text":"Your ideal date is…","choices":["Dinner","A long walk","Something creative","A small adventure"],"insight":"Make room for what you both enjoy."}'::jsonb, 402),
  ('discovery_question', 'affection.surprise', 'affection', '{"text":"Which surprise would mean the most to you?","choices":["A handwritten note","A planned day together","A small gift","A favour done quietly"],"insight":"Small gestures carry big meaning."}'::jsonb, 403),
  ('discovery_question', 'affection.public', 'affection', '{"text":"How do you feel about affection in public?","choices":["Love it","A little is lovely","I prefer privacy","It depends on the moment"],"insight":"Comfort levels differ; ask and respect them."}'::jsonb, 404),
  ('discovery_question', 'future.imagine', 'future', '{"text":"What future do you imagine?","choices":["Family and home","A shared purpose","Travel","Peace and stability"],"insight":"Goals make good conversation starters."}'::jsonb, 500),
  ('discovery_question', 'future.relocation', 'future', '{"text":"How do you feel about moving for a relationship?","choices":["We would decide together","It depends on careers","I would prioritise stability","Open to distance for a while"],"insight":"Consider both people’s needs."}'::jsonb, 501),
  ('discovery_question', 'future.goals', 'future', '{"text":"How should a couple set goals?","choices":["Plan regularly","Stay flexible","Keep individual and shared goals","Agree priorities together"],"insight":"A shared vision can hold two people’s ambitions."}'::jsonb, 502),
  ('discovery_question', 'future.home', 'future', '{"text":"What would your ideal home feel like?","choices":["Calm and peaceful","Full of people","Creative and lively","Simple and practical"],"insight":"A shared picture of home helps you build it."}'::jsonb, 503),
  ('discovery_question', 'future.ten_years', 'future', '{"text":"In ten years, what would make you proud?","choices":["A loving family","A purpose fulfilled","A life well travelled","Peace of mind"],"insight":"Pride points to what you value most."}'::jsonb, 504),
  ('discovery_question', 'conflict.helps', 'conflict', '{"text":"What helps you most during a disagreement?","choices":["A short break","Listening first","One issue at a time","Finding a compromise"],"insight":"A respectful pause can help."}'::jsonb, 600),
  ('discovery_question', 'conflict.mistake', 'conflict', '{"text":"When you make a mistake, you usually…","choices":["Apologise","Reflect and explain","Show the change","Ask how to make it right"],"insight":"Acknowledge the impact and help repair it."}'::jsonb, 601),
  ('discovery_question', 'conflict.different', 'conflict', '{"text":"When you want different things, you…","choices":["Take turns","Look for a third option","Talk about why","Accept the difference"],"insight":"Not every difference needs resolving."}'::jsonb, 602),
  ('discovery_question', 'conflict.repair', 'conflict', '{"text":"After an argument, what helps you reconnect?","choices":["A sincere apology","Time together","Talking it through","A kind gesture"],"insight":"Repair matters more than never disagreeing."}'::jsonb, 603),
  ('discovery_question', 'conflict.feedback', 'conflict', '{"text":"When a partner points out something hard, you…","choices":["Listen first","Need time to think","Ask questions","Explain my side"],"insight":"Receiving feedback well is a gift to both of you."}'::jsonb, 604),
  ('discovery_question', 'money.manage', 'money', '{"text":"How would you like to manage money as a couple?","choices":["Separate, with shared bills","Joint finances","A combination","Decide together"],"insight":"Openness and agreement matter more than the method."}'::jsonb, 700),
  ('discovery_question', 'money.save_or_travel', 'money', '{"text":"One of you wants to save, the other to travel. You…","choices":["Budget for both","Talk about priorities","Set a savings target first","Find cheaper ways to travel"],"insight":"Shared planning can make room for both."}'::jsonb, 701),
  ('discovery_question', 'money.when_discuss', 'money', '{"text":"When should couples discuss big financial commitments?","choices":["Early in a serious relationship","Before moving in","Before engagement","Before any major decision"],"insight":"Talk about expectations before commitments."}'::jsonb, 702),
  ('discovery_question', 'money.generosity', 'money', '{"text":"How do you feel about giving to others?","choices":["Very important to me","Within a set budget","Case by case","We would decide together"],"insight":"Generosity is easier when you agree on it."}'::jsonb, 703),
  ('discovery_question', 'money.debt', 'money', '{"text":"How would you approach a partner’s debt?","choices":["Face it together","Help them plan","Keep finances separate","Talk before deciding"],"insight":"Openness about debt builds trust."}'::jsonb, 704),
  ('daily_prompt', 'daily_1', NULL, '{"text":"What makes you feel truly loved?"}'::jsonb, 0),
  ('daily_prompt', 'daily_2', NULL, '{"text":"What does a peaceful home feel like to you?"}'::jsonb, 1),
  ('daily_prompt', 'daily_3', NULL, '{"text":"Which promise matters most to you?"}'::jsonb, 2),
  ('daily_prompt', 'daily_4', NULL, '{"text":"When do you feel most like yourself?"}'::jsonb, 3),
  ('daily_prompt', 'daily_5', NULL, '{"text":"What did love look like in the home you grew up in?"}'::jsonb, 4),
  ('daily_prompt', 'daily_6', NULL, '{"text":"What are you hoping to give a partner?"}'::jsonb, 5),
  ('daily_prompt', 'daily_7', NULL, '{"text":"What small kindness meant the most to you this week?"}'::jsonb, 6),
  ('daily_prompt', 'daily_8', NULL, '{"text":"What would you like to be remembered for?"}'::jsonb, 7),
  ('daily_prompt', 'daily_9', NULL, '{"text":"What does a good apology sound like to you?"}'::jsonb, 8),
  ('daily_prompt', 'daily_10', NULL, '{"text":"Which tradition would you love to pass on?"}'::jsonb, 9),
  ('daily_prompt', 'daily_11', NULL, '{"text":"What makes a day feel well spent?"}'::jsonb, 10),
  ('daily_prompt', 'daily_12', NULL, '{"text":"What does trust look like in everyday life?"}'::jsonb, 11),
  ('daily_prompt', 'daily_13', NULL, '{"text":"What are you learning about yourself lately?"}'::jsonb, 12),
  ('daily_prompt', 'daily_14', NULL, '{"text":"What would make next year a good one?"}'::jsonb, 13),
  ('date_prompt', 'date_1', NULL, '{"text":"What are you looking forward to this year?"}'::jsonb, 0),
  ('date_prompt', 'date_2', NULL, '{"text":"What is one of your happiest memories?"}'::jsonb, 1),
  ('date_prompt', 'date_3', NULL, '{"text":"What would your ideal Sunday look like?"}'::jsonb, 2),
  ('date_prompt', 'date_4', NULL, '{"text":"Who has shaped you the most?"}'::jsonb, 3),
  ('date_prompt', 'date_5', NULL, '{"text":"What is something you are proud of?"}'::jsonb, 4),
  ('date_prompt', 'date_6', NULL, '{"text":"Where would you love to travel, and why?"}'::jsonb, 5),
  ('date_prompt', 'date_7', NULL, '{"text":"What makes you laugh every time?"}'::jsonb, 6),
  ('date_prompt', 'date_8', NULL, '{"text":"What is a small thing that always makes your day better?"}'::jsonb, 7),
  ('lab_scenario', 'save_or_travel', NULL, '{"scenario":"Your partner wants to save for a home, but you want to travel. What would you do?","choices":["Plan for both","Prioritise saving","Prioritise travel","Discuss what each goal means"],"guidance":"Talk about why each goal matters to each of you, then build a shared plan that makes room for both."}'::jsonb, 0),
  ('lab_scenario', 'holiday_families', NULL, '{"scenario":"Both families want you for the holidays. What would you suggest?","choices":["Alternate each year","Split the day","Start our own tradition","Talk to both families together"],"guidance":"Decide together first, then share the plan kindly. Fairness over time matters more than any single year."}'::jsonb, 1),
  ('lab_scenario', 'busy_season', NULL, '{"scenario":"Work gets very busy for your partner for a month. What helps most?","choices":["Protect one evening a week","Take on more at home","Short daily check-ins","Plan something for afterwards"],"guidance":"Name the season, agree what support looks like, and plan a way to reconnect when it ends."}'::jsonb, 2),
  ('lab_scenario', 'different_friends', NULL, '{"scenario":"You don’t click with one of your partner’s close friends. What would you do?","choices":["Give it more time","Talk to my partner honestly","Keep it polite and brief","Find a shared activity"],"guidance":"Be honest without asking your partner to choose. Respect for their friendships builds trust."}'::jsonb, 3),
  ('support_resource', 'us_988', NULL, '{"country":"US","name":"988 Suicide & Crisis Lifeline","contact":"Call or text 988","url":"https://988lifeline.org/","emergency":"911"}'::jsonb, 0),
  ('support_resource', 'ca_988', NULL, '{"country":"CA","name":"9-8-8: Suicide Crisis Helpline","contact":"Call or text 9-8-8","url":"https://988.ca/","emergency":"911"}'::jsonb, 1),
  ('support_resource', 'gb_samaritans', NULL, '{"country":"GB","name":"Samaritans","contact":"Call 116 123 (free, 24/7)","url":"https://www.samaritans.org/","emergency":"999"}'::jsonb, 2),
  ('support_resource', 'ie_samaritans', NULL, '{"country":"IE","name":"Samaritans Ireland","contact":"Call 116 123 (free, 24/7)","url":"https://www.samaritans.org/ireland/","emergency":"112 or 999"}'::jsonb, 3),
  ('support_resource', 'au_lifeline', NULL, '{"country":"AU","name":"Lifeline Australia","contact":"Call 13 11 14","url":"https://www.lifeline.org.au/","emergency":"000"}'::jsonb, 4),
  ('support_resource', 'nz_1737', NULL, '{"country":"NZ","name":"1737, Need to talk?","contact":"Call or text 1737 (free, 24/7)","url":"https://1737.org.nz/","emergency":"111"}'::jsonb, 5),
  ('support_resource', 'za_sadag', NULL, '{"country":"ZA","name":"SADAG Suicide Crisis Helpline","contact":"Call 0800 567 567 (24 hours)","url":"https://www.sadag.org/","emergency":"10111 (police) or 112 from a mobile"}'::jsonb, 6),
  ('support_resource', 'intl_findahelpline', NULL, '{"country":"*","name":"Find a Helpline","contact":"Free, confidential helplines in your country","url":"https://findahelpline.com/","emergency":"your local emergency number"}'::jsonb, 7);
