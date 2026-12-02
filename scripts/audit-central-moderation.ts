#!/usr/bin/env tsx
/**
 * Auditoria ponta a ponta do sistema centralizado de moderação.
 *
 * Usa a API HTTP real e as contas demo. O único fluxo que cria submissões em
 * `moderation_submissions` é o pedido de alteração de um evento
 * (`POST /api/events/:eventId/change-requests`): a empresa pede remarcação ou
 * cancelamento e a administração decide. Campanhas e promoções entram em
 * `marketing_scheduled_items` já aprovadas, pelo que não passam por esta fila.
 *
 * Cobre: pedido pendente na fila, bloqueio de decisão pela empresa, análise,
 * aprovação com efeito no evento, recusa com motivo consultável, pedido de
 * alterações + reenvio, persistência após novo login e isolamento da fila.
 *
 * Requer o servidor em execução (npm run dev) e a base PostgreSQL ligada.
 */
import 'dotenv/config';
import { Pool } from 'pg';
import { DEMO_CREDENTIALS } from '../shared/demoCredentials.mjs';

const BASE = (process.env.MODERATION_TEST_BASE || 'http://127.0.0.1:3000').replace(/\/$/, '');
const BUSINESS_EMAIL = DEMO_CREDENTIALS.business.email;
const BUSINESS_PASSWORD = DEMO_CREDENTIALS.business.password;
const ADMIN_EMAIL = DEMO_CREDENTIALS.admin.email;
const ADMIN_PASSWORD = DEMO_CREDENTIALS.admin.password;
const TAG = `MODTEST-${Date.now()}`;

let passed = 0;
let failed = 0;

function check(condition: unknown, label: string, detail?: unknown): void {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${label}`);
  } else {
    failed += 1;
    console.error(`  FAIL  ${label}`, detail ?? '');
  }
}

interface ApiResult {
  status: number;
  data: any;
}

let csrfToken = '';

/** Duplo envio: cookie `_csrf` + cabeçalho `x-csrf-token` com o mesmo valor. */
async function csrf(): Promise<string> {
  if (csrfToken) return csrfToken;
  const response = await fetch(`${BASE}/api/csrf`);
  const data = await response.json().catch(() => ({}));
  csrfToken = String(data?.csrfToken || '');
  if (!csrfToken) throw new Error('Não foi possível obter o token CSRF.');
  return csrfToken;
}

async function login(email: string, password: string): Promise<string> {
  const token = await csrf();
  const response = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    // Mesmo contrato anti-CSRF das restantes chamadas mutáveis.
    headers: {
      'content-type': 'application/json',
      origin: BASE,
      'x-csrf-token': token,
      cookie: `_csrf=${token}`,
    },
    body: JSON.stringify({ email, password }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Login ${email} falhou (${response.status}): ${data?.error || 'sem detalhe'}`);
  const setCookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
  const raw = setCookies[0] || response.headers.get('set-cookie') || '';
  const cookie = raw.split(';')[0];
  if (!cookie) throw new Error(`Login ${email} não devolveu cookie de sessão.`);
  return cookie;
}

async function api(path: string, cookie: string, init: RequestInit = {}): Promise<ApiResult> {
  const token = await csrf();
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      origin: BASE,
      'x-csrf-token': token,
      cookie: `${cookie}; _csrf=${token}`,
      ...(init.headers || {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}

async function createEvent(cookie: string, eventId: string, title: string): Promise<ApiResult> {
  return api('/api/events', cookie, {
    method: 'POST',
    body: JSON.stringify({
      id: eventId,
      title,
      date: '2027-05-20',
      time: '19:00',
      location: 'Bissau, Praça dos Heróis',
      description: 'Evento de auditoria do sistema de moderação.',
      status: 'published',
      ticketTypes: [],
    }),
  });
}

/** Pede uma alteração ao evento; é este o fluxo que cria a submissão. */
async function requestChange(
  cookie: string,
  eventId: string,
  body: Record<string, unknown>,
): Promise<ApiResult> {
  return api(`/api/events/${encodeURIComponent(eventId)}/change-requests`, cookie, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

async function eventById(cookie: string, eventId: string): Promise<any | null> {
  const response = await api('/api/events', cookie);
  const events = Array.isArray(response.data?.events) ? response.data.events : [];
  return events.find((event: any) => event.id === eventId) ?? null;
}

async function findSubmission(adminCookie: string, search: string): Promise<any | null> {
  const list = await api(`/api/moderation/submissions?search=${encodeURIComponent(search)}&limit=50`, adminCookie);
  const items = Array.isArray(list.data?.items) ? list.data.items : [];
  return items.find((item: any) => String(item.title).includes(search)) ?? null;
}

async function main(): Promise<void> {
  console.log(`Auditoria de moderação central — ${TAG}`);
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const createdSubmissionIds: string[] = [];
  const createdEventIds: string[] = [];
  const businessCookie = await login(BUSINESS_EMAIL, BUSINESS_PASSWORD);
  const adminCookie = await login(ADMIN_EMAIL, ADMIN_PASSWORD);

  try {
    // Teste 1 — pedido de remarcação: fila, bloqueio de decisão e aprovação.
    console.log('\nTeste 1 — remarcação aprovada');
    const eventId = `EVT-${TAG}-1`;
    createdEventIds.push(eventId);
    const created = await createEvent(businessCookie, eventId, `Evento ${TAG} remarcação`);
    check(created.status === 200, 'empresa cria evento (200)', created);
    check(created.data?.event?.status === 'published', 'evento criado fica publicado', created.data?.event?.status);

    const requested = await requestChange(businessCookie, eventId, {
      kind: 'reschedule',
      proposedDate: '2027-06-15',
      proposedTime: '20:30',
      reason: 'Pedido de auditoria: indisponibilidade da sala na data original.',
    });
    check(requested.status === 201, 'empresa pede remarcação (201)', requested);
    const submission = requested.data?.submission;
    check(submission?.status === 'pending', 'submissão começa pendente', submission?.status);
    check(submission?.type === 'event', 'submissão é do módulo evento', submission?.type);
    check(Boolean(submission?.companyId), 'submissão ligada à empresa', submission?.companyId);
    if (submission) createdSubmissionIds.push(submission.id);

    const queued = await findSubmission(adminCookie, `Evento ${TAG} remarcação`);
    check(Boolean(queued), 'submissão aparece na fila do admin', queued);
    check(queued?.id === submission?.id, 'a fila devolve a submissão criada', { queued: queued?.id, created: submission?.id });

    const beforeApproval = await eventById(businessCookie, eventId);
    check(beforeApproval?.date === '2027-05-20', 'evento só muda depois da aprovação', beforeApproval?.date);

    const forbidden = submission
      ? await api(`/api/moderation/submissions/${submission.id}/decision`, businessCookie, {
          method: 'POST',
          body: JSON.stringify({ action: 'approve' }),
        })
      : { status: 0, data: {} };
    check(forbidden.status === 403, 'empresa não pode aprovar a própria submissão (403)', forbidden);

    if (submission) {
      const reviewing = await api(`/api/moderation/submissions/${submission.id}/decision`, adminCookie, {
        method: 'POST',
        body: JSON.stringify({ action: 'in_review' }),
      });
      check(reviewing.status === 200 && reviewing.data?.submission?.status === 'in_review', 'admin inicia análise', reviewing);

      const approved = await api(`/api/moderation/submissions/${submission.id}/decision`, adminCookie, {
        method: 'POST',
        body: JSON.stringify({ action: 'approve', reason: 'Remarcação validada: sala disponível na nova data.' }),
      });
      check(approved.status === 200 && approved.data?.submission?.status === 'approved', 'admin aprova o pedido', approved);
      check(
        Boolean(approved.data?.submission?.reviewerId) && Boolean(approved.data?.submission?.reviewerName),
        'revisor registado na decisão',
        { id: approved.data?.submission?.reviewerId, name: approved.data?.submission?.reviewerName },
      );
    }

    const afterApproval = await eventById(businessCookie, eventId);
    check(afterApproval?.date === '2027-06-15' && afterApproval?.time === '20:30', 'aprovação aplica a nova data ao evento', {
      date: afterApproval?.date,
      time: afterApproval?.time,
    });

    const businessNotifications = await api('/api/notifications', businessCookie);
    const notificationsText = JSON.stringify(businessNotifications.data);
    check(notificationsText.includes(submission?.id || '___'), 'notificação persistida para a empresa', businessNotifications.status);

    // Teste 2 — recusa com justificação e motivo consultável.
    console.log('\nTeste 2 — recusa com motivo');
    const rejectedEventId = `EVT-${TAG}-2`;
    createdEventIds.push(rejectedEventId);
    await createEvent(businessCookie, rejectedEventId, `Evento ${TAG} recusa`);
    const toRejectResponse = await requestChange(businessCookie, rejectedEventId, {
      kind: 'cancel',
      confirm: true,
      reason: 'Pedido de auditoria: encerramento do espaço para obras.',
    });
    const toReject = toRejectResponse.data?.submission;
    check(toRejectResponse.status === 201 && toReject?.status === 'pending', 'pedido de cancelamento entra na fila', toRejectResponse);
    if (toReject) createdSubmissionIds.push(toReject.id);

    const rejectWithoutReason = toReject
      ? await api(`/api/moderation/submissions/${toReject.id}/decision`, adminCookie, {
          method: 'POST',
          body: JSON.stringify({ action: 'reject', reason: '' }),
        })
      : { status: 0, data: {} };
    check(rejectWithoutReason.status === 422, 'recusa sem justificação é bloqueada (422)', rejectWithoutReason);

    const rejectionReason = 'Cartaz sem local verificável e datas incoerentes.';
    const rejected = toReject
      ? await api(`/api/moderation/submissions/${toReject.id}/decision`, adminCookie, {
          method: 'POST',
          body: JSON.stringify({ action: 'reject', reason: rejectionReason }),
        })
      : { status: 0, data: {} };
    check(rejected.status === 200 && rejected.data?.submission?.status === 'rejected', 'admin recusa com justificação', rejected);

    const unchangedEvent = await eventById(businessCookie, rejectedEventId);
    check(unchangedEvent?.status === 'published', 'recusa não altera o estado do evento', unchangedEvent?.status);

    const mineAfterReject = await api('/api/moderation/submissions/mine', businessCookie);
    const ownRejected = (mineAfterReject.data?.items || []).find((item: any) => item.id === toReject?.id);
    check(ownRejected?.status === 'rejected', 'empresa vê a recusa na sua área', ownRejected?.status);
    check(ownRejected?.decisionReason === rejectionReason, 'empresa consulta o motivo da recusa', ownRejected?.decisionReason);

    // Teste 3 — pedido de alterações, correção e reenvio.
    console.log('\nTeste 3 — alterações e reenvio');
    const changesEventId = `EVT-${TAG}-3`;
    createdEventIds.push(changesEventId);
    await createEvent(businessCookie, changesEventId, `Evento ${TAG} correções`);
    const toChangeResponse = await requestChange(businessCookie, changesEventId, {
      kind: 'reschedule',
      proposedDate: '2027-07-01',
      proposedTime: '18:00',
      reason: 'Pedido de auditoria: ajuste de horário pedido pelos artistas.',
    });
    const toChange = toChangeResponse.data?.submission;
    check(toChangeResponse.status === 201 && Boolean(toChange), 'terceira submissão criada', toChangeResponse);
    if (toChange) createdSubmissionIds.push(toChange.id);

    const changesRequested = toChange
      ? await api(`/api/moderation/submissions/${toChange.id}/decision`, adminCookie, {
          method: 'POST',
          body: JSON.stringify({ action: 'request_changes', reason: 'Indique o local exato e corrija o horário.' }),
        })
      : { status: 0, data: {} };
    check(
      changesRequested.status === 200 && changesRequested.data?.submission?.status === 'changes_requested',
      'admin pede alterações',
      changesRequested,
    );

    const resubmitted = toChange
      ? await api(`/api/moderation/submissions/${toChange.id}/resubmit`, businessCookie, {
          method: 'POST',
          body: JSON.stringify({ changesNote: 'Local corrigido para Bissau, Praça dos Heróis, e horário atualizado.' }),
        })
      : { status: 0, data: {} };
    check(
      resubmitted.status === 200 && resubmitted.data?.submission?.status === 'resubmitted',
      'empresa reenvia após correção',
      resubmitted,
    );
    check(resubmitted.data?.submission?.version === 2, 'versão incrementada no reenvio', resubmitted.data?.submission?.version);

    const backInQueue = await findSubmission(adminCookie, `Evento ${TAG} correções`);
    check(backInQueue?.status === 'resubmitted', 'reenvio volta à fila de moderação', backInQueue?.status);

    // Teste 4 — persistência após nova autenticação.
    console.log('\nTeste 4 — persistência');
    const freshAdmin = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
    const freshBusiness = await login(BUSINESS_EMAIL, BUSINESS_PASSWORD);
    const persisted = submission ? await api(`/api/moderation/submissions/${submission.id}`, freshAdmin) : { status: 0, data: {} };
    check(persisted.status === 200 && persisted.data?.submission?.status === 'approved', 'decisão persiste após novo login admin', persisted.data?.submission?.status);
    check(
      Array.isArray(persisted.data?.submission?.history) && persisted.data.submission.history.length >= 3,
      'histórico de decisões persiste na base de dados',
      persisted.data?.submission?.history?.length,
    );

    const persistedOwn = await api('/api/moderation/submissions/mine', freshBusiness);
    check(
      (persistedOwn.data?.items || []).some((item: any) => item.id === submission?.id && item.status === 'approved'),
      'empresa continua a ver a submissão aprovada após relogin',
    );

    // Teste 5 — isolamento: conta de empresa não acede à fila administrativa.
    console.log('\nTeste 5 — segurança');
    const queueAsBusiness = await api('/api/moderation/submissions', businessCookie);
    check(queueAsBusiness.status === 403, 'empresa não acede à fila global do admin (403)', queueAsBusiness);

    console.log(`\nResultado: ${passed} aprovados, ${failed} falhados.`);
  } finally {
    try {
      if (createdSubmissionIds.length > 0) {
        await pool.query(`DELETE FROM notifications WHERE metadata->>'submissionId' = ANY($1::text[])`, [createdSubmissionIds]);
        await pool.query(`DELETE FROM audit_logs WHERE resource='moderation_submission' AND resource_id = ANY($1::text[])`, [createdSubmissionIds]);
        await pool.query('DELETE FROM moderation_submissions WHERE id = ANY($1::text[])', [createdSubmissionIds]);
      }
      if (createdEventIds.length > 0) {
        await pool.query('DELETE FROM events WHERE id = ANY($1::text[])', [createdEventIds]);
      }
      console.log('Dados de teste removidos da base de dados.');
    } catch (cleanupError) {
      console.error('Falha ao limpar dados de teste:', cleanupError);
    }
    await pool.end();
  }

  if (failed > 0) process.exit(1);
}

main().catch((error) => {
  console.error('Auditoria interrompida:', error instanceof Error ? error.message : error);
  process.exit(1);
});
