import test from 'node:test';
import assert from 'node:assert/strict';
import { QUICK_FILE_FIELDS, automationSetPaths, collateralsFromFiles, isAiAutomationEligible, isAllowedLoanRemoteUrl, quickApplicationData } from './loanIntake.js';
import { dedupeFiles, filesByFields, mergeAutoIntakeResult, mergeKycResult } from './autoIntakeMerge.js';
import { buildPrefill, refreshWithPrefill } from './loanQuestionnaire.js';
import {
  BANK_OPTIONS, IBAN_RE, getQuestionnaireForm, ibanCheckDigits, ibanChecksumValid, isFieldVisible, migrateLegacyAnswers, missingFields,
  normalizeIban, questionnaireFields, validateQuestionnaire, validateStaffEdit,
} from '../shared/loanQuestionnaireSchema.js';

const IBAN = `MN${ibanCheckDigits('1234567890123456')}1234567890123456`;
const base = (extra = {}) => ({ bankName: 'khan', accountNumber: IBAN, residenceChoice: 'other', residenceAddress: 'УБ', ...extra });
const errorsOf = (answers, options) => validateQuestionnaire('individual', answers, options).errors;

test('IBAN: mod-97 checksum, length, spaces and case are normalised', () => {
  assert.ok(IBAN_RE.test(IBAN)); assert.equal(IBAN.length, 20);
  assert.equal(ibanChecksumValid(IBAN), true);
  assert.equal(ibanChecksumValid(`${IBAN.slice(0, 19)}${(Number(IBAN[19]) + 1) % 10}`), false, 'a changed digit breaks the checksum');
  assert.equal(normalizeIban(' mn12 3456 '), 'MN123456');
  const spaced = IBAN.replace(/(.{4})/g, '$1 ').toLowerCase();
  const ok = validateQuestionnaire('individual', base({ accountNumber: spaced }), { final: false });
  assert.equal(ok.value.accountNumber, IBAN);
  assert.ok(errorsOf(base({ accountNumber: 'MN12' })).accountNumber, 'too short');
  assert.ok(errorsOf(base({ accountNumber: `MN00${IBAN.slice(4)}` })).accountNumber, 'wrong check digits');
  assert.ok(errorsOf(base({ accountNumber: `XX${IBAN.slice(2)}` })).accountNumber, 'must start with MN');
  // ISO 13616 algorithm sanity with a published foreign example
  assert.equal(ibanChecksumValid('GB82WEST12345698765432'), true);
});

test('bank: list value or «Бусад» + text; bank and account are required on submit', () => {
  assert.ok(BANK_OPTIONS.length > 5);
  assert.ok(errorsOf(base({ bankName: 'not-a-bank' })).bankName, 'enum is enforced server-side');
  assert.ok(errorsOf(base({ bankName: 'other' }), { final: true }).bankNameOther, 'other needs text');
  assert.equal(errorsOf(base({ bankName: 'other', bankNameOther: 'Жижиг банк' })).bankNameOther, undefined);
  const dropped = validateQuestionnaire('individual', base({ bankName: 'khan', bankNameOther: 'нуугдсан' }), {}).value;
  assert.equal(dropped.bankNameOther, undefined, 'companion text is dropped when «Бусад» is not chosen');
  const missing = errorsOf({}, { final: true, confirmed: true });
  assert.ok(missing.bankName && missing.accountNumber, 'required on submit');
  assert.equal(questionnaireFields('individual').some(field => field.key === 'monthlyRate'), false, 'monthly rate removed');
  assert.equal(questionnaireFields('organization').some(field => field.key === 'monthlyRate'), false);
});

test('profession: list + «Бусад» text for the individual, education rows and the director', () => {
  assert.ok(errorsOf(base({ profession: 'nope' })).profession);
  assert.ok(errorsOf(base({ profession: 'other' }), { final: true }).professionOther);
  assert.equal(validateQuestionnaire('individual', base({ profession: 'other', professionOther: 'Тоглоомчин' }), {}).value.professionOther, 'Тоглоомчин');
  const org = validateQuestionnaire('organization', { dirProfession: 'other', dirProfessionOther: 'Нягтлан' }, {});
  assert.equal(org.errors.dirProfession, undefined); assert.equal(org.value.dirProfessionOther, 'Нягтлан');
});

test('education table: month dates, start <= end, profession and degree lists', () => {
  const row = (extra = {}) => ({ school: 'МУИС', startMonth: '2008-09', endMonth: '2012-06', profession: 'other', professionOther: 'Хэл', degree: 'bachelor', ...extra });
  const field = questionnaireFields('individual').find(item => item.key === 'educationHistory');
  assert.deepEqual(field.columns.map(column => column.key).slice(0, 3), ['school', 'startMonth', 'endMonth']);
  assert.equal(field.columns.some(column => column.key === 'period'), false, 'free-text period replaced');
  const ok = validateQuestionnaire('individual', base({ educationHistory: [row()] }), {});
  assert.equal(ok.errors.educationHistory, undefined);
  assert.ok(validateQuestionnaire('individual', base({ educationHistory: [row({ startMonth: '2013-01' })] }), {}).errors['educationHistory.0.endMonth'] || Object.keys(validateQuestionnaire('individual', base({ educationHistory: [row({ startMonth: '2013-01' })] }), {}).errors).some(key => key.startsWith('educationHistory')), 'end before start is rejected');
  assert.ok(Object.keys(validateQuestionnaire('individual', base({ educationHistory: [row({ endMonth: '2012-13' })] }), {}).errors).some(key => key.startsWith('educationHistory')), 'bad month');
  assert.ok(Object.keys(validateQuestionnaire('individual', base({ educationHistory: [row({ degree: 'wizard' })] }), {}).errors).some(key => key.startsWith('educationHistory')), 'degree enum');
});

test('previous jobs have no salary column', () => {
  const field = questionnaireFields('individual').find(item => item.key === 'workHistory');
  assert.equal(field.columns.some(column => /salary|Цалин/i.test(`${column.key}${column.label}`)), false);
});

test('business section is conditional on the repayment sources and is dropped server-side otherwise', () => {
  const form = getQuestionnaireForm('individual');
  const business = form.sections.find(section => section.id === 'business');
  assert.ok(business); assert.equal(form.sections.some(section => section.id === 'previousBusiness'), false);
  assert.equal(isFieldVisible(business, { repaymentSources: ['salary'] }), false);
  assert.equal(isFieldVisible(business, { repaymentSources: ['salary', 'business'] }), true);
  const hidden = validateQuestionnaire('individual', base({ repaymentSources: ['salary'], currentBusiness: [{ type: 'Дэлгүүр' }] }), {}).value;
  assert.equal(hidden.currentBusiness, undefined);
  const shown = validateQuestionnaire('individual', base({ repaymentSources: ['business'], currentBusiness: [{ type: 'Дэлгүүр' }] }), {}).value;
  assert.equal(shown.currentBusiness.length, 1);
  assert.ok(form.sections.findIndex(section => section.id === 'business') < form.sections.findIndex(section => section.id === 'personal'), 'business right after the loan block');
});

test('residence: derived from the stored system address sources, never trusted from the client', () => {
  const system = { addressSources: { application: 'Миний хаяг', idCard: 'ҮБ-ийн хаяг' } };
  const chosen = validateQuestionnaire('individual', base({ residenceChoice: 'idCard', residenceAddress: 'хуурамч' }), { system });
  assert.equal(chosen.value.residenceAddress, 'ҮБ-ийн хаяг');
  assert.ok(validateQuestionnaire('individual', base({ residenceChoice: 'reference' }), { system }).errors.residenceChoice, 'missing source');
  assert.ok(validateQuestionnaire('individual', base({ residenceChoice: 'other', residenceAddress: '' }), { final: true, system }).errors.residenceAddress, 'free text required for «Өөр хаяг»');
  assert.ok(validateQuestionnaire('individual', base({ residenceChoice: 'bogus' }), { system }).errors.residenceChoice);
  const attempt = validateQuestionnaire('individual', base({ addressSources: { application: 'өөрчилсөн' } }), { system }).value;
  assert.equal(attempt.addressSources, undefined, 'system field is not accepted from the applicant');
});

test('migrateLegacyAnswers: old free text becomes «Бусад», old address becomes a typed residence, dropped fields vanish', () => {
  const out = migrateLegacyAnswers('individual', { bankName: 'Хаан банк', profession: 'Өвөрмөц ажил', address: 'СБД 1-р хороо', monthlyRate: 2, educationHistory: [{ school: 'А', period: '2008-2012', degree: 'Бакалавр' }] });
  assert.equal(out.bankName, 'khan', 'a known bank name maps to its list value');
  assert.equal(out.profession, 'other'); assert.equal(out.professionOther, 'Өвөрмөц ажил');
  assert.equal(out.residenceChoice, 'other'); assert.equal(out.residenceAddress, 'СБД 1-р хороо');
  assert.equal(out.monthlyRate, undefined); assert.equal(out.educationHistory[0].period, undefined);
});

test('missingFields lists required and recommended empty visible fields only', () => {
  const list = missingFields('individual', { firstName: 'А', repaymentSources: ['salary'] });
  const keys = list.map(entry => entry.key);
  assert.ok(keys.includes('bankName') && keys.includes('accountNumber') && keys.includes('residenceChoice'));
  assert.equal(keys.includes('currentBusiness'), false, 'hidden business is not counted');
  assert.equal(missingFields('individual', base()).some(entry => entry.key === 'bankName'), false);
});

const bureauLoans = [
  { loanType: 'Хэрэглээний', institution: 'Хаан банк', balance: 3000000, interestRate: 1.8, issueDate: '2025-01-10', dueDate: '2027-01-10', collateralType: 'Барьцаагүй' },
  { loanType: 'Хаасан', institution: 'ХХБ', balance: 0, paidDate: '2024-01-10', issueDate: '2023-01-10' },
  { loanType: 'Авто', institution: 'Голомт', balance: 9000000, interestRate: 1.5, issueDate: '2024-02-01', dueDate: '2029-02-01', collateralType: 'Автомашин' },
];
const loanDoc = (applicationData = {}, extra = {}) => ({ _id: 'x', userType: 'individual', firstname: 'Болд', lastname: 'Бат', regNo: 'уб90050112', applicationReference: 'SCM-1', applicationData: { borrowerType: 'individual', ...applicationData }, ...extra });

test('prefill: three address sources, clan name, all active loans, score explanation and typed collaterals', () => {
  const { answers } = buildPrefill(loanDoc({
    borrower: { firstName: 'Болд', lastName: 'Бат', address: 'Миний хаяг' },
    kyc: { idCard: { clanName: 'Боржигин', lastName: 'Бат', firstName: 'Болд', address: 'ҮБ-ийн хаяг' }, addressReference: { address: 'Лавлагааны хаяг' } },
    creditBureau: { creditBureauScore: 742, scoreRatingText: 'Сайн', scoreScaleMin: 300, scoreScaleMax: 850, primaryLoans: bureauLoans },
    collaterals: [{ type: 'vehicle', vehicle: { make: 'Toyota', plateNumber: '1234УБА' } }, { type: 'real_estate', property: { address: 'Дорнод', area: '60' } }, { type: 'deposit', files: [{ fieldName: 'file_deposit_statement' }] }],
  }), 'individual');
  assert.equal(answers.clanName, 'Боржигин');
  assert.deepEqual(answers.addressSources, { application: 'Миний хаяг', idCard: 'ҮБ-ийн хаяг', reference: 'Лавлагааны хаяг' });
  assert.equal(answers.loanHistory.length, 2, 'every active loan, closed ones skipped');
  assert.equal(answers.loanHistory.some(row => 'collateral' in row), false, 'no collateral column');
  assert.ok(String(answers.scoringExplanation).includes('Сайн'), "report's own rating text is used");
  assert.deepEqual(answers.collaterals.map(row => row.type).sort(), ['deposit', 'real_estate', 'vehicle']);
  assert.equal(answers.assets, undefined);
  assert.equal(answers.monthlyRate, undefined);
});

test('prefill: AI address is not shown as the applicant\'s own address', () => {
  const { answers } = buildPrefill(loanDoc({ borrower: { address: 'ҮБ-ээс уншсан', addressFromAi: true }, kyc: { idCard: { address: 'ҮБ-ээс уншсан' } } }), 'individual');
  assert.equal(answers.addressSources.application, undefined);
  assert.equal(answers.addressSources.idCard, 'ҮБ-ээс уншсан');
});

test('score explanation falls back to a labelled general band table when the report has no rating text', () => {
  const { answers } = buildPrefill(loanDoc({ creditBureau: { creditBureauScore: 760, primaryLoans: [] } }), 'individual');
  assert.ok(answers.scoringExplanation && /ерөнхий|лавлах/i.test(answers.scoringExplanation));
});

test('AI intake: ID card and address reference are stored separately and never overwrite applicant data', () => {
  const at = new Date('2026-12-15T00:00:00Z');
  const start = { borrower: { firstName: 'Болд', address: 'Миний хаяг' } };
  const withKyc = mergeKycResult(start, { idCard: { clanName: 'Боржигин', address: 'ҮБ хаяг' }, addressReference: { address: 'Лавлагаа хаяг' } }, at);
  assert.equal(withKyc.kyc.idCard.clanName, 'Боржигин'); assert.equal(withKyc.kyc.addressReference.address, 'Лавлагаа хаяг');
  assert.equal(withKyc.kyc.idCard.extractedAt, at);
  assert.equal(withKyc.borrower.address, 'Миний хаяг'); assert.equal(start.kyc, undefined, 'input is not mutated');
  const merged = mergeAutoIntakeResult(withKyc, { borrower: { clanName: 'Боржигин', lastName: 'Бат', firstName: 'Өөр', address: 'ҮБ хаяг', regNo: 'УБ90050112' } });
  assert.equal(merged.borrower.firstName, 'Болд', 'applicant value kept');
  assert.equal(merged.borrower.clanName, 'Боржигин'); assert.equal(merged.borrower.lastName, 'Бат');
  assert.equal(merged.borrower.address, 'Миний хаяг'); assert.equal(merged.borrower.addressFromAi, undefined);
  const empty = mergeAutoIntakeResult({}, { borrower: { address: 'ҮБ хаяг' } });
  assert.equal(empty.borrower.address, 'ҮБ хаяг'); assert.equal(empty.borrower.addressFromAi, true, 'fallback is flagged');
  assert.deepEqual(mergeKycResult({ kyc: { idCard: { a: 1 } } }, { addressReference: { address: 'x' } }, at).kyc.idCard, { a: 1 }, 'the other record stays');
});

test('collaterals follow the uploaded certificate files (car, real estate, deposit, several)', () => {
  const file = fieldName => ({ fieldName, fileName: `${fieldName}.pdf` });
  assert.deepEqual(collateralsFromFiles([]), []);
  const car = collateralsFromFiles([file('file_car_cert'), file('file_car_photos')]);
  assert.equal(car.length, 1); assert.equal(car[0].type, 'vehicle'); assert.equal(car[0].files.length, 2);
  const estate = collateralsFromFiles([file('file_prop_cert'), file('file_prop_photos'), file('file_prop_map')]);
  assert.equal(estate[0].type, 'real_estate'); assert.equal(estate[0].files.length, 3);
  const two = collateralsFromFiles([file('file_car_cert'), file('file_car_cert'), file('file_prop_cert'), file('file_deposit_statement')]);
  assert.deepEqual(two.map(item => item.type), ['vehicle', 'vehicle', 'real_estate', 'deposit']);
  const data = quickApplicationData({ firstname: 'А', lastname: 'Б', regNo: 'УБ90050112', phone: '99001234', amount: 1, term: 1 }, [file('file_car_cert')]);
  assert.equal(data.collaterals[0].type, 'vehicle');
});

test('IBAN normalisation also strips hyphens', () => {
  assert.equal(normalizeIban('mn12-3456 7890'), 'MN1234567890');
});

test('staff edit: unchanged legacy gaps warn, touched fields are strict', () => {
  const stored = { firstName: 'Болд', lastName: 'Бат', phone: '99001234', bankName: 'Хаан банк', accountNumber: '1234567890', residenceChoice: undefined };
  const same = validateStaffEdit('individual', { ...stored }, stored);
  assert.equal(same.ok, true, JSON.stringify(same.errors));
  assert.ok(same.warnings.accountNumber || same.warnings.residenceChoice, 'legacy gaps are warnings');
  assert.equal(same.value.accountNumber, '1234567890', 'stored value kept as is');
  const touched = validateStaffEdit('individual', { ...stored, accountNumber: '999' }, stored);
  assert.equal(touched.ok, false); assert.ok(touched.errors.accountNumber);
});

test('mergeKycResult never replaces good values with blanks and skips empty results', () => {
  const at = new Date();
  const start = { kyc: { idCard: { clanName: 'Боржигин', address: 'ҮБ' } } };
  const out = mergeKycResult(start, { idCard: { clanName: '', address: '  ', lastName: 'Бат' }, addressReference: { address: '' } }, at);
  assert.equal(out.kyc.idCard.clanName, 'Боржигин'); assert.equal(out.kyc.idCard.address, 'ҮБ'); assert.equal(out.kyc.idCard.lastName, 'Бат');
  assert.equal(out.kyc.addressReference, undefined, 'all-empty result is skipped');
});

test('quick upload fields include deposit statement and cadastre', () => {
  assert.ok(QUICK_FILE_FIELDS.includes('file_deposit_statement') && QUICK_FILE_FIELDS.includes('file_cadastre'));
});

test('remote URL guard: signed api.cloudinary.com download only for our own cloud', () => {
  const ok = 'https://api.cloudinary.com/v1_1/mycloud/raw/download?public_id=a&signature=x&timestamp=1';
  assert.equal(isAllowedLoanRemoteUrl(ok, 'mycloud'), true);
  assert.equal(isAllowedLoanRemoteUrl(ok, 'other'), false);
  assert.equal(isAllowedLoanRemoteUrl(ok, ''), false);
  for (const bad of ['https://api.cloudinary.com/v1_1/mycloud2/raw/download', 'https://api.cloudinary.com.evil.test/v1_1/mycloud/x', 'http://api.cloudinary.com/v1_1/mycloud/x', 'https://api.cloudinary.com:8443/v1_1/mycloud/x', 'https://u@api.cloudinary.com/v1_1/mycloud/x', 'https://api.cloudinary.com/v2/mycloud/x', 'https://evil.test/v1_1/mycloud/x']) assert.equal(isAllowedLoanRemoteUrl(bad, 'mycloud'), false, bad);
  assert.equal(isAllowedLoanRemoteUrl('https://res.cloudinary.com/demo/raw/authenticated/x', 'mycloud'), true);
});

test('task files are picked by field group and de-duplicated by publicId', () => {
  const files = [{ fieldName: 'file_id', fileUrl: 'u1', publicId: 'p1' }, { fieldName: 'file_id', fileUrl: 'u1-signed', publicId: 'p1' }, { fieldName: 'file_address', fileUrl: '' }, { fieldName: 'file_address', fileUrl: 'u2', publicId: 'p2' }];
  assert.equal(dedupeFiles(files).length, 3);
  assert.equal(filesByFields(dedupeFiles(files), ['file_id']).length, 1);
  assert.equal(filesByFields(files, ['file_address']).length, 1, 'files without a URL are skipped');
});

test('AI run writes only changed paths, so staff edits on other keys survive; eligibility is stamped at creation', () => {
  const base = { borrower: { firstName: 'А', address: '' }, creditBureau: {}, kyc: undefined };
  const next = { borrower: { firstName: 'А', address: 'ҮБ', addressFromAi: true }, creditBureau: { score: 700 }, kyc: { idCard: { a: 1 } } };
  const paths = automationSetPaths(base, next);
  assert.deepEqual(Object.keys(paths).sort(), ['applicationData.borrower.address', 'applicationData.borrower.addressFromAi', 'applicationData.creditBureau.score', 'applicationData.kyc'].sort());
  assert.equal(paths['applicationData.borrower.firstName'], undefined);
  assert.deepEqual(automationSetPaths(base, base), {});
  assert.equal(isAiAutomationEligible({ applicationData: { aiAutomation: true } }), true);
  assert.equal(isAiAutomationEligible({ applicationData: {} }), false, 'old requests never auto-run');
  assert.equal(isAiAutomationEligible({}), false);
});

test('returned questionnaire is completed with data read from documents after the link was created', () => {
  const answers = { lastName: 'Бат', firstName: 'Болд', clanName: '', phone: '99001234', addressSources: { application: 'А хаяг' } };
  const prefill = { answers: { lastName: 'ӨӨР', clanName: 'Боржигин', addressSources: { application: 'А хаяг', idCard: 'ИҮ хаяг', addressReference: 'Лавлагааны хаяг' } } };
  const { answers: out, filledKeys } = refreshWithPrefill('individual', answers, prefill);
  assert.equal(out.lastName, 'Бат', 'applicant value wins');
  assert.equal(out.clanName, 'Боржигин', 'empty field filled from documents');
  assert.equal(out.phone, '99001234');
  assert.deepEqual(out.addressSources, prefill.answers.addressSources, 'system field refreshed');
  assert.deepEqual(filledKeys, ['clanName']);
});
