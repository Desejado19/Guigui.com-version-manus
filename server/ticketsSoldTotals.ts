/**
 * Totais devolvidos por `GET /api/tickets/sold`.
 *
 * Vive fora do `server.ts` para poder ser provado sem subir o servidor:
 * - `sold`/`revenue` só incluem bilhetes emitidos e pagos (`valid`, `used`);
 * - reservas (`pending`) e cancelamentos ficam fora da receita;
 * - um bilhete com reembolso registado nunca conta como receita, mesmo que
 *   ainda esteja `valid` por uma transição antiga.
 *
 * O centro de controlo do evento calcula os mesmos números em SQL
 * (`server/eventControlCenter.ts`), não através desta função.
 */

export interface SoldTicketLike {
  status: string;
  priceXOF: number;
  refundStatus?: string | null;
}

export interface SoldTicketTotals {
  total: number;
  valid: number;
  used: number;
  cancelled: number;
  pending: number;
  refunded: number;
  revenueXOF: number;
}

export function summariseSoldTickets(tickets: SoldTicketLike[]): SoldTicketTotals {
  return tickets.reduce<SoldTicketTotals>(
    (acc, ticket) => {
      acc.total += 1;
      if (ticket.status === 'valid') acc.valid += 1;
      if (ticket.status === 'used') acc.used += 1;
      if (ticket.status === 'cancelled') acc.cancelled += 1;
      if (ticket.status === 'pending') acc.pending += 1;
      if (ticket.refundStatus) acc.refunded += 1;
      const isRevenue = (ticket.status === 'valid' || ticket.status === 'used') && !ticket.refundStatus;
      acc.revenueXOF += isRevenue ? Number(ticket.priceXOF) || 0 : 0;
      return acc;
    },
    { total: 0, valid: 0, used: 0, cancelled: 0, pending: 0, refunded: 0, revenueXOF: 0 },
  );
}
