-- 045 — Leitura pública do engagement de stories limitada à story pai.
--
-- Na 041, `story_views_read`, `story_likes_read`, `story_reactions_read`,
-- `story_poll_votes_read` e `story_replies_read` eram `USING (true)` —
-- expunham quem viu, gostou, reagiu, votou e respondeu em stories `limited`,
-- não aprovadas, expiradas ou removidas. Passam a exigir que a story pai seja
-- pública: status active, moderação aprovada, `visibility='public'` e não
-- expirada (o mesmo predicado de 043/044 e de `listPublicStories`).
--
-- As políticas `_own` (cada utilizador vê as suas linhas) e `_admin` mantêm-se,
-- tal como a escrita.

BEGIN;

DROP POLICY IF EXISTS story_views_read ON story_views;
CREATE POLICY story_views_read ON story_views FOR SELECT TO PUBLIC
  USING (EXISTS (
    SELECT 1 FROM stories s
     WHERE s.id = story_views.story_id
       AND s.status = 'active'
       AND s.moderation_status = 'approved'
       AND s.visibility = 'public'
       AND (s.expires_at IS NULL OR s.expires_at > NOW())
  ));

DROP POLICY IF EXISTS story_likes_read ON story_likes;
CREATE POLICY story_likes_read ON story_likes FOR SELECT TO PUBLIC
  USING (EXISTS (
    SELECT 1 FROM stories s
     WHERE s.id = story_likes.story_id
       AND s.status = 'active'
       AND s.moderation_status = 'approved'
       AND s.visibility = 'public'
       AND (s.expires_at IS NULL OR s.expires_at > NOW())
  ));

DROP POLICY IF EXISTS story_reactions_read ON story_reactions;
CREATE POLICY story_reactions_read ON story_reactions FOR SELECT TO PUBLIC
  USING (EXISTS (
    SELECT 1 FROM stories s
     WHERE s.id = story_reactions.story_id
       AND s.status = 'active'
       AND s.moderation_status = 'approved'
       AND s.visibility = 'public'
       AND (s.expires_at IS NULL OR s.expires_at > NOW())
  ));

DROP POLICY IF EXISTS story_poll_votes_read ON story_poll_votes;
CREATE POLICY story_poll_votes_read ON story_poll_votes FOR SELECT TO PUBLIC
  USING (EXISTS (
    SELECT 1 FROM stories s
     WHERE s.id = story_poll_votes.story_id
       AND s.status = 'active'
       AND s.moderation_status = 'approved'
       AND s.visibility = 'public'
       AND (s.expires_at IS NULL OR s.expires_at > NOW())
  ));

DROP POLICY IF EXISTS story_replies_read ON story_replies;
CREATE POLICY story_replies_read ON story_replies FOR SELECT TO PUBLIC
  USING (EXISTS (
    SELECT 1 FROM stories s
     WHERE s.id = story_replies.story_id
       AND s.status = 'active'
       AND s.moderation_status = 'approved'
       AND s.visibility = 'public'
       AND (s.expires_at IS NULL OR s.expires_at > NOW())
  ));

COMMIT;
