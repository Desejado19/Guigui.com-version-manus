#!/usr/bin/env tsx
/**
 * Prova de acesso RLS com uma sessão real do papel de aplicação.
 *
 * Corre dentro de uma transacção com `SET LOCAL ROLE guigui_app` — o mesmo
 * caminho que `server/db.ts` usa por pedido — e conta linhas em todas as
 * tabelas com RLS para quatro identidades:
 *
 *   anon      sem sessão            (só catálogo público)
 *   cidadao   role=user             (as suas compras e bilhetes)
 *   empresa   role=business, biz-1  (equipa, conversas, mudanças de acesso)
 *   admin     role=admin            (tem de ver exactamente o mesmo que o dono)
 *
 * Falha (código 1) se: alguma política der erro, o admin vir menos linhas que o
 * dono, o anónimo vir dados privados, ou uma identidade legítima vir zero linhas
 * onde há dados. Somente leitura: termina sempre com ROLLBACK.
 *
 * Uso: npm run verify:rls
 */
import 'dotenv/config';
import { Client } from 'pg';
import { DEMO_CREDENTIALS } from '../shared/demoCredentials.mjs';

type Identity = { name: string; userId: string; role: 'anon' | 'user' | 'business' | 'admin'; businessId: string };

const PRIVATE_TABLES = ['users', 'orders', 'tickets', 'payment_transactions', 'audit_logs', 'email_deliveries'];

let failures = 0;
function fail(message: string): void {
  failures += 1;
  console.error(`  FAIL  ${message}`);
}
function pass(message: string): void {
  console.log(`  PASS  ${message}`);
}

function quote(identifier: string): string {
  return `"${identifier.replace(/"/g, '""')}"`;
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    console.error('DATABASE_URL não configurado.');
    process.exit(2);
  }

  const client = new Client({ connectionString: url, statement_timeout: 20000 });
  await client.connect();

  try {
    const session = await client.query<{ current_user: string; rolsuper: boolean; rolbypassrls: boolean }>(
      `SELECT current_user, r.rolsuper, r.rolbypassrls FROM pg_roles r WHERE r.rolname = current_user`,
    );
    const loginRole = session.rows[0];
    console.log(
      `Ligação como \`${loginRole?.current_user}\` (superuser=${loginRole?.rolsuper}, bypassrls=${loginRole?.rolbypassrls}).`,
    );
    if (!loginRole?.rolsuper && !loginRole?.rolbypassrls) {
      console.warn(
        '  WARN  o papel de ligação NÃO ignora RLS: consultas sem `SET LOCAL ROLE` respetivo ficam sujeitas às políticas.',
      );
    }

    const accounts = await client.query<{ id: string; email: string; role: string }>(
      `SELECT id, email, role FROM users WHERE email = ANY($1::text[])`,
      [[DEMO_CREDENTIALS.citizen.email, DEMO_CREDENTIALS.business.email, DEMO_CREDENTIALS.admin.email]],
    );
    const byEmail = new Map(accounts.rows.map((row) => [row.email, row]));
    const citizen = byEmail.get(DEMO_CREDENTIALS.citizen.email);
    const business = byEmail.get(DEMO_CREDENTIALS.business.email);
    const admin = byEmail.get(DEMO_CREDENTIALS.admin.email);
    if (!citizen || !business || !admin) {
      console.error('Contas demo em falta; não é possível provar as identidades autenticadas.');
      process.exit(2);
    }

    const foreignOrder = await client.query<{ id: string }>(
      `SELECT id FROM orders WHERE buyer_user_id <> $1 LIMIT 1`,
      [citizen.id],
    );
    const foreignOrderId = foreignOrder.rows[0]?.id;

    const identities: Identity[] = [
      { name: 'anon', userId: '', role: 'anon', businessId: '' },
      { name: 'cidadao', userId: citizen.id, role: 'user', businessId: '' },
      { name: 'empresa', userId: business.id, role: 'business', businessId: 'biz-1' },
      { name: 'admin', userId: admin.id, role: 'admin', businessId: '' },
    ];

    const tables = await client.query<{ relname: string }>(
      `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity
        ORDER BY 1`,
    );
    const names = tables.rows.map((row) => row.relname);

    // Referência: o que existe, contado como dono (BYPASSRLS).
    const ownerCounts = new Map<string, number>();
    for (const table of names) {
      const result = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${quote(table)}`);
      ownerCounts.set(table, result.rows[0]?.n ?? 0);
    }

    const counts = new Map<string, Map<string, number>>();

    for (const identity of identities) {
      const perTable = new Map<string, number>();
      await client.query('BEGIN');
      try {
        await client.query('SET LOCAL ROLE guigui_app');
        await client.query(
          `SELECT set_config('app.user_id', $1, true), set_config('app.role', $2, true), set_config('app.business_id', $3, true)`,
          [identity.userId, identity.role, identity.businessId],
        );
        for (const table of names) {
          try {
            const result = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${quote(table)}`);
            perTable.set(table, result.rows[0]?.n ?? 0);
          } catch (error) {
            fail(`${identity.name}: erro ao ler ${table} — ${error instanceof Error ? error.message : error}`);
            perTable.set(table, -1);
          }
        }
      } finally {
        await client.query('ROLLBACK');
      }
      counts.set(identity.name, perTable);

      const visible = [...perTable.entries()].filter(([, n]) => n > 0);
      console.log(`\n${identity.name}: ${visible.length} tabela(s) com linhas`);
      console.log(
        `  ${visible
          .slice(0, 12)
          .map(([table, n]) => `${table}=${n}`)
          .join(', ')}${visible.length > 12 ? ', …' : ''}`,
      );
    }

    console.log('\n=== Asserções ===');

    // 1. O admin tem de ver exactamente o que o dono vê, tabela a tabela.
    const adminCounts = counts.get('admin')!;
    const hidden: string[] = [];
    for (const table of names) {
      const owner = ownerCounts.get(table) ?? 0;
      const seen = adminCounts.get(table) ?? -1;
      if (seen !== owner) hidden.push(`${table} (admin=${seen}, dono=${owner})`);
    }
    if (hidden.length === 0) pass(`admin vê as ${names.length} tabelas exactamente como o dono (sem linhas escondidas).`);
    else fail(`admin perde linhas: ${hidden.slice(0, 15).join('; ')}${hidden.length > 15 ? ` … +${hidden.length - 15}` : ''}`);

    // 2. Nenhuma identidade pode receber erro de política.
    const errors = identities.flatMap((identity) =>
      [...(counts.get(identity.name) ?? new Map<string, number>()).entries()]
        .filter(([, n]) => n < 0)
        .map(([table]) => `${identity.name}.${table}`),
    );
    if (errors.length === 0) pass('todas as políticas executam sem erro nas 4 identidades.');
    else fail(`políticas com erro: ${errors.join(', ')}`);

    // 3. Anónimo: catálogo público visível, dados privados invisíveis.
    const anon = counts.get('anon')!;
    const mustSeeAnon = ['locations', 'events', 'categories', 'plans', 'commercial_products'];
    const missingPublic = mustSeeAnon.filter((table) => (anon.get(table) ?? 0) === 0);
    if (missingPublic.length === 0) pass('anónimo vê todo o catálogo público (locais, eventos, categorias, planos, produtos).');
    else fail(`anónimo deixou de ver catálogo público: ${missingPublic.join(', ')}`);

    const leaked = PRIVATE_TABLES.filter((table) => (anon.get(table) ?? 0) > 0);
    if (leaked.length === 0) pass('anónimo não vê utilizadores, pedidos, bilhetes, pagamentos, auditoria nem emails.');
    else fail(`anónimo vê dados privados: ${leaked.map((table) => `${table}=${anon.get(table)}`).join(', ')}`);

    // 4. Cidadão: vê-se a si próprio e às suas compras/bilhetes.
    const cidadao = counts.get('cidadao')!;
    if ((cidadao.get('users') ?? 0) >= 1) pass('cidadão vê o próprio registo.');
    else fail('cidadão não vê o próprio registo em users.');
    if ((cidadao.get('orders') ?? 0) >= 1 && (cidadao.get('tickets') ?? 0) >= 1) {
      pass(`cidadão vê os seus pedidos (${cidadao.get('orders')}) e bilhetes (${cidadao.get('tickets')}).`);
    } else {
      fail(`cidadão não vê os seus dados: orders=${cidadao.get('orders')}, tickets=${cidadao.get('tickets')}`);
    }

    // 5. Empresa: vê a empresa, equipa e conversas do seu âmbito.
    const empresa = counts.get('empresa')!;
    const businessChecks: Array<[string, string]> = [
      ['company_members', 'equipa'],
      ['companies', 'empresa'],
      ['conversations', 'conversas'],
      ['access_changes', 'mudanças de acesso'],
    ];
    const missingBusiness = businessChecks.filter(([table]) => (empresa.get(table) ?? 0) === 0);
    if (missingBusiness.length === 0) {
      pass(
        `empresa vê ${empresa.get('companies')} empresa(s), ${empresa.get('company_members')} membro(s), ${empresa.get('conversations')} conversa(s), ${empresa.get('access_changes')} mudança(s) de acesso.`,
      );
    } else {
      fail(`empresa sem acesso a: ${missingBusiness.map(([table, label]) => `${table} (${label})`).join(', ')}`);
    }

    // 6. Isolamento: o cidadão não vê a equipa da empresa nem o admin.
    if ((cidadao.get('company_members') ?? 0) === 0) pass('cidadão não vê a equipa de outra empresa.');
    else fail(`cidadão vê ${cidadao.get('company_members')} linha(s) de company_members de outra empresa.`);
    if ((cidadao.get('users') ?? 0) <= 1) pass('cidadão só se vê a si em users.');
    else fail(`cidadão vê ${cidadao.get('users')} utilizadores; esperado 1.`);

    // 7. Independência do papel: um papel de ligação novo, NÃO superuser, NÃO
    //    dono e NÃO membro de guigui_app tem de ver exactamente o mesmo que
    //    guigui_app com a mesma identidade. Criado e destruído na transacção.
    const probeRole = `guigui_probe_${Date.now().toString(36)}`;
    await client.query('BEGIN');
    try {
      await client.query(`CREATE ROLE ${quote(probeRole)} NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOINHERIT`);
      await client.query(`GRANT USAGE ON SCHEMA public TO ${quote(probeRole)}`);
      await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${quote(probeRole)}`);
      await client.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${quote(probeRole)}`);
      await client.query(`SET LOCAL ROLE ${quote(probeRole)}`);
      await client.query(
        `SELECT set_config('app.user_id', $1, true), set_config('app.role', 'user', true), set_config('app.business_id', '', true)`,
        [citizen.id],
      );
      const probe = new Map<string, number>();
      for (const table of ['users', 'orders', 'tickets', 'company_members', 'audit_logs']) {
        const result = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${quote(table)}`);
        probe.set(table, result.rows[0]?.n ?? 0);
      }
      const drift = [...probe.entries()].filter(([table, n]) => n !== (cidadao.get(table) ?? -1));
      if (drift.length === 0) {
        pass(
          `papel novo sem privilégios especiais vê o mesmo que guigui_app: users=${probe.get('users')}, orders=${probe.get('orders')}, tickets=${probe.get('tickets')}, company_members=${probe.get('company_members')}, audit_logs=${probe.get('audit_logs')}.`,
        );
      } else {
        fail(
          `papel novo divergiu de guigui_app: ${drift
            .map(([table, n]) => `${table}=${n} vs ${cidadao.get(table)}`)
            .join('; ')}`,
        );
      }
    } finally {
      await client.query('ROLLBACK');
    }

    // 8. Escrita e isolamento com papel de menor privilégio, incluindo o caso
    //    "dono não-superuser com FORCE RLS". Tudo revertido no fim.
    const writerRole = `guigui_probe_w_${Date.now().toString(36)}`;
    const langKey = `user_language_${citizen.id}`;
    const asCitizen = identities.find((item) => item.name === 'cidadao')!;
    const asAnon = identities.find((item) => item.name === 'anon')!;
    const asAdmin = identities.find((item) => item.name === 'admin')!;

    await client.query('BEGIN');
    try {
      const role = quote(writerRole);
      await client.query(`CREATE ROLE ${role} NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT`);
      await client.query(`GRANT USAGE, CREATE ON SCHEMA public TO ${role}`);
      await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${role}`);
      await client.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${role}`);

      // Tabela pertencida pelo próprio papel de ligação, com FORCE RLS e
      // política independente do papel — replica o cenário "owner não-superuser".
      await client.query(`CREATE TABLE rls_owner_probe (id text PRIMARY KEY, owner_id text NOT NULL)`);
      await client.query(`ALTER TABLE rls_owner_probe OWNER TO ${role}`);
      await client.query(`ALTER TABLE rls_owner_probe ENABLE ROW LEVEL SECURITY`);
      await client.query(`ALTER TABLE rls_owner_probe FORCE ROW LEVEL SECURITY`);
      await client.query(
        `CREATE POLICY rls_owner_probe_self ON rls_owner_probe TO PUBLIC ` +
          `USING (owner_id = app_user_id()) WITH CHECK (owner_id = app_user_id())`,
      );
      await client.query(`INSERT INTO rls_owner_probe (id, owner_id) VALUES ('seed', $1)`, [citizen.id]);

      await client.query(`SET LOCAL ROLE ${role}`);
      const setIdentity = (identity: Identity) =>
        client.query(
          `SELECT set_config('app.user_id', $1, true), set_config('app.role', $2, true), set_config('app.business_id', $3, true)`,
          [identity.userId, identity.role, identity.businessId],
        );

      await setIdentity(asCitizen);
      await client.query(`DELETE FROM app_state WHERE key = $1`, [langKey]);
      const inserted = await client.query(`INSERT INTO app_state (key, value) VALUES ($1, $2::jsonb)`, [
        langKey,
        '{"lang":"pt"}',
      ]);
      const updated = await client.query(`UPDATE app_state SET value = $2::jsonb WHERE key = $1`, [
        langKey,
        '{"lang":"en"}',
      ]);
      const deleted = await client.query(`DELETE FROM app_state WHERE key = $1`, [langKey]);
      if (inserted.rowCount === 1 && updated.rowCount === 1 && deleted.rowCount === 1) {
        pass('escrita como cidadão: INSERT, UPDATE e DELETE em app_state (3/3).');
      } else {
        fail(
          `escrita como cidadão incompleta: insert=${inserted.rowCount}, update=${updated.rowCount}, delete=${deleted.rowCount}`,
        );
      }

      const ownVisible = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM rls_owner_probe`);
      const ownInsert = await client.query(`INSERT INTO rls_owner_probe (id, owner_id) VALUES ('own', $1)`, [
        citizen.id,
      ]);
      const ownUpdate = await client.query(`UPDATE rls_owner_probe SET owner_id = owner_id WHERE id = 'own'`);
      if ((ownVisible.rows[0]?.n ?? 0) === 1 && ownInsert.rowCount === 1 && ownUpdate.rowCount === 1) {
        pass('dono não-superuser com FORCE RLS: lê e escreve a própria linha na tabela que possui.');
      } else {
        fail(
          `dono não-superuser perdeu acesso: select=${ownVisible.rows[0]?.n}, insert=${ownInsert.rowCount}, update=${ownUpdate.rowCount}`,
        );
      }

      await setIdentity(asAnon);
      const anonOwner = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM rls_owner_probe`);
      let anonOwnerInsertDenied = false;
      // Um erro esperado aborta a transacção: usa-se um savepoint para o conter.
      await client.query('SAVEPOINT anon_owner_insert');
      try {
        await client.query(`INSERT INTO rls_owner_probe (id, owner_id) VALUES ('anon', $1)`, [asAdmin.userId]);
      } catch (error) {
        anonOwnerInsertDenied = (error as { code?: string }).code === '42501';
      } finally {
        await client.query('ROLLBACK TO SAVEPOINT anon_owner_insert');
      }
      if ((anonOwner.rows[0]?.n ?? 0) === 0 && anonOwnerInsertDenied) {
        pass('sem identidade: 0 linhas na tabela do dono e INSERT recusado (42501) — FORCE vale para o dono.');
      } else {
        fail(
          `FORCE RLS não travou o dono: select=${anonOwner.rows[0]?.n}, insert_recusado=${anonOwnerInsertDenied}`,
        );
      }

      await setIdentity(asCitizen);
      if (foreignOrderId) {
        const foreign = await client.query(`UPDATE orders SET status = status WHERE id = $1`, [foreignOrderId]);
        if (foreign.rowCount === 0) pass('cidadão não altera pedido de outro utilizador (0 linhas).');
        else fail(`cidadão alterou ${foreign.rowCount} pedido(s) alheio(s).`);
      } else {
        console.warn('  WARN  sem pedido de outro utilizador para o teste de isolamento de escrita.');
      }

      let citizenLocationDenied = false;
      await client.query('SAVEPOINT citizen_location_insert');
      try {
        await client.query(`INSERT INTO locations (id, name, sector) VALUES ('rls-probe-forbidden', 'x', 'y')`);
      } catch (error) {
        citizenLocationDenied = (error as { code?: string }).code === '42501';
      } finally {
        await client.query('ROLLBACK TO SAVEPOINT citizen_location_insert');
      }
      if (citizenLocationDenied) pass('escrita fora do âmbito recusada (cidadão não insere locations, 42501).');
      else fail('cidadão conseguiu inserir em locations — isolamento enfraquecido.');

      await setIdentity(asAdmin);
      const adminInsert = await client.query(
        `INSERT INTO locations (id, name, sector) VALUES ('rls-probe-loc', 'probe', 'probe')`,
      );
      const adminUpdate = await client.query(`UPDATE locations SET name = 'probe2' WHERE id = 'rls-probe-loc'`);
      const adminDelete = await client.query(`DELETE FROM locations WHERE id = 'rls-probe-loc'`);
      if (adminInsert.rowCount === 1 && adminUpdate.rowCount === 1 && adminDelete.rowCount === 1) {
        pass('escrita administrativa em locations: INSERT, UPDATE e DELETE (3/3).');
      } else {
        fail(
          `escrita administrativa falhou: insert=${adminInsert.rowCount}, update=${adminUpdate.rowCount}, delete=${adminDelete.rowCount}`,
        );
      }
    } finally {
      await client.query('ROLLBACK');
    }

    // 9. Itens de destaques: a leitura pública tem de respeitar a story pai
    //    (regressão da política alargada da 041, corrigida na 043).
    await client.query('BEGIN');
    try {
      await client.query(
        `INSERT INTO stories (id, owner_user_id, owner_role, business_name, story_type, visibility, status, moderation_status, share_token, expires_at) VALUES
           ('rls-probe-story-pub', $1, 'business', 'probe', 'image', 'public', 'active', 'approved', 'rls-probe-pub', NULL),
           ('rls-probe-story-limited', $1, 'business', 'probe', 'image', 'limited', 'active', 'approved', 'rls-probe-limited', NULL),
           ('rls-probe-story-pending', $1, 'business', 'probe', 'image', 'public', 'active', 'pending', 'rls-probe-pending', NULL),
           ('rls-probe-story-expired', $1, 'business', 'probe', 'image', 'public', 'active', 'approved', 'rls-probe-expired', NOW() - INTERVAL '1 hour')`,
        [citizen.id],
      );
      await client.query(
        `INSERT INTO story_highlights (id, owner_user_id, title, cover_story_id) VALUES
           ('rls-probe-hl-pub', $1, 'probe pub', 'rls-probe-story-pub'),
           ('rls-probe-hl-limited', $1, 'probe limited', 'rls-probe-story-limited'),
           ('rls-probe-hl-nocover', $1, 'probe no cover', NULL)`,
        [citizen.id],
      );
      await client.query(
        `INSERT INTO story_highlight_items (highlight_id, story_id, position) VALUES
           ('rls-probe-hl-pub', 'rls-probe-story-pub', 0),
           ('rls-probe-hl-pub', 'rls-probe-story-limited', 1),
           ('rls-probe-hl-pub', 'rls-probe-story-pending', 2),
           ('rls-probe-hl-pub', 'rls-probe-story-expired', 3),
           ('rls-probe-hl-limited', 'rls-probe-story-pub', 0)`,
      );

      // Engagement: a mesma linha numa story pública e numa `limited`.
      await client.query(
        `INSERT INTO story_views (story_id, user_id) VALUES
           ('rls-probe-story-pub', $1), ('rls-probe-story-limited', $2)`,
        [citizen.id, admin.id],
      );
      await client.query(
        `INSERT INTO story_likes (story_id, user_id) VALUES
           ('rls-probe-story-pub', $1), ('rls-probe-story-limited', $2)`,
        [citizen.id, admin.id],
      );
      await client.query(
        `INSERT INTO story_reactions (story_id, user_id, emoji) VALUES
           ('rls-probe-story-pub', $1, '❤'), ('rls-probe-story-limited', $2, '🔥')`,
        [citizen.id, admin.id],
      );
      await client.query(
        `INSERT INTO story_elements (id, story_id, element_type) VALUES
           ('rls-probe-el-pub', 'rls-probe-story-pub', 'poll'),
           ('rls-probe-el-limited', 'rls-probe-story-limited', 'poll')`,
      );
      await client.query(
        `INSERT INTO story_poll_votes (story_id, user_id, element_id, option_index) VALUES
           ('rls-probe-story-pub', $1, 'rls-probe-el-pub', 0),
           ('rls-probe-story-limited', $2, 'rls-probe-el-limited', 0)`,
        [citizen.id, admin.id],
      );
      await client.query(
        `INSERT INTO story_replies (id, story_id, user_id, text) VALUES
           ('rls-probe-reply-pub', 'rls-probe-story-pub', $1, 'probe pub'),
           ('rls-probe-reply-limited', 'rls-probe-story-limited', $2, 'probe limited')`,
        [citizen.id, admin.id],
      );
      const engagementTables = ['story_views', 'story_likes', 'story_reactions', 'story_poll_votes', 'story_replies'];

      await client.query('SET LOCAL ROLE guigui_app');
      await client.query(
        `SELECT set_config('app.user_id','',true), set_config('app.role','anon',true), set_config('app.business_id','',true)`,
      );
      const visible = await client.query<{ story_id: string }>(
        `SELECT story_id FROM story_highlight_items WHERE story_id LIKE 'rls-probe-story-%' ORDER BY 1`,
      );
      const visibleIds = visible.rows.map((row) => row.story_id);
      if (visibleIds.length === 1 && visibleIds[0] === 'rls-probe-story-pub') {
        pass('itens de destaques: anónimo vê só a story pública; limited, pending, expirada e capa limited ficam ocultas.');
      } else {
        fail(`itens de destaques expostos indevidamente: ${visibleIds.join(', ') || '(nenhum)'}`);
      }

      const highlightsVisible = await client.query<{ id: string }>(
        `SELECT id FROM story_highlights WHERE id LIKE 'rls-probe-hl-%' ORDER BY 1`,
      );
      const highlightIds = highlightsVisible.rows.map((row) => row.id);
      if (
        highlightIds.length === 2 &&
        highlightIds.includes('rls-probe-hl-pub') &&
        highlightIds.includes('rls-probe-hl-nocover')
      ) {
        pass('destaques: anónimo vê o de capa pública e o sem capa; o de capa limited fica oculto.');
      } else {
        fail(`destaques expostos indevidamente: ${highlightIds.join(', ') || '(nenhum)'}`);
      }

      const anonEngagement: Record<string, number> = {};
      for (const table of engagementTables) {
        const result = await client.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM ${table} WHERE story_id LIKE 'rls-probe-story-%'`,
        );
        anonEngagement[table] = result.rows[0]?.n ?? 0;
      }
      const leakedEngagement = engagementTables.filter((table) => anonEngagement[table] !== 1);
      if (leakedEngagement.length === 0) {
        pass('engagement (views, likes, reactions, votos e respostas): anónimo vê só as linhas da story pública.');
      } else {
        fail(
          `engagement exposto indevidamente: ${leakedEngagement
            .map((table) => `${table}=${anonEngagement[table]}`)
            .join(', ')}`,
        );
      }

      await client.query(
        `SELECT set_config('app.user_id',$1,true), set_config('app.role','admin',true), set_config('app.business_id','',true)`,
        [admin.id],
      );
      const adminVisible = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM story_highlight_items WHERE story_id LIKE 'rls-probe-story-%'`,
      );
      const adminHighlights = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM story_highlights WHERE id LIKE 'rls-probe-hl-%'`,
      );
      if ((adminVisible.rows[0]?.n ?? 0) === 5 && (adminHighlights.rows[0]?.n ?? 0) === 3) {
        pass('admin continua a ver os 5 itens e 3 destaques de prova (a restrição não tira acesso a quem administra).');
      } else {
        fail(
          `admin vê ${adminVisible.rows[0]?.n} de 5 itens e ${adminHighlights.rows[0]?.n} de 3 destaques de prova.`,
        );
      }

      const adminEngagement: Record<string, number> = {};
      for (const table of engagementTables) {
        const result = await client.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM ${table} WHERE story_id LIKE 'rls-probe-story-%'`,
        );
        adminEngagement[table] = result.rows[0]?.n ?? 0;
      }
      const missingAdmin = engagementTables.filter((table) => adminEngagement[table] !== 2);
      if (missingAdmin.length === 0) {
        pass('admin vê as 2 linhas de engagement em cada tabela (a restrição não tira acesso a quem administra).');
      } else {
        fail(
          `admin perde engagement: ${missingAdmin
            .map((table) => `${table}=${adminEngagement[table]}`)
            .join(', ')}`,
        );
      }
    } finally {
      await client.query('ROLLBACK');
    }
  } finally {
    await client.end();
  }

  console.log(`\nResumo: ${failures} falha(s).`);
  if (failures > 0) process.exit(1);
}

main().catch((error) => {
  console.error('Verificação RLS interrompida:', error instanceof Error ? error.message : error);
  process.exit(1);
});
