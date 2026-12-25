import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Copy, Download, ExternalLink, Globe, Save, ShieldCheck } from 'lucide-react';
import type { SeoSettings } from '../../types';
import { adminFetch } from '../../utils/adminAuth';
import { saveGestorDraftCache } from '../../utils/gestorBackup';
import { isJsonResponse, markStaticHostMode } from '../../utils/staticFallback';
import { applyOfficialDomainToSeo, normalizeDomainConfig } from '../../utils/seoSchema';

interface TabDomainProps {
  seo: SeoSettings;
  onSaved: () => Promise<void>;
  onToast: (type: 'success' | 'error', msg: string) => void;
  onExportZip?: () => void;
  exportingZip?: boolean;
  autoSaveEnabled?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onAutoSaveStart?: () => void;
  onAutoSaveComplete?: () => void;
  onAutoSaveError?: (msg?: string) => void;
}

const PAGES_URL = 'https://site-oficina-rodaleve.pages.dev';
const OFFICIAL_URL = 'https://oficina.rodaleve.com.br';
const GESTOR_URL = 'https://oficinarodaleve.ai.studio/gestor';
const CNAME_TARGET = 'site-oficina-rodaleve.pages.dev';

export function TabDomain({ seo, onSaved, onToast, onExportZip, exportingZip, onDirtyChange }: TabDomainProps) {
  const [saving, setSaving] = useState(false); const [checks, setChecks] = useState<any[]>([]); const [testing, setTesting] = useState(false); const testDomain = async () => { setTesting(true); const targets: [string,string][] = [['Domínio oficial', OFFICIAL_URL], ['Cloudflare Pages', PAGES_URL], ['Gestor', GESTOR_URL]]; const out: any[] = []; for (const [label, url] of targets) { try { await fetch(url, { mode: 'no-cors', cache: 'no-store' }); out.push({ label, url, status: label === 'Domínio oficial' ? 'pendente/ok: respondeu, confira o CNAME' : 'ok' }); } catch { out.push({ label, url, status: label === 'Domínio oficial' ? 'pendente: CNAME ainda não propagou' : 'erro' }); } } setChecks(out); setTesting(false); };
  const config = useMemo(() => normalizeDomainConfig(seo.domain_config), [seo.domain_config]);
  useEffect(() => { onDirtyChange?.(false); }, [onDirtyChange]);
  const copy = async (value: string) => {
    try { await navigator.clipboard.writeText(value); onToast('success', 'Copiado: ' + value); }
    catch { onToast('error', 'Não foi possível copiar.'); }
  };
  const saveDecision = async () => {
    setSaving(true);
    const domain_config = { ...config, custom_domain_url: OFFICIAL_URL, domain_type: 'subdomain' as const, dns_status: 'pending' as const, dns_status_label: 'Pendente: CNAME oficina no cPanel', dns_detail: 'Criar no cPanel: CNAME oficina -> ' + CNAME_TARGET + '. Não mexer no DNS principal, MX ou TXT.', updated_at: new Date().toISOString() };
    const payload = applyOfficialDomainToSeo({ ...seo, domain_config });
    saveGestorDraftCache({ seo: payload });
    try {
      const res = await adminFetch('/api/admin/seo', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      if (!isJsonResponse(res)) { markStaticHostMode(); onToast('success', 'Decisão salva neste navegador (host estático).'); return; }
      if (!res.ok) throw new Error('save');
      await onSaved();
      onToast('success', 'Domínio atualizado: Cloudflare Pages.');
    } catch { onToast('error', 'Erro ao salvar a decisão de domínio.'); }
    finally { setSaving(false); }
  };
  const card = 'rounded-3xl border border-black/10 bg-white/80 backdrop-blur-xl p-5 shadow-xl';
  const row = (label: string, value: string, href?: string) => (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-black/[0.04] p-4">
      <div className="min-w-0 flex-1"><p className="text-sm font-bold uppercase tracking-wide text-zinc-500">{label}</p><p className="break-all text-lg font-extrabold text-zinc-900">{value}</p></div>
      <button type="button" onClick={() => copy(value)} className="rounded-xl bg-zinc-900 px-4 py-2 font-bold text-white"><Copy className="mr-2 inline h-4 w-4" />Copiar</button>
      {href ? <a href={href} target="_blank" rel="noreferrer" className="rounded-xl bg-red-600 px-4 py-2 font-bold text-white"><ExternalLink className="mr-2 inline h-4 w-4" />Abrir</a> : null}
    </div>
  );
  return (
    <div className="space-y-5 text-base">
      <section className={card}>
        <h2 className="flex items-center gap-3 text-2xl font-black"><Globe className="h-7 w-7 text-red-600" />Domínio e Hospedagem</h2>
        <p className="mt-2 text-lg"><strong>Decisão final: Cloudflare Pages.</strong> Hospedagem definida.</p>
        <div className="mt-4 space-y-3">
          {row('Site publicado (Cloudflare Pages)', PAGES_URL, PAGES_URL)}
          {row('Domínio oficial (pendente DNS)', OFFICIAL_URL)}
          {row('Gestor / Acesso Restrito', GESTOR_URL, GESTOR_URL)}
        </div>
      </section>
      <section className={card}>
        <h3 className="flex items-center gap-2 text-xl font-black"><AlertTriangle className="h-6 w-6 text-amber-600" />Pendente no cPanel</h3>
        <p className="mt-2 text-lg">Criar apenas este registro:</p>
        <div className="mt-3">{row('CNAME', 'oficina -> ' + CNAME_TARGET)}</div>
        <p className="mt-3 text-lg"><strong>Não mexer</strong> no DNS principal, nos registros <strong>MX</strong> (e-mail) nem nos <strong>TXT</strong>.</p><ul className="hidden">
          <li>Tipo <strong>CNAME</strong>, nome <strong>oficina</strong>, destino <strong>{CNAME_TARGET}</strong>.</li>
          <li><strong>Não mexer</strong> no DNS principal, nos registros <strong>MX</strong> (e-mail) nem nos <strong>TXT</strong>.</li>
          <li>Depois de propagar, o endereço oficial será <strong>oficina.rodaleve.com.br</strong>.</li>
        </ul>
      </section>
      <section className={card}>
        <h3 className="flex items-center gap-2 text-xl font-black"><ShieldCheck className="h-6 w-6 text-green-600" />Status</h3>
        <p className="mt-2 flex items-start gap-2 text-lg"><CheckCircle2 className="mt-1 h-5 w-5 shrink-0 text-green-600" />Hospedagem definida e site no Cloudflare Pages; falta somente o CNAME acima no cPanel.</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" disabled={saving} onClick={saveDecision} className="rl-login-btn rounded-2xl bg-red-600 px-6 py-3 text-lg font-extrabold text-white disabled:opacity-60"><Save className="mr-2 inline h-5 w-5" />{saving ? 'Salvando…' : 'Salvar decisão final'}</button>
          {onExportZip ? <button type="button" disabled={exportingZip} onClick={onExportZip} className="rounded-2xl bg-zinc-900 px-6 py-3 text-lg font-bold text-white disabled:opacity-60"><Download className="mr-2 inline h-5 w-5" />{exportingZip ? 'Exportando…' : 'Exportar ZIP'}</button> : null}</div><button type="button" disabled={testing} onClick={testDomain} className="mt-4 rounded-2xl bg-emerald-600 px-6 py-3 text-lg font-extrabold text-white disabled:opacity-60">{testing ? 'Testando…' : 'Testar conexão domínio'}</button>{checks.length > 0 ? <div className="mt-3 space-y-2">{checks.map((c: any) => <p key={c.label} className="rounded-xl bg-black/[0.04] p-3 text-base"><strong>{c.label}:</strong> {c.status} — <span className="break-all">{c.url}</span></p>)}</div> : null}</section><section className={card}><h3 className="text-xl font-black">Tutoriais de migração (só se um dia sair do Cloudflare Pages)</h3><p className="mt-2 text-base">Base comum: repositório GitHub, branch <strong>main</strong>, build <strong>bun run build</strong>, saída <strong>dist</strong>. Domínio: apontar <strong>oficina</strong> por CNAME ao destino do provedor. Nunca alterar MX/TXT de e-mail. Rollback: voltar o CNAME para <strong>site-oficina-rodaleve.pages.dev</strong> e aguardar propagação.</p>{[['Vercel','1) Importar o repositório. 2) Framework Vite, build bun run build, output dist. 3) Settings → Domains → oficina.rodaleve.com.br. 4) Criar o CNAME indicado. 5) Testar e só então remover o antigo.'],['Netlify','1) Add new site → Import from GitHub, branch main. 2) Build bun run build, publish dist. 3) Domain management → Add custom domain. 4) Criar o CNAME indicado. 5) Ativar HTTPS.'],['GitHub Pages','1) Settings → Pages → GitHub Actions. 2) Publicar dist da branch main. 3) Custom domain oficina.rodaleve.com.br. 4) CNAME oficina para oficinarodaleve.github.io. Limitação: sem headers personalizados.'],['Firebase Hosting','1) firebase init hosting, public dist, SPA rewrite para index.html. 2) firebase deploy --only hosting. 3) Console → Hosting → Add custom domain. 4) Criar registros indicados sem tocar MX/TXT.'],['Google Cloud Run','1) Criar Dockerfile servindo dist (ex.: nginx). 2) gcloud run deploy na região sa-east1. 3) Mapear domínio ou usar Load Balancer. 4) Apontar DNS conforme o Google. Mais custo/complexidade: só se precisar de servidor.'],['Railway','1) New Project → Deploy from GitHub, branch main. 2) Build bun run build e servir dist. 3) Settings → Domains → Custom Domain. 4) Criar o CNAME indicado.']].map(([n, s]) => <details key={n} className="mt-3 rounded-2xl border border-black/10 p-4"><summary className="cursor-pointer text-lg font-extrabold">{n}</summary><p className="mt-2 text-base">{s}</p></details>)}<div>
        </div>
      </section>
    </div>
  );
}
