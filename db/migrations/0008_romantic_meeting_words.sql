-- 0008: meeting codes become two romantic words ("moonlit promise") instead of six random characters.
-- Safety is unchanged: words only work around the date, the two members always get different words,
-- three wrong attempts raise a safety alert, and the words are deleted after the date.

DELETE FROM meeting_codes;  -- no live dates exist before this change; old-format codes are dropped
ALTER TABLE meeting_codes DROP CONSTRAINT meeting_codes_code_check;
ALTER TABLE meeting_codes ADD CONSTRAINT meeting_codes_code_check CHECK (code ~ '^[a-z]{3,12} [a-z]{3,12}$');

CREATE OR REPLACE FUNCTION _new_meeting_code() RETURNS text AS $$
  WITH words AS (
    SELECT ARRAY['amber','ardent','blessed','blooming','bright','cherished','crimson','dawning','dear','devoted',
                 'dreaming','evening','faithful','fond','gentle','gilded','glowing','golden','gracious','hallowed',
                 'heartfelt','honeyed','hopeful','ivory','joyful','kindred','lavender','lilac','loving','lucky',
                 'lunar','merry','misty','moonlit','morning','pearl','petal','quiet','radiant','rosy',
                 'sacred','scarlet','serene','silken','silver','smitten','starlit','steadfast','summer','sunlit',
                 'sweet','tender','true','twilight','velvet','violet','warm','whispered','willow','winsome'] AS adj,
           ARRAY['anchor','aria','ballad','blossom','bouquet','candle','carousel','chapel','compass','daisy',
                 'devotion','dove','dream','ember','embrace','garden','glimmer','harbor','harmony','haven',
                 'heart','horizon','hymn','jasmine','keepsake','lantern','letter','locket','lullaby','magnolia',
                 'meadow','melody','moon','nightingale','orchard','peony','poem','promise','quill','rainbow',
                 'ribbon','rose','serenade','sonnet','sparrow','star','sunrise','swan','tulip','valentine',
                 'veil','vow','waltz','wildflower','wish','sweetheart','cameo','canticle','eden','evensong'] AS noun),
  r AS (SELECT decode(replace(gen_random_uuid()::text, '-', ''), 'hex') AS b)
  SELECT adj[1 + ((get_byte(b, 0) * 256 + get_byte(b, 1)) % array_length(adj, 1))] || ' ' ||
         noun[1 + ((get_byte(b, 2) * 256 + get_byte(b, 3)) % array_length(noun, 1))]
    FROM words, r;
$$ LANGUAGE sql VOLATILE;

-- The two members of a date always receive different words.
CREATE FUNCTION distinct_meeting_words() RETURNS trigger AS $$
BEGIN
  WHILE EXISTS (SELECT 1 FROM meeting_codes WHERE match_id = NEW.match_id AND account_id <> NEW.account_id
                  AND (code = NEW.code OR split_part(code, ' ', 2) = split_part(NEW.code, ' ', 2))) LOOP
    NEW.code := _new_meeting_code();
  END LOOP;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER meeting_codes_distinct
  BEFORE INSERT ON meeting_codes
  FOR EACH ROW EXECUTE FUNCTION distinct_meeting_words();

-- Matching ignores case and extra spaces: "Moonlit  Promise" equals "moonlit promise".
CREATE OR REPLACE FUNCTION confirm_meeting_code(p_match uuid, p_account uuid, p_code text) RETURNS boolean AS $$
DECLARE v_plan date_plans; v_ok boolean; v_fails int;
BEGIN
  IF _lock_for_participant(p_match, p_account) <> 'date_scheduled' THEN
    RAISE EXCEPTION 'there is no confirmed date' USING ERRCODE = 'check_violation';
  END IF;
  SELECT * INTO v_plan FROM date_plans WHERE match_id = p_match;
  IF now() < v_plan.starts_at - interval '1 hour' OR now() > v_plan.ends_at THEN
    RAISE EXCEPTION 'your meeting words only work around the time of your date' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE meeting_codes SET confirmed_by_other_at = coalesce(confirmed_by_other_at, now())
   WHERE match_id = p_match AND account_id = _other_participant(p_match, p_account)
     AND code = regexp_replace(lower(trim(p_code)), '\s+', ' ', 'g')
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
    VALUES (p_match, p_account, 'code_mismatch', 'high', 'Member could not confirm the other person''s meeting words three times.');
  END IF;
  RETURN false;
END;
$$ LANGUAGE plpgsql;
