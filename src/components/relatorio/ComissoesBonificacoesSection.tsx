import React, { useEffect, useMemo, useState } from 'react';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { auth, firestore as db } from '../../lib/firebase';
import { hasFirebaseStaffSession, subscribeStaffProfiles } from '../../lib/staffProfiles';
import {
  buildCanonicalConsultants,
  calcularLinha,
  COMISSOES_CONFIG_DOC_ID,
  defaultComissoesConfig,
  mergeComissoesConfig,
  normalizeCode,
  normalizeKey,
  rankingExtra,
  sameConsultorName,
  seedBonificacoes,
  type CanonicalConsultant,
  type ComissoesConfig,
  type StaffAliasSource,
} from '../../utils/comissoesBonificacoes';
import { StaffAvatar } from '../internal/StaffAvatar';

export const fmtBRL = (v: number | null | undefined) =>
  v == null || !Number.isFinite(v)
    ? '—'
    : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const mergeConfig = (raw: unknown): ComissoesConfig => mergeComissoesConfig(raw);

export async function loadComissoesConfig(): Promise<ComissoesConfig> {
  const snap = await getDoc(doc(db, 'internal_config', COMISSOES_CONFIG_DOC_ID));
  return mergeConfig(snap.exists() ? snap.data() : null);
}

export const sameConsultor = sameConsultorName;

const FAIXA_LABEL: Record<string, string> = {
  semBater: 'sem bater a meta',
  batendo: 'batendo a meta',
  acima10: '10% acima da meta',
  semMeta: 'sem meta / pendente',
};

export default function ComissoesBonificacoesSection({
  rows,
  productRecords,
  filters,
  consultantScope,
  canManage,
}: {
  rows: any[];
  productRecords: any[];
  filters: any;
  consultantScope: any;
  canManage: boolean;
}) {
  const [cfg, setCfg] = useState<ComissoesConfig>(defaultComissoesConfig);
  const [staffProfiles, setStaffProfiles] = useState<StaffAliasSource[]>([]);
  const [status, setStatus] = useState('Carregando configurações salvas…');

  const restricted = !!consultantScope?.isRestricted;
  const aliases: string[] = consultantScope?.normalizedAliases || [];
  const inScope = (name: string) =>
    !restricted ||
    aliases.some((a) => sameConsultor(name, a)) ||
    sameConsultor(name, consultantScope?.consultantName || '');

  useEffect(() => {
    let active = true;
    const unsubProfiles = subscribeStaffProfiles((profiles) => {
      if (!active) return;
      setStaffProfiles(profiles);
    });

    loadComissoesConfig()
      .then((c) => {
        if (!active) return;
        setCfg(c);
        setStatus('');
      })
      .catch(() => {
        if (!active) return;
        setStatus(
          'Não foi possível carregar as configurações salvas. Confira o login do Firebase/Gestor.'
        );
      });

    if (!hasFirebaseStaffSession(auth.currentUser)) {
      return () => {
        active = false;
        unsubProfiles();
      };
    }

    const unsub = onSnapshot(
      doc(db, 'internal_config', COMISSOES_CONFIG_DOC_ID),
      (snap) => {
        if (!active || !snap.exists()) return;
        setCfg(mergeConfig(snap.data()));
        setStatus('');
      },
      () => {
        // Mantém estado atual em erro transitório
      }
    );

    return () => {
      active = false;
      unsubProfiles();
      unsub();
    };
  }, []);

  const produtosPeriodo = useMemo(() => {
    const minDate = String(filters?.dataInicial || filters?.dateStart || '').trim();
    const maxDate = String(filters?.dataFinal || filters?.dateEnd || '').trim();
    return (productRecords || []).filter((p) => {
      const d = String(p.dateIso || '').slice(0, 10);
      if (minDate && d && d < minDate) return false;
      if (maxDate && d && d > maxDate) return false;
      return true;
    });
  }, [productRecords, filters]);

  const effectiveBonificacoes = useMemo(
    () => seedBonificacoes(cfg.bonificacoesProdutos, produtosPeriodo),
    [cfg.bonificacoesProdutos, produtosPeriodo]
  );

  const canonicalMap = useMemo(() => {
    const rawNames: string[] = [];
    for (const r of rows || []) {
      const n = String(r.nome || r.consultor || '').trim();
      if (n) rawNames.push(n);
    }
    for (const p of produtosPeriodo) {
      const n = String(p.consultant || '').trim();
      if (n) rawNames.push(n);
    }
    const groups = buildCanonicalConsultants(staffProfiles, rawNames);
    const byAlias = new Map<string, CanonicalConsultant>();
    for (const g of groups) {
      byAlias.set(g.key, g);
      for (const a of g.aliases) {
        byAlias.set(a, g);
      }
    }
    return { groups, byAlias };
  }, [rows, produtosPeriodo, staffProfiles]);

  const resolveCanonical = (rawName: string): CanonicalConsultant | null => {
    const trimmed = String(rawName || '').trim();
    const norm = normalizeKey(trimmed);
    if (!norm) return null;
    const exact = canonicalMap.byAlias.get(norm);
    if (exact) return exact;
    const matches = canonicalMap.groups.filter((g) =>
      g.aliases.some((alias) => sameConsultor(alias, norm))
    );
    return matches.length === 1 ? matches[0] : null;
  };

  const consultores = useMemo(() => {
    const map = new Map<
      string,
      { consultor: string; aliases: string[]; pecas: number; maoObra: number }
    >();
    const ensure = (rawName: string) => {
      const canonical = resolveCanonical(rawName);
      const label = canonical ? canonical.label : rawName;
      const key = canonical ? canonical.key : normalizeKey(rawName);
      const groupAliases = canonical ? canonical.aliases : [key];
      if (restricted && !groupAliases.some((a) => inScope(a)) && !inScope(label)) {
        return null;
      }
      let cur = map.get(key);
      if (!cur) {
        cur = { consultor: label, aliases: groupAliases, pecas: 0, maoObra: 0 };
        map.set(key, cur);
      }
      return cur;
    };

    for (const r of rows || []) {
      const nome = String(r.nome || r.consultor || '').trim();
      if (!nome) continue;
      const cur = ensure(nome);
      if (!cur) continue;
      cur.pecas += Number(r.mercadorias || 0);
      cur.maoObra += Number(r.maoDeObra || 0);
    }
    for (const p of produtosPeriodo) {
      const nome = String(p.consultant || '').trim();
      if (!nome) continue;
      ensure(nome);
    }
    return [...map.values()].sort((a, b) => a.consultor.localeCompare(b.consultor, 'pt-BR'));
  }, [rows, produtosPeriodo, canonicalMap, restricted, aliases.join('|')]);

  const vendasCategoria = (cat: 'pneus' | 'acessorios') => {
    const map = new Map<string, { consultor: string; valor: number }>();
    for (const p of produtosPeriodo) {
      const c = String(p.category || '').toLowerCase();
      const ok = cat === 'pneus' ? c === 'pneus' : c.includes('acessorio') || c === 'boutique';
      if (!ok) continue;
      const nome = String(p.consultant || '').trim();
      if (!nome) continue;
      const canonical = resolveCanonical(nome);
      const k = canonical ? canonical.key : normalizeKey(nome);
      const label = canonical ? canonical.label : nome;
      const cur = map.get(k) || { consultor: label, valor: 0 };
      cur.valor += Number(p.totalValue ?? p.grossValue ?? p.netValue ?? 0);
      map.set(k, cur);
    }
    return [...map.values()];
  };

  const extraPneus = rankingExtra(vendasCategoria('pneus'), cfg.extraPneus);
  const extraAcess = rankingExtra(vendasCategoria('acessorios'), cfg.extraAcessorios);

  const bonusProduto = (consultor: string, groupAliases: string[]) =>
    effectiveBonificacoes.map((b) => {
      const qtd = produtosPeriodo
        .filter((p) => {
          if (normalizeCode(p.productCode) !== normalizeCode(b.codigo)) return false;
          const pName = String(p.consultant || '').trim();
          const pCanonical = resolveCanonical(pName);
          if (pCanonical) {
            return (
              pCanonical.key === normalizeKey(consultor) ||
              pCanonical.aliases.some((a) => groupAliases.includes(a))
            );
          }
          return (
            sameConsultor(pName, consultor) ||
            groupAliases.some((a) => sameConsultor(pName, a))
          );
        })
        .reduce((s, p) => s + Number(p.quantity || 0), 0);
      return { ...b, qtd, total: b.valor == null ? 0 : qtd * b.valor };
    });

  const linhas = consultores.map((c) => {
    const bp = bonusProduto(c.consultor, c.aliases);
    const extra =
      (extraPneus.vencedor &&
      (sameConsultor(extraPneus.vencedor, c.consultor) ||
        c.aliases.some((a) => sameConsultor(extraPneus.vencedor!, a)))
        ? cfg.extraPneus.premio ?? 0
        : 0) +
      (extraAcess.vencedor &&
      (sameConsultor(extraAcess.vencedor, c.consultor) ||
        c.aliases.some((a) => sameConsultor(extraAcess.vencedor!, a)))
        ? cfg.extraAcessorios.premio ?? 0
        : 0);
    return {
      ...calcularLinha(
        {
          consultor: c.consultor,
          pecas: c.pecas,
          maoObra: c.maoObra,
          bonificacaoProdutos: bp.reduce((s, x) => s + x.total, 0),
          bonificacaoExtra: extra,
        },
        cfg,
        c.aliases
      ),
      bp,
    };
  });

  const totais = useMemo(
    () =>
      linhas.reduce(
        (acc, l) => ({
          pecas: acc.pecas + l.pecas,
          comissaoPecas: acc.comissaoPecas + (l.pecasCalc.valorComissao ?? 0),
          maoObra: acc.maoObra + l.maoObra,
          comissaoMaoObra: acc.comissaoMaoObra + (l.maoObraCalc.valorComissao ?? 0),
          bonificacoes: acc.bonificacoes + l.bonificacoes,
          salario: acc.salario + (l.salario ?? 0),
          dsr: acc.dsr + (l.dsr ?? 0),
          total: acc.total + l.total,
        }),
        {
          pecas: 0,
          comissaoPecas: 0,
          maoObra: 0,
          comissaoMaoObra: 0,
          bonificacoes: 0,
          salario: 0,
          dsr: 0,
          total: 0,
        }
      ),
    [linhas]
  );

  const RankingCard = ({
    titulo,
    dados,
    extra,
  }: {
    titulo: string;
    dados: ReturnType<typeof rankingExtra>;
    extra: ComissoesConfig['extraPneus'];
  }) => (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold text-slate-900">Bonificação extra — {titulo}</h3>
        <span className="text-xs text-slate-500 tabular-nums">
          Meta: <b>{fmtBRL(extra.meta)}</b> · Prêmio: <b>{fmtBRL(extra.premio)}</b>
        </span>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        Apto quem vender pelo menos a meta. Ganha somente o maior vendedor apto da categoria (fora do DSR).
      </p>
      {dados.empate && (
        <p className="mt-2.5 text-xs font-semibold text-amber-700">
          Empate entre aptos no maior valor: prêmio não atribuído até desempatar.
        </p>
      )}
      <p className="mt-2.5 text-xs text-slate-700">
        Vencedor: <b>{dados.vencedor || '—'}</b> · Aptos: <b>{dados.aptos.length}</b>
      </p>
      <ol className="mt-2.5 space-y-1.5 text-xs">
        {dados.ranking
          .filter((r) => !restricted || inScope(r.consultor))
          .map((r, idx) => (
            <li
              key={r.consultor}
              className="flex items-center justify-between gap-2 border-b border-slate-100 py-1.5 last:border-b-0"
            >
              <span className="flex min-w-0 items-center gap-2 text-slate-800">
                <span className="font-semibold text-slate-400 tabular-nums">{idx + 1}.</span>
                <StaffAvatar name={r.consultor} roleLabel="Consultor" size="xs" />
                <span className="truncate font-medium">{r.consultor}</span>
                {r.apto && (
                  <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                    apto
                  </span>
                )}
                {r.vencedor && (
                  <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                    vencedor
                  </span>
                )}
              </span>
              <b className="shrink-0 text-slate-900 tabular-nums">{fmtBRL(r.valor)}</b>
            </li>
          ))}
        {dados.ranking.filter((r) => !restricted || inScope(r.consultor)).length === 0 && (
          <li className="py-2 text-slate-400">Nenhuma venda registrada nesta categoria no período.</li>
        )}
      </ol>
      {restricted && (
        <p className="mt-2 text-[11px] text-slate-500">
          Consultor visualiza somente a própria linha; vencedor e quantidade de aptos são exibidos.
        </p>
      )}
    </div>
  );

  return (
    <section className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-slate-900">
              Comissões e Bonificações — Resultado
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Resultado calculado automaticamente a partir das vendas de O.S. e produtos importados no período selecionado.{' '}
              {canManage
                ? 'Salário padrão, metas individuais por consultor, percentuais e bonificações (Pneus, Acessórios e produtos) são configurados no Gestor Rodaleve.'
                : 'Consultor visualiza apenas o próprio resultado.'}
            </p>
            <p className="mt-2 text-xs text-slate-700">
              <b>Fórmula:</b> DSR = (comissão peças + comissão mão de obra) &times; {cfg.dsrPercentual ?? 16}% &middot;{' '}
              <b>Bonificações fora do DSR</b> &middot;{' '}
              <b>Total = salário padrão + comissões + bonificações + DSR</b>
            </p>
          </div>
          {canManage && (
            <a
              href="/gestor?tab=comissoes"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              Configurar no Gestor
            </a>
          )}
        </div>
        {status && <p className="mt-2 text-xs font-medium text-slate-600">{status}</p>}

        {/* Resumo somente leitura das regras vigentes */}
        <div className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
            <div className="text-[11px] font-medium text-slate-500">Salário padrão</div>
            <div className="mt-0.5 font-bold text-slate-900 tabular-nums">
              {fmtBRL(cfg.salarioAtual)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
            <div className="text-[11px] font-medium text-slate-500">DSR vigente</div>
            <div className="mt-0.5 font-bold text-slate-900 tabular-nums">
              {cfg.dsrPercentual == null ? '—' : `${cfg.dsrPercentual}%`}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
            <div className="text-[11px] font-medium text-slate-500">Metas</div>
            <div className="mt-0.5 font-bold text-slate-900">
              Individuais por consultor
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <RankingCard titulo="Pneus" dados={extraPneus} extra={cfg.extraPneus} />
        <RankingCard titulo="Acessórios" dados={extraAcess} extra={cfg.extraAcessorios} />
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-slate-900">
            {restricted
              ? 'Seu resultado no período'
              : 'Resultado consolidado por consultor no período'}
          </h3>
          <span className="text-xs text-slate-500 tabular-nums">
            {linhas.length} consultor(es)
          </span>
        </div>

        {!linhas.length ? (
          <p className="text-xs text-slate-500">
            Nenhum consultor encontrado no período importado/filtrado.
          </p>
        ) : (
          <table className="w-full min-w-[1120px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 pr-4">Consultor</th>
                <th className="py-2.5 pr-3">Metas (peças / M.O. / total)</th>
                <th className="py-2.5 pr-3">Peças / comissão</th>
                <th className="py-2.5 pr-3">Mão de obra / comissão</th>
                <th className="py-2.5 pr-3">Bonificações (fora DSR)</th>
                <th className="py-2.5 pr-3 text-right">Salário</th>
                <th className="py-2.5 pr-3 text-right">DSR</th>
                <th className="py-2.5 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {linhas.map((l) => (
                <tr key={l.consultor} className="align-top hover:bg-slate-50/70">
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-2 font-bold text-slate-900">
                      <StaffAvatar name={l.consultor} roleLabel="Consultor" size="sm" />
                      <span>{l.consultor}</span>
                    </div>
                    {l.incompleto && (
                      <div className="mt-1 text-[11px] font-semibold text-amber-700">
                        {l.semMeta
                          ? 'sem meta / pendente: definir meta individual no Gestor'
                          : 'incompleto: configurar salário/percentuais/DSR no Gestor'}
                      </div>
                    )}
                  </td>
                  <td className="py-3 pr-3 tabular-nums text-[11px] leading-relaxed">
                    <div>
                      <span className="text-slate-500">Peças: </span>
                      {l.semMetaPecas ? (
                        <span className="font-semibold text-amber-700">sem meta / pendente</span>
                      ) : (
                        <span className="font-semibold text-slate-800">{fmtBRL(l.metaPecas)}</span>
                      )}
                    </div>
                    <div>
                      <span className="text-slate-500">M.O.: </span>
                      {l.semMetaMaoObra ? (
                        <span className="font-semibold text-amber-700">sem meta / pendente</span>
                      ) : (
                        <span className="font-semibold text-slate-800">{fmtBRL(l.metaMaoObra)}</span>
                      )}
                    </div>
                    <div className="font-bold text-slate-900">
                      Total: {fmtBRL(l.metaTotal)}
                    </div>
                  </td>
                  <td className="py-3 pr-3 tabular-nums">
                    <div>{fmtBRL(l.pecas)}</div>
                    <div
                      className={`text-[11px] ${
                        l.semMetaPecas ? 'font-semibold text-amber-700' : 'text-slate-500'
                      }`}
                    >
                      {FAIXA_LABEL[l.pecasCalc.faixa]} · {l.pecasCalc.percentual ?? '—'}%
                    </div>
                    <b className="text-slate-900">{fmtBRL(l.pecasCalc.valorComissao)}</b>
                  </td>
                  <td className="py-3 pr-3 tabular-nums">
                    <div>{fmtBRL(l.maoObra)}</div>
                    <div
                      className={`text-[11px] ${
                        l.semMetaMaoObra ? 'font-semibold text-amber-700' : 'text-slate-500'
                      }`}
                    >
                      {FAIXA_LABEL[l.maoObraCalc.faixa]} · {l.maoObraCalc.percentual ?? '—'}%
                    </div>
                    <b className="text-slate-900">{fmtBRL(l.maoObraCalc.valorComissao)}</b>
                  </td>
                  <td className="py-3 pr-3 tabular-nums">
                    <div className="font-semibold text-slate-900">{fmtBRL(l.bonificacoes)}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {l.bp
                        .filter((x) => x.qtd > 0)
                        .map(
                          (x) =>
                            `${x.codigo}: ${x.qtd} × ${
                              x.valor == null ? 'em branco' : fmtBRL(x.valor)
                            } = ${fmtBRL(x.total)}`
                        )
                        .join(' · ') || 'sem itens bonificados'}
                      {l.bonificacaoExtra ? ` · extra ${fmtBRL(l.bonificacaoExtra)}` : ''}
                    </div>
                  </td>
                  <td className="py-3 pr-3 text-right font-medium text-slate-800 tabular-nums">
                    {fmtBRL(l.salario)}
                  </td>
                  <td className="py-3 pr-3 text-right tabular-nums">
                    <div className="font-semibold text-slate-900">{fmtBRL(l.dsr)}</div>
                    <div className="text-[11px] text-slate-500">
                      {fmtBRL(l.comissoes)} × {cfg.dsrPercentual ?? '—'}%
                    </div>
                  </td>
                  <td className="py-3 text-right font-black text-slate-950 tabular-nums">
                    {fmtBRL(l.total)}
                  </td>
                </tr>
              ))}
            </tbody>
            {!restricted && linhas.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50 text-xs font-bold text-slate-950 tabular-nums">
                  <td className="py-3 pr-4">Total Geral ({linhas.length})</td>
                  <td className="py-3 pr-3 text-[11px] font-semibold text-slate-500">
                    Por consultor
                  </td>
                  <td className="py-3 pr-3">
                    <div>{fmtBRL(totais.pecas)}</div>
                    <div className="text-[11px] font-semibold text-slate-600">
                      Comissão: {fmtBRL(totais.comissaoPecas)}
                    </div>
                  </td>
                  <td className="py-3 pr-3">
                    <div>{fmtBRL(totais.maoObra)}</div>
                    <div className="text-[11px] font-semibold text-slate-600">
                      Comissão: {fmtBRL(totais.comissaoMaoObra)}
                    </div>
                  </td>
                  <td className="py-3 pr-3">{fmtBRL(totais.bonificacoes)}</td>
                  <td className="py-3 pr-3 text-right">{fmtBRL(totais.salario)}</td>
                  <td className="py-3 pr-3 text-right">{fmtBRL(totais.dsr)}</td>
                  <td className="py-3 text-right font-black">{fmtBRL(totais.total)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        )}
      </div>
    </section>
  );
}
