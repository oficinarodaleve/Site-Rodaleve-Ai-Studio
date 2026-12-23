import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  MessageCircle,
  Send,
  Settings,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  createHistoryAccessRequest,
  reviewHistoryAccessRequest,
} from '../../lib/historyAccessRequests';
import {
  DEFAULT_MANAGER_WHATSAPP,
  buildHistoryRequestWhatsAppUrl,
  fetchInternalHistorySettings,
  formatWhatsappDisplay,
  getCachedInternalHistorySettings,
  getReportLabelForTab,
  saveInternalHistorySettings,
} from '../../lib/internalHistorySettings';
import {
  HISTORY_ACCESS_DEFAULT_HOURS,
  findCoveringApprovedHistoryRequest,
  findPendingHistoryRequestForRange,
  isHistoryRequestCurrentlyApproved,
  type HistoryAccessRequestDoc,
} from '../../utils/historyWindow';
import { formatIsoDateBR } from '../../utils/importCoverage';
import type { LocalImportTabKey } from '../../utils/localSpreadsheetImport';

interface HistoryWindowBannerProps {
  tabKey: LocalImportTabKey;
  tabLabel: string;
  dateBasisLabel: string; // 'Emissão' | 'Conclusão'
  windowMinDate: string; // YYYY-MM-DD (6 meses atrás)
  windowMaxDate: string; // YYYY-MM-DD (hoje)
  requestedStart?: string | null;
  requestedEnd?: string | null;
  isBlockedOlderRequest: boolean;
  isGestorOrAdmin: boolean;
  currentUser?: {
    uid?: string | null;
    name?: string | null;
    email?: string | null;
    role?: string | null;
  } | null;
  requests: HistoryAccessRequestDoc[];
  variant?: 'slate' | 'glass';
  onResetToSixMonths: () => void;
  onApprovedRangeSelected?: (start: string, end: string) => void;
}

function formatDateTimeShort(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Sao_Paulo',
  });
}

export function HistoryWindowBanner({
  tabKey,
  tabLabel,
  dateBasisLabel,
  windowMinDate,
  windowMaxDate,
  requestedStart,
  requestedEnd,
  isBlockedOlderRequest,
  isGestorOrAdmin,
  currentUser,
  requests,
  variant = 'slate',
  onResetToSixMonths,
  onApprovedRangeSelected,
}: HistoryWindowBannerProps) {
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [queueOpen, setQueueOpen] = useState(false);
  const [managerWhatsapp, setManagerWhatsapp] = useState<string>(
    () => getCachedInternalHistorySettings().managerWhatsapp || DEFAULT_MANAGER_WHATSAPP
  );
  const [editingWhatsapp, setEditingWhatsapp] = useState(false);
  const [whatsappDraft, setWhatsappDraft] = useState(managerWhatsapp);
  const [savingWhatsapp, setSavingWhatsapp] = useState(false);
  const [lastWhatsappUrl, setLastWhatsappUrl] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(
    null
  );

  useEffect(() => {
    let active = true;
    void fetchInternalHistorySettings().then((cfg) => {
      if (!active) return;
      setManagerWhatsapp(cfg.managerWhatsapp);
      setWhatsappDraft(cfg.managerWhatsapp);
    });
    return () => {
      active = false;
    };
  }, []);

  const safeStart =
    requestedStart && requestedStart <= (requestedEnd || requestedStart)
      ? requestedStart
      : requestedEnd || windowMinDate;
  const safeEnd =
    requestedEnd && requestedEnd >= (requestedStart || requestedEnd)
      ? requestedEnd
      : requestedStart || windowMaxDate;

  const tabRequests = requests.filter((r) => r.tabKey === tabKey);
  const pendingRequests = tabRequests.filter((r) => r.status === 'pending');
  const activeApprovedRequests = tabRequests.filter((r) =>
    isHistoryRequestCurrentlyApproved(r)
  );
  const coveringApproved = isBlockedOlderRequest
    ? findCoveringApprovedHistoryRequest(
        tabRequests,
        tabKey,
        safeStart,
        safeEnd,
        currentUser?.uid,
        isGestorOrAdmin
      )
    : null;
  const coveringPending = isBlockedOlderRequest
    ? findPendingHistoryRequestForRange(tabRequests, tabKey, safeStart, safeEnd, currentUser?.uid)
    : null;

  const handleRequestAccess = async () => {
    setSubmitting(true);
    setFeedback(null);
    const trimmedReason = reason.trim();
    const waUrl = buildHistoryRequestWhatsAppUrl({
      tabKey,
      periodStart: safeStart,
      periodEnd: safeEnd,
      consultantName: currentUser?.name || currentUser?.email || 'Consultor',
      reason: trimmedReason,
      managerWhatsapp,
    });
    const res = await createHistoryAccessRequest({
      tabKey,
      periodStart: safeStart,
      periodEnd: safeEnd,
      reason: trimmedReason,
      requesterName: currentUser?.name || undefined,
      requesterEmail: currentUser?.email || undefined,
      requesterRole: currentUser?.role || undefined,
    });
    setSubmitting(false);
    setLastWhatsappUrl(waUrl);
    if (!res.ok) {
      setFeedback({
        kind: 'error',
        message: `${res.error} Você ainda pode avisar o Gestor diretamente pelo WhatsApp abaixo.`,
      });
      return;
    }
    setReason('');
    setFeedback({
      kind: 'success',
      message: `Solicitação registrada para o ${getReportLabelForTab(tabKey)} (${formatIsoDateBR(safeStart)} a ${formatIsoDateBR(safeEnd)}). Use o botão do WhatsApp para avisar o Gestor.`,
    });
  };

  const handleSaveManagerWhatsapp = async () => {
    setSavingWhatsapp(true);
    setFeedback(null);
    try {
      const result = await saveInternalHistorySettings({
        managerWhatsapp: whatsappDraft,
        actor: {
          uid: currentUser?.uid || 'gestor',
          name: currentUser?.name || 'Gestor',
          email: currentUser?.email || '',
        },
      });
      setManagerWhatsapp(result.settings.managerWhatsapp);
      setWhatsappDraft(result.settings.managerWhatsapp);
      setEditingWhatsapp(false);
      setFeedback({
        kind: 'success',
        message: result.synced
          ? `WhatsApp do Gestor atualizado para ${formatWhatsappDisplay(result.settings.managerWhatsapp)}.`
          : `WhatsApp salvo localmente (${formatWhatsappDisplay(result.settings.managerWhatsapp)}) — pendente de sincronização.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Não foi possível salvar o WhatsApp do Gestor.',
      });
    } finally {
      setSavingWhatsapp(false);
    }
  };

  const handleReview = async (
    requestId: string,
    decision: 'approved' | 'denied',
    reqStart?: string,
    reqEnd?: string
  ) => {
    setReviewingId(requestId);
    setFeedback(null);
    const res = await reviewHistoryAccessRequest({
      requestId,
      decision,
      reviewerName: currentUser?.name || undefined,
      reviewerEmail: currentUser?.email || undefined,
      reviewerRole: currentUser?.role || undefined,
      durationHours: HISTORY_ACCESS_DEFAULT_HOURS,
    });
    setReviewingId(null);
    if (!res.ok) {
      setFeedback({ kind: 'error', message: res.error });
      return;
    }
    setFeedback({
      kind: 'success',
      message:
        decision === 'approved'
          ? `Acesso temporário liberado por ${HISTORY_ACCESS_DEFAULT_HOURS}h.`
          : 'Solicitação negada.',
    });
    if (decision === 'approved' && reqStart && reqEnd && onApprovedRangeSelected) {
      onApprovedRangeSelected(reqStart, reqEnd);
    }
  };

  const showQueueButton = isGestorOrAdmin && (pendingRequests.length > 0 || activeApprovedRequests.length > 0);
  const shouldRender = isBlockedOlderRequest || showQueueButton || Boolean(feedback);
  if (!shouldRender) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span>
          Janela rápida ativa: últimos 6 meses (<strong>{formatIsoDateBR(windowMinDate)}</strong> a{' '}
          <strong>{formatIsoDateBR(windowMaxDate)}</strong> · {dateBasisLabel}). Histórico completo desde 2023 preservado no Firebase.
        </span>
      </div>
    );
  }

  const baseCardClass =
    variant === 'glass'
      ? 'glass-card rounded-2xl border p-4 space-y-3'
      : 'rounded-lg border p-4 space-y-3';

  return (
    <div className="space-y-2.5">
      {isBlockedOlderRequest && !coveringApproved && (
        <section
          role="alert"
          className={`${baseCardClass} border-amber-300 bg-amber-50/95 text-amber-950`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 max-w-3xl">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div className="space-y-1 text-xs">
                <p className="font-bold">
                  Período anterior aos últimos 6 meses ({formatIsoDateBR(safeStart)} a{' '}
                  {formatIsoDateBR(safeEnd)})
                </p>
                <p className="text-[11px] text-amber-900">
                  Todo o histórico importado desde 2023 continua salvo no Firebase, mas a visualização padrão de <strong>{tabLabel}</strong> exibe somente os últimos 6 meses ({formatIsoDateBR(windowMinDate)} a {formatIsoDateBR(windowMaxDate)} · {dateBasisLabel}). Para consultar dados antigos, solicite liberação temporária ao Gestor/Administrador. Nenhum dado antigo é exposto antes da liberação.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onResetToSixMonths}
              className="h-8 shrink-0 cursor-pointer rounded-lg border border-amber-300 bg-white px-3 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
            >
              Voltar para últimos 6 meses
            </button>
          </div>

          {coveringPending ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white/90 px-3 py-2 text-[11px] text-amber-950">
              <div className="flex items-center gap-2">
                <Clock className="h-3.5 w-3.5 text-amber-600" />
                <span>
                  Solicitação <strong>pendente</strong> enviada em{' '}
                  {formatDateTimeShort(coveringPending.createdAt)} para{' '}
                  <strong>
                    {formatIsoDateBR(coveringPending.periodStart)} a{' '}
                    {formatIsoDateBR(coveringPending.periodEnd)}
                  </strong>
                  .
                </span>
              </div>
              {isGestorOrAdmin && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={reviewingId === coveringPending.requestId}
                    onClick={() =>
                      void handleReview(
                        coveringPending.requestId,
                        'approved',
                        coveringPending.periodStart,
                        coveringPending.periodEnd
                      )
                    }
                    className="cursor-pointer rounded-md bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    Liberar temporariamente (24h)
                  </button>
                  <button
                    type="button"
                    disabled={reviewingId === coveringPending.requestId}
                    onClick={() => void handleReview(coveringPending.requestId, 'denied')}
                    className="cursor-pointer rounded-md border border-red-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                  >
                    Negar
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={240}
                placeholder="Motivo opcional (ex.: auditoria de garantia, conferência financeira)..."
                className="h-9 min-w-[220px] flex-1 rounded-lg border border-amber-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400/40"
              />
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleRequestAccess()}
                className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-[#C8102E] px-3.5 text-xs font-bold text-white transition-colors hover:bg-[#A50D25] disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" />
                {submitting ? 'Registrando...' : 'Solicitar ao gestor'}
              </button>
              <a
                href={buildHistoryRequestWhatsAppUrl({
                  tabKey,
                  periodStart: safeStart,
                  periodEnd: safeEnd,
                  consultantName: currentUser?.name || currentUser?.email || 'Consultor',
                  reason: reason.trim(),
                  managerWhatsapp,
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 text-xs font-bold text-white transition-colors hover:bg-emerald-800"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                Enviar no WhatsApp
              </a>
            </div>
          )}

          {isGestorOrAdmin && (
            <div className="border-t border-amber-200/80 pt-2">
              {!editingWhatsapp ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-900">
                  <span>
                    WhatsApp interno do Gestor para solicitações:{' '}
                    <strong className="font-mono">{formatWhatsappDisplay(managerWhatsapp)}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setWhatsappDraft(managerWhatsapp);
                      setEditingWhatsapp(true);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded border border-amber-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                  >
                    <Settings className="h-3 w-3" />
                    Editar WhatsApp
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <input
                    type="text"
                    value={whatsappDraft}
                    onChange={(e) => setWhatsappDraft(e.target.value)}
                    placeholder="5577998769932"
                    className="h-8 w-48 rounded border border-amber-300 bg-white px-2 font-mono text-xs text-slate-900"
                  />
                  <button
                    type="button"
                    disabled={savingWhatsapp}
                    onClick={() => void handleSaveManagerWhatsapp()}
                    className="h-8 cursor-pointer rounded bg-slate-900 px-3 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {savingWhatsapp ? 'Salvando...' : 'Salvar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingWhatsapp(false)}
                    className="h-8 cursor-pointer rounded border border-amber-300 bg-white px-2.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                  >
                    Cancelar
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {isBlockedOlderRequest && coveringApproved && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-950">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              Histórico antigo liberado temporariamente (
              <strong>
                {formatIsoDateBR(coveringApproved.periodStart)} a{' '}
                {formatIsoDateBR(coveringApproved.periodEnd)}
              </strong>
              {coveringApproved.expiresAt
                ? ` · até ${formatDateTimeShort(coveringApproved.expiresAt)}`
                : ''}
              ).
            </span>
          </div>
          <button
            type="button"
            onClick={onResetToSixMonths}
            className="cursor-pointer rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
          >
            Voltar para 6 meses
          </button>
        </div>
      )}

      {!isBlockedOlderRequest && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>
            Janela rápida: últimos 6 meses (<strong>{formatIsoDateBR(windowMinDate)}</strong> a{' '}
            <strong>{formatIsoDateBR(windowMaxDate)}</strong> · {dateBasisLabel}). Histórico desde 2023 preservado na nuvem.
          </span>
          {showQueueButton && (
            <button
              type="button"
              onClick={() => setQueueOpen((prev) => !prev)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
            >
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
              Solicitações de histórico ({pendingRequests.length} pendente(s))
            </button>
          )}
        </div>
      )}

      {isGestorOrAdmin && (queueOpen || (isBlockedOlderRequest && pendingRequests.length > 0)) && (
        <div className={`${baseCardClass} border-slate-200 bg-white text-slate-800`}>
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-slate-900">
              Solicitações de acesso ao histórico antigo — {tabLabel}
            </h4>
            {!isBlockedOlderRequest && (
              <button
                type="button"
                onClick={() => setQueueOpen(false)}
                className="cursor-pointer text-[11px] font-semibold text-slate-500 hover:text-slate-800"
              >
                Fechar
              </button>
            )}
          </div>
          {pendingRequests.length === 0 && activeApprovedRequests.length === 0 ? (
            <p className="text-[11px] text-slate-500">Nenhuma solicitação pendente.</p>
          ) : (
            <div className="space-y-2">
              {pendingRequests.map((req) => (
                <div
                  key={req.requestId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 text-[11px]"
                >
                  <div className="space-y-0.5">
                    <p className="font-bold text-slate-900">
                      {req.requesterName} ({req.requesterEmail})
                    </p>
                    <p className="text-slate-700">
                      Período pedido:{' '}
                      <strong className="font-mono tabular-nums">
                        {formatIsoDateBR(req.periodStart)} a {formatIsoDateBR(req.periodEnd)}
                      </strong>{' '}
                      · {formatDateTimeShort(req.createdAt)}
                      {req.reason ? ` · "${req.reason}"` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={reviewingId === req.requestId}
                      onClick={() =>
                        void handleReview(req.requestId, 'approved', req.periodStart, req.periodEnd)
                      }
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      Aprovar (24h)
                    </button>
                    <button
                      type="button"
                      disabled={reviewingId === req.requestId}
                      onClick={() => void handleReview(req.requestId, 'denied')}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-red-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                    >
                      <XCircle className="h-3 w-3" />
                      Negar
                    </button>
                  </div>
                </div>
              ))}
              {activeApprovedRequests.map((req) => (
                <div
                  key={req.requestId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/50 px-3 py-1.5 text-[11px] text-emerald-950"
                >
                  <span>
                    <strong>{req.requesterName}</strong> · liberado{' '}
                    <span className="font-mono font-semibold">
                      {formatIsoDateBR(req.periodStart)} a {formatIsoDateBR(req.periodEnd)}
                    </span>{' '}
                    {req.expiresAt ? `(expira em ${formatDateTimeShort(req.expiresAt)})` : ''}
                  </span>
                  <button
                    type="button"
                    disabled={reviewingId === req.requestId}
                    onClick={() => void handleReview(req.requestId, 'denied')}
                    className="cursor-pointer rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-red-50 hover:text-red-700"
                  >
                    Revogar
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {feedback && (
        <div
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${
            feedback.kind === 'error'
              ? 'border-red-300 bg-red-50 text-red-900'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          <span>{feedback.message}</span>
          <div className="flex items-center gap-2">
            {lastWhatsappUrl && (
              <a
                href={lastWhatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-800"
              >
                <MessageCircle className="h-3 w-3" />
                Abrir WhatsApp do Gestor
              </a>
            )}
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="cursor-pointer text-[11px] font-semibold opacity-70 hover:opacity-100"
            >
              Fechar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
