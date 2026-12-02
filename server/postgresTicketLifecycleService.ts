import { randomBytes } from 'node:crypto';
import { databasePool } from './db';

export type TicketLifecycleRow = {
  id: string;
  orderId: string;
  eventId: string;
  companyId: string;
  status: string;
  priceXOF: number;
  buyerUserId?: string;
  buyerPhone?: string;
  holderPhone?: string;
};

const ticketId = (prefix: string) => `${prefix}-${Date.now()}-${randomBytes(4).toString('hex')}`;

/** Carrega o bilhete com a empresa organizadora, o pedido e o valor pago. */
export async function findPostgresTicketForLifecycle(idOrToken: string): Promise<TicketLifecycleRow | null> {
  if (!databasePool) return null;
  const result = await databasePool.query(
    `SELECT t.id, t.order_id, t.event_id, t.status, COALESCE(tt.price_xof,0) AS price_xof,
            o.buyer_user_id, t.buyer_phone, t.holder_phone,
            COALESCE(e.company_id, o.id) AS company_id
     FROM tickets t
     JOIN orders o ON o.id = t.order_id
     LEFT JOIN events e ON e.id = t.event_id
     LEFT JOIN ticket_types tt ON tt.id = t.ticket_type_id
     WHERE t.id=$1 OR t.qr_token=$1 OR t.ticket_code=$1
     LIMIT 1`,
    [idOrToken],
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    id: row.id,
    orderId: row.order_id,
    eventId: row.event_id,
    // A empresa organizadora é a dona do evento, não a empresa do pedido.
    companyId: (await findEventCompany(row.event_id)) || row.company_id,
    status: row.status,
    priceXOF: Number(row.price_xof || 0),
    buyerUserId: row.buyer_user_id || undefined,
    buyerPhone: row.buyer_phone || undefined,
    holderPhone: row.holder_phone || undefined,
  };
}

async function findEventCompany(eventId: string): Promise<string | null> {
  if (!databasePool) return null;
  const result = await databasePool.query<{ company_id: string | null }>('SELECT company_id FROM events WHERE id=$1', [eventId]);
  return result.rows[0]?.company_id || null;
}

/**
 * Cancela um bilhete. Só avança a partir de `valid`, de modo que um bilhete já
 * usado ou já cancelado nunca muda de estado em silêncio.
 */
export async function cancelPostgresTicket(id: string, reason: string): Promise<boolean> {
  if (!databasePool) return false;
  const result = await databasePool.query(
    `UPDATE tickets SET status='cancelled', cancelled_at=NOW(), cancel_reason=$2
     WHERE id=$1 AND status='valid' RETURNING id`,
    [id, reason],
  );
  if (result.rowCount !== 1) return false;
  // O pedido passa a cancelado quando já não resta nenhum bilhete utilizável.
  await databasePool.query(
    `UPDATE orders SET status='cancelled', updated_at=NOW()
     WHERE id=(SELECT order_id FROM tickets WHERE id=$1)
       AND NOT EXISTS (SELECT 1 FROM tickets WHERE order_id=orders.id AND status='valid')`,
    [id],
  );
  return true;
}

/**
 * Regista o pedido de reembolso. `requested` significa que o pedido ficou
 * registado: a devolução efectiva depende do gateway comercial do operador.
 */
export async function requestPostgresTicketRefund(
  ticket: TicketLifecycleRow,
  reason: string,
  requestedBy: string | undefined,
): Promise<{ id: string; status: 'requested' }> {
  if (!databasePool) throw new Error('Reembolso exige base de dados configurada.');
  const id = ticketId('RFD');
  const client = await databasePool.connect();
  try {
    await client.query('BEGIN');
    // O bilhete tem de ser bloqueado no mesmo instante em que o reembolso é
    // pedido. Se ficasse `valid`, o scanner continuaria a aceitá-lo e o centro
    // de controlo contaria como vendido um bilhete cujo dinheiro vai voltar.
    const cancelled = await client.query(
      `UPDATE tickets SET status='cancelled', cancelled_at=NOW(), cancel_reason=$2
        WHERE id=$1 AND status='valid' RETURNING id`,
      [ticket.id, `Reembolso: ${reason}`],
    );
    if (cancelled.rowCount !== 1) {
      throw new Error('Só é possível pedir reembolso de um bilhete ainda não utilizado.');
    }
    await client.query(
      `INSERT INTO ticket_refunds (id, ticket_id, order_id, company_id, amount_xof, reason, status, requested_by)
       VALUES ($1,$2,$3,$4,$5,$6,'requested',$7)`,
      [id, ticket.id, ticket.orderId, ticket.companyId, ticket.priceXOF, reason, requestedBy || null],
    );
    await client.query(`UPDATE orders SET status='refunded', updated_at=NOW() WHERE id=$1`, [ticket.orderId]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  return { id, status: 'requested' };
}

/**
 * Marca um pedido de reembolso como processado, depois de a devolução ter sido
 * confirmada pelo operador. É este passo que fecha o GUI-3.4.11: sem ele o
 * pedido ficaria eternamente em `requested`.
 */
export async function markPostgresTicketRefundProcessed(refundId: string): Promise<boolean> {
  if (!databasePool) return false;
  const result = await databasePool.query(
    `UPDATE ticket_refunds SET status='processed', processed_at=NOW() WHERE id=$1 AND status='requested' RETURNING id`,
    [refundId],
  );
  return result.rowCount === 1;
}

export async function listPostgresTicketRefunds(companyId: string, limit = 100) {
  if (!databasePool) return [];
  const result = await databasePool.query(
    `SELECT r.*, t.ticket_code, e.title AS event_title
     FROM ticket_refunds r
     LEFT JOIN tickets t ON t.id = r.ticket_id
     LEFT JOIN events e ON e.id = t.event_id
     WHERE r.company_id=$1 ORDER BY r.created_at DESC LIMIT $2`,
    [companyId, limit],
  );
  return result.rows;
}

export type SoldTicketRow = {
  id: string;
  ticketCode: string;
  status: string;
  priceXOF: number;
  buyerName: string | null;
  buyerPhone: string | null;
  holderName: string | null;
  holderPhone: string | null;
  ticketTypeName: string | null;
  purchasedAt: string | null;
  eventId: string;
  eventTitle: string | null;
  refundStatus: string | null;
};

export type BuyerExportRow = {
  buyerName: string;
  buyerPhone: string;
  ticketTypeName: string;
  eventId: string;
  eventTitle: string;
  quantity: number;
  totalXOF: number;
  paid: boolean;
  pending: boolean;
  cancelled: boolean;
};

/**
 * Exportação de compradores: a agregação é feita no PostgreSQL (por comprador
 * e tipo de bilhete, sem LIMIT), para que eventos grandes saiam completos sem
 * carregar todos os bilhetes para o browser.
 */
export async function exportPostgresTicketsByBuyer(companyId: string, eventId?: string): Promise<BuyerExportRow[]> {
  if (!databasePool) return [];
  const result = await databasePool.query(
    `SELECT COALESCE(NULLIF(BTRIM(t.buyer_name), ''), NULLIF(BTRIM(t.holder_name), ''), 'Comprador não identificado') AS buyer_name,
            COALESCE(NULLIF(BTRIM(t.buyer_phone), ''), NULLIF(BTRIM(t.holder_phone), ''), '') AS buyer_phone,
            COALESCE(tt.name, 'Entrada Geral') AS ticket_type_name,
            t.event_id AS event_id,
            COALESCE(NULLIF(BTRIM(e.title), ''), 'Evento sem título') AS event_title,
            COUNT(*)::int AS quantity,
            SUM(CASE WHEN t.status IN ('valid','used') THEN COALESCE(tt.price_xof, 0) ELSE 0 END)::bigint AS total_xof,
            BOOL_OR(t.status IN ('valid','used')) AS paid,
            BOOL_OR(t.status = 'pending') AS pending,
            BOOL_OR(t.status = 'cancelled') AS cancelled
       FROM tickets t
       JOIN events e ON e.id = t.event_id
       LEFT JOIN ticket_types tt ON tt.id = t.ticket_type_id
      WHERE e.company_id = $1 AND ($2::text IS NULL OR t.event_id = $2)
      GROUP BY 1, 2, 3, 4, 5
      ORDER BY 1, 5, 3`,
    [companyId, eventId || null],
  );
  return result.rows.map((row) => ({
    buyerName: String(row.buyer_name || ''),
    buyerPhone: String(row.buyer_phone || ''),
    ticketTypeName: String(row.ticket_type_name || ''),
    eventId: String(row.event_id || ''),
    eventTitle: String(row.event_title || ''),
    quantity: Number(row.quantity || 0),
    totalXOF: Number(row.total_xof || 0),
    paid: Boolean(row.paid),
    pending: Boolean(row.pending),
    cancelled: Boolean(row.cancelled),
  }));
}

export async function findPostgresEventTitleForCompany(companyId: string, eventId: string): Promise<string | null> {
  if (!databasePool) return null;
  const result = await databasePool.query(
    'SELECT title FROM events WHERE id=$1 AND company_id=$2 LIMIT 1',
    [eventId, companyId],
  );
  const title = result.rows[0]?.title;
  return title ? String(title) : null;
}

/**
 * Bilhetes vendidos pela empresa, para a vista de participantes e reembolsos.
 * O âmbito vem sempre da sessão: o `eventId` do pedido é apenas um filtro dentro
 * dos eventos da própria empresa, nunca uma forma de chegar a outras.
 */
export async function listPostgresTicketsForCompany(companyId: string, eventId?: string, limit = 500): Promise<SoldTicketRow[]> {
  if (!databasePool) return [];
  const result = await databasePool.query(
    `SELECT t.id, t.ticket_code, t.status, t.buyer_name, t.buyer_phone, t.holder_name, t.holder_phone,
            t.created_at, t.event_id, e.title AS event_title,
            tt.name AS ticket_type_name,
            COALESCE(tt.price_xof, 0) AS price_xof,
            (SELECT r.status FROM ticket_refunds r WHERE r.ticket_id = t.id ORDER BY r.created_at DESC LIMIT 1) AS refund_status
     FROM tickets t
     JOIN events e ON e.id = t.event_id
     LEFT JOIN ticket_types tt ON tt.id = t.ticket_type_id
     WHERE e.company_id = $1 AND ($2::text IS NULL OR t.event_id = $2)
     ORDER BY t.created_at DESC
     LIMIT $3`,
    [companyId, eventId || null, limit],
  );
  return result.rows.map((row) => ({
    id: row.id,
    ticketCode: row.ticket_code,
    status: row.status,
    priceXOF: Number(row.price_xof || 0),
    buyerName: row.buyer_name || null,
    buyerPhone: row.buyer_phone || null,
    holderName: row.holder_name || null,
    holderPhone: row.holder_phone || null,
    ticketTypeName: row.ticket_type_name || null,
    purchasedAt: row.created_at ? new Date(row.created_at).toISOString() : null,
    eventId: row.event_id,
    eventTitle: row.event_title || null,
    refundStatus: row.refund_status || null,
  }));
}

