-- 041 — Fecho do inventário de RLS, índices em falta e limpeza do registo legado.
--
-- Porque existe:
--   * a migração 014 declarava fechar o inventário de RLS, mas as migrações
--     015–040 criaram 57 tabelas sem RLS. O papel `guigui_app` (criado em 012)
--     ficava com acesso total a elas assim que a identidade por pedido fosse
--     activada. Esta migração aplica o mesmo modelo das fases anteriores:
--     catálogo público + escrita administrativa, conteúdo do utilizador/empresa,
--     e infraestrutura só para administração;
--   * 65 chaves estrangeiras continuavam sem índice (039 só cobriu as "quentes");
--     sem eles, listagens e cascatas degradam com o volume;
--   * `stories_share_token_idx` duplicava `stories_share_token_key` (índice único);
--   * `schema_migrations` (registo legado, vazio) coexistia com
--     `guigui_schema_migrations` (usado pelo migrador) — duas convenções para a
--     mesma responsabilidade.
--
-- Nota de operação: o runtime actual liga-se como `postgres` (BYPASSRLS) e só
-- usa `withDbIdentity(..., { system: true })`; as políticas abaixo protegem
-- quem correr como `guigui_app` e ficam prontas para quando a identidade por
-- pedido for activada. Não alteram dados nem o esquema lógico.

BEGIN;

-- ╔═══════════════════════════════════════════════════════════════
-- 1. Catálogo público (leitura livre, escrita da administração)
-- ╚═══════════════════════════════════════════════════════════════

ALTER TABLE locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE locations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS locations_admin ON locations;
CREATE POLICY locations_admin ON locations FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS locations_public_read ON locations;
CREATE POLICY locations_public_read ON locations FOR SELECT TO PUBLIC
  USING (is_active = true);

ALTER TABLE subscription_features ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_features FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS subscription_features_admin ON subscription_features;
CREATE POLICY subscription_features_admin ON subscription_features FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS subscription_features_public_read ON subscription_features;
CREATE POLICY subscription_features_public_read ON subscription_features FOR SELECT TO PUBLIC
  USING (is_active = true);

ALTER TABLE plan_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE plan_versions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS plan_versions_admin ON plan_versions;
CREATE POLICY plan_versions_admin ON plan_versions FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS plan_versions_public_read ON plan_versions;
CREATE POLICY plan_versions_public_read ON plan_versions FOR SELECT TO PUBLIC
  USING (true);

ALTER TABLE plan_feature_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE plan_feature_configs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS plan_feature_configs_admin ON plan_feature_configs;
CREATE POLICY plan_feature_configs_admin ON plan_feature_configs FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS plan_feature_configs_public_read ON plan_feature_configs;
CREATE POLICY plan_feature_configs_public_read ON plan_feature_configs FOR SELECT TO PUBLIC
  USING (true);

-- Catálogo comercial: público para preços e pacotes; escrita administrativa.
ALTER TABLE commercial_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE commercial_products FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS commercial_products_admin ON commercial_products;
CREATE POLICY commercial_products_admin ON commercial_products FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS commercial_products_public_read ON commercial_products;
CREATE POLICY commercial_products_public_read ON commercial_products FOR SELECT TO PUBLIC
  USING (is_public = true AND is_active = true);

ALTER TABLE commercial_product_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE commercial_product_prices FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS commercial_product_prices_admin ON commercial_product_prices;
CREATE POLICY commercial_product_prices_admin ON commercial_product_prices FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS commercial_product_prices_public_read ON commercial_product_prices;
CREATE POLICY commercial_product_prices_public_read ON commercial_product_prices FOR SELECT TO PUBLIC
  USING (is_active = true);

ALTER TABLE commercial_packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE commercial_packages FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS commercial_packages_admin ON commercial_packages;
CREATE POLICY commercial_packages_admin ON commercial_packages FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS commercial_packages_public_read ON commercial_packages;
CREATE POLICY commercial_packages_public_read ON commercial_packages FOR SELECT TO PUBLIC
  USING (is_active = true);

ALTER TABLE commercial_package_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE commercial_package_items FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS commercial_package_items_admin ON commercial_package_items;
CREATE POLICY commercial_package_items_admin ON commercial_package_items FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS commercial_package_items_public_read ON commercial_package_items;
CREATE POLICY commercial_package_items_public_read ON commercial_package_items FOR SELECT TO PUBLIC
  USING (true);

ALTER TABLE commercial_price_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE commercial_price_groups FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS commercial_price_groups_admin ON commercial_price_groups;
CREATE POLICY commercial_price_groups_admin ON commercial_price_groups FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS commercial_price_groups_public_read ON commercial_price_groups;
CREATE POLICY commercial_price_groups_public_read ON commercial_price_groups FOR SELECT TO PUBLIC
  USING (is_active = true);

ALTER TABLE commercial_price_matrix ENABLE ROW LEVEL SECURITY;
ALTER TABLE commercial_price_matrix FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS commercial_price_matrix_admin ON commercial_price_matrix;
CREATE POLICY commercial_price_matrix_admin ON commercial_price_matrix FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS commercial_price_matrix_public_read ON commercial_price_matrix;
CREATE POLICY commercial_price_matrix_public_read ON commercial_price_matrix FOR SELECT TO PUBLIC
  USING (is_active = true);

ALTER TABLE commercial_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE commercial_rules FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS commercial_rules_admin ON commercial_rules;
CREATE POLICY commercial_rules_admin ON commercial_rules FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS commercial_rules_public_read ON commercial_rules;
CREATE POLICY commercial_rules_public_read ON commercial_rules FOR SELECT TO PUBLIC
  USING (true);

ALTER TABLE commercial_catalog_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE commercial_catalog_versions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS commercial_catalog_versions_admin ON commercial_catalog_versions;
CREATE POLICY commercial_catalog_versions_admin ON commercial_catalog_versions FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS commercial_catalog_versions_read ON commercial_catalog_versions;
CREATE POLICY commercial_catalog_versions_read ON commercial_catalog_versions FOR SELECT TO PUBLIC
  USING (true);

ALTER TABLE commercial_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE commercial_audit_log FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS commercial_audit_log_admin ON commercial_audit_log;
CREATE POLICY commercial_audit_log_admin ON commercial_audit_log FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());

ALTER TABLE ticket_fee_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE ticket_fee_settings FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ticket_fee_settings_admin ON ticket_fee_settings;
CREATE POLICY ticket_fee_settings_admin ON ticket_fee_settings FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS ticket_fee_settings_public_read ON ticket_fee_settings;
CREATE POLICY ticket_fee_settings_public_read ON ticket_fee_settings FOR SELECT TO PUBLIC
  USING (is_active = true);

ALTER TABLE ticket_fee_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE ticket_fee_history FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ticket_fee_history_admin ON ticket_fee_history;
CREATE POLICY ticket_fee_history_admin ON ticket_fee_history FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS ticket_fee_history_public_read ON ticket_fee_history;
CREATE POLICY ticket_fee_history_public_read ON ticket_fee_history FOR SELECT TO PUBLIC
  USING (true);

-- ╔═══════════════════════════════════════════════════════════════
-- 2. Conteúdo institucional (site público, escrita da administração)
-- ╚═══════════════════════════════════════════════════════════════

ALTER TABLE institutional_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE institutional_profiles FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS institutional_profiles_admin ON institutional_profiles;
CREATE POLICY institutional_profiles_admin ON institutional_profiles FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS institutional_profiles_public_read ON institutional_profiles;
CREATE POLICY institutional_profiles_public_read ON institutional_profiles FOR SELECT TO PUBLIC
  USING (true);

ALTER TABLE institutional_purpose ENABLE ROW LEVEL SECURITY;
ALTER TABLE institutional_purpose FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS institutional_purpose_admin ON institutional_purpose;
CREATE POLICY institutional_purpose_admin ON institutional_purpose FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS institutional_purpose_public_read ON institutional_purpose;
CREATE POLICY institutional_purpose_public_read ON institutional_purpose FOR SELECT TO PUBLIC
  USING (true);

ALTER TABLE institutional_seo ENABLE ROW LEVEL SECURITY;
ALTER TABLE institutional_seo FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS institutional_seo_admin ON institutional_seo;
CREATE POLICY institutional_seo_admin ON institutional_seo FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS institutional_seo_public_read ON institutional_seo;
CREATE POLICY institutional_seo_public_read ON institutional_seo FOR SELECT TO PUBLIC
  USING (true);

ALTER TABLE institutional_about_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE institutional_about_sections FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS institutional_about_sections_admin ON institutional_about_sections;
CREATE POLICY institutional_about_sections_admin ON institutional_about_sections FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS institutional_about_sections_public_read ON institutional_about_sections;
CREATE POLICY institutional_about_sections_public_read ON institutional_about_sections FOR SELECT TO PUBLIC
  USING (is_visible = true);

ALTER TABLE institutional_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE institutional_services FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS institutional_services_admin ON institutional_services;
CREATE POLICY institutional_services_admin ON institutional_services FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS institutional_services_public_read ON institutional_services;
CREATE POLICY institutional_services_public_read ON institutional_services FOR SELECT TO PUBLIC
  USING (is_visible = true);

ALTER TABLE institutional_departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE institutional_departments FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS institutional_departments_admin ON institutional_departments;
CREATE POLICY institutional_departments_admin ON institutional_departments FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS institutional_departments_public_read ON institutional_departments;
CREATE POLICY institutional_departments_public_read ON institutional_departments FOR SELECT TO PUBLIC
  USING (is_visible = true);

ALTER TABLE institutional_team ENABLE ROW LEVEL SECURITY;
ALTER TABLE institutional_team FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS institutional_team_admin ON institutional_team;
CREATE POLICY institutional_team_admin ON institutional_team FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS institutional_team_public_read ON institutional_team;
CREATE POLICY institutional_team_public_read ON institutional_team FOR SELECT TO PUBLIC
  USING (is_visible = true);

ALTER TABLE institutional_values ENABLE ROW LEVEL SECURITY;
ALTER TABLE institutional_values FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS institutional_values_admin ON institutional_values;
CREATE POLICY institutional_values_admin ON institutional_values FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS institutional_values_public_read ON institutional_values;
CREATE POLICY institutional_values_public_read ON institutional_values FOR SELECT TO PUBLIC
  USING (is_visible = true);

ALTER TABLE institutional_objectives ENABLE ROW LEVEL SECURITY;
ALTER TABLE institutional_objectives FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS institutional_objectives_admin ON institutional_objectives;
CREATE POLICY institutional_objectives_admin ON institutional_objectives FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS institutional_objectives_public_read ON institutional_objectives;
CREATE POLICY institutional_objectives_public_read ON institutional_objectives FOR SELECT TO PUBLIC
  USING (is_visible = true);

ALTER TABLE institutional_timeline ENABLE ROW LEVEL SECURITY;
ALTER TABLE institutional_timeline FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS institutional_timeline_admin ON institutional_timeline;
CREATE POLICY institutional_timeline_admin ON institutional_timeline FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS institutional_timeline_public_read ON institutional_timeline;
CREATE POLICY institutional_timeline_public_read ON institutional_timeline FOR SELECT TO PUBLIC
  USING (is_visible = true);

ALTER TABLE institutional_faq ENABLE ROW LEVEL SECURITY;
ALTER TABLE institutional_faq FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS institutional_faq_admin ON institutional_faq;
CREATE POLICY institutional_faq_admin ON institutional_faq FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS institutional_faq_public_read ON institutional_faq;
CREATE POLICY institutional_faq_public_read ON institutional_faq FOR SELECT TO PUBLIC
  USING (is_visible = true);

ALTER TABLE institutional_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE institutional_contacts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS institutional_contacts_admin ON institutional_contacts;
CREATE POLICY institutional_contacts_admin ON institutional_contacts FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS institutional_contacts_public_read ON institutional_contacts;
CREATE POLICY institutional_contacts_public_read ON institutional_contacts FOR SELECT TO PUBLIC
  USING (is_visible = true);

ALTER TABLE institutional_social_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE institutional_social_links FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS institutional_social_links_admin ON institutional_social_links;
CREATE POLICY institutional_social_links_admin ON institutional_social_links FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS institutional_social_links_public_read ON institutional_social_links;
CREATE POLICY institutional_social_links_public_read ON institutional_social_links FOR SELECT TO PUBLIC
  USING (is_visible = true);

ALTER TABLE institutional_gallery ENABLE ROW LEVEL SECURITY;
ALTER TABLE institutional_gallery FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS institutional_gallery_admin ON institutional_gallery;
CREATE POLICY institutional_gallery_admin ON institutional_gallery FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS institutional_gallery_public_read ON institutional_gallery;
CREATE POLICY institutional_gallery_public_read ON institutional_gallery FOR SELECT TO PUBLIC
  USING (is_visible = true);

ALTER TABLE institutional_partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE institutional_partners FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS institutional_partners_admin ON institutional_partners;
CREATE POLICY institutional_partners_admin ON institutional_partners FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS institutional_partners_public_read ON institutional_partners;
CREATE POLICY institutional_partners_public_read ON institutional_partners FOR SELECT TO PUBLIC
  USING (is_visible = true);

ALTER TABLE institutional_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE institutional_assets FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS institutional_assets_admin ON institutional_assets;
CREATE POLICY institutional_assets_admin ON institutional_assets FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS institutional_assets_public_read ON institutional_assets;
CREATE POLICY institutional_assets_public_read ON institutional_assets FOR SELECT TO PUBLIC
  USING (is_visible = true);

ALTER TABLE institutional_communications ENABLE ROW LEVEL SECURITY;
ALTER TABLE institutional_communications FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS institutional_communications_admin ON institutional_communications;
CREATE POLICY institutional_communications_admin ON institutional_communications FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS institutional_communications_public_read ON institutional_communications;
CREATE POLICY institutional_communications_public_read ON institutional_communications FOR SELECT TO PUBLIC
  -- `publish_at` é TEXT neste módulo: só compara depois de validar o formato,
  -- para não rebentar com conteúdo antigo não-ISO.
  USING (
    status = 'published' AND is_visible = true
    AND (
      publish_at IS NULL OR publish_at = ''
      OR (publish_at ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' AND publish_at::timestamptz <= NOW())
    )
  );

ALTER TABLE institutional_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE institutional_documents FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS institutional_documents_admin ON institutional_documents;
CREATE POLICY institutional_documents_admin ON institutional_documents FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS institutional_documents_public_read ON institutional_documents;
CREATE POLICY institutional_documents_public_read ON institutional_documents FOR SELECT TO PUBLIC
  USING (is_visible = true AND status = 'published');

ALTER TABLE institutional_document_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE institutional_document_versions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS institutional_document_versions_admin ON institutional_document_versions;
CREATE POLICY institutional_document_versions_admin ON institutional_document_versions FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());

ALTER TABLE institutional_releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE institutional_releases FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS institutional_releases_admin ON institutional_releases;
CREATE POLICY institutional_releases_admin ON institutional_releases FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS institutional_releases_public_read ON institutional_releases;
CREATE POLICY institutional_releases_public_read ON institutional_releases FOR SELECT TO PUBLIC
  USING (withdrawn_at IS NULL);

ALTER TABLE institutional_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE institutional_audit FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS institutional_audit_admin ON institutional_audit;
CREATE POLICY institutional_audit_admin ON institutional_audit FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());

-- ╔═══════════════════════════════════════════════════════════════
-- 3. Âmbito de empresa / utilizador
-- ╚═══════════════════════════════════════════════════════════════

ALTER TABLE team_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_invitations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS team_invitations_admin ON team_invitations;
CREATE POLICY team_invitations_admin ON team_invitations FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS team_invitations_business ON team_invitations;
CREATE POLICY team_invitations_business ON team_invitations FOR ALL TO PUBLIC
  USING (scope = 'business' AND company_id = app_business_id() AND app_business_id() <> '')
  WITH CHECK (scope = 'business' AND company_id = app_business_id() AND app_business_id() <> '');

ALTER TABLE access_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE access_changes FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS access_changes_admin ON access_changes;
CREATE POLICY access_changes_admin ON access_changes FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS access_changes_company ON access_changes;
CREATE POLICY access_changes_company ON access_changes FOR SELECT TO PUBLIC
  USING (company_id = app_business_id() AND app_business_id() <> '');

-- payment_transaction_orders: posse herdada do pedido (como payment_transactions).
ALTER TABLE payment_transaction_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_transaction_orders FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS payment_transaction_orders_admin ON payment_transaction_orders;
CREATE POLICY payment_transaction_orders_admin ON payment_transaction_orders FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS payment_transaction_orders_scope ON payment_transaction_orders;
CREATE POLICY payment_transaction_orders_scope ON payment_transaction_orders FOR ALL TO PUBLIC
  USING (order_id IN (
    SELECT o.id FROM orders o
    WHERE o.buyer_user_id = app_user_id()
       OR o.event_id IN (SELECT e.id FROM events e WHERE e.company_id = app_business_id())
  ))
  WITH CHECK (order_id IN (
    SELECT o.id FROM orders o
    WHERE o.buyer_user_id = app_user_id()
       OR o.event_id IN (SELECT e.id FROM events e WHERE e.company_id = app_business_id())
  ));

-- ╔═══════════════════════════════════════════════════════════════
-- 4. Stories (conteúdo do utilizador/empresa, leitura pública aprovada)
-- ╚═══════════════════════════════════════════════════════════════

ALTER TABLE stories ENABLE ROW LEVEL SECURITY;
ALTER TABLE stories FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS stories_admin ON stories;
CREATE POLICY stories_admin ON stories FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS stories_public_read ON stories;
CREATE POLICY stories_public_read ON stories FOR SELECT TO PUBLIC
  USING (
    status = 'active'
    AND moderation_status = 'approved'
    AND (expires_at IS NULL OR expires_at > NOW())
  );
DROP POLICY IF EXISTS stories_owner ON stories;
CREATE POLICY stories_owner ON stories FOR ALL TO PUBLIC
  USING (
    (owner_user_id = app_user_id() AND app_user_id() <> '')
    OR (business_id = app_business_id() AND app_business_id() <> '')
  )
  WITH CHECK (
    (owner_user_id = app_user_id() AND app_user_id() <> '')
    OR (business_id = app_business_id() AND app_business_id() <> '')
  );

ALTER TABLE story_elements ENABLE ROW LEVEL SECURITY;
ALTER TABLE story_elements FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS story_elements_admin ON story_elements;
CREATE POLICY story_elements_admin ON story_elements FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS story_elements_read ON story_elements;
CREATE POLICY story_elements_read ON story_elements FOR SELECT TO PUBLIC
  USING (EXISTS (
    SELECT 1 FROM stories s WHERE s.id = story_elements.story_id
      AND (
        (s.status = 'active' AND s.moderation_status = 'approved'
          AND (s.expires_at IS NULL OR s.expires_at > NOW()))
        OR (s.owner_user_id = app_user_id() AND app_user_id() <> '')
        OR (s.business_id = app_business_id() AND app_business_id() <> '')
      )
  ));
DROP POLICY IF EXISTS story_elements_owner ON story_elements;
CREATE POLICY story_elements_owner ON story_elements FOR ALL TO PUBLIC
  USING (EXISTS (
    SELECT 1 FROM stories s WHERE s.id = story_elements.story_id
      AND (
        (s.owner_user_id = app_user_id() AND app_user_id() <> '')
        OR (s.business_id = app_business_id() AND app_business_id() <> '')
      )
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM stories s WHERE s.id = story_elements.story_id
      AND (
        (s.owner_user_id = app_user_id() AND app_user_id() <> '')
        OR (s.business_id = app_business_id() AND app_business_id() <> '')
      )
  ));

ALTER TABLE story_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE story_views FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS story_views_admin ON story_views;
CREATE POLICY story_views_admin ON story_views FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS story_views_read ON story_views;
CREATE POLICY story_views_read ON story_views FOR SELECT TO PUBLIC
  USING (EXISTS (
    SELECT 1 FROM stories s WHERE s.id = story_views.story_id
      AND s.status = 'active' AND s.moderation_status = 'approved'
      AND s.visibility = 'public'
      AND (s.expires_at IS NULL OR s.expires_at > NOW())
  ));
DROP POLICY IF EXISTS story_views_own ON story_views;
CREATE POLICY story_views_own ON story_views FOR ALL TO PUBLIC
  USING (user_id = app_user_id() AND app_user_id() <> '')
  WITH CHECK (user_id = app_user_id() AND app_user_id() <> '');

ALTER TABLE story_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE story_likes FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS story_likes_admin ON story_likes;
CREATE POLICY story_likes_admin ON story_likes FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS story_likes_read ON story_likes;
CREATE POLICY story_likes_read ON story_likes FOR SELECT TO PUBLIC
  USING (EXISTS (
    SELECT 1 FROM stories s WHERE s.id = story_likes.story_id
      AND s.status = 'active' AND s.moderation_status = 'approved'
      AND s.visibility = 'public'
      AND (s.expires_at IS NULL OR s.expires_at > NOW())
  ));
DROP POLICY IF EXISTS story_likes_own ON story_likes;
CREATE POLICY story_likes_own ON story_likes FOR ALL TO PUBLIC
  USING (user_id = app_user_id() AND app_user_id() <> '')
  WITH CHECK (user_id = app_user_id() AND app_user_id() <> '');

ALTER TABLE story_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE story_reactions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS story_reactions_admin ON story_reactions;
CREATE POLICY story_reactions_admin ON story_reactions FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS story_reactions_read ON story_reactions;
CREATE POLICY story_reactions_read ON story_reactions FOR SELECT TO PUBLIC
  USING (EXISTS (
    SELECT 1 FROM stories s WHERE s.id = story_reactions.story_id
      AND s.status = 'active' AND s.moderation_status = 'approved'
      AND s.visibility = 'public'
      AND (s.expires_at IS NULL OR s.expires_at > NOW())
  ));
DROP POLICY IF EXISTS story_reactions_own ON story_reactions;
CREATE POLICY story_reactions_own ON story_reactions FOR ALL TO PUBLIC
  USING (user_id = app_user_id() AND app_user_id() <> '')
  WITH CHECK (user_id = app_user_id() AND app_user_id() <> '');

ALTER TABLE story_poll_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE story_poll_votes FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS story_poll_votes_admin ON story_poll_votes;
CREATE POLICY story_poll_votes_admin ON story_poll_votes FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS story_poll_votes_read ON story_poll_votes;
CREATE POLICY story_poll_votes_read ON story_poll_votes FOR SELECT TO PUBLIC
  USING (EXISTS (
    SELECT 1 FROM stories s WHERE s.id = story_poll_votes.story_id
      AND s.status = 'active' AND s.moderation_status = 'approved'
      AND s.visibility = 'public'
      AND (s.expires_at IS NULL OR s.expires_at > NOW())
  ));
DROP POLICY IF EXISTS story_poll_votes_own ON story_poll_votes;
CREATE POLICY story_poll_votes_own ON story_poll_votes FOR ALL TO PUBLIC
  USING (user_id = app_user_id() AND app_user_id() <> '')
  WITH CHECK (user_id = app_user_id() AND app_user_id() <> '');

ALTER TABLE story_question_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE story_question_responses FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS story_question_responses_admin ON story_question_responses;
CREATE POLICY story_question_responses_admin ON story_question_responses FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS story_question_responses_read ON story_question_responses;
CREATE POLICY story_question_responses_read ON story_question_responses FOR SELECT TO PUBLIC
  USING (
    (user_id = app_user_id() AND app_user_id() <> '')
    OR EXISTS (
      SELECT 1 FROM stories s WHERE s.id = story_question_responses.story_id
        AND (
          (s.owner_user_id = app_user_id() AND app_user_id() <> '')
          OR (s.business_id = app_business_id() AND app_business_id() <> '')
        )
    )
  );
DROP POLICY IF EXISTS story_question_responses_own ON story_question_responses;
CREATE POLICY story_question_responses_own ON story_question_responses FOR INSERT TO PUBLIC
  WITH CHECK (user_id = app_user_id() AND app_user_id() <> '');

ALTER TABLE story_replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE story_replies FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS story_replies_admin ON story_replies;
CREATE POLICY story_replies_admin ON story_replies FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS story_replies_read ON story_replies;
CREATE POLICY story_replies_read ON story_replies FOR SELECT TO PUBLIC
  USING (EXISTS (
    SELECT 1 FROM stories s WHERE s.id = story_replies.story_id
      AND s.status = 'active' AND s.moderation_status = 'approved'
      AND s.visibility = 'public'
      AND (s.expires_at IS NULL OR s.expires_at > NOW())
  ));
DROP POLICY IF EXISTS story_replies_own ON story_replies;
CREATE POLICY story_replies_own ON story_replies FOR ALL TO PUBLIC
  USING (user_id = app_user_id() AND app_user_id() <> '')
  WITH CHECK (user_id = app_user_id() AND app_user_id() <> '');

ALTER TABLE story_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE story_audit FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS story_audit_admin ON story_audit;
CREATE POLICY story_audit_admin ON story_audit FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS story_audit_insert ON story_audit;
CREATE POLICY story_audit_insert ON story_audit FOR INSERT TO PUBLIC
  WITH CHECK (true);
DROP POLICY IF EXISTS story_audit_owner_read ON story_audit;
CREATE POLICY story_audit_owner_read ON story_audit FOR SELECT TO PUBLIC
  USING (EXISTS (
    SELECT 1 FROM stories s WHERE s.id = story_audit.story_id
      AND (
        (s.owner_user_id = app_user_id() AND app_user_id() <> '')
        OR (s.business_id = app_business_id() AND app_business_id() <> '')
      )
  ));

ALTER TABLE story_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE story_reports FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS story_reports_admin ON story_reports;
CREATE POLICY story_reports_admin ON story_reports FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS story_reports_own ON story_reports;
CREATE POLICY story_reports_own ON story_reports FOR ALL TO PUBLIC
  USING (reporter_user_id = app_user_id() AND app_user_id() <> '')
  WITH CHECK (reporter_user_id = app_user_id() AND app_user_id() <> '');

ALTER TABLE story_highlights ENABLE ROW LEVEL SECURITY;
ALTER TABLE story_highlights FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS story_highlights_admin ON story_highlights;
CREATE POLICY story_highlights_admin ON story_highlights FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS story_highlights_public_read ON story_highlights;
CREATE POLICY story_highlights_public_read ON story_highlights FOR SELECT TO PUBLIC
  USING (
    cover_story_id IS NULL
    OR EXISTS (
      SELECT 1 FROM stories s WHERE s.id = story_highlights.cover_story_id
        AND s.status = 'active' AND s.moderation_status = 'approved'
        AND s.visibility = 'public'
        AND (s.expires_at IS NULL OR s.expires_at > NOW())
    )
  );
DROP POLICY IF EXISTS story_highlights_owner ON story_highlights;
CREATE POLICY story_highlights_owner ON story_highlights FOR ALL TO PUBLIC
  USING (
    (owner_user_id = app_user_id() AND app_user_id() <> '')
    OR (business_id = app_business_id() AND app_business_id() <> '')
  )
  WITH CHECK (
    (owner_user_id = app_user_id() AND app_user_id() <> '')
    OR (business_id = app_business_id() AND app_business_id() <> '')
  );

ALTER TABLE story_highlight_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE story_highlight_items FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS story_highlight_items_admin ON story_highlight_items;
CREATE POLICY story_highlight_items_admin ON story_highlight_items FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS story_highlight_items_public_read ON story_highlight_items;
CREATE POLICY story_highlight_items_public_read ON story_highlight_items FOR SELECT TO PUBLIC
  USING (
    EXISTS (
      SELECT 1 FROM stories s WHERE s.id = story_highlight_items.story_id
        AND s.status = 'active' AND s.moderation_status = 'approved'
        AND s.visibility = 'public'
        AND (s.expires_at IS NULL OR s.expires_at > NOW())
    )
    AND EXISTS (
      SELECT 1 FROM story_highlights h
        LEFT JOIN stories c ON c.id = h.cover_story_id
       WHERE h.id = story_highlight_items.highlight_id
         AND (h.cover_story_id IS NULL
              OR (c.status = 'active' AND c.moderation_status = 'approved'
                  AND c.visibility = 'public'
                  AND (c.expires_at IS NULL OR c.expires_at > NOW())))
    )
  );
DROP POLICY IF EXISTS story_highlight_items_owner ON story_highlight_items;
CREATE POLICY story_highlight_items_owner ON story_highlight_items FOR ALL TO PUBLIC
  USING (EXISTS (
    SELECT 1 FROM story_highlights h WHERE h.id = story_highlight_items.highlight_id
      AND (
        (h.owner_user_id = app_user_id() AND app_user_id() <> '')
        OR (h.business_id = app_business_id() AND app_business_id() <> '')
      )
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM story_highlights h WHERE h.id = story_highlight_items.highlight_id
      AND (
        (h.owner_user_id = app_user_id() AND app_user_id() <> '')
        OR (h.business_id = app_business_id() AND app_business_id() <> '')
      )
  ));

-- ╔═══════════════════════════════════════════════════════════════
-- 5. Infraestrutura e financeiro (administração; escritas de sistema)
-- ╚═══════════════════════════════════════════════════════════════

ALTER TABLE email_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_deliveries FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS email_deliveries_admin ON email_deliveries;
CREATE POLICY email_deliveries_admin ON email_deliveries FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS email_deliveries_insert ON email_deliveries;
CREATE POLICY email_deliveries_insert ON email_deliveries FOR INSERT TO PUBLIC
  WITH CHECK (true);

ALTER TABLE email_delivery_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_delivery_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS email_delivery_events_admin ON email_delivery_events;
CREATE POLICY email_delivery_events_admin ON email_delivery_events FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());
DROP POLICY IF EXISTS email_delivery_events_insert ON email_delivery_events;
CREATE POLICY email_delivery_events_insert ON email_delivery_events FOR INSERT TO PUBLIC
  WITH CHECK (true);

-- Tokens de reposição de palavra-passe: só o fluxo de sistema (postgres) os usa.
ALTER TABLE password_reset_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE password_reset_tokens FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS password_reset_tokens_admin ON password_reset_tokens;
CREATE POLICY password_reset_tokens_admin ON password_reset_tokens FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());

ALTER TABLE payment_operator_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_operator_configs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS payment_operator_configs_admin ON payment_operator_configs;
CREATE POLICY payment_operator_configs_admin ON payment_operator_configs FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());

ALTER TABLE payment_reconciliations ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_reconciliations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS payment_reconciliations_admin ON payment_reconciliations;
CREATE POLICY payment_reconciliations_admin ON payment_reconciliations FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());

ALTER TABLE payment_manual_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_manual_actions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS payment_manual_actions_admin ON payment_manual_actions;
CREATE POLICY payment_manual_actions_admin ON payment_manual_actions FOR ALL TO PUBLIC
  USING (app_is_admin()) WITH CHECK (app_is_admin());

-- ╔═══════════════════════════════════════════════════════════════
-- 6. Índices das chaves estrangeiras ainda sem índice
-- ╚═══════════════════════════════════════════════════════════════
-- Cada índice segue a coluna da FK usada em junções, listagens e cascatas.
-- IF NOT EXISTS torna a migração segura em bases onde algum já exista.

CREATE INDEX IF NOT EXISTS companies_owner_user_idx ON companies (owner_user_id);
CREATE INDEX IF NOT EXISTS companies_reviewed_by_idx ON companies (reviewed_by);
CREATE INDEX IF NOT EXISTS company_members_user_idx ON company_members (user_id);
CREATE INDEX IF NOT EXISTS tickets_ticket_type_idx ON tickets (ticket_type_id);
CREATE INDEX IF NOT EXISTS ticket_reservations_event_idx ON ticket_reservations (event_id);
CREATE INDEX IF NOT EXISTS ticket_refunds_order_idx ON ticket_refunds (order_id);
CREATE INDEX IF NOT EXISTS ticket_refunds_requested_by_idx ON ticket_refunds (requested_by);
CREATE INDEX IF NOT EXISTS ticket_validations_company_idx ON ticket_validations (company_id);
CREATE INDEX IF NOT EXISTS ticket_validations_operator_idx ON ticket_validations (operator_user_id);
CREATE INDEX IF NOT EXISTS reviews_author_user_idx ON reviews (author_user_id);
CREATE INDEX IF NOT EXISTS subscriptions_plan_idx ON subscriptions (plan_id);
CREATE INDEX IF NOT EXISTS payment_transactions_buyer_idx ON payment_transactions (buyer_user_id);
CREATE INDEX IF NOT EXISTS payment_events_transaction_idx ON payment_events (transaction_id);
CREATE INDEX IF NOT EXISTS moderation_submissions_reviewer_idx ON moderation_submissions (reviewer_id);
CREATE INDEX IF NOT EXISTS moderation_submission_events_actor_idx ON moderation_submission_events (actor_user_id);
CREATE INDEX IF NOT EXISTS event_payouts_created_by_idx ON event_payouts (created_by);
CREATE INDEX IF NOT EXISTS event_payouts_confirmed_by_idx ON event_payouts (confirmed_by);
CREATE INDEX IF NOT EXISTS event_payouts_updated_by_idx ON event_payouts (updated_by);
CREATE INDEX IF NOT EXISTS support_tickets_requester_idx ON support_tickets (requester_user_id);
CREATE INDEX IF NOT EXISTS support_tickets_assigned_idx ON support_tickets (assigned_user_id);
CREATE INDEX IF NOT EXISTS support_replies_sender_idx ON support_replies (sender_user_id);
CREATE INDEX IF NOT EXISTS commissions_transaction_idx ON commissions (transaction_id);
CREATE INDEX IF NOT EXISTS monetization_ledger_business_idx ON monetization_ledger (business_id);
CREATE INDEX IF NOT EXISTS monetization_ledger_user_idx ON monetization_ledger (user_id);
CREATE INDEX IF NOT EXISTS access_changes_actor_idx ON access_changes (actor_user_id);
CREATE INDEX IF NOT EXISTS email_deliveries_related_user_idx ON email_deliveries (related_user_id);
CREATE INDEX IF NOT EXISTS product_events_user_idx ON product_events (user_id);
CREATE INDEX IF NOT EXISTS refunds_requested_by_idx ON refunds (requested_by);
CREATE INDEX IF NOT EXISTS refunds_processed_by_idx ON refunds (processed_by);
CREATE INDEX IF NOT EXISTS refunds_authorized_by_idx ON refunds (authorized_by);
CREATE INDEX IF NOT EXISTS audit_logs_actor_user_idx ON audit_logs (actor_user_id);
CREATE INDEX IF NOT EXISTS conversations_settings_user_idx ON conversation_settings (user_id);
CREATE INDEX IF NOT EXISTS conversation_messages_sender_idx ON conversation_messages (sender_id);
CREATE INDEX IF NOT EXISTS message_reactions_user_idx ON message_reactions (user_id);
CREATE INDEX IF NOT EXISTS mfa_challenges_user_idx ON mfa_challenges (user_id);
CREATE INDEX IF NOT EXISTS role_permissions_permission_idx ON role_permissions (permission_id);
CREATE INDEX IF NOT EXISTS plan_feature_configs_feature_idx ON plan_feature_configs (feature_id);
CREATE INDEX IF NOT EXISTS commercial_package_items_product_idx ON commercial_package_items (product_id);
CREATE INDEX IF NOT EXISTS commercial_price_matrix_plan_idx ON commercial_price_matrix (plan_id);
CREATE INDEX IF NOT EXISTS stories_location_idx ON stories (location_id);
CREATE INDEX IF NOT EXISTS stories_moderated_by_idx ON stories (moderated_by);
CREATE INDEX IF NOT EXISTS story_audit_actor_idx ON story_audit (actor_user_id);
CREATE INDEX IF NOT EXISTS story_highlights_owner_idx ON story_highlights (owner_user_id);
CREATE INDEX IF NOT EXISTS story_highlights_cover_idx ON story_highlights (cover_story_id);
CREATE INDEX IF NOT EXISTS story_highlight_items_story_idx ON story_highlight_items (story_id);
CREATE INDEX IF NOT EXISTS story_likes_user_idx ON story_likes (user_id);
CREATE INDEX IF NOT EXISTS story_poll_votes_element_idx ON story_poll_votes (element_id);
CREATE INDEX IF NOT EXISTS story_poll_votes_user_idx ON story_poll_votes (user_id);
CREATE INDEX IF NOT EXISTS story_question_responses_element_idx ON story_question_responses (element_id);
CREATE INDEX IF NOT EXISTS story_question_responses_user_idx ON story_question_responses (user_id);
CREATE INDEX IF NOT EXISTS story_reactions_user_idx ON story_reactions (user_id);
CREATE INDEX IF NOT EXISTS story_replies_user_idx ON story_replies (user_id);
CREATE INDEX IF NOT EXISTS story_reports_story_idx ON story_reports (story_id);
CREATE INDEX IF NOT EXISTS story_reports_reporter_idx ON story_reports (reporter_user_id);
CREATE INDEX IF NOT EXISTS story_reports_reviewed_by_idx ON story_reports (reviewed_by);
CREATE INDEX IF NOT EXISTS story_views_user_idx ON story_views (user_id);
CREATE INDEX IF NOT EXISTS team_invitations_invited_by_idx ON team_invitations (invited_by);
CREATE INDEX IF NOT EXISTS team_invitations_accepted_user_idx ON team_invitations (accepted_user_id);
CREATE INDEX IF NOT EXISTS moderation_items_company_idx ON moderation_items (company_id);
CREATE INDEX IF NOT EXISTS moderation_items_reviewed_by_idx ON moderation_items (reviewed_by);
CREATE INDEX IF NOT EXISTS payment_manual_actions_actor_idx ON payment_manual_actions (actor_user_id);
CREATE INDEX IF NOT EXISTS payment_operator_configs_updated_by_idx ON payment_operator_configs (updated_by);
CREATE INDEX IF NOT EXISTS payment_reconciliations_created_by_idx ON payment_reconciliations (created_by);
CREATE INDEX IF NOT EXISTS payment_reconciliations_updated_by_idx ON payment_reconciliations (updated_by);
CREATE INDEX IF NOT EXISTS user_roles_role_idx ON user_roles (role_id);

-- `stories_share_token_key` (único) já serve todas as leituras por token.
DROP INDEX IF EXISTS stories_share_token_idx;

-- ╔═══════════════════════════════════════════════════════════════
-- 7. Registo legado de migrações
-- ╚═══════════════════════════════════════════════════════════════
-- O migrador usa `guigui_schema_migrations`. A tabela antiga só é removida
-- quando existe e está vazia; se tiver linhas, fica intacta para inspecção.
DO $$
BEGIN
  -- As duas condições ficam aninhadas de propósito: numa base criada de raiz a
  -- tabela não existe, e um único `IF a AND EXISTS (SELECT … FROM tabela)` faz
  -- o PL/pgSQL resolver a tabela ao compilar a expressão, falhando antes de
  -- avaliar `to_regclass`. Assim a consulta só é planeada quando a tabela existe.
  IF to_regclass('public.schema_migrations') IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM schema_migrations) THEN
      DROP TABLE schema_migrations;
    END IF;
  END IF;
END $$;

COMMIT;
