#!/usr/bin/env tsx
/**
 * Auditoria do esquema PostgreSQL (somente leitura).
 *
 * Responde, num único comando, às perguntas que bloqueiam uma hospedagem:
 *   1. As migrações do repositório estão todas aplicadas, sem divergência?
 *   2. Os nomes das migrações são únicos e as migrações são idempotentes?
 *   3. Todas as tabelas têm RLS activo e pelo menos uma política?
 *   4. Todas as chaves estrangeiras têm índice?
 *   5. Há índices duplicados ou o registo legado de migrações?
 *   6. Alguma linha aponta para um evento inexistente (órfão anterior à FK)?
 *
 * Uso: npm run audit:db
 * Sai com código 1 quando há falhas; avisos não alteram o código de saída.
 */
import 'dotenv/config';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Client } from 'pg';
import { readSchemaStatus, type SchemaQueryable } from '../server/schemaVersion';

const MIGRATIONS_DIR = resolve(process.cwd(), 'db', 'migrations');

/**
 * Grupos duplicados históricos congelados: já foram aplicados e renomear
 * ficheiros aplicados desalinharia `guigui_schema_migrations`. A regra vale
 * para novos grupos.
 */
const FROZEN_DUPLICATE_GROUPS: Record<string, string[]> = {
  '002': ['002_communication_schema.sql', '002_marketing_scheduled_items.sql'],
  '003': ['003_communication_modern.sql', '003_reviews_schema.sql'],
};

let failures = 0;
let warnings = 0;

function fail(message: string): void {
  failures += 1;
  console.error(`  FAIL  ${message}`);
}

function warn(message: string): void {
  warnings += 1;
  console.warn(`  WARN  ${message}`);
}

function pass(message: string): void {
  console.log(`  PASS  ${message}`);
}

function migrationNames(): string[] {
  return readdirSync(MIGRATIONS_DIR).filter((name) => name.endsWith('.sql')).sort();
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    console.error('DATABASE_URL não configurado — não há esquema para auditar.');
    process.exit(2);
  }

  const files = migrationNames();
  const client = new Client({ connectionString: url, statement_timeout: 20000 });
  await client.connect();

  try {
    console.log('=== Migrações ===');
    const status = await readSchemaStatus(client as unknown as SchemaQueryable, MIGRATIONS_DIR);
    if (status.pending.length === 0 && status.drifted.length === 0) {
      pass(`${files.length} migrações aplicadas, sem pendentes nem divergentes.`);
    } else {
      if (status.pending.length) fail(`pendentes: ${status.pending.join(', ')}`);
      if (status.drifted.length) fail(`divergentes (ficheiro mudou após aplicação): ${status.drifted.join(', ')}`);
    }
    if (status.unknown.length) warn(`registos sem ficheiro no repositório: ${status.unknown.join(', ')}`);

    const byNumber = new Map<string, string[]>();
    for (const name of files) {
      const number = name.match(/^(\d+)_/)?.[1];
      if (!number) {
        fail(`migração sem prefixo numérico: ${name}`);
        continue;
      }
      byNumber.set(number, [...(byNumber.get(number) ?? []), name]);
    }
    const duplicates = [...byNumber.entries()].filter(([, names]) => names.length > 1);
    const isFrozen = (number: string, names: string[]) => {
      const frozen = FROZEN_DUPLICATE_GROUPS[number];
      return Boolean(frozen) && frozen.length === names.length && frozen.every((name) => names.includes(name));
    };
    const unexpected = duplicates.filter(([number, names]) => !isFrozen(number, names));
    if (duplicates.length === 0) {
      pass('prefixos numéricos únicos.');
    } else if (unexpected.length === 0) {
      warn(
        `duplicados históricos congelados: ${duplicates
          .map(([number, names]) => `${number} (${names.join(', ')})`)
          .join('; ')}`,
      );
    } else {
      fail(
        `prefixos duplicados fora da lista congelada: ${unexpected
          .map(([number, names]) => `${number} (${names.join(', ')})`)
          .join('; ')}`,
      );
    }

    const nonIdempotent: string[] = [];
    for (const name of files) {
      const sql = readFileSync(join(MIGRATIONS_DIR, name), 'utf8');
      for (const match of sql.matchAll(/ALTER TABLE\s+([a-z_][a-z0-9_]*)\s+ADD CONSTRAINT\s+([a-z_][a-z0-9_]*)/gi)) {
        if (!sql.includes(`DROP CONSTRAINT IF EXISTS ${match[2]}`)) {
          nonIdempotent.push(`${name}: ${match[1]} ADD CONSTRAINT ${match[2]} sem DROP IF EXISTS`);
        }
      }
      for (const match of sql.matchAll(/CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?!IF NOT EXISTS)([a-z_][a-z0-9_]*)/gi)) {
        nonIdempotent.push(`${name}: CREATE INDEX ${match[1]} sem IF NOT EXISTS`);
      }
    }
    if (nonIdempotent.length === 0) {
      pass('migrações idempotentes nos padrões verificados.');
    } else {
      for (const entry of nonIdempotent) fail(`não idempotente — ${entry}`);
    }

    const tableCount = Number(
      (await client.query(
        `SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public' AND c.relkind = 'r'`,
      )).rows[0]?.n ?? 0,
    );

    console.log(`\n=== RLS (${tableCount} tabelas) ===`);
    const role = await client.query(`SELECT 1 FROM pg_roles WHERE rolname = 'guigui_app'`);
    if (role.rowCount === 1) pass('papel guigui_app existe.');
    else fail('papel guigui_app ausente (migração 012).');

    const withoutRls = await client.query<{ relname: string }>(
      `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity = false
        ORDER BY 1`,
    );
    if (withoutRls.rowCount === 0) pass('todas as tabelas com RLS activo.');
    else fail(`sem RLS (${withoutRls.rowCount}): ${withoutRls.rows.map((row) => row.relname).join(', ')}`);

    const withoutPolicy = await client.query<{ relname: string }>(
      `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity = true
          AND NOT EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname)
        ORDER BY 1`,
    );
    if (withoutPolicy.rowCount === 0) pass('todas as tabelas com RLS têm políticas.');
    else fail(`RLS sem política (${withoutPolicy.rowCount}): ${withoutPolicy.rows.map((row) => row.relname).join(', ')}`);

    // Políticas presas a um papel concreto deixam qualquer outro papel de
    // ligação com zero linhas. O alvo tem de ser PUBLIC (042).
    const roleBound = await client.query<{ tablename: string; policyname: string; roles: string }>(
      `SELECT tablename, policyname, roles::text AS roles FROM pg_policies
        WHERE schemaname = 'public' AND NOT ('public' = ANY (roles))
        ORDER BY 1, 2`,
    );
    if (roleBound.rowCount === 0) pass('políticas independentes do papel (TO PUBLIC).');
    else
      fail(
        `políticas presas a um papel (${roleBound.rowCount}): ${roleBound.rows
          .map((row) => `${row.tablename}.${row.policyname} → ${row.roles}`)
          .join(', ')}`,
      );

    console.log('\n=== Índices ===');
    const unindexedFks = await client.query<{ tabela: string; coluna: string }>(
      `SELECT con.conrelid::regclass::text AS tabela, a.attname AS coluna
         FROM pg_constraint con
         JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = con.conkey[1]
        WHERE con.contype = 'f' AND array_length(con.conkey, 1) = 1
          AND NOT EXISTS (
            SELECT 1 FROM pg_index i
             WHERE i.indrelid = con.conrelid AND i.indkey[0] = con.conkey[1]
          )
        ORDER BY 1, 2`,
    );
    if (unindexedFks.rowCount === 0) pass('todas as chaves estrangeiras têm índice.');
    else fail(`FKs sem índice (${unindexedFks.rowCount}): ${unindexedFks.rows.map((row) => `${row.tabela}.${row.coluna}`).join(', ')}`);

    const duplicateIndexes = await client.query<{ tabela: string; indices: string }>(
      `SELECT c.relname AS tabela, string_agg(i.relname, ', ' ORDER BY i.relname) AS indices
         FROM pg_index x
         JOIN pg_class c ON c.oid = x.indrelid
         JOIN pg_class i ON i.oid = x.indexrelid
         JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
        GROUP BY c.relname, x.indkey::text
       HAVING count(*) > 1
        ORDER BY 1`,
    );
    if (duplicateIndexes.rowCount === 0) pass('sem índices duplicados na mesma coluna.');
    else {
      for (const row of duplicateIndexes.rows) {
        warn(`índices na mesma coluna em ${row.tabela}: ${row.indices}`);
      }
    }

    console.log('\n=== Integridade referencial (dados) ===');
    // A chave estrangeira só protege escritas novas. Linhas criadas antes da
    // sua validação (ou importadas com triggers desactivados) continuam a
    // apontar para eventos inexistentes: o esquema está correcto, os dados não.
    const referenceChecks = [
      { name: 'bilhetes', table: 'tickets' },
      { name: 'pedidos', table: 'orders' },
    ];
    for (const check of referenceChecks) {
      const broken = await client.query<{ id: string; target: string; total: number }>(
        `SELECT x.id, x.event_id AS target, count(*) OVER () AS total
           FROM ${check.table} x
           LEFT JOIN events e ON e.id = x.event_id
          WHERE x.event_id IS NOT NULL AND e.id IS NULL
          ORDER BY 1
          LIMIT 10`,
      );
      const total = Number(broken.rows[0]?.total ?? 0);
      if (total === 0) {
        pass(`todos os ${check.name} apontam para um evento existente.`);
      } else {
        fail(
          `${total} ${check.name} com evento inexistente: ${broken.rows
            .map((row) => `${row.id}→${row.target}`)
            .join(', ')}${total > broken.rows.length ? ', …' : ''}`,
        );
      }
    }

    console.log('\n=== Papel de ligação (DATABASE_URL) ===');
    const loginRole = await client.query<{
      session_user: string;
      current_user: string;
      rolsuper: boolean;
      rolbypassrls: boolean;
      rolcanlogin: boolean;
      is_app_member: boolean;
    }>(
      // O RLS aplica-se ao papel EFECTIVO (`current_user`), que pode diferir do
      // login quando a URL usa `options=-c role=...`.
      `SELECT session_user, current_user, r.rolsuper, r.rolbypassrls, r.rolcanlogin,
              EXISTS (
                SELECT 1 FROM pg_auth_members m JOIN pg_roles g ON g.oid = m.roleid
                 WHERE m.member = (SELECT oid FROM pg_roles WHERE rolname = current_user)
                   AND g.rolname = 'guigui_app'
              ) AS is_app_member
         FROM pg_roles r WHERE r.rolname = current_user`,
    );
    const login = loginRole.rows[0];
    if (!login) {
      fail('não foi possível ler o papel da ligação em pg_roles.');
    } else {
      console.log(
        `  info  sessão=\`${login.session_user}\`, papel efectivo=\`${login.current_user}\`, ` +
          `login=${login.rolcanlogin}, membro de guigui_app=${login.is_app_member}`,
      );
      const rlsEnabledEnv = process.env.RLS_ENABLED === '1';
      console.log(`  info  RLS_ENABLED=${rlsEnabledEnv ? '1' : 'ausente/0'}`);

      // Efeito prático: com RLS a filtrar e sem identidade, as tabelas privadas
      // devolvem zero linhas (ou nem são legíveis). Mede-se numa sessão normal,
      // exactamente como o runtime liga.
      const probes: string[] = [];
      for (const table of ['users', 'orders', 'events']) {
        try {
          const seen = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`);
          probes.push(`${table}=${seen.rows[0]?.n ?? 0}`);
        } catch (error) {
          const code = (error as { code?: string }).code ?? 'erro';
          probes.push(`${table}=recusado (${code})`);
        }
      }
      console.log(`  info  visibilidade nesta ligação — ${probes.join(', ')}`);

      if (login.rolsuper || login.rolbypassrls) {
        pass(
          `papel efectivo \`${login.current_user}\` ignora RLS (superuser=${login.rolsuper}, bypassrls=${login.rolbypassrls}); ` +
            'as políticas não filtram estes pedidos.',
        );
        if (rlsEnabledEnv) {
          warn('RLS_ENABLED=1 mas todos os withDbIdentity usam system:true — o RLS continua dormente.');
        }
      } else {
        fail(
          `papel efectivo \`${login.current_user}\` (login=\`${login.session_user}\`) está SUJEITO ao RLS (superuser=false, bypassrls=false) e nenhum caminho HTTP aplica identidade. ` +
            'Com este papel, login e leituras privadas devolvem zero linhas e as escritas são recusadas. ' +
            'Para hospedar: usar um papel com BYPASSRLS (ALTER ROLE … BYPASSRLS) ou concluir a identidade por pedido.',
        );
        if (!login.rolcanlogin) {
          fail(`\`${login.current_user}\` não tem LOGIN: a DATABASE_URL não consegue autenticar-se com ele.`);
        }
        if (login.is_app_member) {
          warn('o papel é membro de guigui_app: SET LOCAL ROLE funcionaria, mas só dentro de withDbIdentity.');
        }
      }
    }

    console.log('\n=== Registo de migrações ===');
    const legacy = await client.query(`SELECT to_regclass('public.schema_migrations') IS NOT NULL AS present`);
    if (legacy.rows[0]?.present) {
      const count = Number((await client.query('SELECT count(*)::int AS n FROM schema_migrations')).rows[0]?.n ?? 0);
      if (count === 0) warn('tabela legada schema_migrations vazia continua presente.');
      else fail(`tabela legada schema_migrations com ${count} linha(s); migrar para guigui_schema_migrations.`);
    } else {
      pass('apenas guigui_schema_migrations.');
    }
  } finally {
    await client.end();
  }

  console.log(`\nResumo: ${failures} falha(s), ${warnings} aviso(s).`);
  if (failures > 0) process.exit(1);
}

main().catch((error) => {
  console.error('Auditoria de esquema interrompida:', error instanceof Error ? error.message : error);
  process.exit(1);
});
