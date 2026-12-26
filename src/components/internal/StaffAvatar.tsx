import React, { useEffect, useState } from 'react';
import {
  buildStaffAvatarAriaLabel,
  getStaffAvatarBgColor,
  getStaffInitials,
  isDisplayableStaffName,
  resolveStaffAvatarPhoto,
} from '../../utils/staffAvatar';
import {
  loadAllCachedStaffPhotos,
  STAFF_PHOTO_CACHE_UPDATED_EVENT,
} from '../../lib/staffPhotoCache';

export type StaffAvatarSize = 'xs' | 'sm' | 'md';

export interface StaffAvatarProps {
  name?: string | null;
  username?: string | null;
  email?: string | null;
  uid?: string | null;
  photoUrl?: string | null;
  roleLabel?: string;
  size?: StaffAvatarSize;
  className?: string;
}

const SIZE_CLASSES: Record<StaffAvatarSize, string> = {
  xs: 'h-5 w-5 text-[9px]',
  sm: 'h-6 w-6 text-[10px]',
  md: 'h-8 w-8 text-[11px]',
};

let idbHydrationStarted = false;
function ensureStaffPhotoIdbHydrated(): void {
  if (idbHydrationStarted) return;
  idbHydrationStarted = true;
  void loadAllCachedStaffPhotos().catch(() => {
    // ignore IDB errors
  });
}

/**
 * Avatar circular compacto EXCLUSIVO para áreas internas logadas (BOX, Seguradoras, Relatórios, Gestor).
 * Usa foto real cadastrada se existir (prop `photoUrl` ou cache da Equipe/Microwork somente leitura por nome);
 * caso contrário exibe iniciais com cor consistente Rodaleve (vermelho Honda/preto/grafite) e texto branco.
 */
export function StaffAvatar({
  name,
  username,
  email,
  uid,
  photoUrl,
  roleLabel,
  size = 'sm',
  className = '',
}: StaffAvatarProps) {
  const [resolvedPhoto, setResolvedPhoto] = useState<string>(() =>
    resolveStaffAvatarPhoto({ uid, email, username, name, photoUrl })
  );
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setResolvedPhoto(resolveStaffAvatarPhoto({ uid, email, username, name, photoUrl }));
  }, [uid, email, username, name, photoUrl]);

  useEffect(() => {
    ensureStaffPhotoIdbHydrated();
    const handleCacheUpdate = () => {
      setResolvedPhoto(resolveStaffAvatarPhoto({ uid, email, username, name, photoUrl }));
    };
    window.addEventListener(STAFF_PHOTO_CACHE_UPDATED_EVENT, handleCacheUpdate);
    return () => {
      window.removeEventListener(STAFF_PHOTO_CACHE_UPDATED_EVENT, handleCacheUpdate);
    };
  }, [uid, email, username, name, photoUrl]);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedPhoto]);

  if (!isDisplayableStaffName(name) && !resolvedPhoto) {
    return null;
  }

  const label = buildStaffAvatarAriaLabel(name, roleLabel);
  const sizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.sm;

  if (resolvedPhoto && !imgFailed) {
    return (
      <img
        src={resolvedPhoto}
        alt={label}
        title={label}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`shrink-0 rounded-full border border-slate-200/80 bg-white object-cover dark:border-white/15 ${sizeClass} ${className}`}
      />
    );
  }

  const initials = getStaffInitials(name);
  const bgColor = getStaffAvatarBgColor(name);

  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      style={{ backgroundColor: bgColor }}
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-full font-bold leading-none tracking-tight text-white ring-1 ring-black/10 dark:ring-white/15 ${sizeClass} ${className}`}
    >
      {initials}
    </span>
  );
}
