import assert from 'node:assert/strict';
import {
  CRF_LABOR_NOTICE,
  collapseCrfModelsForSelector,
  crfSelectorValue,
  findCrfDisplacementModels,
  getCrfDisplacementLabel,
} from '../src/utils/crfDisplacement.ts';

const models = [
  { id: 1, name: 'POP 110i' },
  { id: 29, name: 'CRF 250F' },
  { id: 30, name: 'CRF 300F' },
  { id: 31, name: 'TRX 420' },
  { id: 32, name: 'CRF 450' },
  { id: 40, name: 'CRF 1100 Africa Twin' },
];

assert.deepEqual(
  findCrfDisplacementModels(models).map((m) => getCrfDisplacementLabel(m.name)),
  ['250F', '300F', '450'],
);
assert.equal(getCrfDisplacementLabel('CRF 1100 Africa Twin'), null);
assert.deepEqual(
  collapseCrfModelsForSelector(models).map((m) => m.name),
  ['POP 110i', 'CRF', 'TRX 420', 'CRF 1100 Africa Twin'],
);
assert.equal(collapseCrfModelsForSelector(models)[1].id, 29);
assert.equal(crfSelectorValue(models, models[2]), 29);
assert.equal(crfSelectorValue(models, models[4]), 29);
assert.equal(crfSelectorValue(models, models[0]), 1);
assert.match(CRF_LABOR_NOTICE, /mão de obra é cobrada/);
console.log('crfDisplacement.test.ts ok');
