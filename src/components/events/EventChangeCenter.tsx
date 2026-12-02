import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarClock, CheckCircle2, PauseCircle, Pencil, PlayCircle, Send, XCircle } from 'lucide-react';
import { Button, Card } from '../ui';

export interface EventChangeCenterEvent {
  id: string;
  title: string;
  status: string;
  date: string;
  time: string;
  location: string;
  neighborhood: string;
  category: string;
  description: string;
  coverImage: string;
  mediaType: string;
  gallery: string[];
  contactPhone: string;
  contactEmail: string;
  socialLinks: { facebook: string; instagram: string; whatsapp: string };
  entryConditions: string;
  salesOpen: boolean;
  salesSuspendedReason: string;
  salesSuspendedAt: string | null;
}

export interface EventChangeRequest {
  id: string;
  kind: 'reschedule' | 'cancel' | 'edit';
  title: string;
  summary: string;
  status: string;
  originalDate: string;
  originalTime: string;
  proposedDate: string;
  proposedTime: string;
  reason: string;
  message: string;
  decisionReason: string;
  reviewerName: string;
  submittedAt: string | null;
  decidedAt: string | null;
}

interface EventChangeCenterProps {
  eventId: string;
  event: EventChangeCenterEvent;
  requests: EventChangeRequest[];
  canManage: boolean;
  onReload: () => Promise<void>;
  onNotice: (tone: 'success' | 'error', text: string) => void;
}

const ACTIVE_STATUSES = ['pending', 'in_review', 'changes_requested', 'resubmitted'];

const REQUEST_STATUS_LABELS: Record<string, string> = {
  pending: 'Pendente',
  in_review: 'Em análise',
  changes_requested: 'Alterações pedidas',
  resubmitted: 'Reenviado',
  approved: 'Aprovado',
  rejected: 'Rejeitado',
  cancelled: 'Cancelado',
};

const KIND_LABELS: Record<string, string> = {
  reschedule: 'Remarcação',
  cancel: 'Cancelamento',
  edit: 'Alteração',
};

const requestTone = (status: string) => {
  if (status === 'approved') return 'border-[var(--tone-success-border)] bg-[var(--tone-success-bg)] text-[var(--tone-success-text)]';
  if (status === 'rejected' || status === 'cancelled') return 'border-[var(--tone-danger-border)] bg-[var(--tone-danger-bg)] text-[var(--tone-danger-text)]';
  return 'border-[var(--tone-warning-border)] bg-[var(--tone-warning-bg)] text-[var(--tone-warning-text)]';
};

const formatDateTime = (value: string | null) => {
  if (!value) return '—';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleString('pt-PT');
};

export const EventChangeCenter: React.FC<EventChangeCenterProps> = ({
  eventId,
  event,
  requests,
  canManage,
  onReload,
  onNotice,
}) => {
  const [form, setForm] = useState({
    title: event.title,
    description: event.description,
    category: event.category,
    coverImage: event.coverImage,
    mediaType: event.mediaType === 'video' ? 'video' : 'image',
    location: event.location,
    neighborhood: event.neighborhood,
    gallery: (event.gallery || []).join('\n'),
    contactPhone: event.contactPhone,
    contactEmail: event.contactEmail,
    facebook: event.socialLinks?.facebook || '',
    instagram: event.socialLinks?.instagram || '',
    whatsapp: event.socialLinks?.whatsapp || '',
    entryConditions: event.entryConditions,
  });
  const [savingEdit, setSavingEdit] = useState(false);

  const [salesReason, setSalesReason] = useState('');
  const [savingSales, setSavingSales] = useState(false);

  const [reschedule, setReschedule] = useState({
    proposedDate: event.date,
    proposedTime: event.time,
    reason: '',
    notes: '',
  });
  const [savingReschedule, setSavingReschedule] = useState(false);

  const [cancellation, setCancellation] = useState({ reason: '', message: '', confirm: false });
  const [savingCancellation, setSavingCancellation] = useState(false);
  const [withdrawingId, setWithdrawingId] = useState<string | null>(null);

  useEffect(() => {
    setForm({
      title: event.title,
      description: event.description,
      category: event.category,
      coverImage: event.coverImage,
      mediaType: event.mediaType === 'video' ? 'video' : 'image',
      location: event.location,
      neighborhood: event.neighborhood,
      gallery: (event.gallery || []).join('\n'),
      contactPhone: event.contactPhone,
      contactEmail: event.contactEmail,
      facebook: event.socialLinks?.facebook || '',
      instagram: event.socialLinks?.instagram || '',
      whatsapp: event.socialLinks?.whatsapp || '',
      entryConditions: event.entryConditions,
    });
    setReschedule((previous) => ({
      ...previous,
      proposedDate: previous.proposedDate || event.date,
      proposedTime: previous.proposedTime || event.time,
    }));
  }, [event.title, event.description, event.category, event.coverImage, event.mediaType, event.location, event.neighborhood, event.gallery, event.contactPhone, event.contactEmail, event.socialLinks, event.entryConditions, event.date, event.time]);

  const pendingReschedule = useMemo(
    () => requests.find((request) => request.kind === 'reschedule' && ACTIVE_STATUSES.includes(request.status)),
    [requests],
  );
  const pendingCancellation = useMemo(
    () => requests.find((request) => request.kind === 'cancel' && ACTIVE_STATUSES.includes(request.status)),
    [requests],
  );
  const anyPending = Boolean(pendingReschedule || pendingCancellation);
  const cancelled = event.status === 'cancelled' || event.status === 'rejected';

  const submitJson = async (url: string, body: Record<string, unknown>) => {
    const response = await fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(String(payload?.error || `O servidor respondeu com ${response.status}.`));
    return payload;
  };

  const handleSaveEdit = async (submitEvent: React.FormEvent) => {
    submitEvent.preventDefault();
    if (!form.title.trim()) {
      onNotice('error', 'O título do evento é obrigatório.');
      return;
    }
    setSavingEdit(true);
    try {
      await submitJson('/api/events', {
        id: eventId,
        title: form.title.trim(),
        description: form.description.trim(),
        category: form.category.trim(),
        coverImage: form.coverImage.trim(),
        mediaType: form.mediaType,
        location: form.location.trim(),
        neighborhood: form.neighborhood.trim(),
        gallery: form.gallery.split('\n').map((url) => url.trim()).filter(Boolean).slice(0, 20),
        contactPhone: form.contactPhone.trim(),
        contactEmail: form.contactEmail.trim(),
        socialLinks: { facebook: form.facebook.trim(), instagram: form.instagram.trim(), whatsapp: form.whatsapp.trim() },
        entryConditions: form.entryConditions.trim(),
      });
      onNotice('success', 'Informação do evento atualizada. As listagens e a página pública refletem já os novos dados.');
      await onReload();
    } catch (error) {
      onNotice('error', error instanceof Error ? error.message : 'Não foi possível guardar as alterações.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSalesState = async (suspended: boolean) => {
    if (suspended && salesReason.trim().length < 5) {
      onNotice('error', 'Indique o motivo da suspensão (mínimo 5 caracteres).');
      return;
    }
    setSavingSales(true);
    try {
      await submitJson(`/api/events/${encodeURIComponent(eventId)}/sales-suspension`, {
        suspended,
        reason: salesReason.trim(),
      });
      setSalesReason('');
      onNotice('success', suspended
        ? 'Venda de bilhetes suspensa. Os bilhetes já adquiridos continuam válidos.'
        : 'Venda de bilhetes reativada.');
      await onReload();
    } catch (error) {
      onNotice('error', error instanceof Error ? error.message : 'Não foi possível alterar a comercialização.');
    } finally {
      setSavingSales(false);
    }
  };

  const handleReschedule = async (submitEvent: React.FormEvent) => {
    submitEvent.preventDefault();
    setSavingReschedule(true);
    try {
      await submitJson(`/api/events/${encodeURIComponent(eventId)}/change-requests`, {
        kind: 'reschedule',
        proposedDate: reschedule.proposedDate,
        proposedTime: reschedule.proposedTime,
        reason: reschedule.reason,
        notes: reschedule.notes,
      });
      setReschedule((previous) => ({ ...previous, reason: '', notes: '' }));
      onNotice('success', 'Pedido de remarcação enviado para aprovação da administração.');
      await onReload();
    } catch (error) {
      onNotice('error', error instanceof Error ? error.message : 'Não foi possível enviar o pedido.');
    } finally {
      setSavingReschedule(false);
    }
  };

  const handleCancellation = async (submitEvent: React.FormEvent) => {
    submitEvent.preventDefault();
    setSavingCancellation(true);
    try {
      await submitJson(`/api/events/${encodeURIComponent(eventId)}/change-requests`, {
        kind: 'cancel',
        reason: cancellation.reason,
        message: cancellation.message,
        confirm: cancellation.confirm,
      });
      setCancellation({ reason: '', message: '', confirm: false });
      onNotice('success', 'Pedido de cancelamento enviado para aprovação da administração.');
      await onReload();
    } catch (error) {
      onNotice('error', error instanceof Error ? error.message : 'Não foi possível enviar o pedido.');
    } finally {
      setSavingCancellation(false);
    }
  };

  const handleWithdraw = async (requestId: string) => {
    setWithdrawingId(requestId);
    try {
      await submitJson(`/api/events/${encodeURIComponent(eventId)}/change-requests/${encodeURIComponent(requestId)}/cancel`, {});
      onNotice('success', 'Pedido retirado. O evento não foi alterado.');
      await onReload();
    } catch (error) {
      onNotice('error', error instanceof Error ? error.message : 'Não foi possível retirar o pedido.');
    } finally {
      setWithdrawingId(null);
    }
  };

  if (!canManage) {
    return (
      <Card className="border-[var(--color-border-subtle)] p-4 dark:border-slate-700">
        <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
          A gestão de alterações, remarcações e cancelamentos é feita pela empresa organizadora.
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      {cancelled ? (
        <div className="flex items-start gap-2 rounded-2xl border border-[var(--tone-danger-border)] bg-[var(--tone-danger-bg)] p-3 text-[11px] font-bold text-[var(--tone-danger-text)]">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Este evento está cancelado. A venda de bilhetes e a validação de entradas estão bloqueadas; os registos históricos mantêm-se.</span>
        </div>
      ) : null}

      {/* Edição das informações do evento */}
      <Card className="border-[var(--color-border-subtle)] p-4 dark:border-slate-700">
        <h3 className="flex items-center gap-1.5 text-[12px] font-black text-slate-900 dark:text-white">
          <Pencil className="h-3.5 w-3.5" /> Editar informação do evento
        </h3>
        <p className="mt-1 text-[10.5px] leading-relaxed text-slate-500">
          Alterações de título, descrição, categoria, imagem, local e contactos ficam disponíveis de imediato. A data e o horário são alterados através de um pedido de remarcação.
        </p>
        <form onSubmit={handleSaveEdit} className="mt-3 grid gap-2 sm:grid-cols-2">
          <label className="text-[9px] font-black uppercase tracking-[0.12em] text-slate-400">
            Título
            <input
              value={form.title}
              onChange={(changeEvent) => setForm((previous) => ({ ...previous, title: changeEvent.target.value }))}
              maxLength={160}
              className="mt-1 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-2.5 py-2 text-[11px] font-semibold text-slate-800 outline-none focus:border-[var(--color-green-600)] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </label>
          <label className="text-[9px] font-black uppercase tracking-[0.12em] text-slate-400">
            Categoria
            <input
              value={form.category}
              onChange={(changeEvent) => setForm((previous) => ({ ...previous, category: changeEvent.target.value }))}
              maxLength={60}
              className="mt-1 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-2.5 py-2 text-[11px] font-semibold text-slate-800 outline-none focus:border-[var(--color-green-600)] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </label>
          <label className="text-[9px] font-black uppercase tracking-[0.12em] text-slate-400 sm:col-span-2">
            Descrição
            <textarea
              value={form.description}
              onChange={(changeEvent) => setForm((previous) => ({ ...previous, description: changeEvent.target.value }))}
              rows={3}
              maxLength={4000}
              className="mt-1 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-2.5 py-2 text-[11px] font-semibold text-slate-800 outline-none focus:border-[var(--color-green-600)] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </label>
          <label className="text-[9px] font-black uppercase tracking-[0.12em] text-slate-400">
            Imagem de capa (URL)
            <input
              value={form.coverImage}
              onChange={(changeEvent) => setForm((previous) => ({ ...previous, coverImage: changeEvent.target.value }))}
              className="mt-1 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-2.5 py-2 text-[11px] font-semibold text-slate-800 outline-none focus:border-[var(--color-green-600)] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </label>
          <label className="text-[9px] font-black uppercase tracking-[0.12em] text-slate-400">
            Tipo de capa
            <select
              value={form.mediaType}
              onChange={(changeEvent) => setForm((previous) => ({ ...previous, mediaType: changeEvent.target.value }))}
              className="mt-1 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-2.5 py-2 text-[11px] font-bold text-slate-800 outline-none focus:border-[var(--color-green-600)] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="image">Imagem</option>
              <option value="video">Vídeo</option>
            </select>
          </label>
          <label className="text-[9px] font-black uppercase tracking-[0.12em] text-slate-400">
            Localização
            <input
              value={form.location}
              onChange={(changeEvent) => setForm((previous) => ({ ...previous, location: changeEvent.target.value }))}
              maxLength={200}
              className="mt-1 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-2.5 py-2 text-[11px] font-semibold text-slate-800 outline-none focus:border-[var(--color-green-600)] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </label>
          <label className="text-[9px] font-black uppercase tracking-[0.12em] text-slate-400">
            Bairro
            <input
              value={form.neighborhood}
              onChange={(changeEvent) => setForm((previous) => ({ ...previous, neighborhood: changeEvent.target.value }))}
              maxLength={120}
              className="mt-1 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-2.5 py-2 text-[11px] font-semibold text-slate-800 outline-none focus:border-[var(--color-green-600)] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </label>
          <label className="text-[9px] font-black uppercase tracking-[0.12em] text-slate-400">
            Telefone de contacto
            <input
              value={form.contactPhone}
              onChange={(changeEvent) => setForm((previous) => ({ ...previous, contactPhone: changeEvent.target.value }))}
              maxLength={40}
              className="mt-1 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-2.5 py-2 text-[11px] font-semibold text-slate-800 outline-none focus:border-[var(--color-green-600)] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </label>
          <label className="text-[9px] font-black uppercase tracking-[0.12em] text-slate-400">
            Email de contacto
            <input
              type="email"
              value={form.contactEmail}
              onChange={(changeEvent) => setForm((previous) => ({ ...previous, contactEmail: changeEvent.target.value }))}
              maxLength={160}
              className="mt-1 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-2.5 py-2 text-[11px] font-semibold text-slate-800 outline-none focus:border-[var(--color-green-600)] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </label>
          <label className="text-[9px] font-black uppercase tracking-[0.12em] text-slate-400">
            Instagram (URL)
            <input
              value={form.instagram}
              onChange={(changeEvent) => setForm((previous) => ({ ...previous, instagram: changeEvent.target.value }))}
              className="mt-1 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-2.5 py-2 text-[11px] font-semibold text-slate-800 outline-none focus:border-[var(--color-green-600)] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </label>
          <label className="text-[9px] font-black uppercase tracking-[0.12em] text-slate-400">
            Facebook (URL)
            <input
              value={form.facebook}
              onChange={(changeEvent) => setForm((previous) => ({ ...previous, facebook: changeEvent.target.value }))}
              className="mt-1 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-2.5 py-2 text-[11px] font-semibold text-slate-800 outline-none focus:border-[var(--color-green-600)] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </label>
          <label className="text-[9px] font-black uppercase tracking-[0.12em] text-slate-400">
            WhatsApp (URL ou número)
            <input
              value={form.whatsapp}
              onChange={(changeEvent) => setForm((previous) => ({ ...previous, whatsapp: changeEvent.target.value }))}
              className="mt-1 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-2.5 py-2 text-[11px] font-semibold text-slate-800 outline-none focus:border-[var(--color-green-600)] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </label>
          <label className="text-[9px] font-black uppercase tracking-[0.12em] text-slate-400 sm:col-span-2">
            Condições de entrada
            <textarea
              value={form.entryConditions}
              onChange={(changeEvent) => setForm((previous) => ({ ...previous, entryConditions: changeEvent.target.value }))}
              rows={2}
              maxLength={2000}
              className="mt-1 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-2.5 py-2 text-[11px] font-semibold text-slate-800 outline-none focus:border-[var(--color-green-600)] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </label>
          <label className="text-[9px] font-black uppercase tracking-[0.12em] text-slate-400 sm:col-span-2">
            Galeria de imagens e vídeos (um URL por linha)
            <textarea
              value={form.gallery}
              onChange={(changeEvent) => setForm((previous) => ({ ...previous, gallery: changeEvent.target.value }))}
              rows={2}
              className="mt-1 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-2.5 py-2 text-[11px] font-semibold text-slate-800 outline-none focus:border-[var(--color-green-600)] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </label>
          <div className="flex items-end justify-between gap-2 sm:col-span-2">
            <p className="text-[10px] text-slate-500">
              Data e horário atuais: <strong>{event.date || '—'} {event.time || ''}</strong> — use a remarcação para alterar.
            </p>
            <Button type="submit" size="sm" loading={savingEdit}>
              Guardar alterações
            </Button>
          </div>
        </form>
      </Card>

      {/* Comercialização */}
      <Card className="border-[var(--color-border-subtle)] p-4 dark:border-slate-700">
        <h3 className="flex items-center gap-1.5 text-[12px] font-black text-slate-900 dark:text-white">
          <PauseCircle className="h-3.5 w-3.5" /> Comercialização de bilhetes
        </h3>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className={`rounded-full border px-2 py-0.5 text-[9px] font-black uppercase ${
            event.salesOpen
              ? 'border-[var(--tone-success-border)] bg-[var(--tone-success-bg)] text-[var(--tone-success-text)]'
              : 'border-[var(--tone-warning-border)] bg-[var(--tone-warning-bg)] text-[var(--tone-warning-text)]'
          }`}>
            {event.salesOpen ? 'Vendas abertas' : 'Vendas suspensas'}
          </span>
          {!event.salesOpen && event.salesSuspendedAt ? (
            <span className="text-[10px] text-slate-500">desde {formatDateTime(event.salesSuspendedAt)}</span>
          ) : null}
        </div>
        {!event.salesOpen && event.salesSuspendedReason ? (
          <p className="mt-1 text-[10.5px] text-slate-500">Motivo: {event.salesSuspendedReason}</p>
        ) : null}
        <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
          Suspender impede novas compras na página pública e no checkout. Os bilhetes já adquiridos e as transações existentes não são alterados.
        </p>
        {event.salesOpen ? (
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <label className="min-w-[220px] flex-1 text-[9px] font-black uppercase tracking-[0.12em] text-slate-400">
              Motivo da suspensão
              <input
                value={salesReason}
                onChange={(changeEvent) => setSalesReason(changeEvent.target.value)}
                maxLength={500}
                className="mt-1 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-2.5 py-2 text-[11px] font-semibold text-slate-800 outline-none focus:border-[var(--color-green-600)] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                placeholder="Ex.: esgotou a lotação temporariamente"
              />
            </label>
            <Button type="button" size="sm" variant="outline" loading={savingSales} onClick={() => void handleSalesState(true)}>
              <PauseCircle className="mr-1 h-3.5 w-3.5" /> Suspender vendas
            </Button>
          </div>
        ) : (
          <Button type="button" size="sm" className="mt-2" loading={savingSales} onClick={() => void handleSalesState(false)}>
            <PlayCircle className="mr-1 h-3.5 w-3.5" /> Reativar vendas
          </Button>
        )}
      </Card>

      {/* Remarcação */}
      <Card className="border-[var(--color-border-subtle)] p-4 dark:border-slate-700">
        <h3 className="flex items-center gap-1.5 text-[12px] font-black text-slate-900 dark:text-white">
          <CalendarClock className="h-3.5 w-3.5" /> Remarcar evento
        </h3>
        <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
          O pedido é analisado pela administração. Depois de aprovado, a nova data atualiza a página pública, as listagens, o Centro de Controlo e o Scanner. Os bilhetes já vendidos continuam válidos.
        </p>
        {pendingReschedule ? (
          <p className="mt-2 rounded-xl border border-[var(--tone-warning-border)] bg-[var(--tone-warning-bg)] px-2.5 py-2 text-[10.5px] font-bold text-[var(--tone-warning-text)]">
            Pedido de remarcação {REQUEST_STATUS_LABELS[pendingReschedule.status]?.toLowerCase() || pendingReschedule.status}: {pendingReschedule.originalDate} {pendingReschedule.originalTime} → {pendingReschedule.proposedDate} {pendingReschedule.proposedTime}.
          </p>
        ) : cancelled ? (
          <p className="mt-2 text-[10.5px] font-semibold text-slate-500">Evento cancelado: não é possível remarcar.</p>
        ) : (
          <form onSubmit={handleReschedule} className="mt-2 grid gap-2 sm:grid-cols-2">
            <label className="text-[9px] font-black uppercase tracking-[0.12em] text-slate-400">
              Data original
              <input value={event.date} readOnly className="mt-1 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-subtle)] px-2.5 py-2 text-[11px] font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-800" />
            </label>
            <label className="text-[9px] font-black uppercase tracking-[0.12em] text-slate-400">
              Horário original
              <input value={event.time} readOnly className="mt-1 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-subtle)] px-2.5 py-2 text-[11px] font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-800" />
            </label>
            <label className="text-[9px] font-black uppercase tracking-[0.12em] text-slate-400">
              Nova data
              <input
                type="date"
                value={reschedule.proposedDate}
                onChange={(changeEvent) => setReschedule((previous) => ({ ...previous, proposedDate: changeEvent.target.value }))}
                required
                className="mt-1 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-2.5 py-2 text-[11px] font-semibold text-slate-800 outline-none focus:border-[var(--color-green-600)] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </label>
            <label className="text-[9px] font-black uppercase tracking-[0.12em] text-slate-400">
              Novo horário
              <input
                type="time"
                value={reschedule.proposedTime}
                onChange={(changeEvent) => setReschedule((previous) => ({ ...previous, proposedTime: changeEvent.target.value }))}
                required
                className="mt-1 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-2.5 py-2 text-[11px] font-semibold text-slate-800 outline-none focus:border-[var(--color-green-600)] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </label>
            <label className="text-[9px] font-black uppercase tracking-[0.12em] text-slate-400 sm:col-span-2">
              Motivo da remarcação
              <textarea
                value={reschedule.reason}
                onChange={(changeEvent) => setReschedule((previous) => ({ ...previous, reason: changeEvent.target.value }))}
                rows={2}
                maxLength={1000}
                required
                className="mt-1 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-2.5 py-2 text-[11px] font-semibold text-slate-800 outline-none focus:border-[var(--color-green-600)] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </label>
            <label className="text-[9px] font-black uppercase tracking-[0.12em] text-slate-400 sm:col-span-2">
              Informação adicional (opcional)
              <input
                value={reschedule.notes}
                onChange={(changeEvent) => setReschedule((previous) => ({ ...previous, notes: changeEvent.target.value }))}
                maxLength={1000}
                className="mt-1 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-2.5 py-2 text-[11px] font-semibold text-slate-800 outline-none focus:border-[var(--color-green-600)] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </label>
            <div className="sm:col-span-2">
              <Button type="submit" size="sm" loading={savingReschedule} disabled={anyPending}>
                <Send className="mr-1 h-3.5 w-3.5" /> Enviar pedido de remarcação
              </Button>
            </div>
          </form>
        )}
      </Card>

      {/* Cancelamento */}
      <Card className="border-[var(--tone-danger-border)] p-4">
        <h3 className="flex items-center gap-1.5 text-[12px] font-black text-[var(--tone-danger-text)]">
          <AlertTriangle className="h-3.5 w-3.5" /> Cancelar evento
        </h3>
        <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
          O cancelamento exige aprovação da administração. Nada é apagado: compras, transações e bilhetes permanecem no histórico, as vendas são encerradas e a validação de entradas fica bloqueada. Os compradores são notificados após a aprovação.
        </p>
        {pendingCancellation ? (
          <p className="mt-2 rounded-xl border border-[var(--tone-warning-border)] bg-[var(--tone-warning-bg)] px-2.5 py-2 text-[10.5px] font-bold text-[var(--tone-warning-text)]">
            Pedido de cancelamento {REQUEST_STATUS_LABELS[pendingCancellation.status]?.toLowerCase() || pendingCancellation.status}, enviado em {formatDateTime(pendingCancellation.submittedAt)}.
          </p>
        ) : cancelled ? (
          <p className="mt-2 text-[10.5px] font-semibold text-slate-500">Este evento já está cancelado.</p>
        ) : (
          <form onSubmit={handleCancellation} className="mt-2 space-y-2">
            <label className="block text-[9px] font-black uppercase tracking-[0.12em] text-slate-400">
              Motivo do cancelamento
              <textarea
                value={cancellation.reason}
                onChange={(changeEvent) => setCancellation((previous) => ({ ...previous, reason: changeEvent.target.value }))}
                rows={2}
                maxLength={1000}
                required
                className="mt-1 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-2.5 py-2 text-[11px] font-semibold text-slate-800 outline-none focus:border-[var(--color-red-500)] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </label>
            <label className="block text-[9px] font-black uppercase tracking-[0.12em] text-slate-400">
              Informação para os participantes
              <textarea
                value={cancellation.message}
                onChange={(changeEvent) => setCancellation((previous) => ({ ...previous, message: changeEvent.target.value }))}
                rows={2}
                maxLength={1000}
                className="mt-1 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-2.5 py-2 text-[11px] font-semibold text-slate-800 outline-none focus:border-[var(--color-red-500)] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </label>
            <label className="flex items-start gap-2 text-[10.5px] font-semibold text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={cancellation.confirm}
                onChange={(changeEvent) => setCancellation((previous) => ({ ...previous, confirm: changeEvent.target.checked }))}
                className="mt-0.5 h-4 w-4 rounded border-[var(--color-border-default)]"
              />
              Confirmo a intenção de cancelar este evento e compreendo que a decisão final cabe à administração.
            </label>
            <Button type="submit" size="sm" variant="outline" loading={savingCancellation} disabled={!cancellation.confirm || anyPending}>
              <XCircle className="mr-1 h-3.5 w-3.5" /> Solicitar cancelamento
            </Button>
          </form>
        )}
      </Card>

      {/* Histórico de pedidos */}
      <Card className="border-[var(--color-border-subtle)] p-4 dark:border-slate-700">
        <h3 className="text-[12px] font-black text-slate-900 dark:text-white">Pedidos de alteração</h3>
        {requests.length === 0 ? (
          <p className="mt-1 text-[10.5px] text-slate-500">Ainda não existem remarcações ou cancelamentos pedidos para este evento.</p>
        ) : (
          <ul className="mt-2 divide-y divide-[var(--color-border-subtle)] text-[10.5px] dark:divide-slate-800">
            {requests.map((request) => (
              <li key={request.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
                    {KIND_LABELS[request.kind] || request.kind}
                    <span className={`rounded-full border px-1.5 py-0.5 text-[8.5px] font-black uppercase ${requestTone(request.status)}`}>
                      {REQUEST_STATUS_LABELS[request.status] || request.status}
                    </span>
                  </p>
                  <p className="mt-0.5 text-slate-500">
                    {request.kind === 'reschedule'
                      ? `${request.originalDate} ${request.originalTime} → ${request.proposedDate} ${request.proposedTime}`
                      : request.summary || request.title}
                  </p>
                  {request.reason ? <p className="mt-0.5 text-slate-500">Motivo: {request.reason}</p> : null}
                  {request.decisionReason ? <p className="mt-0.5 text-slate-500">Decisão: {request.decisionReason}</p> : null}
                  <p className="mt-0.5 text-[9.5px] text-slate-400">
                    Enviado {formatDateTime(request.submittedAt)}
                    {request.reviewerName ? ` · ${request.reviewerName}` : ''}
                    {request.decidedAt ? ` · decidido ${formatDateTime(request.decidedAt)}` : ''}
                  </p>
                </div>
                {ACTIVE_STATUSES.includes(request.status) ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    loading={withdrawingId === request.id}
                    onClick={() => void handleWithdraw(request.id)}
                  >
                    Retirar pedido
                  </Button>
                ) : request.status === 'approved' ? (
                  <CheckCircle2 className="h-4 w-4 text-[var(--tone-success-text)]" aria-label="Aprovado" />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
};
