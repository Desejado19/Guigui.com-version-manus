import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Prova as três regras de consistência corrigidas na auditoria:
 *  1. "vendidos" não inclui reservas pendentes (e a capacidade fecha);
 *  2. receita de bilhetes vendidos exclui bilhetes com reembolso;
 *  3. pedir reembolso cancela o bilhete na mesma transacção.
 */

// --- Regra 3: duplo da base de dados --------------------------------------
const dbState = vi.hoisted(() => ({
  pool: null as null | { connect: () => Promise<unknown>; query: (text: string) => Promise<unknown> },
}));

vi.mock('../../server/db', () => ({
  get databasePool() {
    return dbState.pool;
  },
  databaseConfigured: true,
}));

import { loadEventControlCenter } from '../../server/eventControlCenter';
import { requestPostgresTicketRefund } from '../../server/postgresTicketLifecycleService';
import { summariseSoldTickets } from '../../server/ticketsSoldTotals';

// --- Regra 1: centro de controlo de eventos --------------------------------

interface Row {
  [key: string]: unknown;
}

function fakeEventPool(): { query: (sql: string, params?: unknown[]) => Promise<{ rows: Row[] }> } {
  const byMarker: Array<[string, Row[]]> = [
    ['WITH per_type AS', []],
    // As reservas vivem em `ticket_reservations` (quantidade), não em
    // bilhetes `pending`: é isso que o checkout desconta da capacidade.
    ['FROM ticket_types tt', [
      { id: 'tt-geral', name: 'Geral', price_xof: 5000, quantity: 10, sold: 2, pending_tickets: 0, reserved_quantity: 3 },
      { id: 'tt-vip', name: 'VIP', price_xof: 15000, quantity: 5, sold: 1, pending_tickets: 0, reserved_quantity: 0 },
    ]],
    ['GROUP BY t.status', [
      { status: 'valid', tickets: 2 },
      { status: 'used', tickets: 1 },
      { status: 'cancelled', tickets: 1 },
    ]],
    ['date_trunc', [{ day: '2026-12-01', tickets: 3, revenue: 15000 }]],
    ['GROUP BY COALESCE(tt.name', [
      { name: 'Geral', tickets: 2, revenue: 10000 },
      { name: 'VIP', tickets: 1, revenue: 5000 },
    ]],
    ['SELECT t.id, t.ticket_code, t.status, t.buyer_name', [
      {
        id: 'tk-1', ticket_code: 'AAA', status: 'valid', buyer_name: 'Ana', buyer_phone: '955',
        holder_name: 'Ana', holder_phone: '955', created_at: '2026-12-01T10:00:00Z',
        order_id: 'o-1', order_status: 'paid', price_xof: 5000, ticket_type_name: 'Geral',
        validated_at: null, refund_status: null,
      },
    ]],
    ['FROM events e', [{
      id: 'evt-1', company_id: 'co-1', title: 'Evento', status: 'published',
      starts_at: null, ends_at: null, data: { date: '2026-12-10', time: '20:00' },
      created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', company_name: 'Empresa',
    }]],
  ];

  return {
    async query(sql: string) {
      // Verificação de acesso do evento (findEventForViewer).
      if (sql.includes('SELECT id, company_id FROM events')) {
        return { rows: [{ id: 'evt-1', company_id: 'co-1' }] };
      }
      for (const [marker, rows] of byMarker) {
        if (sql.includes(marker)) return { rows };
      }
      if (sql.includes('SELECT status, COUNT(*)::int AS orders')) {
        return { rows: [{ status: 'paid', orders: 1, gross: 15000, fee: 1500, net: 13500 }] };
      }
      if (sql.includes('AS paid')) return { rows: [{ paid: 1 }] };
      if (sql.includes('AS requested')) return { rows: [{ requested: 0 }] };
      return { rows: [] };
    },
  };
}

describe('Regra 1 — vendidos não inclui reservas pendentes', () => {
  it('separa vendidos de reservas e mantém a capacidade coerente', async () => {
    const data = await loadEventControlCenter(
      fakeEventPool(),
      'evt-1',
      { role: 'admin', userId: 'admin-1', companyId: null },
      { ticketLimit: 10 },
    );
    expect(data).toBeTruthy();

    // 2 valid + 1 used; as 3 unidades reservadas no checkout não são vendas.
    expect(data!.indicators.sold).toBe(3);
    expect(data!.indicators.reserved).toBe(3);
    expect(data!.indicators.cancelled).toBe(1);
    expect(data!.indicators.capacity).toBe(15);
    expect(data!.indicators.available).toBe(9);

    // A mesma regra ao nível do tipo de bilhete.
    const geral = data!.ticketTypes.find((type) => type.id === 'tt-geral')!;
    expect(geral.sold).toBe(2);
    expect(geral.reserved).toBe(3);
    expect(geral.available).toBe(5);

    // Nenhum indicador contradiz os outros.
    const soldByType = data!.ticketTypes.reduce((sum, type) => sum + type.sold, 0);
    const availableByType = data!.ticketTypes.reduce((sum, type) => sum + type.available, 0);
    expect(soldByType).toBe(data!.indicators.sold);
    expect(availableByType).toBe(data!.indicators.available);
    expect(data!.indicators.sold + data!.indicators.reserved + data!.indicators.available)
      .toBe(data!.indicators.capacity);
  });
});

// --- Regra 2: receita da vista de bilhetes vendidos -----------------------

describe('Regra 2 — /api/tickets/sold exclui bilhetes reembolsados da receita', () => {
  it('conta apenas valid/used sem reembolso e mantém os contadores separados', () => {
    const totals = summariseSoldTickets([
      { status: 'valid', priceXOF: 5000, refundStatus: null },
      { status: 'valid', priceXOF: 7000, refundStatus: 'requested' },
      { status: 'used', priceXOF: 3000, refundStatus: 'processed' },
      { status: 'pending', priceXOF: 2000, refundStatus: null },
      { status: 'cancelled', priceXOF: 1000, refundStatus: null },
    ]);

    expect(totals).toEqual({
      total: 5,
      valid: 2,
      used: 1,
      cancelled: 1,
      pending: 1,
      refunded: 2,
      revenueXOF: 5000,
    });
  });

  it('não soma preços inválidos como receita', () => {
    const totals = summariseSoldTickets([
      { status: 'valid', priceXOF: Number.NaN },
      { status: 'valid', priceXOF: 2500, refundStatus: null },
    ]);
    expect(totals.revenueXOF).toBe(2500);
  });
});

// --- Regra 3: reembolso cancela o bilhete --------------------------------

describe('Regra 3 — pedir reembolso cancela o bilhete', () => {
  const ticket = {
    id: 'tk-1',
    orderId: 'o-1',
    eventId: 'evt-1',
    companyId: 'co-1',
    status: 'valid',
    priceXOF: 5000,
  };

  beforeEach(() => {
    dbState.pool = null;
  });

  it('cancela o bilhete, regista o reembolso e fecha o pedido numa transacção', async () => {
    const calls: Array<{ sql: string; params?: unknown[] }> = [];
    const client = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        calls.push({ sql, params });
        if (sql.includes("UPDATE tickets SET status='cancelled'")) return { rowCount: 1, rows: [{ id: 'tk-1' }] };
        return { rowCount: 0, rows: [] };
      }),
      release: vi.fn(),
    };
    dbState.pool = { connect: async () => client, query: vi.fn() };

    const result = await requestPostgresTicketRefund(ticket, 'Cliente desistiu', 'user-1');

    expect(result).toEqual({ id: expect.stringMatching(/^RFD-/), status: 'requested' });
    expect(calls[0].sql).toBe('BEGIN');
    expect(calls[calls.length - 1].sql).toBe('COMMIT');

    const cancel = calls.find((call) => call.sql.includes("UPDATE tickets SET status='cancelled'"))!;
    expect(cancel.params?.[0]).toBe('tk-1');
    expect(calls.some((call) => call.sql.includes('INSERT INTO ticket_refunds'))).toBe(true);
    expect(calls.some((call) => call.sql.includes("UPDATE orders SET status='refunded'"))).toBe(true);
    expect(client.release).toHaveBeenCalled();
  });

  it('recusa reembolsar um bilhete já utilizado e não deixa reembolso registado', async () => {
    const calls: string[] = [];
    const client = {
      query: vi.fn(async (sql: string) => {
        calls.push(sql);
        return { rowCount: 0, rows: [] };
      }),
      release: vi.fn(),
    };
    dbState.pool = { connect: async () => client, query: vi.fn() };

    const used = { ...ticket, status: 'used' };
    await expect(requestPostgresTicketRefund(used, 'Já entrou', 'user-1'))
      .rejects.toThrow(/não utilizado/);

    expect(calls).toContain('BEGIN');
    expect(calls).toContain('ROLLBACK');
    expect(calls.some((sql) => sql.includes('INSERT INTO ticket_refunds'))).toBe(false);
    expect(calls).not.toContain('COMMIT');
    expect(client.release).toHaveBeenCalled();
  });
});
