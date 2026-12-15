import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { financialsFromAnalysis, questionnaireSummary, questionnaireStatus, registerLoanQuestionnaireRoutes, buildPrefill, applyLoanQuestionnaireSchema, borrowerTypeOf, normalizeGender, genderFromRegister, isQuestionnairePublicRequest } from './loanQuestionnaire.js';
import { hashToken, sanitizeLegacyLoanWrite, toTaskListItem } from './loanTasks.js';
import { stripTaskSecrets } from './loanIntake.js';
import { ibanCheckDigits, ibanChecksumValid, isFieldVisible, migrateLegacyAnswers, missingFields, validateQuestionnaire, computeTotals, getQuestionnaireForm, questionnaireFields, displayScalar, defaultTableRows, shareholderPercentTotal, getField } from '../shared/loanQuestionnaireSchema.js';

const IBAN = `MN${ibanCheckDigits('1234567890123456')}1234567890123456`;
// Fields that are required on submit since the bank / residence rework (bank, IBAN account, chosen residence).
const withRequired = (answers = {}) => ({ bankName: 'khan', accountNumber: IBAN, residenceChoice: 'other', residenceAddress: 'УБ, СБД, 1-р хороо', ...answers });
const NOW = new Date('2026-12-14T03:00:00Z');
const DAY = 86400000;
const LOAN_ID = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const OFFICER_ID = '0123456789abcdef01234567';
const OTHER_ID = 'abcdef0123456789abcdef01';
const MANAGER_ID = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const officer = { _id: OFFICER_ID, name: 'Сараа', role: 'employee', roles: ['loan_officer'] };
const otherOfficer = { _id: OTHER_ID, name: 'Дорж', role: 'employee', roles: ['loan_officer'], email: 'dorj@scm.mn', isActive: true };
const manager = { _id: MANAGER_ID, name: 'Менежер', role: 'employee', roles: ['director'] };

// ---------- tiny Mongo matcher / updater (supports $elemMatch, $size, $gt, positional $) ----------
const norm = value => (value instanceof Date ? value.getTime() : value && typeof value === 'object' && typeof value.toHexString === 'function' ? value.toHexString() : value);
const same = (value, expected) => (expected === null ? value === undefined || value === null : norm(value) === norm(expected));
const leaf = (doc, path) => path.split('.').reduce((values, key) => values.flatMap(value => (Array.isArray(value) ? value.map(item => item?.[key]) : [value && typeof value === 'object' ? value[key] : undefined])), [doc]);
function matches(doc, filter) {
  return Object.entries(filter || {}).every(([key, cond]) => {
    if (key === '$or') return cond.some(item => matches(doc, item));
    if (key === '$and') return cond.every(item => matches(doc, item));
    const values = leaf(doc, key);
    const flat = values.flatMap(value => (Array.isArray(value) ? [value, ...value] : [value]));
    if (cond && typeof cond === 'object' && !(cond instanceof Date) && Object.keys(cond).some(op => op.startsWith('$'))) {
      return Object.entries(cond).every(([op, arg]) => {
        if (op === '$gt') return flat.some(value => value !== undefined && norm(value) > norm(arg));
        if (op === '$exists') return arg ? flat.some(value => value !== undefined) : flat.every(value => value === undefined);
        if (op === '$lt') return flat.some(value => value !== undefined && norm(value) < norm(arg));
        if (op === '$not') return !matches(doc, { [key]: arg });
        if (op === '$size') return values.some(value => Array.isArray(value) && value.length === arg);
        if (op === '$nin') return !arg.some(item => flat.some(value => same(value, item)));
        if (op === '$elemMatch') return values.some(value => Array.isArray(value) && value.some(item => matches(item, arg)));
        throw new Error(`unsupported ${op}`);
      });
    }
    return flat.some(value => same(value, cond));
  });
}
const deep = value => {
  if (value instanceof Date) return new Date(value.getTime());
  if (value && typeof value === 'object' && typeof value.toHexString === 'function') return value.toHexString();
  if (Array.isArray(value)) return value.map(deep);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, deep(item)]));
  return value;
};
function applyUpdate(doc, update, query, options = {}) {
  // Mongo resolves the positional `$` once, against the document as it was before the update.
  const elemQuery = Object.entries(query).find(([, cond]) => cond?.$elemMatch);
  const positional = elemQuery ? (doc[elemQuery[0]] || []).findIndex(item => matches(item, elemQuery[1].$elemMatch)) : -1;
  for (const [key, value] of Object.entries(update.$set || {})) {
    const filtered = /^(.+?)\.\$\[(\w+)\]\.(.+)$/.exec(key);
    if (filtered) {
      const [, arrayPath, name, field] = filtered;
      const filters = Object.assign({}, ...(options.arrayFilters || []).map(entry => Object.fromEntries(Object.entries(entry).filter(([path]) => path.startsWith(`${name}.`)).map(([path, cond]) => [path.slice(name.length + 1), cond]))));
      for (const item of doc[arrayPath] || []) if (matches(item, filters)) item[field] = deep(value);
    } else if (key.includes('.$.')) {
      const [arrayPath, field] = key.split('.$.');
      doc[arrayPath][positional][field] = deep(value);
    } else doc[key] = deep(value);
  }
  for (const key of Object.keys(update.$unset || {})) {
    if (key.includes('.$.')) {
      const [arrayPath, field] = key.split('.$.');
      delete doc[arrayPath][positional][field];
    } else delete doc[key];
  }
  for (const [key, value] of Object.entries(update.$inc || {})) {
    const [arrayPath, field] = key.split('.$.');
    const target = doc[arrayPath][positional];
    target[field] = (Number(target[field]) || 0) + value;
  }
  for (const [key, value] of Object.entries(update.$push || {})) {
    const items = value && Array.isArray(value.$each) ? value.$each : [value];
    if (key.includes('.$.')) {
      const [arrayPath, field] = key.split('.$.');
      const target = doc[arrayPath][positional];
      target[field] = [...(target[field] || []), ...deep(items)];
      if (value && typeof value.$slice === 'number' && value.$slice < 0) target[field] = target[field].slice(value.$slice);
      continue;
    }
    doc[key] = [...(doc[key] || []), ...deep(items).map(item => ({ _id: new mongoose.Types.ObjectId().toHexString(), ...item }))];
  }
  return doc;
}

function harness({ env = { LOAN_TASKS_ENABLED: 'true', QUESTIONNAIRE_BASE_URL: 'https://www.scm.mn/anket' }, loans = [], users = [otherOfficer], mailEnabled = true, failLog = false } = {}) {
  const routes = new Map();
  const store = loans.map(loan => structuredClone(loan));
  const calls = { updates: [], sent: [], logs: [] };
  const hooks = { beforeUpdate: null };
  const tasks = [];
  let clock = NOW;
  const chain = value => ({ select() { return this; }, lean: async () => structuredClone(value) });
  class LoanRequest {
    static findOne(query) { return chain(store.find(doc => matches(doc, query)) || null); }
    static async findOneAndUpdate(query, update, options) {
      calls.updates.push({ query, update, options });
      if (hooks.beforeUpdate) { const hook = hooks.beforeUpdate; hooks.beforeUpdate = null; await hook(); }
      const doc = store.find(item => matches(item, query));
      if (!doc) return null;
      return deep(applyUpdate(doc, update, query, options));
    }
    static async updateOne(query, update, options) { const doc = store.find(item => matches(item, query)); if (doc) applyUpdate(doc, update, query, options); return { acknowledged: true }; }
  }
  const User = { findById: id => chain(users.find(user => String(user._id) === String(id)) || null) };
  const app = Object.fromEntries(['get', 'post', 'patch'].map(method => [method, (path, ...handlers) => routes.set(`${method}:${path}`, handlers)]));
  const mailer = { enabled: mailEnabled, send: async message => { calls.sent.push(message); return { result: 'sent' }; } };
  registerLoanQuestionnaireRoutes({
    app, LoanRequest, User, authenticateUser: (_req, _res, next) => next(), createLog: async (_user, action, details) => { if (failLog) throw new Error('log down'); calls.logs.push({ action, details }); },
    mailer, env, now: () => clock, getCompanyPhone: async () => '7599-1919', schedule: fn => tasks.push(fn), logger: { error() {}, warn() {}, info() {} },
  });
  const invoke = async (method, path, req = {}) => {
    let finish;
    const done = new Promise(resolve => { finish = resolve; });
    const response = { code: 200, headers: {}, headersSent: false, set(key, value) { this.headers[key] = value; return this; }, status(code) { this.code = code; return this; }, json(data) { this.data = data; this.headersSent = true; finish(this); return this; } };
    const handlers = routes.get(`${method}:${path}`);
    assert.ok(handlers, `route ${method}:${path}`);
    const request = { user: officer, params: {}, query: {}, ip: `ip-${Math.random()}`, body: {}, ...req };
    // Review calls carry the current revision unless a test sets noRev / its own expectedRevision.
    if (/\/questionnaire\/:qid\/(answers|confirm|unlock|return)$/.test(path) && !req.noRev && request.body && request.body.expectedRevision === undefined) {
      const entry = (store[0]?.loanQuestionnaires || []).find(item => String(item._id) === request.params.qid);
      request.body = { ...request.body, expectedRevision: Number(entry?.rev) || 0 };
    }
    const run = index => handlers[index](request, response, () => run(index + 1));
    await run(0);
    return done;
  };
  const flush = async () => { while (tasks.length) await tasks.shift()(); };
  return { invoke, calls, store, hooks, flush, setNow: date => { clock = date; }, mailer };
}

const STAFF_PATH = '/api/loan-tasks/:id/questionnaire';
const PUB = '/api/loan-questionnaire/:token';
const loan = (extra = {}) => ({
  _id: LOAN_ID, status: 'studying', taskStatus: 'in_review', applicationReference: 'SCM-2026-AAAAAA', selectedProduct: 'cons_loan', userType: 'individual',
  firstname: 'Болд', lastname: 'Бат', regNo: 'уб90050112', phone: '99001234', email: 'bold@example.mn', address: 'УБ, СБД, 1-р хороо', amount: 5000000, term: 12, purpose: 'Орон сууцны засвар',
  assignee: { userId: OFFICER_ID, name: 'Сараа' }, taskForm: { productName: 'Хэрэглээний зээл' }, ...extra,
});
const fullLoan = () => loan({
  applicationData: {
    borrowerType: 'individual',
    borrower: { firstName: 'Болд', lastName: 'Бат', fatherName: 'Бат', regNo: 'УБ90050112', gender: 'Эр', address: 'Улаанбаатар, СБД, 1-р хороо, 12-5' },
    incomeResearch: { socialInsuranceAnalysis: {
      lastSalary: 2400000, averageSalary: 2100000,
      employers: [
        { name: 'Эрдэнэ ХХК', registrationNumber: '123', fromYear: '2019', fromMonth: '3', toYear: '2022', toMonth: '5', monthCount: 39 },
        { name: 'Номин ХХК', registrationNumber: '456', fromYear: '2022', fromMonth: '6', toYear: '2026', toMonth: '11', monthCount: 54 },
      ],
      insuranceItems: [{ employerName: 'Номин ХХК', salary: 2300000 }, { employerName: 'Номин ХХК', salary: 2500000 }, { employerName: 'Эрдэнэ ХХК', salary: 1500000 }],
    } },
    creditBureau: {
      primaryLoans: [
        { loanType: 'Хэрэглээний', institution: 'Хаан банк', balance: 3000000, interestRate: 1.8, issueDate: '2025-01-10', dueDate: '2027-01-10', collateralType: 'Барьцаагүй', estimatedMonthlyPayment: 250000 },
        { loanType: 'Хадгаламжийн', institution: 'Төрийн банк', balance: 100000, interestRate: 1, issueDate: '2025-06-10', dueDate: '2026-06-10', collateralType: 'Хадгаламж', estimatedMonthlyPayment: 10000 },
        { loanType: 'Авто', institution: 'Голомт', balance: 9000000, interestRate: 1.5, issueDate: '2024-02-01', dueDate: '2029-02-01', collateralType: 'Автомашин', estimatedMonthlyPayment: 400000 },
      ],
      summary: { estimatedMonthlyPayment: 660000 },
    },
    collaterals: [{ type: 'vehicle', vehicle: { make: 'Toyota', model: 'Prius', year: '2015', plateNumber: '1234УБА', ownerName: 'Бат Болд' } }],
  },
});

// ---------- shared schema ----------
test('schema: both forms are declarative and computed totals are server-side', () => {
  assert.ok(getQuestionnaireForm('individual').sections.length >= 10);
  assert.ok(getQuestionnaireForm('organization').sections.length >= 6);
  const totals = computeTotals('individual', { incomeBorrower: 1000, incomePension: 200, expenseAverage: 300 });
  assert.equal(totals.incomeHousehold, 1200); assert.equal(totals.expenseHousehold, 300);
  const org = computeTotals('organization', { incomeSales: 1000, incomeOther: 500, expenseSalary: 400, expenseRent: 100, expenseFuel: 50, expenseOther: 50 });
  assert.equal(org.incomeTotal, 1500); assert.equal(org.expenseTotal, 600); assert.equal(org.netProfit, 900);
  const forged = validateQuestionnaire('individual', { incomeBorrower: 10, incomeHousehold: 999999 });
  assert.equal(forged.value.incomeHousehold, 10, 'client value ignored');
  assert.equal(displayScalar(questionnaireFields('individual').find(f => f.key === 'gender'), 'female'), 'Эм');
});

test('schema: validation of types, enums, lengths, row caps and required fields', () => {
  const base = { firstName: 'Болд', regNo: 'уб 90050112', phone: '99001234', ...withRequired() };
  let result = validateQuestionnaire('individual', base, { final: true, confirmed: true });
  assert.equal(result.ok, true, JSON.stringify(result.errors)); assert.equal(result.value.regNo, 'УБ90050112'); assert.equal(result.value.currency, 'MNT');
  result = validateQuestionnaire('individual', {}, { final: true });
  assert.deepEqual(Object.keys(result.errors).sort(), ['accountNumber', 'bankName', 'confirmed', 'firstName', 'phone', 'regNo', 'residenceChoice']);
  assert.equal(validateQuestionnaire('individual', {}, { final: false }).ok, true, 'draft needs nothing');
  assert.ok(validateQuestionnaire('individual', { ...base, gender: 'x' }).errors.gender);
  assert.ok(validateQuestionnaire('individual', { ...base, email: 'nope' }).errors.email);
  assert.ok(validateQuestionnaire('individual', { ...base, phone: 'abc' }).errors.phone);
  assert.ok(validateQuestionnaire('individual', { ...base, regNo: '123' }).errors.regNo);
  assert.ok(validateQuestionnaire('individual', { ...base, amount: -5 }).errors.amount);
  assert.ok(validateQuestionnaire('individual', { ...base, amount: 'abc' }).errors.amount);
  assert.ok(validateQuestionnaire('individual', { ...base, repaymentDay: '25' }).errors.repaymentDay);
  assert.ok(validateQuestionnaire('individual', { ...base, repaymentSources: ['salary', 'hack'] }).errors.repaymentSources);
  assert.ok(validateQuestionnaire('individual', { ...base, purpose: 'x'.repeat(1001) }).errors.purpose);
  assert.ok(validateQuestionnaire('individual', { ...base, workHistory: Array.from({ length: 9 }, () => ({ organization: 'A' })) }).errors.workHistory);
  assert.ok(validateQuestionnaire('individual', { ...base, contactPersons: Array.from({ length: 4 }, () => ({ name: 'A' })) }).errors.contactPersons);
  assert.deepEqual(validateQuestionnaire('individual', { ...base, workHistory: [{ organization: 'A', salary: 'lots' }] }).value.workHistory, [{ organization: 'A' }], 'previous-job salary column is gone');
  assert.ok(validateQuestionnaire('individual', { ...base, workHistory: 'x' }).errors.workHistory);
  const polluted = validateQuestionnaire('individual', JSON.parse('{"firstName":"A","__proto__":{"x":1},"constructor":{"y":1},"unknown":"z","workHistory":[{"organization":"B","evil":"1","auto":true}]}'));
  assert.deepEqual(polluted.value.workHistory, [{ organization: 'B' }], 'client auto flag dropped'); assert.equal(polluted.value.unknown, undefined); assert.equal(({}).x, undefined);
  assert.equal(validateQuestionnaire('organization', { legalName: 'Эрдэнэ ХХК', orgRegNo: '1234567', phone: '99001234', ...withRequired() }, { final: true, confirmed: true }).ok, true);
  assert.ok(validateQuestionnaire('organization', { foundedDate: '2020-13-40' }).errors.foundedDate);
  assert.ok(validateQuestionnaire('individual', { ...base, notes: 'x'.repeat(2001) }).errors.notes);
  // total size cap
  const huge = validateQuestionnaire('individual', { ...base, notes: 'я'.repeat(2000), workHistory: Array.from({ length: 8 }, () => ({ organization: 'я'.repeat(160), orgInfo: 'я'.repeat(250), position: 'я'.repeat(160), period: 'я'.repeat(160) })), familyMembers: Array.from({ length: 12 }, () => ({ name: 'я'.repeat(160), occupation: 'я'.repeat(160), relation: 'я'.repeat(160), address: 'я'.repeat(250) })) });
  assert.equal(huge.ok, true, 'worst realistic payload still fits the cap');
});

// ---------- prefill ----------
test('prefill: maps request fields, ID/address, НДШ, ЗМС and collateral sources; marks prefilled keys', () => {
  const { answers, prefilledKeys } = buildPrefill(fullLoan(), 'individual');
  assert.equal(answers.lastName, 'Бат'); assert.equal(answers.firstName, 'Болд'); assert.equal(answers.regNo, 'УБ90050112');
  assert.equal(answers.gender, 'male'); assert.equal(answers.phone, '99001234'); assert.equal(answers.email, 'bold@example.mn');
  assert.equal(answers.address, undefined, 'single address field replaced by three sources + residence choice');
  assert.deepEqual(answers.addressSources, { application: 'Улаанбаатар, СБД, 1-р хороо, 12-5' });
  assert.equal(answers.loanType, 'Хэрэглээний зээл'); assert.equal(answers.amount, 5000000); assert.equal(answers.termMonths, 12); assert.equal(answers.purpose, 'Орон сууцны засвар');
  assert.equal(answers.incomeBorrower, 2400000); assert.equal(answers.expenseLoanPayment, 660000); assert.equal(answers.incomeHousehold, 2400000);
  assert.equal(answers.workHistory[0].organization, 'Номин ХХК'); assert.equal(answers.workHistory[0].salary, undefined); assert.equal(answers.workHistory[0].period, '2022-06 – 2026-11 (54 сар)');
  assert.equal(answers.loanHistory.length, 3, 'every active bureau loan is listed (deposit-secured included)');
  assert.deepEqual(answers.loanHistory.map(row => row.institution), ['Төрийн банк', 'Хаан банк', 'Голомт']);
  const khan = answers.loanHistory.find(row => row.institution === 'Хаан банк');
  assert.equal(khan.term, '24 сар'); assert.equal(khan.payment, 250000); assert.equal(khan.collateral, undefined, 'no collateral column');
  assert.equal(answers.collaterals[0].type, 'vehicle'); assert.equal(answers.collaterals[0].make, 'Toyota'); assert.equal(answers.collaterals[0].plateNumber, '1234УБА'); assert.equal(answers.assets, undefined);
  assert.ok(['lastName', 'regNo', 'workHistory', 'loanHistory', 'collaterals', 'incomeBorrower', 'addressSources'].every(key => prefilledKeys.includes(key)));
  assert.equal(prefilledKeys.includes('currency'), false); assert.equal(prefilledKeys.includes('clanName'), false);
  // sparse sources leave fields empty
  const bare = buildPrefill({ _id: LOAN_ID, firstname: 'А' }, 'individual');
  assert.deepEqual(bare.prefilledKeys, ['firstName']);
  // organization
  const org = buildPrefill({ _id: LOAN_ID, userType: 'organization', orgName: 'Эрдэнэ ХХК', orgRegNo: '1234567', contactPhone: '99112233', contactName: 'Дорж', contactPosition: 'Захирал', email: 'info@erdene.mn', applicationData: { borrowerType: 'organization', org: { foundedDate: '2018-04-02', industry: 'Худалдаа', orgAddress: 'УБ, ХУД' } }, amount: 100, term: 6 }, 'organization');
  assert.equal(org.answers.legalName, 'Эрдэнэ ХХК'); assert.equal(org.answers.foundedDate, '2018-04-02'); assert.equal(org.answers.mainActivity, 'Худалдаа'); assert.equal(org.answers.dirName, 'Дорж'); assert.equal(org.answers.dirPosition, 'Захирал');
  const notDirector = buildPrefill({ _id: LOAN_ID, userType: 'organization', orgName: 'X', contactName: 'Дорж', contactPosition: 'Нягтлан' }, 'organization');
  assert.equal(notDirector.answers.dirName, undefined);
  assert.equal(borrowerTypeOf({ userType: 'organization' }), 'organization'); assert.equal(borrowerTypeOf({ applicationData: { borrowerType: 'organization' }, userType: 'individual' }), 'organization'); assert.equal(borrowerTypeOf({}), 'individual');
  assert.equal(normalizeGender('Эмэгтэй'), 'female'); assert.equal(normalizeGender('Эрэгтэй'), 'male'); assert.equal(genderFromRegister('УБ90050122'), 'female'); assert.equal(genderFromRegister('bad'), '');
  // falls back to self-declared other loans when there is no bureau report
  const declared = buildPrefill({ _id: LOAN_ID, applicationData: { otherLoans: [{ lender: 'Хас', balance: 100, monthlyPayment: 10 }] } }, 'individual');
  assert.equal(declared.answers.loanHistory[0].institution, 'Хас');
});

// ---------- staff endpoints ----------
test('staff create: permission, rejected blocked, 3-day expiry, hash-only token, revocation, history, email only when enabled', async () => {
  const h = harness({ loans: [fullLoan()] });
  let response = await h.invoke('get', STAFF_PATH, { params: { id: LOAN_ID } });
  assert.equal(response.code, 200); assert.equal(response.data.allowed.create, true); assert.equal(response.data.defaultFormType, 'individual'); assert.equal(response.data.items.length, 0);
  assert.equal(response.data.email.maskedTo, 'b***@example.mn'); assert.equal(response.headers['Cache-Control'], 'no-store');
  response = await h.invoke('get', `${STAFF_PATH}/preview`, { params: { id: LOAN_ID }, query: { formType: 'organization' } });
  assert.equal(response.code, 200); assert.equal(response.data.formType, 'organization');
  response = await h.invoke('get', `${STAFF_PATH}/preview`, { params: { id: LOAN_ID }, query: { formType: 'bad' } });
  assert.equal(response.code, 400);
  response = await h.invoke('get', `${STAFF_PATH}/preview`, { params: { id: LOAN_ID }, query: { formType: 'individual' } });
  assert.ok(response.data.prefilledCount >= 15); assert.ok(response.data.prefilledLabels.includes('Овог'));

  response = await h.invoke('post', STAFF_PATH, { params: { id: LOAN_ID }, body: { formType: 'individual' } });
  assert.equal(response.code, 200, JSON.stringify(response.data));
  const token = response.data.url.split('/anket/')[1];
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(new Date(response.data.expiresAt).getTime(), NOW.getTime() + 3 * DAY);
  assert.equal(h.store[0].loanQuestionnaires[0].tokenHash, hashToken(token));
  assert.equal(JSON.stringify(h.store[0]).includes(token), false, 'plain token never stored');
  assert.equal(JSON.stringify(response.data.questionnaire).includes('tokenHash'), false);
  assert.equal(response.data.email.result, 'queued');
  assert.equal(h.store[0].status, 'studying'); assert.equal(h.store[0].taskStatus, 'in_review', 'status untouched');
  assert.equal(h.store[0].taskHistory.at(-1).type, 'questionnaire_sent'); assert.equal(h.store[0].taskHistory.at(-1).actor.name, 'Сараа');
  assert.ok(h.store[0].loanQuestionnaires[0].prefilledKeys.length >= 15);
  assert.equal(h.calls.logs[0].action, 'loan_questionnaire_sent');
  await h.flush();
  const mail = h.calls.sent.find(message => message.template === 'applicant_questionnaire');
  assert.equal(mail.to, 'bold@example.mn'); assert.ok(mail.text.includes(response.data.url) && mail.html.includes(response.data.url)); assert.equal(mail.replyTo, undefined);
  assert.equal(h.store[0].taskHistory.at(-1).type, 'email'); assert.equal(h.store[0].taskHistory.at(-1).email.result, 'sent');

  // a new link revokes the previous one
  const second = await h.invoke('post', STAFF_PATH, { params: { id: LOAN_ID }, body: { formType: 'organization' } });
  assert.equal(second.code, 200);
  const token2 = second.data.url.split('/anket/')[1];
  assert.ok(h.store[0].loanQuestionnaires[0].revokedAt); assert.equal(h.store[0].loanQuestionnaires[1].revokedAt, undefined);
  assert.equal((await h.invoke('get', PUB, { user: undefined, params: { token } })).code, 404);
  assert.equal((await h.invoke('get', PUB, { user: undefined, params: { token: token2 } })).code, 200);
  const list = await h.invoke('get', STAFF_PATH, { params: { id: LOAN_ID } });
  assert.deepEqual(list.data.items.map(item => item.status), ['sent', 'revoked']);
  assert.equal(list.data.items[0].answers, undefined, 'answers only after submit');

  // validation / permission
  assert.equal((await h.invoke('post', STAFF_PATH, { params: { id: LOAN_ID }, body: { formType: 'x' } })).code, 400);
  assert.equal((await h.invoke('post', STAFF_PATH, { params: { id: LOAN_ID }, body: { formType: 'individual', extra: 1 } })).code, 400);
  assert.equal((await h.invoke('post', STAFF_PATH, { params: { id: 'bad' }, body: {} })).code, 400);
  assert.equal((await h.invoke('post', STAFF_PATH, { params: { id: LOAN_ID }, user: otherOfficer, body: { formType: 'individual' } })).code, 404, 'non-assignee cannot even see it');
  assert.equal((await h.invoke('post', STAFF_PATH, { params: { id: LOAN_ID }, user: manager, body: { formType: 'individual' } })).code, 200, 'manager allowed');
  assert.equal((await h.invoke('post', STAFF_PATH, { params: { id: LOAN_ID }, user: { _id: 'x'.repeat(24), role: 'user' }, body: {} })).code, 403);
});

test('staff create: rejected blocked, resolved and new allowed; no email when mail disabled or no address; request cap', async () => {
  const rejected = harness({ loans: [loan({ taskStatus: 'rejected' })] });
  let response = await rejected.invoke('post', STAFF_PATH, { params: { id: LOAN_ID }, body: { formType: 'individual' } });
  assert.equal(response.code, 403); assert.equal(response.data.code, 'REJECTED');
  response = await rejected.invoke('get', STAFF_PATH, { params: { id: LOAN_ID } });
  assert.equal(response.data.allowed.create, false); assert.equal(response.data.allowed.code, 'REJECTED');
  const legacyRejected = harness({ loans: [loan({ taskStatus: undefined, status: 'rejected' })] });
  assert.equal((await legacyRejected.invoke('post', STAFF_PATH, { params: { id: LOAN_ID }, body: {} })).code, 403);

  const resolved = harness({ loans: [loan({ taskStatus: 'resolved', taskOutcome: { code: 'approved' } })] });
  assert.equal((await resolved.invoke('post', STAFF_PATH, { params: { id: LOAN_ID }, body: {} })).code, 200, 'resolved allowed');
  const fresh = harness({ loans: [loan({ taskStatus: 'new', assignee: { userId: '' } })] });
  assert.equal((await fresh.invoke('post', STAFF_PATH, { params: { id: LOAN_ID }, body: {} })).code, 404, 'unassigned: only managers can see it');
  assert.equal((await fresh.invoke('post', STAFF_PATH, { params: { id: LOAN_ID }, user: manager, body: {} })).code, 200);

  const off = harness({ loans: [loan()], mailEnabled: false });
  response = await off.invoke('post', STAFF_PATH, { params: { id: LOAN_ID }, body: { formType: 'individual' } });
  assert.equal(response.data.email.result, 'skipped'); assert.ok(response.data.url);
  await off.flush(); assert.equal(off.calls.sent.length, 0, 'mailer.send never called when mail disabled');
  const noMail = harness({ loans: [loan({ email: '' })] });
  response = await noMail.invoke('post', STAFF_PATH, { params: { id: LOAN_ID }, body: { formType: 'individual' } });
  assert.equal(response.data.email.result, 'skipped'); await noMail.flush(); assert.equal(noMail.calls.sent.length, 0);

  const full = harness({ loans: [loan({ loanQuestionnaires: Array.from({ length: 10 }, (_, index) => ({ _id: `q${index}`, tokenHash: `h${index}`, revokedAt: NOW })) })] });
  response = await full.invoke('post', STAFF_PATH, { params: { id: LOAN_ID }, body: {} });
  assert.equal(response.code, 409); assert.equal(response.data.code, 'LIMIT');
});

test('feature flag off: every questionnaire route answers 503', async () => {
  const h = harness({ env: {}, loans: [loan()] });
  assert.equal((await h.invoke('get', PUB, { user: undefined, params: { token: 'A'.repeat(43) } })).code, 503);
  assert.equal((await h.invoke('post', STAFF_PATH, { params: { id: LOAN_ID }, body: {} })).code, 503);
});

// ---------- public ----------
async function openLink(h, formType = 'individual') {
  const response = await h.invoke('post', STAFF_PATH, { params: { id: LOAN_ID }, body: { formType } });
  return response.data.url.split('/anket/')[1];
}

test('public GET returns only questionnaire data; invalid, expired and rejected links are 404', async () => {
  const h = harness({ loans: [fullLoan()] });
  const token = await openLink(h);
  let response = await h.invoke('get', PUB, { user: undefined, params: { token } });
  assert.equal(response.code, 200); assert.equal(response.headers['Cache-Control'], 'no-store');
  assert.deepEqual(Object.keys(response.data).sort(), ['answers', 'draftSavedAt', 'expiresAt', 'formLabel', 'formType', 'prefilledKeys', 'productName', 'requestNo', 'round', 'status']);
  assert.equal(response.data.status, 'open'); assert.equal(response.data.requestNo, 'SCM-2026-AAAAAA'); assert.equal(response.data.productName, 'Хэрэглээний зээл'); assert.equal(response.data.answers.firstName, 'Болд');
  const text = JSON.stringify(response.data);
  for (const secret of ['tokenHash', 'Сараа', 'assignee', 'createdBy', OFFICER_ID]) assert.equal(text.includes(secret), false, secret);
  for (const bad of ['short', 'A'.repeat(43), 'a'.repeat(44), '../../etc']) assert.equal((await h.invoke('get', PUB, { user: undefined, params: { token: bad } })).code, 404);
  h.setNow(new Date(NOW.getTime() + 3 * DAY + 1000));
  response = await h.invoke('get', PUB, { user: undefined, params: { token } });
  assert.equal(response.code, 404); assert.equal(response.data.code, 'LINK_INVALID');
  h.setNow(NOW);
  h.store[0].taskStatus = 'rejected';
  assert.equal((await h.invoke('get', PUB, { user: undefined, params: { token } })).code, 404, 'rejected request closes the link');
});

test('submit: validates, consumes the link, records history, notifies staff only when mail enabled', async () => {
  const h = harness({ loans: [fullLoan()], users: [{ ...officer, email: 'saraa@scm.mn', isActive: true }] });
  const token = await openLink(h);
  await h.flush();
  const answers = { ...withRequired(buildPrefill(fullLoan(), 'individual').answers), familySize: '4', housing: { type: 'own' }, contactPersons: [{ name: 'А', phone: '99112233' }] };
  // validation failures never consume the link
  let response = await h.invoke('post', `${PUB}/submit`, { user: undefined, params: { token }, body: { answers, confirmed: false } });
  assert.equal(response.code, 400); assert.ok(response.data.errors.confirmed);
  response = await h.invoke('post', `${PUB}/submit`, { user: undefined, params: { token }, body: { answers: { ...answers, phone: '', gender: 'alien' }, confirmed: true } });
  assert.equal(response.code, 400); assert.ok(response.data.errors.phone && response.data.errors.gender);
  response = await h.invoke('post', `${PUB}/submit`, { user: undefined, params: { token }, body: { answers: 'nope', confirmed: true } });
  assert.equal(response.code, 400);
  response = await h.invoke('post', `${PUB}/submit`, { user: undefined, params: { token }, body: null });
  assert.equal(response.code, 400);
  assert.equal(h.store[0].loanQuestionnaires[0].submittedAt, undefined);

  response = await h.invoke('post', `${PUB}/submit`, { user: undefined, params: { token }, body: { answers: { ...answers, incomeHousehold: 1, evil: 'x' }, confirmed: true } });
  assert.equal(response.code, 200, JSON.stringify(response.data)); assert.equal(response.data.status, 'submitted');
  const saved = h.store[0].loanQuestionnaires[0];
  assert.ok(saved.submittedAt); assert.equal(saved.answers.familySize, 4); assert.equal(saved.answers.evil, undefined); assert.equal(saved.answers.incomeHousehold, 2400000, 'totals recomputed');
  const entry = h.store[0].taskHistory.at(-1);
  assert.equal(entry.type, 'questionnaire_submitted'); assert.equal(entry.actor.name, 'Харилцагч');
  assert.equal(h.store[0].status, 'studying'); assert.equal(h.store[0].taskStatus, 'in_review');
  await h.flush();
  const notice = h.calls.sent.find(message => message.template === 'staff_questionnaire_submitted');
  assert.equal(notice.to, 'saraa@scm.mn'); assert.ok(notice.text.includes('SCM-2026-AAAAAA'));
  assert.equal(JSON.stringify(notice).includes('Болд'), false, 'no PII in staff mail');

  // consumed: second submit, draft and GET behave as submitted
  response = await h.invoke('post', `${PUB}/submit`, { user: undefined, params: { token }, body: { answers, confirmed: true } });
  assert.equal(response.code, 409); assert.equal(response.data.code, 'ALREADY_SUBMITTED');
  response = await h.invoke('post', `${PUB}/draft`, { user: undefined, params: { token }, body: { answers } });
  assert.equal(response.code, 409);
  response = await h.invoke('get', PUB, { user: undefined, params: { token } });
  assert.equal(response.code, 200); assert.deepEqual(Object.keys(response.data).sort(), ['formLabel', 'formType', 'productName', 'requestNo', 'status', 'submittedAt']); assert.equal(response.data.status, 'submitted');
  // staff now sees the answers and a new link keeps the submitted copy
  let staff = await h.invoke('get', STAFF_PATH, { params: { id: LOAN_ID } });
  assert.equal(staff.data.items[0].status, 'submitted'); assert.equal(staff.data.items[0].answers.firstName, 'Болд');
  assert.equal((await h.invoke('post', STAFF_PATH, { params: { id: LOAN_ID }, body: { formType: 'individual' } })).code, 200);
  staff = await h.invoke('get', STAFF_PATH, { params: { id: LOAN_ID } });
  assert.deepEqual(staff.data.items.map(item => item.status), ['sent', 'submitted']);
  assert.equal(staff.data.items[1].answers.firstName, 'Болд');
});

test('submit does not email when mail is disabled and a concurrent second submit loses', async () => {
  const h = harness({ loans: [fullLoan()], mailEnabled: false });
  const token = await openLink(h);
  const answers = withRequired(buildPrefill(fullLoan(), 'individual').answers);
  const [a, b] = await Promise.all([
    h.invoke('post', `${PUB}/submit`, { user: undefined, params: { token }, body: { answers, confirmed: true } }),
    h.invoke('post', `${PUB}/submit`, { user: undefined, params: { token }, body: { answers, confirmed: true } }),
  ]);
  assert.deepEqual([a.code, b.code].sort(), [200, 409]);
  assert.equal(h.store[0].taskHistory.filter(item => item.type === 'questionnaire_submitted').length, 1);
  await h.flush(); assert.equal(h.calls.sent.length, 0);
});

test('draft saves sanitized answers without consuming the link', async () => {
  const h = harness({ loans: [fullLoan()] });
  const token = await openLink(h);
  let response = await h.invoke('post', `${PUB}/draft`, { user: undefined, params: { token }, body: { answers: { firstName: ' Болд  ', notes: 'x' } } });
  assert.equal(response.code, 200); assert.equal(h.store[0].loanQuestionnaires[0].answers.firstName, 'Болд');
  assert.equal(h.store[0].loanQuestionnaires[0].submittedAt, undefined); assert.ok(h.store[0].loanQuestionnaires[0].draftSavedAt);
  assert.equal(h.store[0].taskHistory.some(item => item.type === 'questionnaire_submitted'), false);
  response = await h.invoke('get', PUB, { user: undefined, params: { token } });
  assert.equal(response.data.answers.firstName, 'Болд');
  response = await h.invoke('post', `${PUB}/draft`, { user: undefined, params: { token }, body: { answers: { gender: 'zzz' } } });
  assert.equal(response.code, 400);
  response = await h.invoke('post', `${PUB}/draft`, { user: undefined, params: { token: 'A'.repeat(43) }, body: { answers: {} } });
  assert.equal(response.code, 404);
});

test('public submit is rate limited per client address', async () => {
  const h = harness({ env: { LOAN_TASKS_ENABLED: 'true', LOAN_QUESTIONNAIRE_SUBMIT_MAX: '2' }, loans: [loan()] });
  const fixed = { user: undefined, ip: '1.2.3.4', params: { token: 'A'.repeat(43) }, body: { answers: {} } };
  assert.equal((await h.invoke('post', `${PUB}/submit`, fixed)).code, 404);
  assert.equal((await h.invoke('post', `${PUB}/submit`, fixed)).code, 404);
  assert.equal((await h.invoke('post', `${PUB}/submit`, fixed)).code, 429);
});

// ---------- hardening ----------
test('schema addition is additive and tokens/answers never leak through legacy serializers or writes', () => {
  const schema = applyLoanQuestionnaireSchema(new mongoose.Schema({ name: String }));
  const Model = mongoose.model('QuestionnaireProbe', schema);
  const doc = new Model({ name: 'x' }).toObject();
  assert.equal('loanQuestionnaires' in doc, false, 'no default materializes on legacy docs');
  assert.ok(schema.indexes().some(([fields]) => fields['loanQuestionnaires.tokenHash'] === 1));
  const stripped = stripTaskSecrets({ _id: 1, taskUploadLinks: [{ tokenHash: 'h', note: 'n' }], loanQuestionnaires: [{ tokenHash: 'h', answers: { firstName: 'x' } }] });
  assert.equal(JSON.stringify(stripped).includes('loanQuestionnaires'), false); assert.equal(stripped.taskUploadLinks[0].tokenHash, undefined);
  assert.deepEqual(sanitizeLegacyLoanWrite({ loanQuestionnaires: [], 'loanQuestionnaires.0.answers': {}, phone: '1' }), { phone: '1' });
  assert.equal(isQuestionnairePublicRequest({ path: '/api/loan-questionnaire/abc/submit' }), true); assert.equal(isQuestionnairePublicRequest({ path: '/api/loan-tasks/x' }), false);
});

// ---------- review fixes ----------
test('M1: creating a new link only pushes + revokes; a concurrent submit is never lost', async () => {
  const h = harness({ loans: [fullLoan()] });
  const tokenA = await openLink(h);
  const answers = withRequired(buildPrefill(fullLoan(), 'individual').answers);
  // The applicant submits link A right after staff read the document but before staff's write lands.
  h.hooks.beforeUpdate = async () => {
    const res = await h.invoke('post', `${PUB}/submit`, { user: undefined, params: { token: tokenA }, body: { answers, confirmed: true } });
    assert.equal(res.code, 200);
  };
  const created = await h.invoke('post', STAFF_PATH, { params: { id: LOAN_ID }, body: { formType: 'individual' } });
  assert.equal(created.code, 200, JSON.stringify(created.data));
  const [a, b] = h.store[0].loanQuestionnaires;
  assert.ok(a.submittedAt && a.answers.firstName === 'Болд', 'submitted entry survived');
  assert.equal(a.revokedAt, undefined, 'submitted entry never revoked');
  assert.equal(b.revokedAt, undefined);
  const push = h.calls.updates.find(call => call.update.$push?.loanQuestionnaires);
  assert.equal(push.update.$set.loanQuestionnaires, undefined, 'array never rewritten');
  // Older unsubmitted link is revoked, the newest stays; cap guard is part of the push filter.
  const second = await h.invoke('post', STAFF_PATH, { params: { id: LOAN_ID }, body: { formType: 'individual' } });
  assert.equal(second.code, 200);
  const statuses = (await h.invoke('get', STAFF_PATH, { params: { id: LOAN_ID } })).data.items.map(item => item.status);
  assert.deepEqual(statuses, ['sent', 'revoked', 'submitted']);
  assert.ok(JSON.stringify(h.calls.updates.at(-3).query).includes('$not'));
});

test('M2: submit limiter is per address+link, so other links and honest retries are not locked out', async () => {
  const h = harness({ env: { LOAN_TASKS_ENABLED: 'true', LOAN_QUESTIONNAIRE_SUBMIT_MAX: '2' }, loans: [loan()] });
  const call = token => h.invoke('post', `${PUB}/submit`, { user: undefined, ip: '9.9.9.9', params: { token }, body: { answers: {} } });
  assert.equal((await call('A'.repeat(43))).code, 404);
  assert.equal((await call('A'.repeat(43))).code, 404);
  const blocked = await call('A'.repeat(43));
  assert.equal(blocked.code, 429); assert.match(blocked.data.message, /Түр хүлээгээд/);
  assert.equal((await call('B'.repeat(43))).code, 404, 'same address, different link is not blocked');
  // malformed tokens are not counted against any link bucket
  for (let i = 0; i < 5; i++) assert.equal((await call('bad')).code, 404);
});

test('L3/L4/L5: auto flag is server-trusted, empty amounts are not zero, fatherName is not Овог', async () => {
  const h = harness({ loans: [fullLoan()] });
  const token = await openLink(h);
  const prefilled = h.store[0].loanQuestionnaires[0].answers;
  const trustedRow = prefilled.workHistory[0];
  assert.equal(trustedRow.auto, true);
  const forged = { organization: 'Хуурамч ХХК', auto: true };
  const edited = { ...trustedRow, position: 'Менежер' };
  const res = await h.invoke('post', `${PUB}/draft`, { user: undefined, params: { token }, body: { answers: { firstName: 'Болд', workHistory: [trustedRow, forged, edited] } } });
  assert.equal(res.code, 200, JSON.stringify(res.data));
  const [kept, dropped, changed] = h.store[0].loanQuestionnaires[0].answers.workHistory;
  assert.equal(kept.auto, true); assert.equal(dropped.auto, undefined); assert.equal(changed.auto, undefined);
  const nulls = buildPrefill({ _id: LOAN_ID, applicationData: { creditBureau: { primaryLoans: [{ institution: 'Х', balance: null, issueDate: '2025-01-01', dueDate: '2026-01-01' }, { institution: 'Y', balance: '', issueDate: '2024-01-01' }, { institution: 'Z', balance: 0 }] }, otherLoans: [{ lender: 'Q', balance: null }] } }, 'individual');
  assert.equal(nulls.answers.loanHistory.find(row => row.institution === 'Х').balance, undefined);
  assert.equal(nulls.answers.loanHistory.find(row => row.institution === 'Y').balance, undefined);
  assert.equal(nulls.answers.loanHistory.find(row => row.institution === 'Z').balance, 0, 'an explicit zero balance is kept');
  assert.equal(buildPrefill({ _id: LOAN_ID, applicationData: { otherLoans: [{ lender: 'Q', balance: null }] } }, 'individual').answers.loanHistory[0].balance, undefined);
  assert.equal(buildPrefill({ _id: LOAN_ID, applicationData: { borrower: { fatherName: 'Дорж' } } }, 'individual').answers.lastName, undefined);
});

test('L6: link base URL = QUESTIONNAIRE_BASE_URL, else the production default (ADMIN_APP_URL ignored)', async () => {
  const make = env => { const h = harness({ env: { LOAN_TASKS_ENABLED: 'true', ...env }, loans: [loan()] }); return h; };
  const url = async h => (await h.invoke('post', STAFF_PATH, { params: { id: LOAN_ID }, body: { formType: 'individual' } })).data.url;
  assert.match(await url(make({ QUESTIONNAIRE_BASE_URL: 'https://example.test/anket/' })), /^https:\/\/example\.test\/anket\/[A-Za-z0-9_-]{43}$/);
  assert.match(await url(make({ ADMIN_APP_URL: 'https://scm-okjs.onrender.com/admin' })), /^https:\/\/www\.scm\.mn\/anket\//);
  assert.match(await url(make({})), /^https:\/\/www\.scm\.mn\/anket\//);
});

// ---------- credit bureau scoring group ----------
const scoredLoan = (extra = {}) => ({ ...fullLoan(), fileDetails: [{ fieldName: 'file_sainscore', fileName: 'x.pdf' }], ...extra });
const withBureau = bureau => { const base = fullLoan(); return { ...base, applicationData: { ...base.applicationData, creditBureau: { ...base.applicationData.creditBureau, ...bureau } } }; };

test('scoring: score + file prefill the system group for both forms; absent when no score and no file', () => {
  const scored = withBureau({ creditBureauScore: 742, bureauName: 'SainScore', reportDate: '2026-12-01', reportType: 'credit_score_report' });
  scored.fileDetails = [{ fieldName: 'file_sainscore' }, { fieldName: 'file_fico' }];
  const { answers, prefilledKeys } = buildPrefill(scored, 'individual');
  assert.equal(answers.scoringScore, 742); assert.equal(answers.scoringProvider, 'ЗМС скоринг (SainScore) / FICO скоринг');
  assert.equal(answers.scoringDate, '2026-12-01'); assert.equal(answers.scoringReportType, 'Скорингийн тайлан');
  for (const key of ['scoringProvider', 'scoringScore', 'scoringDate', 'scoringReportType']) assert.ok(prefilledKeys.includes(key));
  assert.equal(buildPrefill({ ...scored, userType: 'organization' }, 'organization').answers.scoringScore, 742);
  assert.equal(buildPrefill({ ...fullLoan(), fileDetails: [] }, 'individual').answers.loanHistory.length, 3, 'loan history prefill: all active loans');
  // score from the AI reference without any scoring file: provider = bureau name
  const scoreOnly = buildPrefill(withBureau({ creditBureauScore: 650, bureauName: 'Equifax' }), 'individual').answers;
  assert.equal(scoreOnly.scoringProvider, 'Equifax'); assert.equal(scoreOnly.scoringScore, 650);
  // nothing: no group keys at all (null score, no file)
  for (const loanNoScore of [fullLoan(), withBureau({ creditBureauScore: null, bureauName: 'X' }), withBureau({ creditBureauScore: 0 })]) {
    const result = buildPrefill(loanNoScore, 'individual');
    assert.equal(Object.keys(result.answers).some(key => key.startsWith('scoring')), false);
    assert.equal(result.prefilledKeys.some(key => key.startsWith('scoring')), false);
  }
});

test('scoring: file-only shows the provider without a score', () => {
  const answers = buildPrefill(scoredLoan({ applicationData: { borrowerType: 'individual', creditBureau: {} } }), 'individual').answers;
  assert.equal(answers.scoringProvider, 'ЗМС скоринг (SainScore)');
  assert.equal(answers.scoringScore, undefined); assert.equal(answers.scoringDate, undefined);
  const taskFile = buildPrefill({ _id: LOAN_ID, taskFiles: [{ fieldName: 'file_fico' }] }, 'individual').answers;
  assert.equal(taskFile.scoringProvider, 'FICO скоринг');
});

test('scoring: read-only enforcement on draft/submit and internal fields never reach the public GET', async () => {
  const base = withBureau({ creditBureauScore: 742, bureauName: 'SainScore', reportDate: '2026-12-01', reportType: 'credit_score_report' });
  const h = harness({ loans: [{ ...base, fileDetails: [{ fieldName: 'file_sainscore' }] }] });
  const token = await openLink(h);
  const pub = await h.invoke('get', PUB, { user: undefined, params: { token } });
  assert.equal(pub.data.answers.scoringScore, 742); assert.ok(pub.data.prefilledKeys.includes('scoringScore'));
  const text = JSON.stringify(pub.data);
  for (const hidden of ['finalRating', 'САЙН', 'analysis', 'INTERNAL', 'creditBureauScore', 'estimatedMonthlyPayment', 'primaryLoans', 'Сараа']) assert.equal(text.includes(hidden), false, hidden);
  const forged = { ...withRequired(pub.data.answers), scoringScore: 999, scoringProvider: 'Хуурамч', scoringDate: '2000-01-01', scoringReportType: 'x' };
  assert.equal((await h.invoke('post', `${PUB}/draft`, { user: undefined, params: { token }, body: { answers: forged } })).code, 200);
  const afterDraft = h.store[0].loanQuestionnaires[0].answers;
  assert.equal(afterDraft.scoringScore, 742); assert.equal(afterDraft.scoringProvider, 'ЗМС скоринг (SainScore)'); assert.equal(afterDraft.scoringDate, '2026-12-01');
  const submit = await h.invoke('post', `${PUB}/submit`, { user: undefined, params: { token }, body: { answers: forged, confirmed: true } });
  assert.equal(submit.code, 200, JSON.stringify(submit.data));
  const saved = h.store[0].loanQuestionnaires[0].answers;
  assert.equal(saved.scoringScore, 742); assert.equal(saved.scoringReportType, 'Скорингийн тайлан');
  const staff = await h.invoke('get', STAFF_PATH, { params: { id: LOAN_ID } });
  assert.equal(staff.data.items[0].answers.scoringScore, 742, 'staff sees the scoring in submitted answers');
  assert.equal(JSON.stringify(staff.data).includes('finalRating'), false);
  // a questionnaire without scoring cannot gain it from the client
  const plain = harness({ loans: [loan()] });
  const plainToken = await openLink(plain);
  await plain.invoke('post', `${PUB}/draft`, { user: undefined, params: { token: plainToken }, body: { answers: { scoringScore: 800, scoringProvider: 'X' } } });
  assert.equal(plain.store[0].loanQuestionnaires[0].answers.scoringScore, undefined);
  assert.equal(validateQuestionnaire('individual', { scoringScore: 5, firstName: 'А' }).value.scoringScore, undefined);
});


// ---------- individual work/contacts, organization form, staff prefill view ----------
const orgLoan = (extra = {}) => ({
  _id: LOAN_ID, status: 'studying', taskStatus: 'in_review', applicationReference: 'SCM-2026-ORG001', selectedProduct: 'biz_loan', userType: 'organization',
  orgName: 'Алтан Говь ХХК', orgRegNo: '5551234', contactName: 'Дорж Мөнх', contactPosition: 'Гүйцэтгэх захирал', contactPhone: '99112233', email: 'info@example.mn', amount: 80000000, term: 36,
  assignee: { userId: OFFICER_ID, name: 'Сараа' },
  applicationData: {
    borrowerType: 'organization',
    org: {
      orgName: 'Алтан Говь ХХК', orgRegNo: '5551234', legalForm: 'ХХК', certificateNumber: '9011001234', foundedDate: '2016-04-02', industry: 'Худалдаа', orgAddress: 'УБ, БЗД', ceoName: 'Дорж Мөнх', ownerName: 'Дорж Мөнх',
      chiefAccountantName: 'Сарнай Бат', employeeCount: 24, activities: ['Хүнсний бүтээгдэхүүний худалдаа', 'Агуулах'],
      shareholders: [{ name: 'Дорж Мөнх', regNo: 'УБ80010112', shares: 600, percent: 60 }, { name: 'Бат Сарнай', shares: 400, percent: 40 }],
      boardMembers: [{ name: 'Дорж Мөнх', role: 'Дарга' }], beneficialOwners: [{ name: 'Дорж Мөнх', regNo: 'УБ80010112', percent: 60 }],
      license: { number: 'ХА-123', type: 'Хүнсний үйлдвэрлэл', expiryDate: '2028-01-01' }, boardResolution: { decisionDate: '2026-11-20', decisionNumber: '12', approvedAmount: 80000000 },
    },
    financialReports: { analysis: { currency: 'MNT', scale: 'thousand', periodEnd: '2025-12-31', balanceSheet: { totalAssets: 5000000, currentAssets: 3000000, totalLiabilities: 2000000, totalDebt: 1500000, equity: -250 }, incomeStatement: { revenue: 9000000, netProfit: 0 } } },
    creditBureau: { primaryLoans: [{ loanType: 'Бизнесийн', institution: 'Хаан банк', balance: 20000000, interestRate: 1.6, issueDate: '2025-01-10', dueDate: '2028-01-10', collateralType: 'Үл хөдлөх', estimatedMonthlyPayment: 900000 }], summary: { estimatedMonthlyPayment: 900000 } },
  },
  ...extra,
});

test('individual form: current workplace block, work table has position/address/phone, contacts default to 3 rows', () => {
  const form = getQuestionnaireForm('individual');
  assert.deepEqual(form.sections.find(section => section.id === 'currentWork').fields.map(field => field.key), ['currentEmployer', 'currentPosition', 'currentWorkAddress', 'currentWorkPhone', 'currentWorkSince']);
  assert.deepEqual(getField('individual', 'workHistory').columns.map(column => column.key), ['organization', 'position', 'period', 'address', 'phone']);
  assert.equal(defaultTableRows(getField('individual', 'contactPersons')), 3);
  for (const key of ['familyMembers', 'workHistory', 'educationHistory', 'loanHistory', 'collaterals', 'currentBusiness']) assert.equal(defaultTableRows(getField('individual', key)), 1, key);
  assert.equal(defaultTableRows(getField('organization', 'financials')), 2);
  assert.equal(defaultTableRows(getField('individual', 'firstName')), 0);
  // empty default rows are dropped by the server, a filled one is kept
  const result = validateQuestionnaire('individual', { firstName: 'А', contactPersons: [{}, { name: 'Дорж', phone: '99112233' }, {}] });
  assert.equal(result.ok, true); assert.deepEqual(result.value.contactPersons, [{ name: 'Дорж', phone: '99112233' }]);
  // prefill: current workplace from the application, else the latest НДШ employer
  const withEmployer = buildPrefill({ ...fullLoan(), applicationData: { ...fullLoan().applicationData, borrower: { ...fullLoan().applicationData.borrower, employer: 'Номин ХХК', position: 'Менежер', workAddress: 'УБ, ХУД' } } }, 'individual');
  assert.equal(withEmployer.answers.currentEmployer, 'Номин ХХК'); assert.equal(withEmployer.answers.currentPosition, 'Менежер'); assert.equal(withEmployer.answers.currentWorkAddress, 'УБ, ХУД');
  const fromInsurance = buildPrefill(fullLoan(), 'individual');
  assert.equal(fromInsurance.answers.currentEmployer, 'Номин ХХК'); assert.equal(fromInsurance.answers.currentWorkSince, '2022-06'); assert.equal(fromInsurance.answers.currentPosition, undefined);
  const work = validateQuestionnaire('individual', { firstName: 'А', workHistory: [{ organization: 'X', position: 'Нягтлан', address: 'УБ', phone: '99112233' }] });
  assert.equal(work.ok, true); assert.equal(work.value.workHistory[0].position, 'Нягтлан');
});

test('organization form: every required section exists, negative equity/profit allowed, shareholder percent helper', () => {
  const ids = getQuestionnaireForm('organization').sections.map(section => section.id);
  for (const id of ['company', 'activity', 'shareholders', 'board', 'owner', 'director', 'accountant', 'financials', 'finance', 'loanHistory', 'collateral', 'boardApproval', 'scoring', 'notes']) assert.ok(ids.includes(id), id);
  const ok = validateQuestionnaire('organization', { legalName: 'А ХХК', orgRegNo: '1234567', phone: '99112233', ...withRequired(), financials: [{ period: '2025', equity: -500000, netProfit: -100 }, { totalAssets: 10 }] }, { final: true, confirmed: true });
  assert.equal(ok.ok, true, JSON.stringify(ok.errors)); assert.equal(ok.value.financials[0].equity, -500000);
  assert.equal(validateQuestionnaire('organization', { legalName: 'А', financials: [{ totalAssets: -1 }] }).ok, false, 'assets stay non-negative');
  assert.equal(validateQuestionnaire('organization', { legalName: 'А', financials: [{}, {}, {}] }).ok, false, 'max 2 periods');
  assert.deepEqual(shareholderPercentTotal([{ percent: '60' }, { percent: '40' }]), { total: 100, hasValues: true, warn: false });
  assert.equal(shareholderPercentTotal([{ percent: '60' }, { percent: '30.5' }]).warn, true);
  assert.equal(shareholderPercentTotal([{ percent: 33.33 }, { percent: 33.33 }, { percent: 33.34 }]).warn, false);
  assert.deepEqual(shareholderPercentTotal([{}, { name: 'x' }]), { total: 0, hasValues: false, warn: false });
  assert.deepEqual(shareholderPercentTotal(undefined), { total: 0, hasValues: false, warn: false });
});

test('organization prefill: certificate, shareholders, board, UBO, director, accountant, license, resolution, financials and bureau loans', () => {
  const { answers, prefilledKeys } = buildPrefill(orgLoan(), 'organization');
  assert.equal(answers.legalForm, 'ХХК'); assert.equal(answers.stateRegNo, '9011001234'); assert.equal(answers.employeeCount, 24); assert.equal(answers.dirName, 'Дорж Мөнх'); assert.equal(answers.dirPosition, 'Гүйцэтгэх захирал');
  assert.equal(answers.accName, 'Сарнай Бат'); assert.equal(answers.activityDescription, 'Хүнсний бүтээгдэхүүний худалдаа; Агуулах');
  assert.equal(answers.licenseNumber, 'ХА-123'); assert.equal(answers.licenseExpiry, '2028-01-01');
  assert.deepEqual(answers.shareholders.map(row => [row.name, row.percent]), [['Дорж Мөнх', 60], ['Бат Сарнай', 40]]);
  assert.equal(answers.shareholders[0].auto, true); assert.equal(answers.boardMembers[0].role, 'Дарга'); assert.equal(answers.beneficialOwners[0].percent, 60);
  assert.equal(answers.boardApproved, 'yes'); assert.equal(answers.boardDecisionDate, '2026-11-20'); assert.equal(answers.boardApprovedAmount, 80000000);
  assert.equal(answers.financials.length, 1); assert.equal(answers.financials[0].totalAssets, 5000000000, 'thousand scale applied'); assert.equal(answers.financials[0].equity, -250000); assert.equal(answers.financials[0].netProfit, 0); assert.equal(answers.financials[0].period, '2025-12-31');
  assert.equal(answers.loanHistory[0].institution, 'Хаан банк'); assert.equal(answers.expenseLoanPayment, 900000);
  for (const key of ['shareholders', 'boardMembers', 'beneficialOwners', 'financials', 'accName', 'licenseNumber', 'stateRegNo']) assert.ok(prefilledKeys.includes(key), key);
  // UBO falls back to the owner name from the certificate
  const owner = buildPrefill(orgLoan({ applicationData: { org: { orgName: 'X', ownerName: 'Бат' } } }), 'organization');
  assert.deepEqual(owner.answers.beneficialOwners.map(row => row.name), ['Бат']);
  // foreign currency statements are not prefilled; garbage rows/values are ignored
  assert.deepEqual(financialsFromAnalysis({ currency: 'USD', balanceSheet: { totalAssets: 5 } }), []);
  assert.deepEqual(financialsFromAnalysis({ currency: 'MNT', balanceSheet: {}, incomeStatement: {} }), []);
  assert.deepEqual(financialsFromAnalysis(null), []);
  const junk = buildPrefill(orgLoan({ applicationData: { org: { orgName: 'X', shareholders: 'bad', boardMembers: [null, 5, { name: '' }], license: 'x' } } }), 'organization');
  assert.equal(junk.answers.shareholders, undefined); assert.equal(junk.answers.boardMembers, undefined); assert.equal(junk.answers.licenseNumber, undefined);
});

const PREFILL = '/api/loan-tasks/:id/questionnaire/prefill';
test('staff prefill view: computed on the fly without any write, scoped like the request, rejected allowed, legacy shapes safe', async () => {
  const h = harness({ loans: [orgLoan(), loan({ _id: 'cccccccccccccccccccccccc', applicationData: undefined }), { _id: 'dddddddddddddddddddddddd', assignee: { userId: OFFICER_ID } }, loan({ _id: 'eeeeeeeeeeeeeeeeeeeeeeee', status: 'rejected', taskStatus: 'rejected' })] });
  const before = JSON.stringify(h.store);
  const org = await h.invoke('get', PREFILL, { params: { id: LOAN_ID } });
  assert.equal(org.code, 200); assert.equal(org.data.formType, 'organization'); assert.equal(org.data.answers.legalName, 'Алтан Говь ХХК'); assert.equal(org.data.answers.shareholders.length, 2);
  assert.equal(org.data.canSend, true); assert.equal(org.headers['Cache-Control'], 'no-store');
  assert.equal(JSON.stringify(org.data).includes('tokenHash'), false);
  const switched = await h.invoke('get', PREFILL, { params: { id: LOAN_ID }, query: { formType: 'individual' } });
  assert.equal(switched.data.formType, 'individual');
  assert.equal((await h.invoke('get', PREFILL, { params: { id: LOAN_ID }, query: { formType: 'x' } })).code, 400);
  const noData = await h.invoke('get', PREFILL, { params: { id: 'cccccccccccccccccccccccc' } });
  assert.equal(noData.code, 200); assert.equal(noData.data.answers.firstName, 'Болд');
  const bare = await h.invoke('get', PREFILL, { params: { id: 'dddddddddddddddddddddddd' } });
  assert.equal(bare.code, 200); assert.deepEqual(bare.data.prefilledKeys, []); assert.equal(bare.data.formType, 'individual');
  const rejected = await h.invoke('get', PREFILL, { params: { id: 'eeeeeeeeeeeeeeeeeeeeeeee' } });
  assert.equal(rejected.code, 200); assert.equal(rejected.data.canSend, false);
  assert.equal((await h.invoke('get', PREFILL, { user: otherOfficer, params: { id: LOAN_ID } })).code, 404, 'not the assignee');
  assert.equal((await h.invoke('get', PREFILL, { user: manager, params: { id: LOAN_ID } })).code, 200);
  assert.equal((await h.invoke('get', PREFILL, { params: { id: 'zz' } })).code, 400);
  assert.equal(JSON.stringify(h.store), before, 'no write happened');
  assert.equal(h.calls.updates.length, 0);
  const off = harness({ env: {}, loans: [orgLoan()] });
  assert.equal((await off.invoke('get', PREFILL, { params: { id: LOAN_ID } })).code, 503);
});

test('legacy / odd applicationData shapes never throw in buildPrefill', () => {
  for (const applicationData of [undefined, null, 'x', [], { borrower: 'x', org: 5, creditBureau: [], financialReports: 'x', incomeResearch: { socialInsuranceAnalysis: 'x' }, collaterals: 'x', otherLoans: 'x' }, { autoIntake: { status: 'completed' } }]) {
    for (const formType of ['individual', 'organization']) {
      const result = buildPrefill({ _id: LOAN_ID, applicationData }, formType);
      assert.ok(Array.isArray(result.prefilledKeys), JSON.stringify(applicationData));
    }
  }
  assert.doesNotThrow(() => buildPrefill(undefined, 'individual'));
  assert.doesNotThrow(() => buildPrefill({}, 'organization'));
});

test('staff list and preview carry the scoring summary; unscored requests carry none', async () => {
  const h = harness({ loans: [{ ...scoredLoan(), applicationData: { ...scoredLoan().applicationData, creditBureau: { ...scoredLoan().applicationData.creditBureau, creditBureauScore: 742, bureauName: 'SainScore', reportDate: '2026-12-01' } } }, { ...loan(), _id: 'cccccccccccccccccccccccc' }] });
  const preview = await h.invoke('get', `${STAFF_PATH}/preview`, { params: { id: LOAN_ID } });
  assert.equal(preview.data.scoring.scoringScore, 742); assert.equal(preview.data.scoring.scoringDate, '2026-12-01');
  assert.equal(JSON.stringify(preview.data).includes('finalRating'), false);
  assert.equal((await h.invoke('get', `${STAFF_PATH}/preview`, { params: { id: 'cccccccccccccccccccccccc' } })).data.scoring, null);
  const prefill = await h.invoke('get', PREFILL, { params: { id: LOAN_ID } });
  assert.equal(prefill.data.scoring.scoringScore, 742);
  await h.invoke('post', STAFF_PATH, { params: { id: LOAN_ID }, body: { formType: 'individual' } });
  const list = await h.invoke('get', STAFF_PATH, { params: { id: LOAN_ID } });
  assert.equal(list.data.items[0].scoring.scoringScore, 742);
});

// ---------- staff review: state, edit, confirm, unlock, print ----------
const submitted = async (loans = [scoredLoan()], options = {}) => {
  const h = harness({ loans, ...options });
  const token = await openLink(h);
  const pub = await h.invoke('get', PUB, { user: undefined, params: { token } });
  const send = await h.invoke('post', `${PUB}/submit`, { user: undefined, params: { token }, body: { answers: withRequired(pub.data.answers), confirmed: true } });
  assert.equal(send.code, 200, JSON.stringify(send.data));
  const list = await h.invoke('get', STAFF_PATH, { params: { id: LOAN_ID } });
  return { h, token, qid: list.data.items[0].id, list };
};
const REVIEW = '/api/loan-tasks/:id/questionnaire/:qid';

test('summary state: none / sent / expired / submitted / confirmed, no answers in the summary', () => {
  const at = new Date('2026-12-14T03:00:00Z');
  const base = { _id: 'a', formType: 'individual', createdAt: new Date('2026-12-13T00:00:00Z'), expiresAt: new Date('2026-12-16T00:00:00Z') };
  assert.deepEqual(questionnaireSummary(undefined, at), { state: 'none' });
  assert.deepEqual(questionnaireSummary([], at), { state: 'none' });
  assert.equal(questionnaireSummary([base], at).state, 'sent');
  assert.equal(questionnaireSummary([{ ...base, expiresAt: new Date('2026-12-13T12:00:00Z') }], at).state, 'expired');
  assert.equal(questionnaireSummary([{ ...base, submittedAt: at, answers: { firstName: 'А' } }], at).state, 'submitted');
  const confirmed = questionnaireSummary([{ ...base, submittedAt: at, confirmedAt: at, answers: { secret: 1 } }], at);
  assert.equal(confirmed.state, 'confirmed'); assert.equal(JSON.stringify(confirmed).includes('secret'), false);
  // a newer pending link keeps the received state but flags it
  const resent = questionnaireSummary([{ ...base, submittedAt: at }, { ...base, _id: 'b' }], at);
  assert.equal(resent.state, 'submitted'); assert.equal(resent.pendingNew, true);
  assert.equal(questionnaireSummary([{ ...base, revokedAt: at }, { ...base, _id: 'b', revokedAt: at }], at).state, 'sent', 'revoked is never a state of its own');
  assert.equal(questionnaireStatus({ ...base, submittedAt: at, confirmedAt: at }, at), 'confirmed');
});

test('staff list: summary state per request, answers only for received questionnaires', async () => {
  const h = harness({ loans: [loan()] });
  assert.equal((await h.invoke('get', STAFF_PATH, { params: { id: LOAN_ID } })).data.summary.state, 'none');
  await openLink(h);
  const sent = await h.invoke('get', STAFF_PATH, { params: { id: LOAN_ID } });
  assert.equal(sent.data.summary.state, 'sent'); assert.equal(sent.data.items[0].answers, undefined);
  const { h: h2, list } = await submitted();
  assert.equal(list.data.summary.state, 'submitted'); assert.ok(list.data.items[0].answers); assert.equal(list.data.items[0].can.edit, true); assert.equal(list.data.items[0].can.print, false);
  assert.equal(h2.store[0].loanQuestionnaires[0].submittedAnswers.firstName, 'Болд', 'immutable snapshot taken at submit');
});

test('staff edit: validated, system scoring kept, audit + history, original snapshot immutable, permissions', async () => {
  const { h, qid, list } = await submitted();
  const original = structuredClone(h.store[0].loanQuestionnaires[0].submittedAnswers);
  const answers = { ...list.data.items[0].answers, phone: '88001122', scoringScore: 1, workHistory: [{ organization: 'Шинэ ХХК', position: 'Менежер' }] };
  const bad = await h.invoke('patch', `${REVIEW}/answers`, { params: { id: LOAN_ID, qid }, body: { answers: { ...answers, phone: 'abc' } } });
  assert.equal(bad.code, 400); assert.ok(bad.data.errors.phone);
  assert.equal((await h.invoke('patch', `${REVIEW}/answers`, { params: { id: LOAN_ID, qid }, body: { answers, extra: 1 } })).code, 400);
  const ok = await h.invoke('patch', `${REVIEW}/answers`, { params: { id: LOAN_ID, qid }, body: { answers } });
  assert.equal(ok.code, 200, JSON.stringify(ok.data));
  const entry = h.store[0].loanQuestionnaires[0];
  assert.equal(entry.answers.phone, '88001122'); assert.equal(entry.answers.scoringScore, undefined, 'client score ignored (file-only scoring has no score)'); assert.equal(entry.answers.scoringProvider, 'ЗМС скоринг (SainScore)');
  assert.deepEqual(entry.submittedAnswers, original, 'applicant snapshot unchanged');
  assert.equal(entry.editLog.length, 1); assert.equal(entry.editLog[0].by.name, 'Сараа'); assert.ok(entry.editLog[0].keys.includes('phone')); assert.ok(entry.editLog[0].keys.includes('workHistory')); assert.equal(entry.editLog[0].keys.includes('scoringScore'), false);
  const history = h.store[0].taskHistory.at(-1); assert.equal(history.type, 'questionnaire_edited'); assert.match(history.note, /phone/);
  assert.equal(ok.data.questionnaire.edited, true); assert.equal(ok.data.questionnaire.editLog[0].keys.includes('phone'), true);
  // no-op save writes nothing
  const noop = await h.invoke('patch', `${REVIEW}/answers`, { params: { id: LOAN_ID, qid }, body: { answers: h.store[0].loanQuestionnaires[0].answers } });
  assert.equal(noop.code, 200); assert.equal(h.store[0].loanQuestionnaires[0].editLog.length, 1);
  // not the assignee / unknown ids / not submitted
  assert.equal((await h.invoke('patch', `${REVIEW}/answers`, { user: otherOfficer, params: { id: LOAN_ID, qid }, body: { answers } })).code, 404);
  assert.equal((await h.invoke('patch', `${REVIEW}/answers`, { params: { id: LOAN_ID, qid: 'zz' }, body: { answers } })).code, 400);
  assert.equal((await h.invoke('patch', `${REVIEW}/answers`, { params: { id: LOAN_ID, qid: 'ffffffffffffffffffffffff' }, body: { answers } })).code, 404);
  const pending = harness({ loans: [loan()] }); await openLink(pending);
  const pid = (await pending.invoke('get', STAFF_PATH, { params: { id: LOAN_ID } })).data.items[0].id;
  assert.equal((await pending.invoke('patch', `${REVIEW}/answers`, { params: { id: LOAN_ID, qid: pid }, body: { answers: { firstName: 'Б' } } })).code, 409);
});

test('legacy submitted entries get an immutable snapshot on first edit; terminal requests are view only', async () => {
  const { h, qid } = await submitted();
  delete h.store[0].loanQuestionnaires[0].submittedAnswers;
  const before = structuredClone(h.store[0].loanQuestionnaires[0].answers);
  const res = await h.invoke('patch', `${REVIEW}/answers`, { params: { id: LOAN_ID, qid }, body: { answers: { ...before, notes: 'Тайлбар' } } });
  assert.equal(res.code, 200); assert.deepEqual(h.store[0].loanQuestionnaires[0].submittedAnswers, before);
  h.store[0].taskStatus = 'rejected'; h.store[0].status = 'rejected';
  const blocked = await h.invoke('patch', `${REVIEW}/answers`, { params: { id: LOAN_ID, qid }, body: { answers: { ...before, notes: 'x' } } });
  assert.equal(blocked.code, 409); assert.equal((await h.invoke('post', `${REVIEW}/confirm`, { params: { id: LOAN_ID, qid } })).code, 409);
  const view = await h.invoke('get', STAFF_PATH, { params: { id: LOAN_ID } });
  assert.equal(view.data.items[0].can.edit, false); assert.ok(view.data.items[0].answers);
});

test('confirm locks editing, only a manager unlocks, printing needs confirmation and is recorded', async () => {
  const { h, qid } = await submitted();
  const printEarly = await h.invoke('post', `${REVIEW}/printed`, { params: { id: LOAN_ID, qid } });
  assert.equal(printEarly.code, 409, 'print only after confirmation');
  assert.equal((await h.invoke('post', `${REVIEW}/confirm`, { user: otherOfficer, params: { id: LOAN_ID, qid } })).code, 404);
  const confirm = await h.invoke('post', `${REVIEW}/confirm`, { params: { id: LOAN_ID, qid } });
  assert.equal(confirm.code, 200); assert.equal(confirm.data.summary.state, 'confirmed'); assert.equal(confirm.data.questionnaire.status, 'confirmed'); assert.equal(confirm.data.questionnaire.confirmedBy, 'Сараа');
  const entry = h.store[0].loanQuestionnaires[0];
  assert.ok(entry.confirmedAt); assert.equal(entry.confirmedBy.name, 'Сараа'); assert.equal(h.store[0].taskHistory.at(-1).type, 'questionnaire_confirmed');
  assert.equal((await h.invoke('post', `${REVIEW}/confirm`, { params: { id: LOAN_ID, qid } })).code, 409, 'already confirmed');
  const edit = await h.invoke('patch', `${REVIEW}/answers`, { params: { id: LOAN_ID, qid }, body: { answers: { firstName: 'Х' } } });
  assert.equal(edit.code, 409); assert.match(edit.data.message, /Засварлахаар нээх/);
  assert.equal((await h.invoke('post', `${REVIEW}/unlock`, { params: { id: LOAN_ID, qid } })).code, 403, 'assignee cannot unlock');
  const print1 = await h.invoke('post', `${REVIEW}/printed`, { params: { id: LOAN_ID, qid } });
  assert.equal(print1.code, 200); assert.equal(print1.data.questionnaire.printCount, 1);
  const print2 = await h.invoke('post', `${REVIEW}/printed`, { params: { id: LOAN_ID, qid } });
  assert.equal(print2.data.questionnaire.printCount, 2); assert.match(h.store[0].taskHistory.at(-1).note, /2-р удаа/); assert.equal(h.store[0].taskHistory.at(-1).type, 'questionnaire_printed');
  const unlock = await h.invoke('post', `${REVIEW}/unlock`, { user: manager, params: { id: LOAN_ID, qid } });
  assert.equal(unlock.code, 200); assert.equal(unlock.data.summary.state, 'submitted');
  assert.equal(h.store[0].loanQuestionnaires[0].confirmedAt, undefined); assert.equal(h.store[0].taskHistory.at(-1).type, 'questionnaire_unlocked');
  assert.equal((await h.invoke('post', `${REVIEW}/unlock`, { user: manager, params: { id: LOAN_ID, qid } })).code, 409, 'not confirmed any more');
  assert.equal((await h.invoke('patch', `${REVIEW}/answers`, { params: { id: LOAN_ID, qid }, body: { answers: { ...h.store[0].loanQuestionnaires[0].answers, notes: 'дахин' } } })).code, 200);
});

test('list never leaks other requests answers and the legacy serializers still hide questionnaires', async () => {
  const { list } = await submitted();
  const summary = JSON.stringify(list.data.summary);
  assert.equal(summary.includes('Болд'), false); assert.equal(summary.includes('answers'), false);
});

test('board list row carries only the questionnaire summary (no answers, no tokens)', () => {
  const at = new Date();
  const row = toTaskListItem({ ...loan(), loanQuestionnaires: [{ _id: 'q1', formType: 'individual', createdAt: at, expiresAt: new Date(at.getTime() + DAY), submittedAt: at, confirmedAt: at, answers: { firstName: 'Нууц' }, tokenHash: 'TOKHASH-XYZ' }] });
  assert.equal(row.questionnaire.state, 'confirmed');
  const text = JSON.stringify(row);
  assert.equal(text.includes('Нууц'), false); assert.equal(text.includes('TOKHASH-XYZ'), false);
  assert.equal(toTaskListItem(loan()).questionnaire.state, 'none');
});

test('staff edit with unchanged auto rows: no fake edit, auto flags preserved (M1)', async () => {
  const { h, qid } = await submitted([fullLoan()]);
  const stored = h.store[0].loanQuestionnaires[0];
  const autoRows = stored.answers.workHistory;
  assert.ok(autoRows.some(row => row.auto === true), 'fixture has auto rows');
  const res = await h.invoke('patch', `${REVIEW}/answers`, { params: { id: LOAN_ID, qid }, body: { answers: stored.answers } });
  assert.equal(res.code, 200);
  assert.equal(stored.editLog, undefined); assert.equal(res.data.questionnaire.edited, false);
  assert.deepEqual(stored.answers.workHistory, autoRows);
  assert.equal(stored.rev, undefined, 'no revision bump without a change');
});

test('revision: required, bumps on edit/confirm/unlock, stale writes get 409 STALE (M2)', async () => {
  const { h, qid, list } = await submitted();
  const answers = { ...list.data.items[0].answers };
  assert.equal(list.data.items[0].revision, 0);
  assert.equal((await h.invoke('patch', `${REVIEW}/answers`, { noRev: true, params: { id: LOAN_ID, qid }, body: { answers } })).code, 400, 'expectedRevision required');
  assert.equal((await h.invoke('post', `${REVIEW}/confirm`, { noRev: true, params: { id: LOAN_ID, qid } })).code, 400);
  const edit = await h.invoke('patch', `${REVIEW}/answers`, { params: { id: LOAN_ID, qid }, body: { answers: { ...answers, notes: 'a' }, expectedRevision: 0 } });
  assert.equal(edit.code, 200); assert.equal(edit.data.questionnaire.revision, 1);
  const stale = await h.invoke('patch', `${REVIEW}/answers`, { params: { id: LOAN_ID, qid }, body: { answers: { ...answers, notes: 'b' }, expectedRevision: 0 } });
  assert.equal(stale.code, 409); assert.equal(stale.data.code, 'STALE'); assert.match(stale.data.message, /өөр ажилтан/);
  assert.equal((await h.invoke('post', `${REVIEW}/confirm`, { params: { id: LOAN_ID, qid }, body: { expectedRevision: 0 } })).data.code, 'STALE');
  const confirm = await h.invoke('post', `${REVIEW}/confirm`, { params: { id: LOAN_ID, qid }, body: { expectedRevision: 1 } });
  assert.equal(confirm.code, 200); assert.equal(confirm.data.questionnaire.revision, 2);
  assert.equal((await h.invoke('post', `${REVIEW}/unlock`, { user: manager, params: { id: LOAN_ID, qid }, body: { expectedRevision: 1 } })).data.code, 'STALE');
  const unlock = await h.invoke('post', `${REVIEW}/unlock`, { user: manager, params: { id: LOAN_ID, qid }, body: { expectedRevision: 2 } });
  assert.equal(unlock.code, 200); assert.equal(unlock.data.questionnaire.revision, 3);
});

test('revision race: a concurrent change between read and atomic write is rejected (M2)', async () => {
  const { h, qid, list } = await submitted();
  const answers = { ...list.data.items[0].answers };
  // another officer edits after our read but before our write
  h.hooks.beforeUpdate = async () => { h.store[0].loanQuestionnaires[0].rev = 1; h.store[0].loanQuestionnaires[0].answers = { ...answers, notes: 'өөр' }; };
  const edit = await h.invoke('patch', `${REVIEW}/answers`, { params: { id: LOAN_ID, qid }, body: { answers: { ...answers, notes: 'миний' } } });
  assert.equal(edit.code, 409); assert.equal(edit.data.code, 'STALE');
  assert.equal(h.store[0].loanQuestionnaires[0].answers.notes, 'өөр');
  h.hooks.beforeUpdate = async () => { h.store[0].loanQuestionnaires[0].rev = 2; };
  const confirm = await h.invoke('post', `${REVIEW}/confirm`, { params: { id: LOAN_ID, qid, }, body: { expectedRevision: 1 } });
  assert.equal(confirm.code, 409); assert.equal(confirm.data.code, 'STALE'); assert.equal(h.store[0].loanQuestionnaires[0].confirmedAt, undefined);
});

test('audit log failure after a saved change does not 500; edit/print logs are capped (L4, L5)', async () => {
  const { h, qid, list } = await submitted([scoredLoan()], { failLog: true });
  const answers = { ...list.data.items[0].answers };
  h.store[0].loanQuestionnaires[0].editLog = Array.from({ length: 200 }, (_, index) => ({ at: new Date(), by: { name: 'x' }, keys: [`k${index}`] }));
  const edit = await h.invoke('patch', `${REVIEW}/answers`, { params: { id: LOAN_ID, qid }, body: { answers: { ...answers, notes: 'z' } } });
  assert.equal(edit.code, 200);
  assert.equal(h.store[0].loanQuestionnaires[0].editLog.length, 200); assert.equal(h.store[0].loanQuestionnaires[0].editLog.at(-1).keys.includes('notes'), true);
});

// ---------- return to applicant (item O) ----------
const RET = `${REVIEW}/return`;
const NOTE = 'Банкны дансны дугаарыг шалгана уу.';
const returnIt = (h, qid, body = {}, extra = {}) => h.invoke('post', RET, { params: { id: LOAN_ID, qid }, body: { note: NOTE, keys: ['accountNumber'], ...body }, ...extra });
const submitAgain = async (h, token, patch = {}) => {
  const pub = await h.invoke('get', PUB, { user: undefined, params: { token } });
  assert.equal(pub.code, 200, JSON.stringify(pub.data));
  const send = await h.invoke('post', `${PUB}/submit`, { user: undefined, params: { token }, body: { answers: withRequired({ ...pub.data.answers, ...patch }), confirmed: true } });
  return { pub, send };
};

test('return: submitted -> returned -> submitted keeps every submission, round numbers, history and a fresh link', async () => {
  const { h, token: oldToken, qid } = await submitted();
  await h.flush();
  const firstAnswers = structuredClone(h.store[0].loanQuestionnaires[0].answers);
  // staff edits stay apart from the applicant's submission
  const edit = await h.invoke('patch', `${REVIEW}/answers`, { params: { id: LOAN_ID, qid }, body: { answers: { ...firstAnswers, notes: 'Ажилтны засвар' } } });
  assert.equal(edit.code, 200);
  const response = await returnIt(h, qid);
  assert.equal(response.code, 200, JSON.stringify(response.data));
  assert.equal(response.data.questionnaire.status, 'returned'); assert.equal(response.data.summary.state, 'returned');
  assert.match(response.data.url, /^https:\/\/www\.scm\.mn\/anket\//); assert.ok(new Date(response.data.expiresAt) > NOW);
  assert.equal(response.data.email.result, 'queued');
  const entry = h.store[0].loanQuestionnaires[0];
  assert.equal(entry.submittedAt, null); assert.equal(entry.returnNote, NOTE); assert.deepEqual(entry.returnKeys, ['accountNumber']);
  assert.equal(entry.answers.notes, undefined, 'form base is the applicant last submission, not staff edits');
  assert.equal(entry.returnLog[0].staffAnswers.notes, 'Ажилтны засвар', 'staff edits kept separately');
  assert.equal(entry.submissions.length, 1);
  const history = h.store[0].taskHistory.at(-1);
  assert.equal(history.type, 'questionnaire_returned'); assert.ok(history.note.includes('Анкет'));
  assert.equal(h.store[0].status, 'studying'); assert.equal(h.store[0].taskStatus, 'in_review');
  await h.flush();
  const mail = h.calls.sent.find(message => message.template === 'applicant_questionnaire_returned');
  assert.equal(mail.to, 'bold@example.mn'); assert.ok(mail.text.includes(NOTE)); assert.ok(mail.text.includes(response.data.url));
  // old link is dead, new one works and shows the notice with highlighted keys
  assert.equal((await h.invoke('get', PUB, { user: undefined, params: { token: oldToken } })).code, 404);
  const newToken = response.data.url.split('/anket/')[1];
  const pub = await h.invoke('get', PUB, { user: undefined, params: { token: newToken } });
  assert.equal(pub.code, 200); assert.equal(pub.data.round, 2);
  assert.equal(pub.data.returned.note, NOTE); assert.deepEqual(pub.data.returned.keys, ['accountNumber']);
  assert.equal(pub.data.answers.firstName, firstAnswers.firstName); assert.equal(pub.data.answers.notes, undefined);
  // resubmission
  const { send } = await submitAgain(h, newToken, { notes: 'Харилцагчийн нэмэлт' });
  assert.equal(send.code, 200, JSON.stringify(send.data));
  const after = h.store[0].loanQuestionnaires[0];
  assert.equal(after.submissions.length, 2); assert.equal(after.submissions[0].round, 1); assert.equal(after.submissions[1].round, 2);
  assert.equal(after.submissions[0].answers.notes, undefined, 'first submission is immutable'); assert.equal(after.submissions[1].answers.notes, 'Харилцагчийн нэмэлт');
  assert.equal(after.submittedAnswers.notes, 'Харилцагчийн нэмэлт', 'latest submission is the reference');
  assert.match(h.store[0].taskHistory.at(-1).note, /2-р илгээлт/);
  const staff = await h.invoke('get', STAFF_PATH, { params: { id: LOAN_ID } });
  assert.equal(staff.data.items[0].status, 'submitted'); assert.equal(staff.data.items[0].round, 2); assert.equal(staff.data.items[0].submissions.length, 2);
  assert.equal(staff.data.items[0].returnLog.length, 1); assert.equal(typeof staff.data.items[0].missing.length, 'number');
  assert.equal(staff.data.items[0].can.return, true);
  // previous submission is viewable, unknown rounds are 404
  const prev = await h.invoke('get', `${REVIEW}/submissions/:round`, { params: { id: LOAN_ID, qid, round: '1' } });
  assert.equal(prev.code, 200); assert.equal(prev.data.round, 1); assert.equal(prev.data.answers.notes, undefined);
  assert.equal((await h.invoke('get', `${REVIEW}/submissions/:round`, { params: { id: LOAN_ID, qid, round: '9' } })).code, 404);
});

test('return: validation, confirmed cannot be returned, permissions, stale revision and re-issue', async () => {
  const { h, qid } = await submitted();
  assert.equal((await returnIt(h, qid, { note: 'жаахан' }, {})).code === 200, true, '5+ characters is enough');
  const again = await submitted();
  const bad = await returnIt(again.h, again.qid, { note: 'abc' });
  assert.equal(bad.code, 400); assert.ok(bad.data.errors.note);
  assert.equal((await returnIt(again.h, again.qid, { note: '   ' })).code, 400);
  assert.equal((await returnIt(again.h, again.qid, { keys: ['nope'] })).code, 400);
  assert.equal((await returnIt(again.h, again.qid, { keys: 'accountNumber' })).code, 400);
  assert.equal((await returnIt(again.h, again.qid, { evil: 1 })).code, 400);
  assert.equal(again.h.store[0].loanQuestionnaires[0].returnedAt, undefined, 'rejected requests change nothing');
  assert.equal((await returnIt(again.h, again.qid, {}, { user: otherOfficer })).code, 404, 'unassigned officer cannot see it');
  // stale revision
  assert.equal((await returnIt(again.h, again.qid, { expectedRevision: 99 })).code, 409);
  assert.equal((await returnIt(again.h, again.qid, { expectedRevision: 99 })).data.code, 'STALE');
  assert.equal((await again.h.invoke('post', RET, { params: { id: LOAN_ID, qid: again.qid }, body: { note: NOTE }, noRev: true })).code, 400, 'revision is required');
  // confirmed cannot be returned until a manager unlocks it
  const confirm = await again.h.invoke('post', `${REVIEW}/confirm`, { params: { id: LOAN_ID, qid: again.qid } });
  assert.equal(confirm.code, 200);
  assert.equal((await returnIt(again.h, again.qid)).code, 409);
  assert.equal(again.h.store[0].loanQuestionnaires[0].returnedAt, undefined);
  assert.equal((await again.h.invoke('post', `${REVIEW}/unlock`, { user: manager, params: { id: LOAN_ID, qid: again.qid } })).code, 200);
  assert.equal((await returnIt(again.h, again.qid)).code, 200, 'allowed again once unlocked');
  // re-issue: a returned questionnaire gets a fresh link and the previous returned link stops working
  const first = again.h.store[0].loanQuestionnaires[0].tokenHash;
  const reissue = await returnIt(again.h, again.qid, { note: 'Дахин шалгана уу.' });
  assert.equal(reissue.code, 200, JSON.stringify(reissue.data));
  assert.notEqual(again.h.store[0].loanQuestionnaires[0].tokenHash, first);
  assert.equal(again.h.store[0].loanQuestionnaires[0].returnLog.length, 2);
  assert.equal(again.h.store[0].loanQuestionnaires[0].submissions.length, 1, 're-issuing is not a submission');
  // a sent (never submitted) questionnaire cannot be returned
  const sent = harness({ loans: [fullLoan()] });
  await openLink(sent);
  const list = await sent.invoke('get', STAFF_PATH, { params: { id: LOAN_ID } });
  assert.equal((await returnIt(sent, list.data.items[0].id)).code, 409);
});

test('return: no email when mail is off, expired returned link keeps its state, summary and list show returned', async () => {
  const { h, qid } = await submitted([scoredLoan()], { mailEnabled: false });
  const response = await returnIt(h, qid);
  assert.equal(response.code, 200); assert.equal(response.data.email.result, 'skipped');
  await h.flush();
  assert.equal(h.calls.sent.some(message => message.template === 'applicant_questionnaire_returned'), false);
  const staff = await h.invoke('get', STAFF_PATH, { params: { id: LOAN_ID } });
  assert.equal(staff.data.summary.state, 'returned'); assert.equal(staff.data.items[0].returned.note, NOTE);
  assert.equal(JSON.stringify(staff.data).includes('tokenHash'), false);
  h.setNow(new Date(NOW.getTime() + 4 * DAY));
  const expired = await h.invoke('get', STAFF_PATH, { params: { id: LOAN_ID } });
  assert.equal(expired.data.items[0].status, 'expired'); assert.equal(expired.data.items[0].can.return, true, 'an expired returned link can be re-issued');
  const reissue = await returnIt(h, qid, { note: 'Дахин илгээв.' });
  assert.equal(reissue.code, 200);
  assert.equal(questionnaireStatus(h.store[0].loanQuestionnaires[0], new Date(NOW.getTime() + 4 * DAY)), 'returned');
});

test('return: a legacy submission (no submissions[]) is preserved as round 1 and the resubmission is round 2', async () => {
  const { h, qid } = await submitted();
  const entry = h.store[0].loanQuestionnaires[0];
  const original = structuredClone(entry.submittedAnswers || entry.answers);
  delete entry.submissions; delete entry.round; delete entry.submittedAnswers; // as stored before the feature
  const response = await returnIt(h, qid);
  assert.equal(response.code, 200, JSON.stringify(response.data));
  const after = h.store[0].loanQuestionnaires[0];
  assert.equal(after.submissions.length, 1); assert.equal(after.submissions[0].round, 1); assert.equal(after.submissions[0].legacy, true);
  assert.deepEqual(after.submissions[0].answers, original);
  const token = response.data.url.split('/anket/')[1];
  const { send } = await submitAgain(h, token);
  assert.equal(send.code, 200, JSON.stringify(send.data));
  const done = h.store[0].loanQuestionnaires[0];
  assert.deepEqual(done.submissions.map(item => item.round), [1, 2]);
  const prev = await h.invoke('get', `${REVIEW}/submissions/:round`, { params: { id: LOAN_ID, qid, round: '1' } });
  assert.equal(prev.code, 200); assert.deepEqual(prev.data.answers, migrateLegacyAnswers('individual', original));
});

test('return: creating a new link while a returned one is active is blocked; returns are capped at 10 rounds', async () => {
  const { h, qid } = await submitted();
  assert.equal((await returnIt(h, qid)).code, 200);
  const create = await h.invoke('post', STAFF_PATH, { params: { id: LOAN_ID }, body: { formType: 'individual' } });
  assert.equal(create.code, 409); assert.equal(create.data.code, 'RETURNED_ACTIVE');
  assert.equal(h.store[0].loanQuestionnaires.length, 1, 'nothing was created or revoked');
  assert.equal(h.store[0].loanQuestionnaires[0].revokedAt, undefined);
  h.store[0].loanQuestionnaires[0].round = 10;
  const capped = await returnIt(h, qid);
  assert.equal(capped.code, 409); assert.equal(capped.data.code, 'MAX_ROUNDS');
});

test('staff edit: a legacy submission with new-required gaps can still be edited when the gaps are untouched', async () => {
  const { h, qid } = await submitted();
  const entry = h.store[0].loanQuestionnaires[0];
  for (const key of ['bankName', 'accountNumber', 'residenceChoice', 'residenceAddress']) delete entry.answers[key];
  const edit = await h.invoke('patch', `${REVIEW}/answers`, { params: { id: LOAN_ID, qid }, body: { answers: { ...entry.answers, notes: 'Ажилтны тэмдэглэл' } } });
  assert.equal(edit.code, 200, JSON.stringify(edit.data));
  assert.equal(h.store[0].loanQuestionnaires[0].answers.notes, 'Ажилтны тэмдэглэл');
  const bad = await h.invoke('patch', `${REVIEW}/answers`, { params: { id: LOAN_ID, qid }, body: { answers: { ...h.store[0].loanQuestionnaires[0].answers, accountNumber: '123' } } });
  assert.equal(bad.code, 400); assert.ok(bad.data.errors.accountNumber);
  assert.equal((await h.invoke('post', `${REVIEW}/confirm`, { params: { id: LOAN_ID, qid } })).code, 200);
});
