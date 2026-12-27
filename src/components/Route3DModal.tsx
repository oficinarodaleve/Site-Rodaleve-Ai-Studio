import React, { useCallback, useEffect, useRef, useState } from 'react'; import { createPortal } from 'react-dom';
import { X, Navigation, MapPin, RotateCcw, MessageCircle, Satellite, Map as MapIcon, LocateFixed } from 'lucide-react';

type LatLng = { lat: number; lng: number };
type Mode = 'padrao' | 'satelite';
export type Route3DProps = {
  unitName: string; address: string; destination: LatLng;
  origin?: LatLng | null; originLabel?: string;
  mapsHref: string; whatsappHref: string; onClose: () => void;
};
type StepInfo = { name: string; end: number };
type RouteData = { coords: LatLng[]; distance: number; duration: number; steps: StepInfo[] };

const RED = 0xd92323;
const fmtKm = (m: number) => (m / 1000).toFixed(1).replace('.', ',');
const fmtMin = (s: number) => Math.max(1, Math.round(s / 60));

async function geocode(q: string, near: LatLng): Promise<LatLng> {
  const url = 'https://photon.komoot.io/api/?limit=1&lang=pt&lat=' + near.lat + '&lon=' + near.lng + '&q=' + encodeURIComponent(q);
  const r = await fetch(url); if (!r.ok) throw new Error('geocode');
  const j = await r.json(); const f = j && j.features && j.features[0];
  if (!f) throw new Error('notfound');
  return { lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] };
}
async function fetchRoute(o: LatLng, d: LatLng): Promise<RouteData> {
  const url = 'https://router.project-osrm.org/route/v1/driving/' + o.lng + ',' + o.lat + ';' + d.lng + ',' + d.lat + '?overview=full&geometries=geojson&steps=true';
  const r = await fetch(url); if (!r.ok) throw new Error('osrm');
  const j = await r.json(); const route = j && j.routes && j.routes[0];
  if (!route) throw new Error('noroute');
  const coords = route.geometry.coordinates.map((c: number[]) => ({ lat: c[1], lng: c[0] }));
  const steps: StepInfo[] = []; let acc = 0;
  const legs = route.legs || [];
  for (const leg of legs) for (const s of leg.steps || []) { acc += s.distance || 0; if (s.name) steps.push({ name: s.name, end: acc }); }
  return { coords, distance: route.distance, duration: route.duration, steps };
}

function ribbon(THREE: any, pts: any[], width: number, y: number, color: number, opacity = 1) {
  const pos: number[] = []; const idx: number[] = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]; const q = pts[Math.min(i + 1, pts.length - 1)]; const r = pts[Math.max(i - 1, 0)];
    let dx = q.x - r.x; let dz = q.z - r.z; const len = Math.hypot(dx, dz) || 1; dx /= len; dz /= len;
    pos.push(p.x - dz * width / 2, y, p.z + dx * width / 2, p.x + dz * width / 2, y, p.z - dx * width / 2);
    if (i > 0) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, side: THREE.DoubleSide }));
  m.userData.totalIndex = idx.length; return m;
}
async function satelliteTexture(THREE: any, center: LatLng, sizeM: number) {
  const z = 16; const n = Math.pow(2, z);
  const tileX = (lng: number) => (lng + 180) / 360 * n;
  const tileY = (lat: number) => { const s = Math.sin(lat * Math.PI / 180); return createPortal((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n; };
  const cx = tileX(center.lng); const cy = tileY(center.lat);
  const metersPerTile = 40075016.686 * Math.cos(center.lat * Math.PI / 180) / n;
  const half = Math.max(1, Math.ceil((sizeM / 2) / metersPerTile));
  const x0 = Math.floor(cx) - half; const y0 = Math.floor(cy) - half; const count = half * 2 + 1;
  const canvas = document.createElement('canvas'); canvas.width = count * 256; canvas.height = count * 256;
  const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('canvas');
  const jobs: Promise<void>[] = [];
  for (let ix = 0; ix < count; ix++) for (let iy = 0; iy < count; iy++) {
    const tx = x0 + ix; const ty = y0 + iy;
    jobs.push(new Promise((resolve, reject) => {
      const img = new Image(); img.crossOrigin = 'anonymous';
      img.onload = () => { ctx.drawImage(img, ix * 256, iy * 256); resolve(); };
      img.onerror = () => reject(new Error('tile'));
      img.src = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/' + z + '/' + ty + '/' + tx;
    }));
  }
  await Promise.all(jobs);
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const covered = count * metersPerTile;
  const offsetX = (cx - x0) / count - 0.5; const offsetY = (cy - y0) / count - 0.5;
  return { tex, covered, offsetX, offsetY };
}

export default function Route3DModal(props: Route3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<any>(null);
  const modeRef = useRef<Mode>('padrao');
  const [mode, setMode] = useState<Mode>(() => { try { return localStorage.getItem('rodaleve-rota3d-modo') === 'satelite' ? 'satelite' : 'padrao'; } catch { return 'padrao'; } });
  const [phase, setPhase] = useState<'origem' | 'carregando' | 'contagem' | 'animando' | 'chegou' | 'erro'>('carregando');
  const [count, setCount] = useState(3);
  const [address, setAddress] = useState(props.originLabel || '');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [hud, setHud] = useState({ done: 0, total: 0, minutes: 0, street: '' });
  const [replay, setReplay] = useState(0);
  const originRef = useRef<LatLng | null>(props.origin || null);
  modeRef.current = mode;
  const applyMode = useCallback(async (m: Mode) => {
    setMode(m); try { localStorage.setItem('rodaleve-rota3d-modo', m); } catch {}
    const s = sceneRef.current; if (!s) return;
    if (m === 'padrao') { s.ground.material.map = null; s.ground.material.color.set(0xdfe8d8); s.ground.material.needsUpdate = true; s.city.visible = true; s.renderer?.render(s.scene, s.camera); return; }
    try {
      if (!s.sat) s.sat = await satelliteTexture(s.THREE, props.destination, 3200);
      s.ground.material.map = s.sat.tex; s.ground.material.color.set(0xffffff); s.ground.material.needsUpdate = true; s.city.visible = true; s.renderer?.render(s.scene, s.camera);
    } catch { setNotice('Imagem de satélite indisponível agora. Voltamos ao modo Padrão.'); setMode('padrao'); }
  }, [props.destination]);

  useEffect(() => {
    let cancelled = false; let raf = 0; const timers: number[] = [];
    const run = async () => {
      try {
        if (!originRef.current) {
          if (address.trim()) originRef.current = await geocode(address.trim(), props.destination);
          else { setPhase('origem'); return; }
        }
        setPhase('carregando'); setError('');
        const [THREE, route] = await Promise.all([import('three'), fetchRoute(originRef.current, props.destination)]);
        if (cancelled || !mountRef.current) return;
        const mount = mountRef.current; mount.innerHTML = '';
        const renderer = new THREE.WebGLRenderer({ antialias: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(mount.clientWidth, mount.clientHeight); mount.appendChild(renderer.domElement);
        const scene = new THREE.Scene(); scene.background = new THREE.Color(0x87bfe8); scene.fog = new THREE.Fog(0xa8cfee, 2500, 9000);
        const camera = new THREE.PerspectiveCamera(52, mount.clientWidth / Math.max(1, mount.clientHeight), 1, 20000);
        scene.add(new THREE.HemisphereLight(0xffffff, 0x8aa37a, 1.15));
        const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(800, 1400, 500); scene.add(sun);
        const dest = props.destination; const kx = 111320 * Math.cos(dest.lat * Math.PI / 180); const kz = 110540;
        const proj = (p: LatLng) => new THREE.Vector3((p.lng - dest.lng) * kx, 0, -(p.lat - dest.lat) * kz);
        const routePts = route.coords.map(proj);
        const cum: number[] = [0]; for (let i = 1; i < routePts.length; i++) cum.push(cum[i - 1] + routePts[i].distanceTo(routePts[i - 1]));
        const totalLen = cum[cum.length - 1] || route.distance;
        const span = Math.max(3400, Math.min(12000, totalLen * 1.25));
        const ground = new THREE.Mesh(new THREE.PlaneGeometry(span, span), new THREE.MeshLambertMaterial({ color: 0xdfe8d8 }));
        ground.rotation.x = -Math.PI / 2; ground.position.y = -0.2; scene.add(ground);
        const city = new THREE.Group(); scene.add(city);
        sceneRef.current = { THREE, ground, city, sat: null, renderer, scene, camera };

        try {
          const base = (import.meta as any).env?.BASE_URL || '/';
          const gj = await (await fetch(base.replace(/\/$/, '') + '/rodaleve-3x3km.geojson')).json();
          const palette = [0xf3ead8, 0xe8dcc8, 0xdfe6ea, 0xf0d9c8, 0xe4e0d4, 0xd8e2d0];
          let bi = 0;
          for (const f of gj.features || []) {
            const p = f.properties || {}; const g = f.geometry; if (!g) continue;
            const kind = String(p.kind || p.type || p.category || '');
            const isBuilding = p.building !== undefined || kind.includes('building') || kind.includes('predio');
            const isRoad = p.highway !== undefined || kind.includes('road') || kind.includes('rua') || kind.includes('street');
            const isGreen = p.leisure !== undefined || p.landuse === 'grass' || p.natural === 'wood' || kind.includes('park') || kind.includes('green') || kind.includes('verde');
            const isWater = p.natural === 'water' || p.water !== undefined || kind.includes('water') || kind.includes('agua');
            const lines: number[][][] = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : g.type === 'Polygon' ? [g.coordinates[0]] : g.type === 'MultiPolygon' ? g.coordinates.map((c: any) => c[0]) : [];
            for (const line of lines) {
              if (!line || line.length < 2) continue;
              const pts = line.map((c: number[]) => proj({ lat: c[1], lng: c[0] }));
              if (isRoad) city.add(ribbon(THREE, pts, 9, 0.15, 0xf7f4ec));
              else if (isGreen || isWater) city.add(ribbon(THREE, pts, 26, 0.1, isWater ? 0x7fb8d8 : 0x9fc98a));
              else if (isBuilding) {
                let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
                for (const v of pts) { minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); minZ = Math.min(minZ, v.z); maxZ = Math.max(maxZ, v.z); }
                const w = Math.max(6, maxX - minX); const d = Math.max(6, maxZ - minZ);
                const levels = Number(p['building:levels'] || p.levels || 0);
                const h = Number(p.height || 0) || (levels ? levels * 3.2 : 9 + ((bi * 37) % 26));
                const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: palette[bi % palette.length] }));
                mesh.position.set((minX + maxX) / 2, h / 2, (minZ + maxZ) / 2); city.add(mesh); bi++;
              }
            }
          }
        } catch {}

        const white = ribbon(THREE, routePts, 15, 0.55, 0xffffff, 0.95); scene.add(white);
        const red = ribbon(THREE, routePts, 10.4, 0.85, RED); scene.add(red);
        const arrows: any[] = [];
        const pointAt = (dist: number) => {
          const d = Math.max(0, Math.min(totalLen, dist)); let i = 1; while (i < cum.length - 1 && cum[i] < d) i++;
          const seg = Math.max(1, cum[i] - cum[i - 1]); const t = (d - cum[i - 1]) / seg;
          const pos = routePts[i - 1].clone().lerp(routePts[i], t);
          const dir = routePts[i].clone().sub(routePts[i - 1]).normalize(); return { pos, dir };
        };
        for (let d = 180; d < totalLen - 60; d += Math.max(220, totalLen / 14)) {
          const a = pointAt(d); const cone = new THREE.Mesh(new THREE.ConeGeometry(11, 30, 4), new THREE.MeshBasicMaterial({ color: RED }));
          cone.position.copy(a.pos).setY(2.2); cone.rotation.x = Math.PI / 2; cone.rotation.z = -Math.atan2(a.dir.z, a.dir.x) + Math.PI / 2;
          cone.userData.dist = d; cone.visible = false; scene.add(cone); arrows.push(cone);
        }
        const pin = new THREE.Group();
        const pinBall = new THREE.Mesh(new THREE.SphereGeometry(17, 24, 18), new THREE.MeshBasicMaterial({ color: RED })); pinBall.position.y = 52; pin.add(pinBall);
        const pinTip = new THREE.Mesh(new THREE.ConeGeometry(15, 48, 24), new THREE.MeshBasicMaterial({ color: RED })); pinTip.rotation.x = Math.PI; pinTip.position.y = 22; pin.add(pinTip);
        pin.position.copy(routePts[routePts.length - 1]); scene.add(pin);
        const startBall = new THREE.Mesh(new THREE.SphereGeometry(12, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffffff }));
        startBall.position.copy(routePts[0]).setY(8); scene.add(startBall);
        if (modeRef.current === 'satelite') applyMode('satelite');
        setHud({ done: 0, total: route.distance, minutes: fmtMin(route.duration), street: route.steps[0]?.name || '' });
        setPhase('contagem'); setCount(3);
        timers.push(window.setTimeout(() => setCount(2), 1000), window.setTimeout(() => setCount(1), 2000));
        let start = 0; const animMs = 14000;
        const tick = (now: number) => {
          if (cancelled) return;
          if (!start) start = now + 3000;
          const elapsed = now - start;
          const progress = Math.max(0, Math.min(1, elapsed / animMs));
          const eased = progress < 0.5 ? 2 * progress * progress : 1 - Math.pow(-2 * progress + 2, 2) / 2;
          const dist = totalLen * eased;
          const idxCount = Math.floor((white.userData.totalIndex) * eased / 6) * 6;
          white.geometry.setDrawRange(0, idxCount); red.geometry.setDrawRange(0, idxCount);
          for (const a of arrows) a.visible = a.userData.dist <= dist;
          const here = pointAt(dist); const ahead = pointAt(Math.min(totalLen, dist + 260));
          const side = new THREE.Vector3(-here.dir.z, 0, here.dir.x);
          const camPos = here.pos.clone().add(here.dir.clone().multiplyScalar(-280)).add(side.multiplyScalar(95)).setY(310);
          camera.position.lerp(camPos, progress === 0 ? 1 : 0.08); camera.lookAt(ahead.pos.x, 0, ahead.pos.z);
          pin.position.y = Math.sin(now / 280) * 4;
          if (elapsed >= 0 && Math.floor(now / 250) !== Math.floor((now - 16) / 250)) {
            const street = (route.steps.find(s => dist * (route.distance / Math.max(1, totalLen)) <= s.end) || route.steps[route.steps.length - 1])?.name || '';
            setHud({ done: dist * (route.distance / Math.max(1, totalLen)), total: route.distance, minutes: fmtMin(route.duration), street });
            if (elapsed > 0 && progress < 1) setPhase('animando');
          }
          renderer.render(scene, camera);
          if (progress < 1) raf = requestAnimationFrame(tick); else { setPhase('chegou'); setHud({ done: route.distance, total: route.distance, minutes: fmtMin(route.duration), street: props.address }); }
        };
        raf = requestAnimationFrame(tick);
        const onResize = () => { if (!mountRef.current) return; camera.aspect = mountRef.current.clientWidth / Math.max(1, mountRef.current.clientHeight); camera.updateProjectionMatrix(); renderer.setSize(mountRef.current.clientWidth, mountRef.current.clientHeight); };
        window.addEventListener('resize', onResize);
        sceneRef.current.cleanup = () => { window.removeEventListener('resize', onResize); renderer.dispose(); };
      } catch (e) { if (!cancelled) { setPhase('erro'); setError('Não foi possível traçar a rota agora. Confira o endereço ou abra no Maps.'); } }
    };
    run();
    return () => { cancelled = true; cancelAnimationFrame(raf); timers.forEach(clearTimeout); sceneRef.current?.cleanup?.(); };
  }, [replay]);

  const useLocation = () => {
    if (!navigator.geolocation) { setError('Localização não disponível neste navegador.'); return; }
    navigator.geolocation.getCurrentPosition(p => { originRef.current = { lat: p.coords.latitude, lng: p.coords.longitude }; setReplay(r => r + 1); }, () => setError('Não foi possível obter sua localização. Digite um endereço.'), { timeout: 10000 });
  };
  return 
    createPortal((<div className="fixed inset-0 z-[200] bg-slate-950/90 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={'Rota 3D até ' + props.unitName}>
      <div className="relative h-full w-full overflow-hidden bg-sky-300">
        <div ref={mountRef} className="absolute inset-0" />
        <div className="absolute left-3 top-3 max-w-[calc(100%-7rem)] rounded-2xl bg-white/95 px-4 py-3 shadow-xl sm:left-5 sm:top-5">
          <p className="text-[11px] font-black uppercase tracking-widest text-red-600">Rota 3D · Rodaleve</p>
          <h3 className="text-base font-black text-slate-900 sm:text-xl">{props.unitName}</h3>
          <p className="text-xs text-slate-600 sm:text-sm">{props.address}</p>
        </div>
        <button onClick={props.onClose} aria-label="Fechar rota 3D" className="absolute right-3 top-3 rounded-full bg-white p-3 text-slate-900 shadow-xl hover:bg-red-50 sm:right-5 sm:top-5"><X className="h-5 w-5" /></button>
        <div className="absolute right-3 top-20 flex overflow-hidden rounded-full bg-white shadow-xl sm:right-5" role="group" aria-label="Tipo de mapa">
          <button onClick={() => applyMode('padrao')} aria-pressed={mode === 'padrao'} className={'flex items-center gap-1.5 px-3 py-2 text-xs font-black sm:px-4 sm:text-sm ' + (mode === 'padrao' ? 'bg-red-600 text-white' : 'text-slate-700')}><MapIcon className="h-4 w-4" />Padrão</button>
          <button onClick={() => applyMode('satelite')} aria-pressed={mode === 'satelite'} className={'flex items-center gap-1.5 px-3 py-2 text-xs font-black sm:px-4 sm:text-sm ' + (mode === 'satelite' ? 'bg-red-600 text-white' : 'text-slate-700')}><Satellite className="h-4 w-4" />Satélite</button>
        </div>
        {phase === 'contagem' && <div className="pointer-events-none absolute inset-0 flex items-center justify-center"><span className="flex h-32 w-32 items-center justify-center rounded-full bg-red-600/95 text-7xl font-black text-white shadow-2xl ring-8 ring-white/80">{count}</span></div>}
        {phase === 'carregando' && <div className="absolute inset-0 flex items-center justify-center bg-sky-200/70"><p className="rounded-2xl bg-white px-5 py-4 font-black text-slate-800 shadow-xl">Preparando sua rota 3D…</p></div>}
        {(phase === 'origem' || phase === 'erro') && (
          <div className="absolute inset-x-3 bottom-24 mx-auto max-w-md rounded-3xl bg-white p-5 shadow-2xl sm:bottom-28">
            <h4 className="font-black text-slate-900">De onde você vai sair?</h4>
            {error && <p className="mt-2 text-sm font-semibold text-red-700">{error}</p>}
            <input value={address} onChange={e => setAddress(e.target.value)} placeholder="Digite seu endereço ou bairro" className="mt-3 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm outline-none focus:border-red-500" />
            <div className="mt-3 flex flex-wrap gap-2">
              <button onClick={() => { originRef.current = null; setReplay(r => r + 1); }} className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-black text-white">Ver rota em 3D</button>
              <button onClick={useLocation} className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-black text-white"><LocateFixed className="h-4 w-4" />Minha localização</button>
              <a href={props.mapsHref} target="_blank" rel="noreferrer" className="rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-black text-slate-800">Abrir no Maps</a>
            </div>
          </div>
        )}
        <div className="absolute inset-x-3 bottom-3 rounded-3xl bg-slate-950/90 px-4 py-3 text-white shadow-2xl sm:inset-x-5 sm:bottom-5 sm:px-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div><p className="text-[10px] font-black uppercase tracking-[0.25em] text-red-300">Distância</p><p className="text-3xl font-black leading-none sm:text-4xl">{fmtKm(hud.done)} <span className="text-sm">KM</span><span className="ml-2 text-sm font-bold text-slate-300">de {fmtKm(hud.total)} km · ±{hud.minutes} min</span></p><p className="mt-1 truncate text-sm font-semibold text-slate-200">{hud.street || 'Calculando pelas ruas…'}</p></div>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => setReplay(r => r + 1)} className="flex items-center gap-1.5 rounded-xl bg-white px-3 py-2.5 text-sm font-black text-slate-900"><RotateCcw className="h-4 w-4" />Repetir</button>
              <a href={props.mapsHref} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 rounded-xl bg-red-600 px-3 py-2.5 text-sm font-black text-white"><Navigation className="h-4 w-4" />Abrir no Maps</a>
              <a href={props.whatsappHref} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2.5 text-sm font-black text-white"><MessageCircle className="h-4 w-4" />Agendar revisão</a>
            </div>
          </div>
          {phase === 'chegou' && <p className="mt-2 flex items-center gap-1.5 text-sm font-black text-red-300"><MapPin className="h-4 w-4" />Você chegou à Rodaleve!</p>}
          {notice && <p className="mt-2 text-xs font-semibold text-amber-200">{notice}</p>}
          <p className="mt-2 text-[10px] text-slate-400">Dados de ruas e prédios © OpenStreetMap contributors · Rota OSRM{mode === 'satelite' ? ' · Imagem: Esri, Maxar, Earthstar Geographics' : ''}</p>
        </div>
      </div>
    </div>
  

  ), document.body);}
