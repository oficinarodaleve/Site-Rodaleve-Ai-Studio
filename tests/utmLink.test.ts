import test from 'node:test';
import assert from 'node:assert/strict';
import {
  UTM_BASE_URL,
  UTM_DEFAULT_PARAMS,
  UTM_PRESETS,
  buildUtmLink,
  normalizeUtmValue,
} from '../src/utils/utmLink.ts';

test('normalizeUtmValue converte para minúsculas, remove pontas e troca espaços por hífen', () => {
  assert.equal(normalizeUtmValue('  Instagram  '), 'instagram');
  assert.equal(normalizeUtmValue('Story Promo'), 'story-promo');
  assert.equal(normalizeUtmValue('Revisao   Pop   110i'), 'revisao-pop-110i');
  assert.equal(normalizeUtmValue('   '), '');
  assert.equal(normalizeUtmValue(''), '');
});

test('buildUtmLink gera link padrão inicial instagram/bio/perfil', () => {
  assert.deepEqual(UTM_DEFAULT_PARAMS, {
    source: 'instagram',
    medium: 'bio',
    campaign: 'perfil',
  });
  assert.equal(
    buildUtmLink(UTM_DEFAULT_PARAMS),
    `${UTM_BASE_URL}?utm_source=instagram&utm_medium=bio&utm_campaign=perfil`
  );
});

test('buildUtmLink atende todos os 5 atalhos rápidos', () => {
  const byLabel = new Map(UTM_PRESETS.map((p) => [p.label, buildUtmLink(p)]));
  assert.equal(
    byLabel.get('Instagram bio'),
    'https://oficina.rodaleve.com.br/?utm_source=instagram&utm_medium=bio&utm_campaign=perfil'
  );
  assert.equal(
    byLabel.get('Instagram story'),
    'https://oficina.rodaleve.com.br/?utm_source=instagram&utm_medium=story&utm_campaign=story'
  );
  assert.equal(
    byLabel.get('Facebook'),
    'https://oficina.rodaleve.com.br/?utm_source=facebook&utm_medium=social&utm_campaign=perfil'
  );
  assert.equal(
    byLabel.get('Google'),
    'https://oficina.rodaleve.com.br/?utm_source=google&utm_medium=cpc&utm_campaign=busca'
  );
  assert.equal(
    byLabel.get('WhatsApp'),
    'https://oficina.rodaleve.com.br/?utm_source=whatsapp&utm_medium=mensagem&utm_campaign=atendimento'
  );
});

test('buildUtmLink faz URL-encode e omite parâmetros vazios', () => {
  assert.equal(
    buildUtmLink({
      source: 'Google Ads',
      medium: '   ',
      campaign: 'Revisão & Óleo #1',
    }),
    'https://oficina.rodaleve.com.br/?utm_source=google-ads&utm_campaign=revis%C3%A3o-%26-%C3%B3leo-%231'
  );

  assert.equal(
    buildUtmLink({ source: 'instagram', medium: 'bio/link', campaign: '' }),
    'https://oficina.rodaleve.com.br/?utm_source=instagram&utm_medium=bio%2Flink'
  );

  assert.equal(
    buildUtmLink({ source: '', medium: '   ', campaign: '' }),
    'https://oficina.rodaleve.com.br/'
  );
});
