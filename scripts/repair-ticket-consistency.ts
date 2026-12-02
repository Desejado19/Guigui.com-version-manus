#!/usr/bin/env tsx
/**
 * Reparação idempotente das incoerências encontradas por
 * `npm run audit:consistency`.
 *
 * Grupos tratados (na mesma ordem em que o auditor os reporta):
 *
 *  A. Pedido `paid` sem bilhete emitido e sem pagamento confirmado.
 *     Não há entrega nem dinheiro provado: `paid → cancelled`.
 *
 *  B. Pedido `paid` com bilhete emitido mas sem pagamento confirmado.
 *     Os bilhetes não têm suporte financeiro. Por omissão ficam listados para
 *     decisão; com `--cancel-orders-with-tickets` o pedido passa a `cancelled`
 *     e os bilhetes ainda `valid`/`used` passam a `cancelled` na mesma
 *     transacção, com motivo registado.
 *
 *  C. Empresa `active` sem proprietário válido (`owner_user_id` nulo ou a
 *     apontar para utilizador inexistente).
 *     Se existir exactamente um membro activo, o dono é derivado desse
 *     membro (já tem gestão aceite — não se inventa ninguém). Sem membro
 *     activo, a empresa passa a `pending` para deixar de ser apresentada como
 *     activa sem responsável.
 *
 * O que NÃO faz (deliberadamente, para não inventar dados):
 *   - não cria transacções de pagamento;
 *   - não emite bilhetes;
 *   - não apaga empresas, pedidos, bilhetes nem utilizadores;
 *   - não escolhe dono entre vários membros (nesse caso a empresa fica em
 *     revisão manual e é listada).
 *
 * Uso:
 *   npm run repair:consistency                              # dry-run (por omissão)
 *   npm run repair:consistency -- --dry-run
 *   npm run repair:consistency -- --apply
 *   npm run repair:consistency -- --apply --cancel-orders-with-tickets
 *
 * Idempotência: cada UPDATE repete a condição no `WHERE` e o registo de
 * auditoria usa um id determinístico com `ON CONFLICT DO NOTHING`. Correr duas
 * vezes seguidas não altera nada na segunda execução.
 */
import 'dotenv/config';
import { Client } from 'pg';

const APPLY = process.argv.includes('--apply');
const CANCEL_TICKETED_ORDERS = process.argv.includes('--cancel-orders-with-tickets');
const UNKNOWN_FLAGS = process.argv
  .slice(2)
  .filter((arg) => !['--apply', '--dry-run', '--cancel-orders-with-tickets'].includes(arg));

const RUN_ID = `repair-ticket-consistency-${new Date().toISOString().slice(0, 10)}`;

interface PaidOrderRow {
  id: string;
  gross_amount_xof: number;
  event_id: string | null;
  gross_created_at: Date;
  tickets: number;
  live_tickets: number;
}

interface OwnerlessCompanyRow {
  id: string;
  name: string;
  owner_user_id: string | null;
  active_members: number;
  derived_owner: string | null;
}

const PAID_WITHOUT_PAYMENT = `
  o.status = 'paid'
  AND NOT EXISTS (
    SELECT 1 FROM payment_transactions p WHERE p.order_id = o.id AND p.status = 'paid'
  )
`;

const OWNERLESS_COMPANY = `
  c.status = 'active'
  AND (
    c.owner_user_id IS NULL
    OR NOT EXISTS (SELECT 1 FROM users u WHERE u.id = c.owner_user_id)
  )
`;

async function audit(
  client: Client,
  action: string,
  resource: string,
  resourceId: string,
  reason: string,
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): Promise<void> {
  await client.query(
    `INSERT INTO audit_logs (id, action, resource, resource_id, result, reason, request_id, before_data, after_data)
     VALUES ($1,$2,$3,$4,'success',$5,$6,$7::jsonb,$8::jsonb)
     ON CONFLICT (id) DO NOTHING`,
    [`repair-${action}-${resourceId}`, action, resource, resourceId, reason, RUN_ID, JSON.stringify(before), JSON.stringify(after)],
  );
}

async function main(): Promise<void> {
  if (UNKNOWN_FLAGS.length > 0) {
    console.error(`Opção desconhecida: ${UNKNOWN_FLAGS.join(' ')}. Use --dry-run, --apply ou --cancel-orders-with-tickets.`);
    process.exit(2);
  }
  if (!process.env.DATABASE_URL?.trim()) {
    console.error('DATABASE_URL não configurado — nada para reparar.');
    process.exit(2);
  }

  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    statement_timeout: 30000,
  });
  await client.connect();
  let changed = 0;

  try {
    await client.query('BEGIN');

    const orders = await client.query<PaidOrderRow>(
      `SELECT o.id, o.gross_amount_xof, o.event_id, o.created_at AS gross_created_at,
              (SELECT COUNT(*)::int FROM tickets t WHERE t.order_id = o.id) AS tickets,
              (SELECT COUNT(*)::int FROM tickets t
                WHERE t.order_id = o.id AND t.status IN ('valid','used')) AS live_tickets
         FROM orders o
        WHERE ${PAID_WITHOUT_PAYMENT}
        ORDER BY o.created_at ASC`,
    );
    const withoutDelivery = orders.rows.filter((row) => Number(row.tickets) === 0);
    const withTickets = orders.rows.filter((row) => Number(row.tickets) > 0);
    const ticketActionable = CANCEL_TICKETED_ORDERS ? withTickets : [];
    const ticketManual = CANCEL_TICKETED_ORDERS ? [] : withTickets;

    const companies = await client.query<OwnerlessCompanyRow>(
      `SELECT c.id, c.name, c.owner_user_id,
              (SELECT COUNT(*)::int FROM company_members m
                WHERE m.company_id = c.id AND m.status = 'active') AS active_members,
              (SELECT m.user_id FROM company_members m
                WHERE m.company_id = c.id AND m.status = 'active' AND m.accepted_at IS NOT NULL
                ORDER BY m.updated_at DESC LIMIT 1) AS derived_owner
         FROM companies c
        WHERE ${OWNERLESS_COMPANY}
        ORDER BY c.created_at ASC`,
    );
    const derivable = companies.rows.filter((row) => Number(row.active_members) === 1 && row.derived_owner);
    const manual = companies.rows.filter((row) => !(Number(row.active_members) === 1 && row.derived_owner));

    console.log(`Modo: ${APPLY ? 'APLICAR (escreve na base)' : 'dry-run (nenhuma alteração é escrita)'}`);
    console.log(`Bilhetes de pedidos sem pagamento: ${CANCEL_TICKETED_ORDERS ? 'cancelados com o pedido' : 'NÃO cancelados (precisa de --cancel-orders-with-tickets)'}`);

    // ---------------------------------------------------------------- A
    console.log('\nA. Pedidos pagos sem bilhete e sem pagamento confirmado');
    if (withoutDelivery.length === 0) {
      console.log('  Nada a reparar.');
    } else {
      console.table(withoutDelivery.map((row) => ({
        pedido: row.id,
        valor_xof: Number(row.gross_amount_xof),
        evento: row.event_id ?? '—',
        criado: new Date(row.gross_created_at).toISOString(),
        acao: 'paid → cancelled',
      })));
      console.log(`  ${withoutDelivery.length} pedido(s), ${withoutDelivery.reduce((sum, row) => sum + Number(row.gross_amount_xof), 0)} XOF retirados da receita.`);
    }

    // ---------------------------------------------------------------- B
    console.log('\nB. Pedidos pagos com bilhete mas sem pagamento confirmado');
    if (withTickets.length === 0) {
      console.log('  Nada a reparar.');
    } else {
      console.table(withTickets.map((row) => ({
        pedido: row.id,
        valor_xof: Number(row.gross_amount_xof),
        bilhetes: Number(row.tickets),
        bilhetes_vivos: Number(row.live_tickets),
        acao: CANCEL_TICKETED_ORDERS ? 'paid → cancelled; bilhetes vivos → cancelled' : 'listado para decisão manual',
      })));
      if (ticketManual.length > 0) {
        console.log('  Estes pedidos NÃO são alterados sem --cancel-orders-with-tickets:');
        console.log('  cancelar aqui invalida bilhetes já entregues. A alternativa é reconciliar o pagamento.');
      }
    }

    // ---------------------------------------------------------------- C
    console.log('\nC. Empresas activas sem proprietário válido');
    if (companies.rows.length === 0) {
      console.log('  Nada a reparar.');
    } else {
      console.table(companies.rows.map((row) => ({
        empresa: row.id,
        nome: row.name,
        dono_actual: row.owner_user_id ?? '—',
        membros_activos: Number(row.active_members),
        acao: Number(row.active_members) === 1 && row.derived_owner
          ? `owner_user_id → ${row.derived_owner}`
          : 'active → pending (revisão manual)',
      })));
      if (manual.length > 0) {
        console.log('  Empresas sem um único membro activo ficam `pending`; nenhum dono é inventado.');
      }
    }

    if (APPLY) {
      // A — pedido pago sem entrega nem pagamento.
      for (const row of withoutDelivery) {
        const updated = await client.query(
          `UPDATE orders o SET status='cancelled', updated_at=NOW()
            WHERE o.id=$1
              AND ${PAID_WITHOUT_PAYMENT}
              AND NOT EXISTS (SELECT 1 FROM tickets t WHERE t.order_id = o.id)
            RETURNING o.id`,
          [row.id],
        );
        if (updated.rowCount !== 1) continue;
        await audit(
          client,
          'repair_paid_order_without_delivery',
          'order',
          row.id,
          'Pedido paid sem bilhete emitido e sem pagamento confirmado; reconciliado para cancelled.',
          { status: 'paid', gross_amount_xof: Number(row.gross_amount_xof), event_id: row.event_id },
          { status: 'cancelled', reason: 'no_ticket_no_payment' },
        );
        changed += 1;
      }

      // B — pedido pago com bilhete e sem pagamento, só com opt-in explícito.
      for (const row of ticketActionable) {
        const updated = await client.query(
          `UPDATE orders o SET status='cancelled', updated_at=NOW()
            WHERE o.id=$1 AND ${PAID_WITHOUT_PAYMENT}
            RETURNING o.id`,
          [row.id],
        );
        if (updated.rowCount !== 1) continue;
        const cancelledTickets = await client.query(
          `UPDATE tickets SET status='cancelled', cancelled_at=NOW(), cancel_reason=$2
            WHERE order_id=$1 AND status IN ('valid','used')
            RETURNING id`,
          [row.id, 'Cancelado: pedido sem pagamento confirmado (reparação de consistência).'],
        );
        await audit(
          client,
          'repair_paid_order_without_payment',
          'order',
          row.id,
          'Pedido paid sem pagamento confirmado; pedido e bilhetes vivos cancelados.',
          { status: 'paid', gross_amount_xof: Number(row.gross_amount_xof), tickets: Number(row.tickets) },
          { status: 'cancelled', cancelled_tickets: cancelledTickets.rowCount, reason: 'no_paid_payment' },
        );
        changed += 1;
      }

      // C — empresa activa sem dono.
      for (const row of companies.rows) {
        const owner = Number(row.active_members) === 1 && row.derived_owner ? row.derived_owner : null;
        const updated = owner
          ? await client.query(
            `UPDATE companies c SET owner_user_id=$2, updated_at=NOW()
              WHERE c.id=$1 AND ${OWNERLESS_COMPANY} RETURNING c.id`,
            [row.id, owner],
          )
          : await client.query(
            `UPDATE companies c SET status='pending', updated_at=NOW()
              WHERE c.id=$1 AND ${OWNERLESS_COMPANY} RETURNING c.id`,
            [row.id],
          );
        if (updated.rowCount !== 1) continue;
        await audit(
          client,
          'repair_company_without_owner',
          'company',
          row.id,
          owner
            ? 'Empresa activa sem dono; proprietário derivado do único membro activo.'
            : 'Empresa activa sem dono nem membro activo; colocada em revisão (pending).',
          { status: 'active', owner_user_id: row.owner_user_id, active_members: Number(row.active_members) },
          owner ? { status: 'active', owner_user_id: owner } : { status: 'pending', owner_user_id: null },
        );
        changed += 1;
      }

      await client.query('COMMIT');
      console.log(`\nAlterações aplicadas: ${changed}.`);
    } else {
      await client.query('ROLLBACK');
      console.log('\nDry-run concluído — nada foi escrito.');
      console.log('Repita com --apply para aplicar. Para incluir os pedidos com bilhete, acrescente --cancel-orders-with-tickets.');
    }
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      /* transacção já fechada */
    }
    console.error('Reparação interrompida:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error('Reparação interrompida:', error instanceof Error ? error.message : error);
  process.exit(1);
});
