import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Copy, Gift, Plus, RefreshCw, Save, Ticket, Trash2 } from 'lucide-react';
import type { EventTicketType } from '../../types';
import { ConfirmModal } from '../../ui/ConfirmModal';
import { useToast } from '../../ui/ToastContext';

/**
 * Editor do catálogo de bilhetes do evento.
 *
 * Vive dentro do Centro de Controlo existente e grava no mesmo snapshot que a
 * página pública e o checkout usam (`PUT /api/events/:eventId/ticket-types`).
 * Não há um segundo sistema de bilhetes: este é o único ponto de edição.
 */

interface TicketTypesEditorProps {
  eventId: string;
  types: EventTicketType[];
  onSaved?: (types: EventTicketType[]) => void;
  canEdit?: boolean;
}

const STATUS_LABELS: Record<string, string> = {
  active: 'À venda',
  paused: 'Pausado',
  closed: 'Vendas encerradas',
  archived: 'Arquivado',
};

const createId = (eventId: string) =>
  `type-${eventId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`.slice(0, 120);

const toInputValue = (iso?: string | null): string => {
  if (!iso) return '';
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const fromInputValue = (value: string): string | undefined => {
  if (!value.trim()) return undefined;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
};

const emptyType = (eventId: string, index: number): EventTicketType => ({
  id: createId(eventId),
  name: '',
  priceXOF: 0,
  availableQuantity: 50,
  soldQuantity: 0,
  description: '',
  benefits: [],
  conditions: '',
  minAge: undefined,
  maxPerBuyer: undefined,
  salesStartAt: undefined,
  salesEndAt: undefined,
  status: 'active',
  highlighted: false,
  hidden: false,
  sortOrder: index,
});

const normaliseForEditor = (types: EventTicketType[]): EventTicketType[] =>
  types.map((type, index) => ({
    ...type,
    soldQuantity: Number(type.soldQuantity) || 0,
    availableQuantity: Math.max(0, Number(type.availableQuantity) || 0),
    benefits: Array.isArray(type.benefits) ? type.benefits.filter((item) => String(item).trim()) : [],
    status: type.status || 'active',
    sortOrder: Number.isFinite(type.sortOrder as number) ? Number(type.sortOrder) : index,
  }));

export const TicketTypesEditor: React.FC<TicketTypesEditorProps> = ({ eventId, types, onSaved, canEdit = true }) => {
  const toast = useToast();
  const [draft, setDraft] = useState<EventTicketType[]>(() => normaliseForEditor(types));
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingRemove, setPendingRemove] = useState<EventTicketType | null>(null);

  useEffect(() => {
    setDraft(normaliseForEditor(types));
  }, [types]);

  const totalAvailable = useMemo(
    () => draft.reduce((sum, type) => sum + (Number(type.availableQuantity) || 0), 0),
    [draft],
  );

  const update = (id: string, patch: Partial<EventTicketType>) => {
    setDraft((current) => current.map((type) => (type.id === id ? { ...type, ...patch } : type)));
  };

  const updateBenefit = (id: string, index: number, value: string) => {
    setDraft((current) => current.map((type) => {
      if (type.id !== id) return type;
      const benefits = [...(type.benefits || [])];
      benefits[index] = value;
      return { ...type, benefits };
    }));
  };

  const removeBenefit = (id: string, index: number) => {
    setDraft((current) => current.map((type) => {
      if (type.id !== id) return type;
      return { ...type, benefits: (type.benefits || []).filter((_, position) => position !== index) };
    }));
  };

  const move = (index: number, direction: -1 | 1) => {
    setDraft((current) => {
      const next = [...current];
      const target = index + direction;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return next.map((type, position) => ({ ...type, sortOrder: position }));
    });
  };

  const duplicate = (type: EventTicketType) => {
    setDraft((current) => {
      const copy: EventTicketType = {
        ...type,
        id: createId(eventId),
        name: `${type.name} (cópia)`.slice(0, 80),
        soldQuantity: 0,
        availableQuantity: type.availableQuantity,
        benefits: [...(type.benefits || [])],
        highlighted: false,
        status: 'paused',
        sortOrder: current.length,
      };
      return [...current, copy];
    });
    setOpenId(null);
  };

  const remove = (type: EventTicketType) => {
    if ((type.soldQuantity || 0) > 0) {
      setError(`"${type.name || 'Este tipo'}" já tem bilhetes emitidos. Oculte-o ou encerre as vendas em vez de eliminar, para preservar o histórico.`);
      return;
    }
    setPendingRemove(type);
  };

  const executeRemove = (type: EventTicketType) => {
    setDraft((current) => current.filter((candidate) => candidate.id !== type.id).map((candidate, index) => ({ ...candidate, sortOrder: index })));
  };

  const save = async () => {
    setError(null);
    setNotice(null);
    const names = new Set<string>();
    for (const type of draft) {
      const name = type.name.trim();
      if (!name) {
        setError('Todos os tipos de bilhete precisam de um nome.');
        return;
      }
      if (names.has(name.toLowerCase())) {
        setError(`O nome "${name}" está repetido. Cada tipo precisa de um nome único.`);
        return;
      }
      names.add(name.toLowerCase());
      if (!Number.isSafeInteger(type.priceXOF) || type.priceXOF < 0) {
        setError(`O preço de "${name}" tem de ser um valor inteiro em XOF (0 para gratuito).`);
        return;
      }
      if (!Number.isSafeInteger(type.availableQuantity) || type.availableQuantity < 0) {
        setError(`A quantidade de "${name}" tem de ser um número inteiro não negativo.`);
        return;
      }
      if (type.maxPerBuyer !== undefined && (!Number.isSafeInteger(type.maxPerBuyer) || type.maxPerBuyer < 1)) {
        setError(`O limite por comprador de "${name}" tem de ser pelo menos 1.`);
        return;
      }
    }
    setBusy(true);
    try {
      const payload = draft.map((type, index) => ({
        ...type,
        name: type.name.trim(),
        description: type.description?.trim() || undefined,
        conditions: type.conditions?.trim() || undefined,
        benefits: (type.benefits || []).map((item) => item.trim()).filter(Boolean),
        sortOrder: index,
      }));
      const response = await fetch(`/api/events/${encodeURIComponent(eventId)}/ticket-types`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticketTypes: payload }),
      });
      const body = await response.json().catch(() => ({})) as { error?: string; ticketTypes?: EventTicketType[] };
      if (!response.ok) {
        const msg = body.error || 'Não foi possível guardar os tipos de bilhete.';
        setError(msg);
        toast.error('Falha ao guardar', msg);
        return;
      }
      const saved = Array.isArray(body.ticketTypes) ? body.ticketTypes : payload;
      setDraft(normaliseForEditor(saved));
      setNotice('Tipos de bilhete guardados. A página pública e o checkout já usam estes valores.');
      toast.success('Tipos de bilhete guardados', 'A página pública e o checkout já usam estes valores.');
      onSaved?.(saved as EventTicketType[]);
    } catch {
      const msg = 'Falha de rede ao guardar os tipos de bilhete.';
      setError(msg);
      toast.error('Falha ao guardar', msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
    <section className="rounded-2xl border border-[var(--color-border-subtle)] bg-white p-3 dark:border-slate-700 dark:bg-slate-900" data-testid="ticket-types-editor">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-1.5 text-sm font-black text-slate-900 dark:text-white">
            <Ticket className="h-4 w-4 text-emerald-600" /> Tipos de bilhete
          </h3>
          <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
            Nome, preço, benefícios, condições e disponibilidade são definidos por si. {draft.length} tipo(s) · {totalAvailable} lugar(es) disponíveis.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              const next = emptyType(eventId, draft.length);
              setDraft((current) => [...current, next]);
              setOpenId(next.id);
              setNotice(null);
              setError(null);
            }}
            className="inline-flex min-h-8 items-center gap-1 rounded-xl bg-emerald-700 px-2.5 text-[10px] font-black text-white hover:bg-emerald-800"
          >
            <Plus className="h-3.5 w-3.5" /> Adicionar tipo
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={busy}
            className="inline-flex min-h-8 items-center gap-1 rounded-xl border border-emerald-300 px-2.5 text-[10px] font-black text-emerald-800 disabled:opacity-60 dark:border-emerald-800 dark:text-emerald-200"
          >
            {busy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Guardar
          </button>
        </div>
      </header>

      {notice && <p role="status" className="mt-2 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[10px] font-bold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">{notice}</p>}
      {error && <p role="alert" className="mt-2 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[10px] font-bold text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">{error}</p>}

      {draft.length === 0 ? (
        <p className="mt-3 rounded-xl border border-dashed border-[var(--color-border-default)] p-4 text-center text-[11px] font-bold text-slate-500 dark:border-slate-700 dark:text-slate-400">
          Ainda não há tipos de bilhete. Adicione o primeiro (por exemplo Normal, VIP ou Backstage).
        </p>
      ) : (
        <div className="mt-3 space-y-2">
          {draft.map((type, index) => {
            const open = openId === type.id;
            const remaining = Math.max(0, Number(type.availableQuantity) || 0);
            return (
              <article key={type.id} className={`rounded-xl border ${open ? 'border-emerald-300 dark:border-emerald-800' : 'border-[var(--color-border-subtle)] dark:border-slate-700'}`}>
                <div className="flex flex-wrap items-center justify-between gap-2 p-2.5">
                  <button type="button" onClick={() => setOpenId(open ? null : type.id)} className="min-w-[180px] flex-1 text-left">
                    <p className="flex flex-wrap items-center gap-1.5 text-xs font-black text-slate-900 dark:text-white">
                      {type.name || 'Tipo sem nome'}
                      {type.highlighted && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[8px] uppercase text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">Destaque</span>}
                      {type.hidden && <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[8px] uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">Oculto</span>}
                    </p>
                    <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                      {(Number(type.priceXOF) || 0) === 0 ? 'Gratuito' : `${(Number(type.priceXOF) || 0).toLocaleString('pt-PT')} XOF`}
                      {' · '}{remaining} disponíveis · {type.soldQuantity || 0} vendidos
                      {' · '}{STATUS_LABELS[type.status || 'active'] || type.status}
                    </p>
                  </button>
                  <div className="flex flex-wrap gap-1">
                    <button type="button" onClick={() => move(index, -1)} disabled={index === 0} aria-label="Subir" className="rounded-lg border border-[var(--color-border-default)] p-1 disabled:opacity-40 dark:border-slate-600"><ArrowUp className="h-3 w-3" /></button>
                    <button type="button" onClick={() => move(index, 1)} disabled={index === draft.length - 1} aria-label="Descer" className="rounded-lg border border-[var(--color-border-default)] p-1 disabled:opacity-40 dark:border-slate-600"><ArrowDown className="h-3 w-3" /></button>
                    <button type="button" onClick={() => duplicate(type)} aria-label="Duplicar" className="rounded-lg border border-[var(--color-border-default)] p-1 dark:border-slate-600"><Copy className="h-3 w-3" /></button>
                    <button type="button" onClick={() => remove(type)} aria-label="Eliminar" className="rounded-lg border border-rose-300 p-1 text-rose-700 dark:border-rose-900 dark:text-rose-300"><Trash2 className="h-3 w-3" /></button>
                  </div>
                </div>

                {open && (
                  <div className="space-y-2.5 border-t border-[var(--color-border-subtle)] p-2.5 dark:border-slate-700">
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                      <label className="text-[9px] font-black uppercase tracking-wide text-slate-500">Nome
                        <input value={type.name} onChange={(event) => update(type.id, { name: event.target.value.slice(0, 80) })} placeholder="Ex.: VIP, Backstage, Early Bird" className="mt-1 min-h-8 w-full rounded-lg border border-[var(--color-border-default)] px-2 text-[11px] font-bold dark:border-slate-600 dark:bg-slate-950 dark:text-white" />
                      </label>
                      <label className="text-[9px] font-black uppercase tracking-wide text-slate-500">Preço (XOF)
                        <input type="number" min={0} max={100000000} step={500} value={type.priceXOF} onChange={(event) => update(type.id, { priceXOF: Math.max(0, Math.round(Number(event.target.value) || 0)) })} className="mt-1 min-h-8 w-full rounded-lg border border-[var(--color-border-default)] px-2 text-[11px] font-bold dark:border-slate-600 dark:bg-slate-950 dark:text-white" />
                      </label>
                      <label className="text-[9px] font-black uppercase tracking-wide text-slate-500">Quantidade restante
                        <input type="number" min={0} max={1000000} value={type.availableQuantity} onChange={(event) => update(type.id, { availableQuantity: Math.max(0, Math.round(Number(event.target.value) || 0)) })} className="mt-1 min-h-8 w-full rounded-lg border border-[var(--color-border-default)] px-2 text-[11px] font-bold dark:border-slate-600 dark:bg-slate-950 dark:text-white" />
                      </label>
                      <label className="text-[9px] font-black uppercase tracking-wide text-slate-500">Estado
                        <select value={type.status || 'active'} onChange={(event) => update(type.id, { status: event.target.value as EventTicketType['status'] })} className="mt-1 min-h-8 w-full rounded-lg border border-[var(--color-border-default)] px-2 text-[11px] font-black dark:border-slate-600 dark:bg-slate-950 dark:text-white">
                          {Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                        </select>
                      </label>
                    </div>

                    <label className="block text-[9px] font-black uppercase tracking-wide text-slate-500">Descrição
                      <textarea value={type.description || ''} onChange={(event) => update(type.id, { description: event.target.value.slice(0, 2000) })} rows={2} className="mt-1 w-full rounded-lg border border-[var(--color-border-default)] px-2 py-1.5 text-[11px] font-medium dark:border-slate-600 dark:bg-slate-950 dark:text-white" />
                    </label>

                    <div>
                      <div className="flex items-center justify-between">
                        <p className="flex items-center gap-1 text-[9px] font-black uppercase tracking-wide text-slate-500"><Gift className="h-3 w-3" /> Benefícios ({(type.benefits || []).length})</p>
                        <button type="button" onClick={() => update(type.id, { benefits: [...(type.benefits || []), ''] })} className="text-[9px] font-black text-emerald-700 dark:text-emerald-300">+ Adicionar benefício</button>
                      </div>
                      <div className="mt-1 space-y-1">
                        {(type.benefits || []).length === 0 && <p className="text-[10px] text-slate-400">Sem benefícios. Pode adicionar quantos quiser.</p>}
                        {(type.benefits || []).map((benefit, benefitIndex) => (
                          <div key={`${type.id}-benefit-${benefitIndex}`} className="flex gap-1">
                            <input value={benefit} onChange={(event) => updateBenefit(type.id, benefitIndex, event.target.value.slice(0, 200))} placeholder="Ex.: Entrada prioritária" className="min-h-8 flex-1 rounded-lg border border-[var(--color-border-default)] px-2 text-[11px] font-medium dark:border-slate-600 dark:bg-slate-950 dark:text-white" />
                            <button type="button" onClick={() => removeBenefit(type.id, benefitIndex)} aria-label="Remover benefício" className="rounded-lg border border-rose-300 px-1.5 text-rose-700 dark:border-rose-900 dark:text-rose-300"><Trash2 className="h-3 w-3" /></button>
                          </div>
                        ))}
                      </div>
                    </div>

                    <label className="block text-[9px] font-black uppercase tracking-wide text-slate-500">Condições de acesso
                      <textarea value={type.conditions || ''} onChange={(event) => update(type.id, { conditions: event.target.value.slice(0, 2000) })} rows={2} placeholder="Ex.: Documento de identificação obrigatório; traje formal." className="mt-1 w-full rounded-lg border border-[var(--color-border-default)] px-2 py-1.5 text-[11px] font-medium dark:border-slate-600 dark:bg-slate-950 dark:text-white" />
                    </label>

                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                      <label className="text-[9px] font-black uppercase tracking-wide text-slate-500">Limite por comprador
                        <input type="number" min={1} max={100} value={type.maxPerBuyer ?? ''} onChange={(event) => update(type.id, { maxPerBuyer: event.target.value ? Math.max(1, Math.round(Number(event.target.value))) : undefined })} placeholder="Sem limite" className="mt-1 min-h-8 w-full rounded-lg border border-[var(--color-border-default)] px-2 text-[11px] font-bold dark:border-slate-600 dark:bg-slate-950 dark:text-white" />
                      </label>
                      <label className="text-[9px] font-black uppercase tracking-wide text-slate-500">Idade mínima
                        <input type="number" min={0} max={120} value={type.minAge ?? ''} onChange={(event) => update(type.id, { minAge: event.target.value ? Math.max(0, Math.round(Number(event.target.value))) : undefined })} placeholder="Todas as idades" className="mt-1 min-h-8 w-full rounded-lg border border-[var(--color-border-default)] px-2 text-[11px] font-bold dark:border-slate-600 dark:bg-slate-950 dark:text-white" />
                      </label>
                      <label className="text-[9px] font-black uppercase tracking-wide text-slate-500">Vendas começam
                        <input type="datetime-local" value={toInputValue(type.salesStartAt)} onChange={(event) => update(type.id, { salesStartAt: fromInputValue(event.target.value) })} className="mt-1 min-h-8 w-full rounded-lg border border-[var(--color-border-default)] px-2 text-[10px] font-bold dark:border-slate-600 dark:bg-slate-950 dark:text-white" />
                      </label>
                      <label className="text-[9px] font-black uppercase tracking-wide text-slate-500">Vendas terminam
                        <input type="datetime-local" value={toInputValue(type.salesEndAt)} onChange={(event) => update(type.id, { salesEndAt: fromInputValue(event.target.value) })} className="mt-1 min-h-8 w-full rounded-lg border border-[var(--color-border-default)] px-2 text-[10px] font-bold dark:border-slate-600 dark:bg-slate-950 dark:text-white" />
                      </label>
                    </div>

                    <div className="flex flex-wrap gap-3">
                      <label className="flex items-center gap-1.5 text-[10px] font-bold text-slate-700 dark:text-slate-200">
                        <input type="checkbox" checked={type.highlighted === true} onChange={(event) => update(type.id, { highlighted: event.target.checked })} /> Destacar na página
                      </label>
                      <label className="flex items-center gap-1.5 text-[10px] font-bold text-slate-700 dark:text-slate-200">
                        <input type="checkbox" checked={type.hidden === true} onChange={(event) => update(type.id, { hidden: event.target.checked })} /> Ocultar da página pública
                      </label>
                      {!canEdit && <span className="text-[10px] font-bold text-amber-700">Sem permissão para editar.</span>}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
      <ConfirmModal
        open={pendingRemove !== null}
        onClose={() => setPendingRemove(null)}
        title="Eliminar tipo de bilhete"
        message={pendingRemove ? `Eliminar o tipo de bilhete "${pendingRemove.name || 'sem nome'}"?` : ''}
        confirmLabel="Eliminar"
        destructive
        onConfirm={() => { if (pendingRemove) executeRemove(pendingRemove); }}
      />
    </>
  );
};

export default TicketTypesEditor;
