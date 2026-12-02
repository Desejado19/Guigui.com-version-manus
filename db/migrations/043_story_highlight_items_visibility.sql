-- 043 — Leitura pública de story_highlight_items limitada ao pai visível.
--
-- A política da 041 (`story_highlight_items_public_read USING (true)`) expunha
-- qualquer item, incluindo itens de stories `limited`, não aprovadas, expiradas
-- ou removidas — e até itens órfãos cujo destaque/story já não existe (havia 6
-- nessa situação). A leitura passa a exigir:
--   1. a story do próprio item é pública (status active, aprovada, `public`, não
--      expirada) — o mesmo predicado de `listPublicStories` em storyService.ts;
--   2. o destaque pai existe e, quando tem capa, a capa também é pública.
--
-- O proprietário continua a ver os seus itens pela política `_owner`, e a
-- administração pela `_admin`. A escrita não é alterada.

BEGIN;

DROP POLICY IF EXISTS story_highlight_items_public_read ON story_highlight_items;
CREATE POLICY story_highlight_items_public_read ON story_highlight_items FOR SELECT TO PUBLIC
  USING (
    EXISTS (
      SELECT 1 FROM stories s
       WHERE s.id = story_highlight_items.story_id
         AND s.status = 'active'
         AND s.moderation_status = 'approved'
         AND s.visibility = 'public'
         AND (s.expires_at IS NULL OR s.expires_at > NOW())
    )
    AND EXISTS (
      SELECT 1
        FROM story_highlights h
        LEFT JOIN stories c ON c.id = h.cover_story_id
       WHERE h.id = story_highlight_items.highlight_id
         AND (
           h.cover_story_id IS NULL
           OR (
             c.status = 'active'
             AND c.moderation_status = 'approved'
             AND c.visibility = 'public'
             AND (c.expires_at IS NULL OR c.expires_at > NOW())
           )
         )
    )
  );

COMMIT;
