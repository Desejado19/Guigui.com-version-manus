-- 044 — Leitura pública de story_highlights limitada à story de capa.
--
-- A política da 041 (`USING (true)`) expunha id, título e `cover_story_id` de
-- destaques cuja capa é uma story `limited`, não aprovada, expirada ou
-- removida — ou que já não existe. Passa a aplicar o mesmo predicado dos itens
-- (043): a capa, quando existe, tem de ser pública (active, aprovada, `public`,
-- não expirada). Um destaque sem capa não referencia nenhuma story, por isso
-- mantém-se visível (apenas id/título), tal como os itens sem capa.
--
-- Proprietário e administração continuam a ver tudo pelas políticas `_owner` e
-- `_admin`; a escrita não é alterada.

BEGIN;

DROP POLICY IF EXISTS story_highlights_public_read ON story_highlights;
CREATE POLICY story_highlights_public_read ON story_highlights FOR SELECT TO PUBLIC
  USING (
    cover_story_id IS NULL
    OR EXISTS (
      SELECT 1 FROM stories s
       WHERE s.id = story_highlights.cover_story_id
         AND s.status = 'active'
         AND s.moderation_status = 'approved'
         AND s.visibility = 'public'
         AND (s.expires_at IS NULL OR s.expires_at > NOW())
    )
  );

COMMIT;
