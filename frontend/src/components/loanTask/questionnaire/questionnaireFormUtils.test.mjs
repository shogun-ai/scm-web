import test from 'node:test';
import assert from 'node:assert/strict';
import { getQuestionnaireForm } from '../../../../../shared/loanQuestionnaireSchema.js';
import {
  formatDateTime, groupDigits, isFieldFilled, overallProgress, packFields, parseNumber, sectionProgress, tableLayout, tableTemplate, timeLeft,
} from './questionnaireFormUtils.js';

const individual = getQuestionnaireForm('individual');
const organization = getQuestionnaireForm('organization');
const section = (form, id) => form.sections.find(item => item.id === id);
const table = (form, key) => form.sections.flatMap(item => item.fields).find(field => field.key === key);

test('money grouping is display-only and parses back to the same number', () => {
  assert.equal(groupDigits('12500000'), '12 500 000');
  assert.equal(groupDigits(1234.5), '1 234.5');
  assert.equal(groupDigits('-8000000'), '-8 000 000');
  assert.equal(groupDigits('abc'), 'abc');
  assert.equal(parseNumber(groupDigits('987654321')), 987654321);
});

test('every visible row is packed to exactly 12 columns on wide screens', () => {
  for (const form of [individual, organization]) {
    for (const item of form.sections) {
      const spans = packFields(item.fields, {});
      let used = 0;
      for (const field of item.fields) {
        const cls = spans[field.key];
        if (!cls) continue;
        const units = Number(/lg:col-span-(\d+)/.exec(cls)[1]);
        assert.ok(units >= 1 && units <= 12, `${item.id}.${field.key}`);
        if (used + units > 12) { assert.equal(used, 12, `${item.id}: row before ${field.key} is not full`); used = 0; }
        used += units;
        if (used === 12) used = 0;
      }
      assert.equal(used, 0, `${item.id}: last row is not full`);
    }
  }
});

test('conditional fields join the row only when visible', () => {
  const loan = section(individual, 'loan');
  assert.equal(packFields(loan.fields, {}).bankNameOther, undefined);
  assert.match(packFields(loan.fields, { bankName: 'other' }).bankNameOther, /lg:col-span-\d+/);
});

test('education is one compact line per school; wide tables fall back to cards', () => {
  const education = table(individual, 'educationHistory');
  assert.equal(tableLayout(education), 'rows');
  assert.equal(tableTemplate(education).split(' ').length, 5); // school | start | end | profession | degree ("other" companions sit below)
  assert.equal(tableLayout(table(individual, 'collaterals')), 'cards');
  assert.equal(tableLayout(table(organization, 'financials')), 'cards');
  assert.equal(tableLayout(table(individual, 'contactPersons')), 'rows');
});

test('section progress counts fillable fields only and reports errors', () => {
  const personal = section(individual, 'personal');
  const empty = sectionProgress(personal, {});
  assert.equal(empty.state, 'empty');
  assert.ok(empty.missingRequired >= 3);
  const some = sectionProgress(personal, { firstName: 'Болд', addressSources: { idCard: 'x' } }, { regNo: 'bad' });
  assert.equal(some.filled, 1);
  assert.equal(some.state, 'error');
  assert.equal(isFieldFilled({ type: 'option_text' }, {}), false);
  assert.equal(isFieldFilled({ type: 'table' }, [{}, { auto: true }]), false);
  const overall = overallProgress(individual.sections, { firstName: 'Болд' });
  assert.ok(overall.total > 20 && overall.filled === 1 && overall.percent >= 0);
});

test('link countdown and locale-independent dates', () => {
  const now = Date.parse('2026-12-15T00:00:00Z');
  assert.equal(timeLeft('2026-12-17T03:30:00Z', now).label, '2 хоног 3 цаг үлдсэн');
  assert.equal(timeLeft('2026-12-15T02:00:00Z', now).urgent, true);
  assert.equal(timeLeft('2026-12-14T00:00:00Z', now).ms, 0);
  assert.equal(timeLeft(null, now), null);
  assert.match(formatDateTime('2026-12-18T03:43:00Z'), /^2026\.12\.1[89] \d{2}:\d{2}$/);
  assert.equal(formatDateTime(''), '');
});

import { validateQuestionnaire } from '../../../../../shared/loanQuestionnaireSchema.js';
import { MONEY_COMMA_ERROR, cleanMoney, cleanPayloadMoney, isCleanNumber, meaningfulValue, moneyIssues, retryDelay, sanitizeDraft } from './questionnaireFormUtils.js';

const fieldsOf = form => form.sections.flatMap(item => item.fields);
const draftValidate = payload => validateQuestionnaire('individual', payload, { final: false, system: {} });

test('money: only clean numeric input is normalized; commas/exponents are flagged, never rewritten', () => {
  assert.equal(cleanMoney('12 500 000 ₮'), '12500000');
  assert.equal(cleanMoney('1500000.50'), '1500000.50');
  assert.equal(cleanMoney('1,5'), '1,5');
  assert.equal(cleanMoney('1e5'), '1e5');
  assert.equal(isCleanNumber('3 500 000'), true);
  assert.equal(isCleanNumber('1,500'), false);
  const fields = fieldsOf(individual);
  const issues = moneyIssues(fields, { incomeBorrower: '1,5', incomeOther: '200 000', collaterals: [{ type: 'vehicle', valuation: '2,000,000' }] });
  assert.deepEqual(issues, { incomeBorrower: MONEY_COMMA_ERROR, 'collaterals.0.valuation': MONEY_COMMA_ERROR });
  const payload = cleanPayloadMoney(fields, { incomeOther: '200 000 ₮', collaterals: [{ valuation: '5 000 000' }], firstName: 'Болд' });
  assert.deepEqual(payload, { incomeOther: '200000', collaterals: [{ valuation: '5000000' }], firstName: 'Болд' });
});

test('draft sanitization: one invalid field falls back to the last saved value and the rest still saves', () => {
  const saved = { email: 'old@example.mn', firstName: 'Болд' };
  const result = sanitizeDraft({ email: 'not-an-email', firstName: 'Бат', phone: '99112233' }, saved, draftValidate);
  assert.equal(result.ok, true);
  assert.deepEqual(result.replaced, ['email']);
  assert.deepEqual(result.payload, { email: 'old@example.mn', firstName: 'Бат', phone: '99112233' });
  // never saved before -> the bad value is left out
  const fresh = sanitizeDraft({ email: 'bad', firstName: 'Бат' }, {}, draftValidate);
  assert.deepEqual(fresh.payload, { firstName: 'Бат' });
  // table cell: only that cell falls back
  const table = sanitizeDraft({ educationHistory: [{ school: 'МУИС', startMonth: '2012-09', endMonth: '2008-06' }] }, { educationHistory: [{ school: 'x', endMonth: '2016-06' }] }, draftValidate);
  assert.equal(table.ok, true);
  assert.deepEqual(table.payload.educationHistory, [{ school: 'МУИС', startMonth: '2012-09', endMonth: '2016-06' }]);
  // extra client issues (money comma) are treated the same way
  const money = sanitizeDraft({ incomeBorrower: '1,5', firstName: 'Бат' }, { incomeBorrower: 900000 }, draftValidate, { incomeBorrower: MONEY_COMMA_ERROR });
  assert.equal(money.payload.incomeBorrower, 900000);
  // a whole-form error cannot be repaired
  assert.equal(sanitizeDraft({ a: 1 }, {}, () => ({ ok: false, errors: { _form: 'too big' } })).ok, false);
});

test('flag comparison ignores formatting and empty rows; retry delay honours Retry-After', () => {
  assert.equal(meaningfulValue('3 500 000'), 3500000);
  assert.deepEqual(meaningfulValue([{}, { name: 'A', auto: true }]), [{ name: 'A' }]);
  assert.equal(meaningfulValue([{}]), undefined);
  assert.equal(meaningfulValue(''), undefined);
  assert.equal(retryDelay('120'), 120000);
  assert.equal(retryDelay(undefined), 45000);
  assert.equal(retryDelay('abc', 30000), 30000);
});
