import test from 'node:test';
import assert from 'node:assert/strict';
import { ORG_EXTRACTIONS, ORG_FILE_FIELDS, mergeOrgBasics, mergeOrgExtraction, orgGovernanceSchema, orgLicenseSchema, orgResolutionSchema } from './orgIntake.js';

// Strict OpenAI json_schema rules: additionalProperties false and every property listed in required (recursively).
const assertStrict = (schema, path = 'root') => {
  if (schema?.type === 'object') {
    assert.equal(schema.additionalProperties, false, path);
    assert.deepEqual([...schema.required].sort(), Object.keys(schema.properties).sort(), path);
    for (const [key, value] of Object.entries(schema.properties)) assertStrict(value, `${path}.${key}`);
  }
  if (schema?.type === 'array') assertStrict(schema.items, `${path}[]`);
};

test('org extraction schemas are strict and cover the documented files', () => {
  for (const schema of [orgGovernanceSchema, orgLicenseSchema, orgResolutionSchema]) assertStrict(schema);
  assert.deepEqual(ORG_EXTRACTIONS.map(item => item.slot), ['governance', 'license', 'resolution']);
  for (const item of ORG_EXTRACTIONS) for (const field of item.fields) assert.ok(ORG_FILE_FIELDS.includes(field), field);
});

const governance = {
  ceoName: 'Дорж', chiefAccountantName: 'Сарнай', employeeCount: 24, activities: ['Худалдаа', ' ', 'Агуулах'],
  shareholders: [{ name: 'Дорж', regNo: 'УБ80010112', citizenship: 'Монгол', shares: 600, percent: 60 }, { name: 'Бат', regNo: '', citizenship: '', shares: 0, percent: 40 }, { name: '', regNo: '', citizenship: '', shares: 0, percent: 0 }],
  boardMembers: [{ name: 'Дорж', role: 'Дарга' }], beneficialOwners: [{ name: 'Дорж', regNo: 'УБ80010112', percent: 60 }],
};

test('merge: governance fills only empty values and never overwrites what is stored', () => {
  const merged = mergeOrgExtraction({ org: { orgName: 'X', ceoName: 'Хуучин захирал', shareholders: [{ name: 'Хадгалсан', percent: 100 }] } }, 'governance', governance);
  assert.equal(merged.org.ceoName, 'Хуучин захирал'); assert.deepEqual(merged.org.shareholders, [{ name: 'Хадгалсан', percent: 100 }]);
  assert.equal(merged.org.chiefAccountantName, 'Сарнай'); assert.equal(merged.org.employeeCount, 24); assert.deepEqual(merged.org.activities, ['Худалдаа', 'Агуулах']);
  assert.deepEqual(merged.org.boardMembers, [{ name: 'Дорж', role: 'Дарга' }]);
  const fresh = mergeOrgExtraction({}, 'governance', governance);
  assert.deepEqual(fresh.org.shareholders, [{ name: 'Дорж', regNo: 'УБ80010112', citizenship: 'Монгол', shares: 600, percent: 60 }, { name: 'Бат', percent: 40 }], 'empty rows and zero values dropped');
  assert.deepEqual(fresh.org.beneficialOwners, [{ name: 'Дорж', regNo: 'УБ80010112', percent: 60 }]);
});

test('merge: license and board resolution keep existing values, validate dates and cap lists', () => {
  const license = mergeOrgExtraction({ org: { license: { number: 'OLD' } } }, 'license', { licenseNumber: 'NEW', licenseType: 'Хүнс', issuer: 'ХАХЯ', issueDate: '2025-01-01', expiryDate: 'вчера' });
  assert.deepEqual(license.org.license, { number: 'OLD', type: 'Хүнс', issuer: 'ХАХЯ', issueDate: '2025-01-01' });
  const resolution = mergeOrgExtraction({}, 'resolution', { decisionDate: '2026-11-20', decisionNumber: '12', approvedAmount: 80000000, purpose: 'Эргэлт', signers: [{ name: 'Дорж', role: 'Дарга' }] });
  assert.equal(resolution.org.boardResolution.approvedAmount, 80000000); assert.equal(resolution.org.boardResolution.decisionDate, '2026-11-20'); assert.equal(resolution.org.boardResolution.signers.length, 1);
  const many = mergeOrgExtraction({}, 'governance', { ...governance, shareholders: Array.from({ length: 50 }, (_, index) => ({ name: `N${index}`, regNo: '', citizenship: '', shares: 0, percent: 1 })) });
  assert.equal(many.org.shareholders.length, 20);
  const bad = mergeOrgExtraction({}, 'resolution', { decisionDate: 'x', decisionNumber: '', approvedAmount: -5, purpose: '', signers: [] });
  assert.equal(bad.org?.boardResolution, undefined);
});

test('merge: null/odd results, unknown slots and the original object are untouched', () => {
  const source = { org: { orgName: 'X' }, borrower: { firstName: 'А' } };
  const snapshot = JSON.stringify(source);
  for (const result of [null, undefined, 'x', 5, []]) assert.deepEqual(mergeOrgExtraction(source, 'governance', result), source);
  assert.deepEqual(mergeOrgExtraction(source, 'nope', governance), source);
  mergeOrgExtraction(source, 'governance', governance); mergeOrgBasics(source, { ceoName: 'Б' });
  assert.equal(JSON.stringify(source), snapshot);
  assert.deepEqual(mergeOrgExtraction(null, 'license', { licenseNumber: 'A' }).org.license, { number: 'A' });
  assert.deepEqual(mergeOrgExtraction(undefined, 'governance', null), {});
});

test('basics: certificate number, CEO and owner are stored without overwriting', () => {
  const merged = mergeOrgBasics({ org: { orgName: 'X', ceoName: 'Хадгалсан' } }, { certificateNumber: '9011001234', ceoName: 'Шинэ', ownerName: 'Эзэн', registrationAuthority: 'УБЕГ' });
  assert.deepEqual(merged.org, { orgName: 'X', ceoName: 'Хадгалсан', certificateNumber: '9011001234', ownerName: 'Эзэн', registrationAuthority: 'УБЕГ' });
  assert.deepEqual(mergeOrgBasics({ org: { orgName: 'X' } }, null), { org: { orgName: 'X' } });
});
