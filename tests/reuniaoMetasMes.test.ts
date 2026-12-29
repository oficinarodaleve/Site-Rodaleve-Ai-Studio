import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultComissoesConfig } from '../src/utils/comissoesBonificacoes.ts';
import { resolveReuniaoMetasMes } from '../src/components/relatorio/ReuniaoSection.tsx';

test('resolveReuniaoMetasMes usa exatamente o mês selecionado (Dezembro/2026 nunca resolve Janeiro/2027)', () => {
  const cfg = defaultComissoesConfig();
  cfg.metasPorMes = {
    '2026-11': {
      metasPorConsultor: { 'lazaro victor': { metaPecas: 50000, metaMaoObra: 12000 } },
      metasPorTecnico: { marcos: { metaPecas: 20000, metaMaoObra: 8000 } },
    },
    '2026-12': {
      metasPorConsultor: { 'lazaro victor': { metaPecas: 60000, metaMaoObra: 15000 } },
      metasPorTecnico: { marcos: { metaPecas: 25000, metaMaoObra: 10000 } },
    },
    '2027-01': {
      metasPorConsultor: { 'lazaro victor': { metaPecas: 99999, metaMaoObra: 88888 } },
      metasPorTecnico: { marcos: { metaPecas: 77777, metaMaoObra: 66666 } },
    },
  };

  const dez = resolveReuniaoMetasMes(cfg, '2026-12');
  assert.equal(dez.mes, '2026-12');
  assert.equal(dez.mesOrigem, '2026-12');
  assert.equal(dez.propria, true);
  assert.equal(dez.eyebrow, 'MÊS VIGENTE');
  assert.equal(dez.heading, 'Metas de Dezembro de 2026');
  assert.equal(dez.subtitle, null);
  assert.equal(dez.metasPorConsultor['lazaro victor'].metaPecas, 60000);
  assert.equal(dez.metasPorTecnico.marcos.metaPecas, 25000);

  const nov = resolveReuniaoMetasMes(cfg, '2026-11');
  assert.equal(nov.mes, '2026-11');
  assert.equal(nov.mesOrigem, '2026-11');
  assert.equal(nov.propria, true);
  assert.equal(nov.eyebrow, 'MÊS VIGENTE');
  assert.equal(nov.heading, 'Metas de Novembro de 2026');
  assert.equal(nov.subtitle, null);
  assert.equal(nov.metasPorConsultor['lazaro victor'].metaPecas, 50000);
  assert.equal(nov.metasPorTecnico.marcos.metaPecas, 20000);
});

test('resolveReuniaoMetasMes herda somente mês anterior quando o selecionado não tem meta própria', () => {
  const cfg = defaultComissoesConfig();
  cfg.metasPorMes = {
    '2026-11': {
      metasPorConsultor: { 'lazaro victor': { metaPecas: 50000, metaMaoObra: 12000 } },
      metasPorTecnico: { marcos: { metaPecas: 20000, metaMaoObra: 8000 } },
    },
    '2027-01': {
      metasPorConsultor: { 'lazaro victor': { metaPecas: 99999, metaMaoObra: 88888 } },
      metasPorTecnico: { marcos: { metaPecas: 77777, metaMaoObra: 66666 } },
    },
  };

  const dez = resolveReuniaoMetasMes(cfg, '2026-12');
  assert.equal(dez.mes, '2026-12');
  assert.equal(dez.mesOrigem, '2026-11');
  assert.equal(dez.propria, false);
  assert.equal(dez.eyebrow, 'MÊS VIGENTE');
  assert.equal(dez.heading, 'Metas de Dezembro de 2026');
  assert.equal(
    dez.subtitle,
    'Usando as metas vigentes de Novembro de 2026 (Gestor > Comissões, Bonificações e Metas).'
  );
  assert.equal(dez.metasPorConsultor['lazaro victor'].metaPecas, 50000);

  // Nunca herda de mês futuro (2026-11 / 2027-01) quando seleciona 2026-10.
  const out = resolveReuniaoMetasMes(cfg, '2026-10');
  assert.equal(out.mes, '2026-10');
  assert.equal(out.mesOrigem, null);
  assert.equal(out.propria, false);
  assert.equal(out.eyebrow, 'MÊS VIGENTE');
  assert.equal(out.heading, 'Metas de Outubro de 2026');
  assert.equal(
    out.subtitle,
    'Usando as metas vigentes cadastradas em Comissões, Bonificações e Metas.'
  );
});
