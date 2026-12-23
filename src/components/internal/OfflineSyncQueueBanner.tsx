import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, CloudOff, RefreshCw, Trash2 } from 'lucide-react';
import {
  prepareOfflineMutationForceLocal,
  removeOfflineMutation,
  subscribeOfflineQueue,
  type OfflineEntityType,
  type OfflineMutationItem,
} from '../../lib/offlineMutationQueue';

interface OfflineSyncQueueBannerProps {
  entityTypes?: OfflineEntityType[];
  isGestorOrAdmin: boolean;
  onRetryAll?: () => Promise<void> | void;
  onRetryItem?: (item: OfflineMutationItem) => Promise<void> | void;
  onDiscardConflict?: (item: OfflineMutationItem) => Promise<void> | void;
}

const ENTITY_LABELS: Record<OfflineEntityType, string> = {
  staff_profile: 'Perfil de Equipe',
  staff_invite: 'Convite de Equipe',
  seguradoras_checklist: 'Checklist Seguradoras',
  seguradoras_release_term: 'Termo de Liberação',
  seguradora_logo: 'Logo de Seguradora',
  insurer_binding: 'Vínculo de Seguradora',
  internal_config: 'Configuração Interna',
  internal_import: 'Importação de Planilha',
};

function formatDateTimePt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const OfflineSyncQueueBanner: React.FC<OfflineSyncQueueBannerProps> = ({
  entityTypes,
  isGestorOrAdmin,
  onRetryAll,
  onRetryItem,
  onDiscardConflict,
}) => {
  const [items, setItems] = useState<OfflineMutationItem[]>([]);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    return subscribeOfflineQueue((all) => {
      const filtered = entityTypes
        ? all.filter((item) => entityTypes.includes(item.entityType))
        : all;
      setItems(filtered);
    });
  }, [entityTypes]);

  if (items.length === 0) return null;

  const conflicts = items.filter((i) => i.status === 'conflict');
  const pending = items.filter((i) => i.status !== 'conflict');

  const handleRetryAll = async () => {
    if (!onRetryAll) return;
    setSyncing(true);
    try {
      await onRetryAll();
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="mb-4 space-y-2">
      {conflicts.length > 0 && (
        <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-red-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
              <span>
                {conflicts.length} conflito{conflicts.length > 1 ? 's' : ''} de sincronização
                detectado{conflicts.length > 1 ? 's' : ''} (nuvem mais recente)
              </span>
            </div>
          </div>
          <p className="mt-1 text-xs text-red-800">
            Para evitar sobrescrever alterações feitas em outro computador, nenhuma mudança foi
            gravada automaticamente.
          </p>
          <div className="mt-2 space-y-2">
            {conflicts.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs"
              >
                <div>
                  <p className="font-semibold text-neutral-900">
                    {ENTITY_LABELS[item.entityType]} — {item.label}
                  </p>
                  <p className="text-neutral-600">
                    Local por {item.authorName} em {formatDateTimePt(item.queuedAt)}
                    {item.conflict?.remoteUpdatedAt
                      ? ` • Nuvem atualizada em ${formatDateTimePt(item.conflict.remoteUpdatedAt)}`
                      : ''}
                  </p>
                </div>
                {isGestorOrAdmin ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const updated = prepareOfflineMutationForceLocal(item.id);
                        if (updated && onRetryItem) {
                          setSyncing(true);
                          try {
                            await onRetryItem(updated);
                          } finally {
                            setSyncing(false);
                          }
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-md bg-neutral-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-neutral-800"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Manter local
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        removeOfflineMutation(item.id);
                        await onDiscardConflict?.(item);
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Usar nuvem
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] font-medium text-red-700">
                    Aguardando resolução pelo Gestor/Administrador
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {pending.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <CloudOff className="h-4 w-4 shrink-0 text-amber-700" />
              <span>
                Pendente de sincronização ({pending.length}{' '}
                {pending.length === 1 ? 'alteração local' : 'alterações locais'})
              </span>
            </div>
            {onRetryAll && (
              <button
                type="button"
                disabled={syncing}
                onClick={handleRetryAll}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-white px-3 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                {syncing ? 'Sincronizando...' : 'Tentar sincronizar agora'}
              </button>
            )}
          </div>
          <div className="mt-2 space-y-1.5">
            {pending.slice(0, 6).map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white/80 px-3 py-1.5 text-xs"
              >
                <span className="font-medium text-neutral-900">
                  {ENTITY_LABELS[item.entityType]}: {item.label}
                  {item.action === 'delete' ? ' (exclusão pendente)' : ''}
                </span>
                <span className="text-[11px] text-neutral-600">
                  {item.authorName} • {formatDateTimePt(item.queuedAt)}
                </span>
              </div>
            ))}
            {pending.length > 6 && (
              <p className="text-[11px] text-amber-800">
                + {pending.length - 6} outra(s) alteração(ões) na fila local.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
