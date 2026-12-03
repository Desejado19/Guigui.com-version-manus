-- Tipos de bilhete personalizáveis por evento.
--
-- A fonte de verdade do catálogo público continua a ser o snapshot
-- `events.data->'ticketTypes'`; estas colunas materializam os mesmos campos na
-- tabela `ticket_types` para relatórios, financeiro e inventário. Migração
-- aditiva: eventos e bilhetes existentes mantêm o comportamento atual.

ALTER TABLE ticket_types ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE ticket_types ADD COLUMN IF NOT EXISTS benefits JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE ticket_types ADD COLUMN IF NOT EXISTS conditions TEXT;
ALTER TABLE ticket_types ADD COLUMN IF NOT EXISTS min_age INTEGER;
ALTER TABLE ticket_types ADD COLUMN IF NOT EXISTS max_per_buyer INTEGER;
ALTER TABLE ticket_types ADD COLUMN IF NOT EXISTS sales_start_at TIMESTAMPTZ;
ALTER TABLE ticket_types ADD COLUMN IF NOT EXISTS sales_end_at TIMESTAMPTZ;
ALTER TABLE ticket_types ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE ticket_types ADD COLUMN IF NOT EXISTS highlighted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE ticket_types ADD COLUMN IF NOT EXISTS hidden BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE ticket_types ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ticket_types ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Bilhetes gratuitos: o preço zero passa a ser válido (>= 0) e a restrição
-- antiga (> 0) é substituída sem perder dados.
ALTER TABLE ticket_types DROP CONSTRAINT IF EXISTS ticket_types_price_xof_check;
ALTER TABLE ticket_types
  ADD CONSTRAINT ticket_types_price_xof_check CHECK (price_xof >= 0);

ALTER TABLE ticket_types DROP CONSTRAINT IF EXISTS ticket_types_status_check;
ALTER TABLE ticket_types
  ADD CONSTRAINT ticket_types_status_check CHECK (status IN ('active', 'paused', 'closed', 'archived'));

ALTER TABLE ticket_types DROP CONSTRAINT IF EXISTS ticket_types_min_age_check;
ALTER TABLE ticket_types
  ADD CONSTRAINT ticket_types_min_age_check CHECK (min_age IS NULL OR (min_age >= 0 AND min_age <= 120));

ALTER TABLE ticket_types DROP CONSTRAINT IF EXISTS ticket_types_max_per_buyer_check;
ALTER TABLE ticket_types
  ADD CONSTRAINT ticket_types_max_per_buyer_check CHECK (max_per_buyer IS NULL OR max_per_buyer >= 1);

-- Índices de leitura frequente: catálogo ordenado por evento e limites de compra.
CREATE INDEX IF NOT EXISTS ticket_types_event_order_idx ON ticket_types (event_id, sort_order, name);

-- Snapshot histórico no bilhete emitido: alterações posteriores ao tipo de
-- bilhete não reescrevem vendas antigas.
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS ticket_type_name TEXT;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS price_xof INTEGER;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS ticket_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Preenche os bilhetes existentes a partir do tipo atual, uma única vez.
UPDATE tickets t
   SET ticket_type_name = COALESCE(t.ticket_type_name, tt.name),
       price_xof = COALESCE(t.price_xof, tt.price_xof)
  FROM ticket_types tt
 WHERE tt.id = t.ticket_type_id
   AND (t.ticket_type_name IS NULL OR t.price_xof IS NULL);

-- O índice abaixo pressupõe `tickets.buyer_user_id`, que só existia nas bases
-- criadas antes desta cadeia de migrações (era uma coluna manual). Numa base
-- limpa a migração abortava aqui, por isso a coluna passa a ser criada de forma
-- explícita. `IF NOT EXISTS` mantém a reaplicação segura nas bases actuais.
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS buyer_user_id TEXT REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS tickets_buyer_type_idx ON tickets (buyer_user_id, ticket_type_id);
