import React, { useCallback, useEffect, useState } from 'react';
import { useToast } from '../../ui/ToastContext';
import { Tooltip } from '../../ui/Tooltip';
import { SkeletonList } from '../../ui';
import { AlertTriangle, CheckCircle2, Clock, FileSearch, Filter, Loader2, RefreshCw, ShieldAlert, XCircle } from 'lucide-react';

type SubmissionStatus =
  | 'draft'
  | 'pending'
  | 'in_review'
  | 'changes_requested'
  | 'resubmitted'
  | 'approved'
  | 'rejected'
  | 'cancelled';

type SubmissionAction = 'approve' | 'reject' | 'request_changes' | 'in_review';

interface SubmissionHistoryEntry {
  id: string;
  action: string;
  fromStatus: string | null;
  toStatus: string;
  actorName: string | null;
  notes: string;
  createdAt: string;
}

interface Submission {
  id: string;
  type: string;
  title: string;
  summary: string;
  referenceId: string | null;
  companyId: string | null;
  submittedBy: string | null;
  status: SubmissionStatus;
  priority: string;
  payload: Record<string, unknown>;
  decisionReason: string;
  reviewerName: string | null;
  version: number;
  submittedAt: string;
  decidedAt: string | null;
  updatedAt: string;
  history?: SubmissionHistoryEntry[];
}

const STATUS_LABELS: Record<SubmissionStatus, string> = {
  draft: 'Rascunho',
  pending: 'Pendente',
  in_review: 'Em análise',
  changes_requested: 'Aguardando alterações',
  resubmitted: 'Reenviado',
  approved: 'Aprovado',
  rejected: 'Recusado',
  cancelled: 'Cancelado',
};

const STATUS_STYLES: Record<SubmissionStatus, string> = {
  draft: 'bg-slate-100 text-slate-700 border-[var(--color-border-default)]',
  pending: 'bg-[var(--tone-warning-bg)] text-[var(--tone-warning-text)] border-[var(--tone-warning-border)]',
  in_review: 'bg-[var(--tone-info-bg)] text-[var(--tone-info-text)] border-[var(--tone-info-border)]',
  changes_requested: 'bg-[var(--tone-warning-bg)] text-[var(--tone-warning-text)] border-[var(--tone-warning-border)]',
  resubmitted: 'bg-[var(--tone-info-bg)] text-[var(--tone-info-text)] border-[var(--tone-info-border)]',
  approved: 'bg-[var(--tone-success-bg)] text-[var(--tone-success-text)] border-[var(--tone-success-border)]',
  rejected: 'bg-[var(--tone-danger-bg)] text-[var(--tone-danger-text)] border-[var(--tone-danger-border)]',
  cancelled: 'bg-slate-100 text-slate-600 border-[var(--color-border-default)]',
};

const TYPE_LABELS: Record<string, string> = {
  event: 'Evento',
  business: 'Empresa',
  business_profile: 'Perfil empresarial',
  post: 'Publicação',
  promotion: 'Promoção',
  campaign: 'Campanha',
  ticket: 'Bilhete / Operação',
  other: 'Outro',
};

const PRIORITY_LABELS: Record<string, string> = {
  low: 'Baixa',
  normal: 'Normal',
  high: 'Alta',
  urgent: 'Urgente',
};

function formatDate(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' });
}

export const CentralModerationPanel: React.FC = () => {
  const [items, setItems] = useState<Submission[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [statusFilter, setStatusFilter] = useState('pending');
  const [typeFilter, setTypeFilter] = useState('all');
  const [companyFilter, setCompanyFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const toast = useToast();
  const [selected, setSelected] = useState<Submission | null>(null);
  const [reason, setReason] = useState('');
  const [acting, setActing] = useState<SubmissionAction | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (typeFilter !== 'all') params.set('type', typeFilter);
      if (companyFilter.trim()) params.set('companyId', companyFilter.trim());
      if (searchQuery.trim()) params.set('search', searchQuery.trim());
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      const response = await fetch(`/api/moderation/submissions?${params.toString()}`, { credentials: 'include' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || 'Não foi possível carregar a fila de moderação.');
      setItems(Array.isArray(data.items) ? data.items : []);
      setCounts(data.counts && typeof data.counts === 'object' ? data.counts : {});
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Erro ao carregar a fila de moderação.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, typeFilter, companyFilter, searchQuery, dateFrom, dateTo]);

  useEffect(() => {
    void load();
  }, [load]);

  const openDetail = async (submission: Submission) => {
    setSelected(submission);
    setReason('');
    setNotice('');
    try {
      const response = await fetch(`/api/moderation/submissions/${encodeURIComponent(submission.id)}`, { credentials: 'include' });
      const data = await response.json().catch(() => ({}));
      if (response.ok && data.submission) setSelected(data.submission as Submission);
    } catch {
      // O detalhe da lista já contém os dados essenciais.
    }
  };

  const decide = async (action: SubmissionAction) => {
    if (!selected) return;
    if ((action === 'reject' || action === 'request_changes') && reason.trim().length < 5) {
      setError('Indique uma justificação com pelo menos 5 caracteres.');
      toast.warning('Justificação insuficiente', 'Indique uma justificação com pelo menos 5 caracteres.');
      return;
    }
    setActing(action);
    setError('');
    setNotice('');
    try {
      const response = await fetch(`/api/moderation/submissions/${encodeURIComponent(selected.id)}/decision`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, reason: reason.trim() }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || 'Não foi possível registar a decisão.');
      const updated = data.submission as Submission;
      const msg = `Decisão registada: ${STATUS_LABELS[updated.status] || updated.status}. O responsável foi notificado.`;
      setNotice(msg);
      toast.success('Decisão registada', msg);
      setReason('');
      setSelected(updated);
      await load();
    } catch (decisionError) {
      const msg = decisionError instanceof Error ? decisionError.message : 'Erro ao registar a decisão.';
      setError(msg);
      toast.error('Falha na decisão', msg);
    } finally {
      setActing(null);
    }
  };

  const pendingTotal = (counts.pending ?? 0) + (counts.in_review ?? 0) + (counts.changes_requested ?? 0) + (counts.resubmitted ?? 0);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[var(--color-border-default)] bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border-subtle)] pb-3 dark:border-slate-800">
          <div>
            <span className="rounded bg-indigo-600 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-white">
              Moderação centralizada
            </span>
            <h4 className="mt-1 flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
              <ShieldAlert className="h-4 w-4 text-indigo-600" />
              Submissões de todos os módulos
            </h4>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Eventos, empresas, publicações, promoções e campanhas na mesma fila, com histórico e decisão auditável.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-xl border border-[var(--tone-warning-border)] bg-[var(--tone-warning-bg)] px-3 py-1.5 text-[11px] font-bold text-[var(--tone-warning-text)]">
              {pendingTotal} a aguardar decisão
            </span>
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Atualizar
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {(['all', 'pending', 'in_review', 'changes_requested', 'resubmitted', 'approved', 'rejected'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`rounded-xl border px-3 py-1.5 text-[11px] font-bold ${
                statusFilter === status
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              {status === 'all' ? 'Todas' : STATUS_LABELS[status]} ({status === 'all' ? items.length : counts[status] ?? 0})
            </button>
          ))}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-6">
          <label className="text-[10px] font-black uppercase tracking-wide text-slate-500 lg:col-span-2">
            Pesquisar
            <input
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Título, resumo ou empresa"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-900 outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-white"
            />
          </label>
          <label className="text-[10px] font-black uppercase tracking-wide text-slate-500">
            Tipo
            <select
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-white"
            >
              <option value="all">Todos</option>
              {Object.entries(TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
          <label className="text-[10px] font-black uppercase tracking-wide text-slate-500">
            Empresa
            <input
              value={companyFilter}
              onChange={(event) => setCompanyFilter(event.target.value)}
              placeholder="ID da empresa"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-900 outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-white"
            />
          </label>
          <label className="text-[10px] font-black uppercase tracking-wide text-slate-500">
            De
            <input
              type="date"
              value={dateFrom}
              onChange={(event) => setDateFrom(event.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-white"
            />
          </label>
          <label className="text-[10px] font-black uppercase tracking-wide text-slate-500">
            Até
            <input
              type="date"
              value={dateTo}
              onChange={(event) => setDateTo(event.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-white"
            />
          </label>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-2xl border border-[var(--tone-danger-border)] bg-[var(--tone-danger-bg)] px-4 py-3 text-[11px] font-bold text-[var(--tone-danger-text)]">
          <AlertTriangle className="h-4 w-4" /> {error}
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 rounded-2xl border border-[var(--tone-success-border)] bg-[var(--tone-success-bg)] px-4 py-3 text-[11px] font-bold text-[var(--tone-success-text)]">
          <CheckCircle2 className="h-4 w-4" /> {notice}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-[var(--color-border-default)] bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
        {loading ? (
          <div className="p-4">
            <SkeletonList items={5} withAvatar={false} lines={2} />
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-10 text-center text-xs text-slate-500">
            <FileSearch className="h-6 w-6 text-slate-400" />
            <p className="font-bold">Nenhuma submissão neste filtro.</p>
            <p>As submissões de eventos, empresas e conteúdos aparecem aqui automaticamente.</p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--color-border-subtle)] dark:divide-slate-800">
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => void openDetail(item)}
                className={`flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800 ${
                  selected?.id === item.id ? 'bg-[var(--tone-info-bg)] dark:bg-indigo-950/40' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-black ${STATUS_STYLES[item.status]}`}>
                      {STATUS_LABELS[item.status] || item.status}
                    </span>
                    <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                      {TYPE_LABELS[item.type] || item.type}
                    </span>
                    {item.priority !== 'normal' && (
                      <Tooltip content={`Prioridade ${PRIORITY_LABELS[item.priority] || item.priority}: trate com urgência.`}>
                        <span className="rounded bg-[var(--tone-danger-bg)] px-1.5 py-0.5 text-[9px] font-black uppercase text-[var(--tone-danger-text)]">
                          {PRIORITY_LABELS[item.priority] || item.priority}
                        </span>
                      </Tooltip>
                    )}
                  </div>
                  <p className="mt-1 truncate text-xs font-extrabold text-slate-900 dark:text-white">{item.title}</p>
                  <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                    Empresa: {item.companyId || '—'} · Submetido: {formatDate(item.submittedAt)} · Versão {item.version}
                  </p>
                </div>
                <span className="text-[10px] font-bold text-indigo-600">Analisar →</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {selected && (
        <div className="rounded-2xl border border-[var(--tone-info-border)] bg-white p-5 shadow-sm dark:border-indigo-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--color-border-subtle)] pb-3 dark:border-slate-800">
            <div>
              <span className={`rounded-full border px-2 py-0.5 text-[10px] font-black ${STATUS_STYLES[selected.status]}`}>
                {STATUS_LABELS[selected.status] || selected.status}
              </span>
              <h4 className="mt-1 text-sm font-extrabold text-slate-900 dark:text-white">{selected.title}</h4>
              <p className="text-[10px] text-slate-500 dark:text-slate-400">
                {TYPE_LABELS[selected.type] || selected.type} · {selected.id} · submetido {formatDate(selected.submittedAt)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="rounded-lg border border-slate-300 px-2.5 py-1 text-[10px] font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300"
            >
              Fechar
            </button>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div className="space-y-2 text-[11px] text-slate-700 dark:text-slate-300">
              <p><strong>Resumo:</strong> {selected.summary || '—'}</p>
              {(selected.payload?.changeKind === 'reschedule' || selected.payload?.changeKind === 'cancel') && (
                <div className="rounded-xl border border-[var(--tone-warning-border)] bg-[var(--tone-warning-bg)] p-2 text-[var(--tone-warning-text)]">
                  <p><strong>{selected.payload.changeKind === 'reschedule' ? 'Remarcação' : 'Cancelamento'}:</strong> {String(selected.payload.eventTitle || '—')}</p>
                  {selected.payload.changeKind === 'reschedule' && (
                    <p>{String(selected.payload.originalDate || '')} {String(selected.payload.originalTime || '')} → {String(selected.payload.proposedDate || '')} {String(selected.payload.proposedTime || '')}</p>
                  )}
                  <p><strong>Motivo:</strong> {String(selected.payload.reason || '—')}</p>
                  {selected.payload.message ? <p><strong>Mensagem aos participantes:</strong> {String(selected.payload.message)}</p> : null}
                </div>
              )}
              <p><strong>Empresa:</strong> {selected.companyId || '—'}</p>
              <p><strong>Responsável:</strong> {selected.submittedBy || '—'}</p>
              <p><strong>Referência:</strong> {selected.referenceId || '—'}</p>
              <p><strong>Revisor:</strong> {selected.reviewerName || 'Ainda não atribuído'}</p>
              <p><strong>Última atualização:</strong> {formatDate(selected.updatedAt)}</p>
              {selected.decidedAt && <p><strong>Decidido em:</strong> {formatDate(selected.decidedAt)}</p>}
              {selected.decisionReason && (
                <p className="rounded-xl border border-[var(--tone-warning-border)] bg-[var(--tone-warning-bg)] p-2 text-[var(--tone-warning-text)]">
                  <strong>Motivo/observações:</strong> {selected.decisionReason}
                </p>
              )}
            </div>
            <div>
              <p className="mb-1 flex items-center gap-1 text-[10px] font-black uppercase tracking-wide text-slate-500">
                <Filter className="h-3 w-3" /> Conteúdo submetido
              </p>
              <pre className="max-h-52 overflow-auto rounded-xl bg-slate-950 p-3 text-[10px] leading-relaxed text-slate-100">
{JSON.stringify(selected.payload ?? {}, null, 2)}
              </pre>
            </div>
          </div>

          <div className="mt-4">
            <p className="mb-1 flex items-center gap-1 text-[10px] font-black uppercase tracking-wide text-slate-500">
              <Clock className="h-3 w-3" /> Histórico ({selected.history?.length ?? 0})
            </p>
            <div className="max-h-44 space-y-1.5 overflow-auto rounded-xl border border-[var(--color-border-default)] p-2 dark:border-slate-700">
              {(selected.history ?? []).map((entry) => (
                <div key={entry.id} className="rounded-lg bg-slate-50 px-2 py-1.5 text-[10px] dark:bg-slate-800">
                  <p className="font-bold text-slate-800 dark:text-slate-100">
                    {entry.action} · {entry.fromStatus || '—'} → {entry.toStatus}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400">
                    {formatDate(entry.createdAt)} · {entry.actorName || 'sistema'}
                    {entry.notes ? ` · ${entry.notes}` : ''}
                  </p>
                </div>
              ))}
              {(!selected.history || selected.history.length === 0) && (
                <p className="p-2 text-[10px] text-slate-500">Sem eventos registados.</p>
              )}
            </div>
          </div>

          {!['pending', 'in_review', 'resubmitted', 'changes_requested'].includes(selected.status) && (
            <p className="mt-4 rounded-xl bg-slate-100 p-2 text-[11px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              Esta submissão já tem decisão final. O histórico permanece disponível para auditoria.
            </p>
          )}

          {['pending', 'in_review', 'resubmitted', 'changes_requested'].includes(selected.status) && (
            <div className="mt-4 space-y-2">
              <label className="block text-[10px] font-black uppercase tracking-wide text-slate-500">
                Justificação / observações (obrigatória para recusar ou pedir alterações)
                <textarea
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  rows={2}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-900 outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                  placeholder="Ex.: falta a descrição detalhada e o comprovativo do local."
                />
              </label>
              <div className="flex flex-wrap gap-2">
                {selected.status !== 'in_review' && (
                  <button
                    type="button"
                    disabled={acting !== null}
                    onClick={() => void decide('in_review')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--tone-info-border)] bg-[var(--tone-info-bg)] px-3 py-2 text-[11px] font-bold text-[var(--tone-info-text)] disabled:opacity-50"
                  >
                    {acting === 'in_review' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Clock className="h-3.5 w-3.5" />}
                    Iniciar análise
                  </button>
                )}
                <button
                  type="button"
                  disabled={acting !== null}
                  onClick={() => void decide('approve')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-[11px] font-bold text-white disabled:opacity-50"
                >
                  {acting === 'approve' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                  Aprovar
                </button>
                <button
                  type="button"
                  disabled={acting !== null}
                  onClick={() => void decide('request_changes')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2 text-[11px] font-bold text-white disabled:opacity-50"
                >
                  {acting === 'request_changes' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <AlertTriangle className="h-3.5 w-3.5" />}
                  Pedir alterações
                </button>
                <button
                  type="button"
                  disabled={acting !== null}
                  onClick={() => void decide('reject')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3 py-2 text-[11px] font-bold text-white disabled:opacity-50"
                >
                  {acting === 'reject' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <XCircle className="h-3.5 w-3.5" />}
                  Recusar
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
