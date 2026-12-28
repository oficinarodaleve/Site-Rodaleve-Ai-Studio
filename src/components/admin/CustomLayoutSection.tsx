import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, GripVertical, LayoutDashboard, RotateCcw, Star } from 'lucide-react';
import {
  GESTOR_LAYOUT_EVENT,
  GestorLayoutPreferences,
  loadGestorLayout,
  orderGestorTabs,
  resetGestorLayout,
  saveGestorLayout,
} from '../../utils/gestorLayoutPreferences';

export interface CustomLayoutTab {
  id: string;
  label: string;
}

interface Props {
  userKey?: string | null;
  tabs: CustomLayoutTab[];
}

/**
 * Modo custom do Gestor: favoritos no topo, ordem dos atalhos,
 * largura da barra lateral e tamanho dos ícones.
 * A preferência é salva por login e só reorganiza as abas recebidas
 * (já filtradas por permissão), sem liberar nenhuma aba nova.
 */
export default function CustomLayoutSection({ userKey, tabs }: Props) {
  const [prefs, setPrefs] = useState<GestorLayoutPreferences>(() => loadGestorLayout(userKey));
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    setPrefs(loadGestorLayout(userKey));
    const onChange = () => setPrefs(loadGestorLayout(userKey));
    window.addEventListener(GESTOR_LAYOUT_EVENT, onChange);
    return () => window.removeEventListener(GESTOR_LAYOUT_EVENT, onChange);
  }, [userKey]);

  const orderedTabs = useMemo(() => orderGestorTabs(tabs, prefs), [tabs, prefs]);

  const update = (next: GestorLayoutPreferences) => {
    setMessage('');
    setPrefs(saveGestorLayout(userKey, next));
  };

  const toggleFavorite = (id: string) => {
    const favoriteTabIds = prefs.favoriteTabIds.includes(id)
      ? prefs.favoriteTabIds.filter((favoriteId) => favoriteId !== id)
      : [...prefs.favoriteTabIds, id];
    update({ ...prefs, favoriteTabIds, tabOrder: orderedTabs.map((tab) => tab.id) });
  };

  const move = (id: string, direction: -1 | 1) => {
    const ids = orderedTabs.map((tab) => tab.id);
    const index = ids.indexOf(id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    update({ ...prefs, tabOrder: ids });
  };

  const dropOn = (targetId: string) => {
    if (!draggedId || draggedId === targetId) return;
    const ids = orderedTabs.map((tab) => tab.id).filter((id) => id !== draggedId);
    ids.splice(ids.indexOf(targetId), 0, draggedId);
    setDraggedId(null);
    update({ ...prefs, tabOrder: ids });
  };

  const reset = () => {
    setPrefs(resetGestorLayout(userKey));
    setMessage('Layout padrão restaurado para o seu login.');
  };

  return (
    <section className="rounded-2xl border border-white/10 bg-white/5 p-5 text-white">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <LayoutDashboard className="h-5 w-5 text-amber-400" /> Modo custom
          </h2>
          <p className="mt-1 max-w-xl text-sm text-white/60">
            Favorite abas para ficarem no topo, arraste para reordenar os atalhos e ajuste a barra lateral.
            Fica salvo no seu login, sem mudar o Gestor dos outros funcionários.
          </p>
        </div>
        <button
          type="button"
          onClick={reset}
          className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-sm font-medium text-white/80 transition hover:bg-white/10 hover:text-white"
        >
          <RotateCcw className="h-4 w-4" /> Voltar ao padrão
        </button>
      </div>

      {message && <p className="mt-3 text-sm text-emerald-300">{message}</p>}

      <div className="mt-5 grid gap-5 md:grid-cols-2">
        <label className="block text-sm">
          <span className="flex justify-between font-medium text-white/80">
            Largura da barra lateral <span className="text-white/50">{prefs.sidebarWidth}px</span>
          </span>
          <input
            type="range"
            min={200}
            max={360}
            step={4}
            value={prefs.sidebarWidth}
            onChange={(event) => update({ ...prefs, sidebarWidth: Number(event.target.value) })}
            className="mt-2 w-full accent-amber-400"
          />
        </label>
        <label className="block text-sm">
          <span className="flex justify-between font-medium text-white/80">
            Tamanho dos ícones <span className="text-white/50">{prefs.iconSize}px</span>
          </span>
          <input
            type="range"
            min={14}
            max={24}
            step={1}
            value={prefs.iconSize}
            onChange={(event) => update({ ...prefs, iconSize: Number(event.target.value) })}
            className="mt-2 w-full accent-amber-400"
          />
        </label>
      </div>

      <p className="mt-5 text-sm font-medium text-white/80">Abas e atalhos</p>
      <p className="text-xs text-white/50">A estrela fixa a aba no topo. Arraste pela alça ou use as setas para reordenar.</p>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {orderedTabs.map((tab, index) => {
          const isFavorite = prefs.favoriteTabIds.includes(tab.id);
          return (
            <li
              key={tab.id}
              draggable
              onDragStart={() => setDraggedId(tab.id)}
              onDragEnd={() => setDraggedId(null)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => dropOn(tab.id)}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm ${
                isFavorite ? 'border-amber-400/40 bg-amber-400/10' : 'border-white/10 bg-black/20'
              } ${draggedId === tab.id ? 'opacity-50' : ''}`}
            >
              <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-white/40" />
              <span className="min-w-0 flex-1 truncate">{tab.label}</span>
              <button
                type="button"
                onClick={() => toggleFavorite(tab.id)}
                aria-label={isFavorite ? `Desfavoritar ${tab.label}` : `Favoritar ${tab.label}`}
                title={isFavorite ? 'Remover dos favoritos' : 'Favoritar (fica no topo)'}
                className="rounded-md p-1.5 text-white/60 transition hover:bg-white/10 hover:text-amber-300"
              >
                <Star className={`h-4 w-4 ${isFavorite ? 'fill-amber-400 text-amber-400' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => move(tab.id, -1)}
                disabled={index === 0}
                aria-label={`Mover ${tab.label} para cima`}
                className="rounded-md p-1.5 text-white/60 transition hover:bg-white/10 hover:text-white disabled:opacity-30"
              >
                <ChevronUp className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => move(tab.id, 1)}
                disabled={index === orderedTabs.length - 1}
                aria-label={`Mover ${tab.label} para baixo`}
                className="rounded-md p-1.5 text-white/60 transition hover:bg-white/10 hover:text-white disabled:opacity-30"
              >
                <ChevronDown className="h-4 w-4" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
