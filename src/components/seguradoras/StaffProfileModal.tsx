import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  KeyRound,
  Loader2,
  Phone,
  Save,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { AdminUser } from '../../types';
import { adminFetch, setAdminToken } from '../../utils/adminAuth';
import { splitFullName } from '../../utils/seguradoras';
import {
  isJsonResponse,
  markStaticHostMode,
} from '../../utils/staticFallback';
import { upsertRodaleveUsuariosViaSdk } from '../../lib/supabaseClient';
import { auth } from '../../lib/firebase';
import {
  compressStaffPhotoFile,
  hasFirebaseStaffSession,
  normalizeDualStaffEmails,
  sendStaffPasswordReset,
  updateStaffProfileRoleOrStatus,
} from '../../lib/staffProfiles';
import {
  deleteStaffPhotoFromCache,
  saveStaffPhotoToCache,
} from '../../lib/staffPhotoCache';

export interface StaffProfileModalProps {
  open: boolean;
  onClose: () => void;
  user: AdminUser;
  onUserUpdated?: (user: AdminUser) => void;
  onToast?: (type: 'success' | 'error', msg: string) => void;
}

const MAX_AVATAR_BYTES = 4 * 1024 * 1024;
const ALLOWED_AVATAR_MIME_SET = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

function getInitials(firstName: string, lastName: string, fallbackName: string): string {
  const f = firstName.trim();
  const l = lastName.trim();
  if (f && l) return `${f[0]}${l[0]}`.toUpperCase();
  const parts = (f || fallbackName || 'RL').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return (parts[0] || 'RL').slice(0, 2).toUpperCase();
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem selecionada.'));
    reader.readAsDataURL(file);
  });
}

function isNetworkFetchError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    err.name === 'TypeError' ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('load failed')
  );
}

export function StaffProfileModal({
  open,
  onClose,
  user,
  onUserUpdated,
  onToast,
}: StaffProfileModalProps) {
  const initialSplit = useMemo(() => splitFullName(user.name), [user.name]);
  const [firstName, setFirstName] = useState(user.first_name || initialSplit.firstName);
  const [lastName, setLastName] = useState(user.last_name || initialSplit.lastName);
  const [whatsapp, setWhatsapp] = useState(user.whatsapp || '');
  const [avatarUrl, setAvatarUrl] = useState(user.avatar_url || '');
  const [previewObjectUrl, setPreviewObjectUrl] = useState<string | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSavedMsg, setProfileSavedMsg] = useState<string | null>(null);

  const [sendingReset, setSendingReset] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSavedMsg, setPasswordSavedMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const split = splitFullName(user.name);
    setFirstName(user.first_name || split.firstName);
    setLastName(user.last_name || split.lastName);
    setWhatsapp(user.whatsapp || '');
    setAvatarUrl(user.avatar_url || '');
    setProfileError(null);
    setProfileSavedMsg(null);
    setPasswordError(null);
    setPasswordSavedMsg(null);

    let active = true;
    setLoadingProfile(true);
    void adminFetch('/api/auth/profile')
      .then((r) => {
        if (!isJsonResponse(r)) {
          markStaticHostMode();
          return null;
        }
        return r.ok ? r.json() : null;
      })
      .then((data: { ok?: boolean; profile?: { first_name?: string; last_name?: string; whatsapp?: string; avatar_url?: string } } | null) => {
        if (!active || !data?.ok || !data.profile) return;
        setFirstName(data.profile.first_name || split.firstName);
        setLastName(data.profile.last_name || '');
        setWhatsapp(data.profile.whatsapp || '');
        setAvatarUrl(data.profile.avatar_url || '');
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingProfile(false);
      });

    return () => {
      active = false;
    };
  }, [open, user.avatar_url, user.first_name, user.last_name, user.name, user.whatsapp]);

  useEffect(() => {
    return () => {
      if (previewObjectUrl) {
        URL.revokeObjectURL(previewObjectUrl);
      }
    };
  }, [previewObjectUrl]);

  if (!open) return null;

  const isGestor = user.role === 'gestor';
  const roleLabel = isGestor ? 'Gestor' : 'Consultor';
  const displayedAvatar = previewObjectUrl || avatarUrl;
  const initials = getInitials(firstName, lastName, user.name);

  const handleAvatarFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setProfileError(null);
    setProfileSavedMsg(null);

    if (file.size > MAX_AVATAR_BYTES) {
      setProfileError('A foto deve ter no máximo 4 MB.');
      return;
    }
    const lowerType = (file.type || '').toLowerCase();
    const lowerName = file.name.toLowerCase();
    const validExt = /\.(png|jpe?g|webp|gif)$/i.test(lowerName);
    if ((lowerType && !ALLOWED_AVATAR_MIME_SET.has(lowerType)) || (!lowerType && !validExt)) {
      setProfileError('Formato não permitido. Escolha uma imagem PNG, JPG, WEBP ou GIF.');
      return;
    }

    const localPreview = URL.createObjectURL(file);
    if (previewObjectUrl) {
      URL.revokeObjectURL(previewObjectUrl);
    }
    setPreviewObjectUrl(localPreview);
    setUploadingAvatar(true);

    try {
      const compressedPromise = compressStaffPhotoFile(file).catch(() => ({
        ok: false as const,
        error: '',
      }));

      let res: Response;
      try {
        const formData = new FormData();
        formData.append('file', file);
        res = await adminFetch('/api/auth/profile/avatar', {
          method: 'POST',
          body: formData,
        });
      } catch (multipartErr) {
        if (!isNetworkFetchError(multipartErr)) throw multipartErr;
        const dataBase64 = await readFileAsBase64(file);
        res = await adminFetch('/api/auth/profile/avatar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filename: file.name,
            mimeType: file.type || 'image/png',
            dataBase64,
          }),
        });
      }

      const compressed = await compressedPromise;
      const fullName = `${firstName.trim() || user.name} ${lastName.trim()}`.trim();

      if (!isJsonResponse(res)) {
        markStaticHostMode();
        if (!compressed.ok) {
          throw new Error(compressed.error || 'Não foi possível processar a imagem.');
        }
        const dataUrl = compressed.dataUrl;
        await saveStaffPhotoToCache({
          uid: auth.currentUser?.uid || String(user.id),
          email: auth.currentUser?.email || user.email,
          username: user.username,
          name: fullName,
          microworkAliases: user.microworkAliases,
          photoDataUrl: dataUrl,
          pendingSync: !hasFirebaseStaffSession(auth.currentUser),
        });
        if (hasFirebaseStaffSession(auth.currentUser) && auth.currentUser) {
          await updateStaffProfileRoleOrStatus(
            auth.currentUser.uid,
            {
              firstName: firstName.trim() || user.name,
              lastName: lastName.trim(),
              whatsapp: whatsapp.trim(),
              photoDataUrl: dataUrl,
            },
            { email: auth.currentUser.email || user.email }
          ).catch(() => {});
        }
        setAvatarUrl(dataUrl);
        URL.revokeObjectURL(localPreview);
        setPreviewObjectUrl(null);
        onUserUpdated?.({ ...user, avatar_url: dataUrl });
        if (user.username) {
          void upsertRodaleveUsuariosViaSdk([
            {
              username: user.username,
              first_name: firstName.trim() || user.name,
              last_name: lastName.trim(),
              display_name: fullName,
              role: user.role === 'gestor' ? 'gestor' : 'consultant',
              whatsapp: whatsapp.trim(),
              avatar_url: dataUrl,
            },
          ]).catch(() => {});
        }
        setProfileSavedMsg('Foto de perfil salva!');
        onToast?.('success', 'Foto de perfil atualizada com sucesso!');
        return;
      }

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        avatar_url?: string;
        user?: AdminUser;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.avatar_url) {
        throw new Error(data.error || 'Falha ao enviar foto de perfil.');
      }

      const cachedPhotoPayload = compressed.ok ? compressed.dataUrl : data.avatar_url;
      await saveStaffPhotoToCache({
        uid: auth.currentUser?.uid || String(user.id),
        email: auth.currentUser?.email || user.email,
        username: user.username,
        name: fullName,
        microworkAliases: user.microworkAliases,
        photoDataUrl: cachedPhotoPayload,
        pendingSync: !hasFirebaseStaffSession(auth.currentUser),
      });
      if (hasFirebaseStaffSession(auth.currentUser) && auth.currentUser) {
        await updateStaffProfileRoleOrStatus(
          auth.currentUser.uid,
          {
            firstName: firstName.trim() || user.name,
            lastName: lastName.trim(),
            whatsapp: whatsapp.trim(),
            photoDataUrl: cachedPhotoPayload,
          },
          { email: auth.currentUser.email || user.email }
        ).catch(() => {});
      }

      setAvatarUrl(data.avatar_url);
      URL.revokeObjectURL(localPreview);
      setPreviewObjectUrl(null);
      if (data.user) {
        onUserUpdated?.(data.user);
      } else {
        onUserUpdated?.({ ...user, avatar_url: data.avatar_url });
      }
      setProfileSavedMsg('Foto de perfil atualizada!');
      onToast?.('success', 'Foto de perfil atualizada com sucesso!');
    } catch (err) {
      URL.revokeObjectURL(localPreview);
      setPreviewObjectUrl(null);
      const msg = err instanceof Error ? err.message : 'Erro ao enviar foto de perfil.';
      setProfileError(msg);
      onToast?.('error', msg);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setProfileError(null);
    setProfileSavedMsg(null);
    setUploadingAvatar(true);
    try {
      const res = await adminFetch('/api/auth/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          first_name: firstName.trim() || user.name,
          last_name: lastName.trim(),
          whatsapp: whatsapp.trim(),
          avatar_url: '',
        }),
      });
      if (!isJsonResponse(res)) {
        markStaticHostMode();
        await deleteStaffPhotoFromCache({
          uid: auth.currentUser?.uid || String(user.id),
          email: auth.currentUser?.email || user.email,
          username: user.username,
          name: user.name,
        });
        if (hasFirebaseStaffSession(auth.currentUser) && auth.currentUser) {
          await updateStaffProfileRoleOrStatus(
            auth.currentUser.uid,
            {
              firstName: firstName.trim() || user.name,
              lastName: lastName.trim(),
              whatsapp: whatsapp.trim(),
              photoDataUrl: '',
            },
            { email: auth.currentUser.email || user.email }
          ).catch(() => {});
        }
        setAvatarUrl('');
        if (previewObjectUrl) {
          URL.revokeObjectURL(previewObjectUrl);
          setPreviewObjectUrl(null);
        }
        onUserUpdated?.({ ...user, avatar_url: '' });
        setProfileSavedMsg('Foto removida.');
        onToast?.('success', 'Foto de perfil removida.');
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        token?: string;
        user?: AdminUser;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Falha ao remover foto.');
      }
      await deleteStaffPhotoFromCache({
        uid: auth.currentUser?.uid || String(user.id),
        email: auth.currentUser?.email || user.email,
        username: user.username,
        name: user.name,
      });
      if (hasFirebaseStaffSession(auth.currentUser) && auth.currentUser) {
        await updateStaffProfileRoleOrStatus(
          auth.currentUser.uid,
          {
            firstName: firstName.trim() || user.name,
            lastName: lastName.trim(),
            whatsapp: whatsapp.trim(),
            photoDataUrl: '',
          },
          { email: auth.currentUser.email || user.email }
        ).catch(() => {});
      }
      if (data.token) setAdminToken(data.token);
      setAvatarUrl('');
      if (previewObjectUrl) {
        URL.revokeObjectURL(previewObjectUrl);
        setPreviewObjectUrl(null);
      }
      if (data.user) onUserUpdated?.(data.user);
      setProfileSavedMsg('Foto removida.');
      onToast?.('success', 'Foto de perfil removida.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao remover foto.';
      setProfileError(msg);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileSavedMsg(null);
    const trimmedFirst = firstName.trim();
    if (!trimmedFirst) {
      setProfileError('Informe o seu nome.');
      return;
    }

    setSavingProfile(true);
    try {
      const res = await adminFetch('/api/auth/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          first_name: trimmedFirst,
          last_name: lastName.trim(),
          whatsapp: whatsapp.trim(),
          avatar_url: avatarUrl,
        }),
      });
      if (!isJsonResponse(res)) {
        markStaticHostMode();
        if (hasFirebaseStaffSession(auth.currentUser) && auth.currentUser) {
          await updateStaffProfileRoleOrStatus(
            auth.currentUser.uid,
            {
              firstName: trimmedFirst,
              lastName: lastName.trim(),
              whatsapp: whatsapp.trim(),
              ...(avatarUrl.startsWith('data:image/') ? { photoDataUrl: avatarUrl } : {}),
            },
            { email: auth.currentUser.email || user.email }
          ).catch(() => {});
        }
        onUserUpdated?.({
          ...user,
          first_name: trimmedFirst,
          last_name: lastName.trim(),
          name: `${trimmedFirst} ${lastName.trim()}`.trim(),
          whatsapp: whatsapp.trim(),
          avatar_url: avatarUrl,
        });
        setProfileSavedMsg('Perfil salvo com sucesso!');
        onToast?.('success', 'Dados do perfil atualizados com sucesso!');
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        token?: string;
        user?: AdminUser;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.user) {
        throw new Error(data.error || 'Não foi possível salvar os dados do perfil.');
      }
      if (data.token) {
        setAdminToken(data.token);
      }
      if (avatarUrl) {
        await saveStaffPhotoToCache({
          uid: auth.currentUser?.uid || String(user.id),
          email: auth.currentUser?.email || user.email,
          username: user.username,
          name: `${trimmedFirst} ${lastName.trim()}`.trim(),
          microworkAliases: user.microworkAliases,
          photoDataUrl: avatarUrl,
          pendingSync: !hasFirebaseStaffSession(auth.currentUser),
        });
      }
      if (hasFirebaseStaffSession(auth.currentUser) && auth.currentUser) {
        await updateStaffProfileRoleOrStatus(
          auth.currentUser.uid,
          {
            firstName: trimmedFirst,
            lastName: lastName.trim(),
            whatsapp: whatsapp.trim(),
            ...(avatarUrl ? { photoDataUrl: avatarUrl } : {}),
          },
          { email: auth.currentUser.email || user.email }
        ).catch(() => {});
      }
      onUserUpdated?.(data.user);
      setProfileSavedMsg('Perfil salvo com sucesso!');
      onToast?.('success', 'Dados do perfil atualizados com sucesso!');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao salvar perfil.';
      setProfileError(msg);
      onToast?.('error', msg);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSendResetLink = async () => {
    setPasswordError(null);
    setPasswordSavedMsg(null);
    const dual = normalizeDualStaffEmails({
      email: user.email,
      professionalEmail: user.professionalEmail,
      secondaryEmail: user.secondaryEmail,
    });
    const targetEmail = dual.professionalEmail || dual.secondaryEmail || user.email;
    if (!targetEmail) {
      setPasswordError('Nenhum e-mail válido encontrado para este perfil.');
      return;
    }

    setSendingReset(true);
    try {
      await sendStaffPasswordReset(targetEmail);
      setPasswordSavedMsg(`Link seguro de redefinição de senha enviado para ${targetEmail}.`);
      onToast?.('success', `Link seguro de redefinição de senha enviado para ${targetEmail}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Não foi possível enviar o link de senha.';
      setPasswordError(msg);
      onToast?.('error', msg);
    } finally {
      setSendingReset(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="staff-profile-title"
    >
      <div className="glass-modal flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border shadow-2xl">
        {/* Cabeçalho */}
        <div className="flex items-center justify-between border-b border-border/80 bg-white/50 px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-text">
              <User className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3
                id="staff-profile-title"
                className="font-display text-base font-bold text-ink truncate"
              >
                Meu Perfil · {roleLabel}
              </h3>
              <p className="text-xs text-ink-muted truncate">
                Usuário: <span className="font-semibold text-ink">@{user.username || user.email}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar perfil"
            className="cursor-pointer rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-surface-neutral hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Corpo rolável */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Seção 1: Foto e Dados Pessoais */}
          <form
            onSubmit={handleSaveProfile}
            className="space-y-4 rounded-2xl border border-border/80 bg-white/65 p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-display text-sm font-bold text-ink">Dados Pessoais e Foto</h4>
              {loadingProfile && (
                <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
                  <Loader2 className="h-3 w-3 animate-spin" /> Carregando...
                </span>
              )}
            </div>

            {/* Avatar + Controles de Upload */}
            <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border/70 bg-surface/60 p-3.5">
              <div className="relative h-20 w-20 shrink-0">
                {displayedAvatar ? (
                  <img
                    src={displayedAvatar}
                    alt={user.name}
                    className="h-20 w-20 rounded-full border-2 border-white object-cover shadow-sm"
                  />
                ) : (
                  <div className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-white bg-brand-soft font-display text-xl font-extrabold text-brand-text shadow-sm">
                    {initials}
                  </div>
                )}
                {uploadingAvatar && (
                  <div className="absolute inset-0 flex items-center justify-center rounded-full bg-ink/45 text-white">
                    <Loader2 className="h-5 w-5 animate-spin" />
                  </div>
                )}
              </div>

              <div className="flex-1 min-w-[200px] space-y-2">
                <p className="text-xs font-semibold text-ink">Foto de perfil</p>
                <p className="text-[11px] text-ink-muted">
                  Exibida no topo do sistema e nas OS vinculadas a você. Formatos: PNG, JPG, WEBP ou GIF (até 4 MB).
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={handleAvatarFileSelected}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-semibold text-ink shadow-xs transition-colors hover:border-brand hover:text-brand-text disabled:opacity-60"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    {avatarUrl ? 'Trocar foto' : 'Enviar foto'}
                  </button>
                  {avatarUrl && (
                    <button
                      type="button"
                      disabled={uploadingAvatar}
                      onClick={() => void handleRemoveAvatar()}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-white px-2.5 py-1.5 text-xs font-semibold text-ink-muted transition-colors hover:border-brand/40 hover:text-brand-text disabled:opacity-60"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remover
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Nome, Sobrenome, WhatsApp */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">Nome *</label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="Ex: Lazaro"
                  className="w-full rounded-xl border border-border bg-white/90 px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">Sobrenome</label>
                <input
                  type="text"
                  maxLength={80}
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Ex: Victor"
                  className="w-full rounded-xl border border-border bg-white/90 px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-ink">
                <Phone className="h-3.5 w-3.5 text-ink-muted" />
                WhatsApp
              </label>
              <input
                type="tel"
                maxLength={40}
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="Ex: (77) 99999-9999"
                className="w-full rounded-xl border border-border bg-white/90 px-3 py-2 text-sm text-ink outline-none focus:border-brand"
              />
            </div>

            {(() => {
              const dual = normalizeDualStaffEmails({
                email: user.email,
                professionalEmail: user.professionalEmail,
                secondaryEmail: user.secondaryEmail,
              });
              return (
                <div className="grid grid-cols-1 gap-2 rounded-xl border border-border/70 bg-surface/60 p-3 text-xs sm:grid-cols-2">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                      E-mail profissional / Microwork
                    </p>
                    <p className="mt-0.5 truncate font-mono text-ink">
                      {dual.professionalEmail || 'Não informado'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                      2º E-mail (Gmail / pessoal)
                    </p>
                    <p className="mt-0.5 truncate font-mono text-ink">
                      {dual.secondaryEmail || 'Não informado'}
                    </p>
                  </div>
                </div>
              );
            })()}

            {profileError && (
              <div className="rounded-xl border border-brand/30 bg-brand-soft px-3.5 py-2 text-xs font-semibold text-brand-text">
                {profileError}
              </div>
            )}
            {profileSavedMsg && (
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {profileSavedMsg}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingProfile || uploadingAvatar}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-on-brand shadow-sm transition-colors hover:bg-brand-hover disabled:opacity-60"
              >
                {savingProfile ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Salvar Perfil
              </button>
            </div>
          </form>

          {/* Seção 2: Redefinição de Senha via Firebase Auth */}
          <div className="space-y-3.5 rounded-2xl border border-border/80 bg-white/65 p-4">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-brand-text" />
              <h4 className="font-display text-sm font-bold text-ink">Segurança de Senha</h4>
            </div>
            <p className="text-xs text-ink-muted">
              Envie um link seguro de redefinição de senha para o seu e-mail cadastrado. Nenhuma senha fica visível ou gravada no código.
            </p>

            {passwordError && (
              <div className="rounded-xl border border-brand/30 bg-brand-soft px-3.5 py-2 text-xs font-semibold text-brand-text">
                {passwordError}
              </div>
            )}
            {passwordSavedMsg && (
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {passwordSavedMsg}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                disabled={sendingReset}
                onClick={() => void handleSendResetLink()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2 text-xs font-bold text-ink transition-colors hover:border-brand hover:text-brand-text disabled:opacity-50"
              >
                {sendingReset ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <KeyRound className="h-3.5 w-3.5 text-brand-text" />
                )}
                {sendingReset ? 'Enviando link...' : 'Criar/redefinir senha por e-mail'}
              </button>
            </div>
          </div>
        </div>

        <div className="flex justify-end border-t border-border/80 bg-white/50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-xl border border-border bg-white px-4 py-2 text-xs font-semibold text-ink hover:bg-surface-neutral"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
