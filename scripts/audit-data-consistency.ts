/**
 * Auditoria de consistência de dados (somente leitura).
 *
 * Corre um conjunto de invariantes que atravessam módulos — bilhetes ↔ pedidos ↔
 * pagamentos ↔ eventos ↔ empresas ↔ avaliações ↔ notificações — e reporta
 * quantas linhas violam cada regra, com amostras.
 *
 * Segurança:
 *  - usa a mesma `DATABASE_URL` da aplicação, mas dentro de
 *    `BEGIN TRANSACTION READ ONLY`; todas as instruções são SELECT;
 *  - nunca imprime a ligação nem dados pessoais completos (amostras são ids).
 *
 * Uso: npm run audit:consistency  (ou: npx tsx scripts/audit-data-consistency.ts)
 * Saída: tabela legível + JSON em `audit/consistency-report.json`.
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';

type Severity = 'critical' | 'high' | 'medium' | 'low';

interface Check {
  id: string;
  title: string;
  severity: Severity;
  modules: string[];
  why: string;
  sql: string;
}

const CHECKS: Check[] = [
  {
    id: 'orders_paid_without_tickets',
    title: 'Pedido pago sem qualquer bilhete emitido',
    severity: 'critical',
    modules: ['payments', 'ticketing'],
    why: 'O cliente pagou e não recebeu bilhete: dinheiro cobrado sem entrega.',
    sql: `SELECT o.id, o.status, o.gross_amount_xof
            FROM orders o
           WHERE o.status = 'paid'
             AND NOT EXISTS (SELECT 1 FROM tickets t WHERE t.order_id = o.id)
           ORDER BY o.created_at DESC
           LIMIT 20`,
  },
  {
    id: 'live_tickets_on_unpaid_orders',
    title: 'Bilhete válido/utilizado em pedido não pago',
    severity: 'critical',
    modules: ['payments', 'ticketing', 'scanner'],
    why: 'Bilhete emitido sem pagamento confirmado (ou pedido mudou de estado sem propagar).',
    sql: `SELECT t.id, t.ticket_code, t.status, o.id AS order_id, o.status AS order_status
            FROM tickets t
            JOIN orders o ON o.id = t.order_id
           WHERE t.status IN ('valid', 'used')
             AND o.status NOT IN ('paid', 'refunded')
           ORDER BY t.created_at DESC
           LIMIT 20`,
  },
  {
    id: 'order_gross_mismatch',
    title: 'Valor do pedido difere da soma dos bilhetes emitidos',
    severity: 'high',
    modules: ['payments', 'ticketing', 'finance'],
    why: 'Receita do pedido e valor efectivo dos bilhetes contam histórias diferentes.',
    sql: `WITH per_order AS (
            SELECT o.id, o.gross_amount_xof,
                   COALESCE(SUM(CASE WHEN t.status IN ('valid','used','pending') THEN COALESCE(tt.price_xof,0) ELSE 0 END),0)::int AS tickets_value,
                   COUNT(t.id)::int AS tickets
              FROM orders o
              LEFT JOIN tickets t ON t.order_id = o.id
              LEFT JOIN ticket_types tt ON tt.id = t.ticket_type_id
             WHERE o.status = 'paid'
             GROUP BY o.id
          )
          SELECT id, gross_amount_xof, tickets_value, tickets
            FROM per_order
           WHERE tickets > 0 AND gross_amount_xof <> tickets_value
           ORDER BY ABS(gross_amount_xof - tickets_value) DESC
           LIMIT 20`,
  },
  {
    id: 'ticket_event_mismatch',
    title: 'Bilhete associado a evento diferente do pedido',
    severity: 'high',
    modules: ['ticketing', 'events'],
    why: 'O bilhete aparece no evento errado no centro de controlo e no scanner.',
    sql: `SELECT t.id, t.ticket_code, t.event_id AS ticket_event, o.event_id AS order_event
            FROM tickets t
            JOIN orders o ON o.id = t.order_id
           WHERE o.event_id IS NOT NULL AND t.event_id <> o.event_id
           LIMIT 20`,
  },
  {
    id: 'tickets_orphan_event',
    title: 'Bilhete aponta para evento inexistente',
    severity: 'critical',
    modules: ['ticketing', 'events', 'scanner'],
    why: 'A FK impede novas escritas, mas linhas antigas ficam invisíveis: o scanner não encontra o evento e a portaria não valida.',
    sql: `SELECT t.id, t.ticket_code, t.event_id, t.status
            FROM tickets t
            LEFT JOIN events e ON e.id = t.event_id
           WHERE t.event_id IS NOT NULL AND e.id IS NULL
           ORDER BY t.created_at DESC
           LIMIT 20`,
  },
  {
    id: 'orders_orphan_event',
    title: 'Pedido aponta para evento inexistente',
    severity: 'high',
    modules: ['orders', 'events', 'finance'],
    why: 'Relatórios por evento perdem a receita deste pedido e o histórico fica sem organizador identificável.',
    sql: `SELECT o.id, o.event_id, o.status, o.gross_amount_xof
            FROM orders o
            LEFT JOIN events e ON e.id = o.event_id
           WHERE o.event_id IS NOT NULL AND e.id IS NULL
           ORDER BY o.created_at DESC
           LIMIT 20`,
  },
  {
    id: 'overbooked_ticket_types',
    title: 'Tipo de bilhete com mais bilhetes emitidos do que capacidade',
    severity: 'critical',
    modules: ['ticketing', 'events'],
    why: 'Overbooking: portaria pode aceitar mais pessoas do que o espaço permite.',
    // A ocupação real = bilhetes emitidos/pendentes + reservas de checkout
    // (`ticket_reservations`), que são o que o checkout desconta.
    sql: `SELECT tt.id, tt.name, tt.quantity,
                 COUNT(t.id) FILTER (WHERE t.status IN ('valid','used','pending'))::int AS issued,
                 COALESCE((SELECT SUM(tr.quantity) FROM ticket_reservations tr
                            WHERE tr.ticket_type_id = tt.id AND tr.status = 'pending'
                              AND tr.expires_at > NOW()), 0)::int AS reserved
            FROM ticket_types tt
            LEFT JOIN tickets t ON t.ticket_type_id = tt.id
           GROUP BY tt.id
          HAVING COUNT(t.id) FILTER (WHERE t.status IN ('valid','used','pending'))
               + COALESCE((SELECT SUM(tr.quantity) FROM ticket_reservations tr
                            WHERE tr.ticket_type_id = tt.id AND tr.status = 'pending'
                              AND tr.expires_at > NOW()), 0) > tt.quantity
           LIMIT 20`,
  },
  {
    id: 'refunded_orders_with_live_tickets',
    title: 'Pedido reembolsado com bilhetes ainda válidos',
    severity: 'critical',
    modules: ['payments', 'ticketing', 'scanner'],
    why: 'Reembolso não propagou para o bilhete: entrada possível depois de devolver o dinheiro.',
    sql: `SELECT o.id, o.status, COUNT(t.id)::int AS live_tickets
            FROM orders o
            JOIN tickets t ON t.order_id = o.id
           WHERE o.status = 'refunded' AND t.status IN ('valid','used')
           GROUP BY o.id, o.status
           ORDER BY live_tickets DESC
           LIMIT 20`,
  },
  {
    id: 'refunds_on_live_tickets',
    title: 'Reembolso registado mas bilhete continua utilizável',
    severity: 'high',
    modules: ['ticketing', 'finance'],
    why: 'A lista de reembolsos e o indicador de bilhetes vendidos contradizem-se.',
    sql: `SELECT r.id, r.status AS refund_status, t.ticket_code, t.status AS ticket_status
            FROM ticket_refunds r
            JOIN tickets t ON t.id = r.ticket_id
           WHERE t.status IN ('valid','used')
           LIMIT 20`,
  },
  {
    id: 'payments_paid_without_paid_order',
    title: 'Pagamento confirmado em pedido não pago',
    severity: 'critical',
    modules: ['payments', 'orders'],
    why: 'Operadora confirma dinheiro mas o pedido não avança para pago.',
    sql: `SELECT p.id, p.status, o.id AS order_id, o.status AS order_status
            FROM payment_transactions p
            JOIN orders o ON o.id = p.order_id
           WHERE p.status = 'paid' AND o.status <> 'paid'
           LIMIT 20`,
  },
  {
    id: 'paid_orders_without_paid_payment',
    title: 'Pedido pago sem transacção de pagamento confirmada',
    severity: 'high',
    modules: ['payments', 'orders'],
    why: 'Receita apresentada sem suporte no registo de pagamentos.',
    sql: `SELECT o.id, o.status, o.gross_amount_xof
            FROM orders o
           WHERE o.status = 'paid'
             AND NOT EXISTS (SELECT 1 FROM payment_transactions p WHERE p.order_id = o.id AND p.status = 'paid')
           LIMIT 20`,
  },
  {
    id: 'order_amount_breakdown',
    title: 'Pedido com líquido + taxa diferente do valor bruto',
    severity: 'high',
    modules: ['payments', 'finance'],
    why: 'Comissão e valor da empresa não fecham com o valor cobrado.',
    sql: `SELECT id, gross_amount_xof, fee_amount_xof, net_amount_xof
            FROM orders
           WHERE fee_amount_xof + net_amount_xof <> gross_amount_xof
           LIMIT 20`,
  },
  {
    id: 'companies_active_without_owner',
    title: 'Empresa activa sem proprietário válido',
    severity: 'high',
    modules: ['businesses', 'identity'],
    why: 'Empresa visível sem conta responsável (ou utilizador eliminado).',
    sql: `SELECT c.id, c.name, c.status, c.owner_user_id
            FROM companies c
            LEFT JOIN users u ON u.id = c.owner_user_id
           WHERE c.status = 'active' AND (c.owner_user_id IS NULL OR u.id IS NULL)
           LIMIT 20`,
  },
  {
    id: 'published_events_without_company',
    title: 'Evento publicado sem empresa organizadora',
    severity: 'high',
    modules: ['events', 'businesses'],
    why: 'Evento à venda sem responsável operacional (scanner, repasses).',
    sql: `SELECT e.id, e.title, e.status, e.company_id
            FROM events e
            LEFT JOIN companies c ON c.id = e.company_id
           WHERE e.status = 'published' AND (e.company_id IS NULL OR c.id IS NULL)
           LIMIT 20`,
  },
  {
    id: 'published_events_company_inactive',
    title: 'Evento publicado por empresa suspensa/rejeitada/pendente',
    severity: 'medium',
    modules: ['events', 'businesses'],
    why: 'A empresa não está activa mas o evento continua à venda.',
    sql: `SELECT e.id, e.title, c.id AS company_id, c.status AS company_status
            FROM events e
            JOIN companies c ON c.id = e.company_id
           WHERE e.status = 'published' AND c.status <> 'active'
           LIMIT 20`,
  },
  {
    id: 'double_checkin',
    title: 'Bilhete aceite mais de uma vez na portaria',
    severity: 'critical',
    modules: ['scanner', 'ticketing'],
    why: 'Dupla entrada: o bloqueio de reutilização falhou.',
    sql: `SELECT ticket_id, COUNT(*)::int AS accepted
            FROM ticket_validations
           WHERE result = 'accepted'
           GROUP BY ticket_id
          HAVING COUNT(*) > 1
           LIMIT 20`,
  },
  {
    id: 'stale_pending_tickets',
    title: 'Reserva pendente com mais de 24 horas',
    severity: 'medium',
    modules: ['ticketing', 'inventory'],
    why: 'Inventário bloqueado por reservas que nunca expiraram.',
    sql: `SELECT t.id, t.ticket_code, t.created_at
            FROM tickets t
            JOIN orders o ON o.id = t.order_id
           WHERE t.status = 'pending' AND t.created_at < NOW() - INTERVAL '24 hours'
           LIMIT 20`,
  },
  {
    id: 'review_score_mismatch',
    title: 'Avaliação com peso e classificação qualitativa incoerentes',
    severity: 'medium',
    modules: ['reviews'],
    why: 'A média do perfil da empresa é calculada com pesos contraditórios.',
    sql: `SELECT id, qualitative_score, score_weight
            FROM reviews
           WHERE (qualitative_score = 'nao_gostei'    AND score_weight <> 1)
              OR (qualitative_score = 'gostei'        AND score_weight <> 2)
              OR (qualitative_score = 'gostei_muito'  AND score_weight <> 3)
              OR (qualitative_score = 'muito_bom'     AND score_weight <> 4)
           LIMIT 20`,
  },
  {
    id: 'notifications_orphan_user',
    title: 'Notificação para utilizador inexistente',
    severity: 'low',
    modules: ['notifications'],
    why: 'Aviso que nunca chega a ninguém (contador inconsistente).',
    sql: `SELECT n.id, n.user_id, n.category
            FROM notifications n
            LEFT JOIN users u ON u.id = n.user_id
           WHERE n.user_id IS NOT NULL AND u.id IS NULL
           LIMIT 20`,
  },
  {
    id: 'duplicate_company_membership',
    title: 'Utilizador associado a várias empresas activas',
    severity: 'low',
    modules: ['businesses', 'identity'],
    why: 'A área da empresa fica ambígua sobre qual negócio gerir.',
    sql: `SELECT user_id, COUNT(*)::int AS companies
            FROM company_members
           GROUP BY user_id
          HAVING COUNT(*) > 1
           LIMIT 20`,
  },
];

async function tableExists(client: Client, name: string): Promise<boolean> {
  const result = await client.query('SELECT to_regclass($1) AS reg', [`public.${name}`]);
  return Boolean(result.rows[0]?.reg);
}

async function main() {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    console.error('DATABASE_URL não configurado — não há base para auditar.');
    process.exit(2);
  }
  const client = new Client({ connectionString: url, statement_timeout: 20000 });
  await client.connect();
  const tables = ['orders', 'tickets', 'ticket_types', 'ticket_reservations', 'payment_transactions', 'companies', 'events', 'reviews', 'notifications', 'ticket_validations', 'ticket_refunds', 'company_members'];
  const available: Record<string, boolean> = {};
  for (const table of tables) available[table] = await tableExists(client, table);

  await client.query('BEGIN TRANSACTION READ ONLY');
  const findings: Array<{ check: Check; count: number; samples: Record<string, unknown>[]; skipped?: string }> = [];
  try {
    for (const check of CHECKS) {
      const required = Array.from(check.sql.matchAll(/(?:FROM|JOIN|INTO)\s+([a-z_]+)/gi))
        .map((match) => match[1].toLowerCase())
        .filter((name) => tables.includes(name));
      const missing = required.filter((name) => available[name] === false);
      if (missing.length) {
        findings.push({ check, count: 0, samples: [], skipped: `tabelas ausentes: ${missing.join(', ')}` });
        continue;
      }
      try {
        const result = await client.query(check.sql);
        findings.push({ check, count: result.rowCount ?? result.rows.length, samples: result.rows.slice(0, 5) });
      } catch (error) {
        findings.push({ check, count: 0, samples: [], skipped: (error as Error).message });
      }
    }
  } finally {
    await client.query('ROLLBACK');
    await client.end();
  }

  const order: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3 };
  findings.sort((a, b) => order[a.check.severity] - order[b.check.severity] || b.count - a.count);

  let violations = 0;
  for (const finding of findings) {
    violations += finding.count;
    const status = finding.skipped ? 'SKIP' : finding.count === 0 ? 'OK  ' : 'FAIL';
    const label = finding.skipped ? ` (${finding.skipped})` : ` — ${finding.count} linha(s)`;
    console.log(`${status} [${finding.check.severity}] ${finding.check.id}: ${finding.check.title}${label}`);
    if (!finding.skipped && finding.count > 0) {
      for (const sample of finding.samples) console.log('       ', JSON.stringify(sample));
    }
  }

  const report = {
    generatedAt: new Date().toISOString(),
    totals: {
      checks: findings.length,
      failed: findings.filter((finding) => !finding.skipped && finding.count > 0).length,
      skipped: findings.filter((finding) => finding.skipped).length,
      violatingRows: violations,
    },
    findings: findings.map((finding) => ({
      id: finding.check.id,
      severity: finding.check.severity,
      title: finding.check.title,
      modules: finding.check.modules,
      why: finding.check.why,
      violatingRows: finding.count,
      skipped: finding.skipped ?? null,
      samples: finding.samples,
    })),
  };
  const outDir = path.resolve('audit');
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, 'consistency-report.json');
  fs.writeFileSync(outFile, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`\nRelatório: ${outFile}`);
  console.log(`Resumo: ${report.totals.failed} verificação(ões) com violações, ${violations} linha(s), ${report.totals.skipped} ignorada(s).`);
}

main().catch((error) => {
  console.error('Falha na auditoria:', (error as Error).message);
  process.exit(1);
});
