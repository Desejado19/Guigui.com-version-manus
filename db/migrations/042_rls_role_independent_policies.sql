-- 042 — Políticas independentes do papel de ligação.
--
-- Porque existe: as políticas de 012–041 foram criadas `TO guigui_app`. Se a
-- produção ligar com outro papel (por exemplo um `guigui_runtime` de menor
-- privilégio, ou o próprio dono), nenhuma política lhe é aplicável e o RLS
-- devolve **zero linhas** em todas as tabelas — falha silenciosa, não erro.
--
-- Passar todas as políticas a `TO PUBLIC` desacopla-as do nome do papel: quem
-- tiver privilégio de tabela fica sujeito às mesmas regras, seja `guigui_app`,
-- o dono ou um papel de relatório futuro. O acesso continua a ser decidido por
-- `app.user_id` / `app.role` / `app.business_id`, não pelo papel SQL.
--
-- `BYPASSRLS`/superuser continua a ignorar RLS (comportamento do PostgreSQL);
-- esta migração não altera privilégios de tabelas, só o alvo das políticas.

BEGIN;

DO $$
DECLARE
  policy_row record;
BEGIN
  FOR policy_row IN
    SELECT tablename, policyname
      FROM pg_policies
     WHERE schemaname = 'public'
       AND NOT ('public' = ANY (roles))
  LOOP
    EXECUTE format(
      'ALTER POLICY %I ON public.%I TO PUBLIC',
      policy_row.policyname,
      policy_row.tablename
    );
  END LOOP;
END $$;

-- Sequências criadas por migrações futuras (as actuais já têm GRANT da 012).
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO guigui_app;

COMMIT;
