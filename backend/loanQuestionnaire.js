// "Дэлгэрэнгүй анкет" (detailed borrower questionnaire): staff creates a 3-day secure link, the applicant reviews a
// prefilled form on a public page and submits once. Design: docs/design/detailed-questionnaire.md.
// Existing requests are never rewritten: the only write is the additive `loanQuestionnaires` array (+ history/taskUpdatedAt).
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { PRODUCTS_MAP } from '../shared/loanFormConfig.js';
import { TERMINAL_TASK_STATUSES, deriveTaskState } from '../shared/loanTaskStatus.js';
import {
  QUESTIONNAIRE_FORM_LABELS, QUESTIONNAIRE_FORM_TYPES, QUESTIONNAIRE_LINK_DAYS, QUESTIONNAIRE_VERSION,
  computeTotals, getQuestionnaireForm, isQuestionnaireReceived, questionnaireStatus, questionnaireSummary, isQuestionnaireFormType, normalizeScalar, questionnaireFields, validateQuestionnaire,
} from '../shared/loanQuestionnaireSchema.js';
import { createIntakeLimiter } from './loanIntake.js';
import { HttpError, hashToken, maskEmail } from './loanTasks.js';
import { applicantFooter, clean, layout, ubDateTime } from './loanTaskEmails.js';
import { isValidEmailAddress } from './mailer.js';
import { resolvePermissions } from '../shared/permissions.js';

const { Schema } = mongoose;
const Mixed = Schema.Types.Mixed;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const OBJECT_ID_RE = /^[a-f\d]{24}$/i;
export const QUESTIONNAIRE_PUBLIC_BODY_LIMIT = '256kb';
export const QUESTIONNAIRE_MAX_PER_REQUEST = 10;
export const isQuestionnairePublicRequest = req => /^\/api\/loan-questionnaire\//.test(String(req?.path || req?.url || ''));

// ---------- Schema (additive only; no defaults so legacy documents never materialize it) ----------
const QuestionnaireSchema = new Schema({
  formType: String, version: Number,
  tokenHash: String, createdAt: Date, expiresAt: Date, revokedAt: Date, submittedAt: Date, draftSavedAt: Date,
  createdBy: { userId: String, name: String },
  prefilledKeys: { type: [String], default: undefined },
  answers: { type: Mixed },
  // Staff review: the applicant's original answers stay immutable in submittedAnswers; staff edits go to answers + editLog.
  submittedAnswers: { type: Mixed },
  rev: Number,
  confirmedAt: Date, confirmedBy: { userId: String, name: String },
  editLog: { type: [new Schema({ at: Date, by: { userId: String, name: String }, keys: [String] }, { _id: false })], default: undefined },
  printLog: { type: [new Schema({ at: Date, by: { userId: String, name: String } }, { _id: false })], default: undefined },
}, { _id: true });

export const LOAN_QUESTIONNAIRE_SCHEMA_FIELDS = { loanQuestionnaires: { type: [QuestionnaireSchema], default: undefined } };
export function applyLoanQuestionnaireSchema(schema) {
  schema.add(LOAN_QUESTIONNAIRE_SCHEMA_FIELDS);
  schema.index({ 'loanQuestionnaires.tokenHash': 1 }, { sparse: true });
  return schema;
}

// ---------- Prefill (pure) ----------
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const asList = value => (Array.isArray(value) ? value : []);
const pickText = (...values) => {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return '';
};
const positive = value => { const number = Number(value); return Number.isFinite(number) && number > 0 ? number : 0; };
// Finite, non-negative, explicitly present number (null / '' / NaN are NOT zero).
const finiteAmount = value => (value === null || value === undefined || (typeof value === 'string' && !value.trim()) || typeof value === 'boolean' ? null : (Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : null));
// Signed finite number (equity / net profit may be negative); null / '' / boolean / NaN are absent.
const signedAmount = value => (value === null || value === undefined || (typeof value === 'string' && !value.trim()) || typeof value === 'boolean' ? null : (Number.isFinite(Number(value)) ? Number(value) : null));
const pad2 = value => String(value ?? '').padStart(2, '0');
const isoDate = value => (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim()) ? value.trim() : '');

export function normalizeGender(value) {
  const text = String(value || '').trim().toLowerCase();
  if (!text) return '';
  if (text.startsWith('эм') || text === 'f' || text.startsWith('female') || text.startsWith('woman')) return 'female';
  if (text.startsWith('эр') || text === 'm' || text.startsWith('male') || text.startsWith('man')) return 'male';
  return '';
}
// Mongolian register: 2 letters + YYMMDD + gender digit (odd = male) + check digit.
export function genderFromRegister(regNo) {
  const digits = String(regNo || '').replace(/\s+/g, '').slice(2);
  if (!/^\d{8}$/.test(digits)) return '';
  return Number(digits[6]) % 2 === 1 ? 'male' : 'female';
}

export function borrowerTypeOf(loan) {
  const type = loan?.applicationData?.borrowerType || loan?.userType;
  return type === 'organization' ? 'organization' : 'individual';
}

function monthsBetween(from, to) {
  const a = new Date(from); const b = new Date(to);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime()) || b <= a) return 0;
  return Math.max(1, Math.round((b.getTime() - a.getTime()) / (30.4375 * 86400000)));
}

function workHistoryFromInsurance(analysis) {
  const employers = asList(analysis?.employers).filter(item => isObject(item) && pickText(item.name));
  if (!employers.length) return [];
  const items = asList(analysis?.insuranceItems).filter(isObject);
  const sorted = [...employers].sort((x, y) => (Number(y.toYear) * 12 + Number(y.toMonth)) - (Number(x.toYear) * 12 + Number(x.toMonth)));
  return sorted.slice(0, 8).map(employer => {
    const salaries = items.filter(item => item.employerName === employer.name).map(item => Number(item.salary)).filter(value => value > 0);
    const average = salaries.length ? Math.round(salaries.reduce((sum, value) => sum + value, 0) / salaries.length) : (employers.length === 1 ? Math.round(positive(analysis.lastSalary)) : 0);
    const period = employer.fromYear && employer.toYear ? `${employer.fromYear}-${pad2(employer.fromMonth)} – ${employer.toYear}-${pad2(employer.toMonth)}${positive(employer.monthCount) ? ` (${Math.round(employer.monthCount)} сар)` : ''}` : '';
    return { organization: pickText(employer.name), ...(period ? { period } : {}), ...(average ? { salary: average } : {}), auto: true };
  });
}

const isDepositSecured = value => /хадгалам|deposit/i.test(String(value || ''));
function loanHistoryFromBureau(bureau, otherLoans, limit = 3) {
  const loans = asList(bureau?.primaryLoans).filter(item => isObject(item) && !isDepositSecured(item.collateralType));
  if (loans.length) {
    return [...loans].sort((x, y) => String(y.issueDate || '').localeCompare(String(x.issueDate || ''))).slice(0, limit).map(loan => {
      const months = monthsBetween(loan.issueDate, loan.dueDate);
      return {
        institution: pickText(loan.institution), ...(finiteAmount(loan.balance) !== null ? { balance: finiteAmount(loan.balance) } : {}),
        ...(pickText(loan.loanType) ? { loanType: pickText(loan.loanType) } : {}), ...(months ? { term: `${months} сар` } : {}),
        ...(positive(loan.interestRate) ? { rate: Number(loan.interestRate) } : {}), ...(positive(loan.estimatedMonthlyPayment) ? { payment: Number(loan.estimatedMonthlyPayment) } : {}),
        ...(pickText(loan.collateralType) ? { collateral: pickText(loan.collateralType) } : {}), auto: true,
      };
    });
  }
  return asList(otherLoans).filter(item => isObject(item) && pickText(item.lender)).slice(0, limit).map(loan => ({
    institution: pickText(loan.lender), ...(finiteAmount(loan.balance) !== null ? { balance: finiteAmount(loan.balance) } : {}), ...(positive(loan.monthlyPayment) ? { payment: Number(loan.monthlyPayment) } : {}), auto: true,
  }));
}

const SCORING_KEYS = ['scoringProvider', 'scoringScore', 'scoringDate', 'scoringReportType'];
export const scoringOfAnswers = answers => { const out = {}; for (const key of SCORING_KEYS) if (isObject(answers) && answers[key] !== undefined && answers[key] !== '') out[key] = answers[key]; return Object.keys(out).length ? out : null; };
const SCORING_FILES = { file_sainscore: 'ЗМС скоринг (SainScore)', file_fico: 'FICO скоринг' };
const REPORT_TYPES = { credit_score_report: 'Скорингийн тайлан', credit_report: 'Зээлийн лавлагаа', credit_bureau_reference: 'ЗМС лавлагаа' };
// Credit-bureau scoring shown to the applicant: provider/type, score, report date, report type ONLY.
// Internal assessment fields (finalRating, analysis, summary, ...) are deliberately never read here.
export function scoringFromLoan(loan, bureau) {
  const files = [...asList(loan?.fileDetails), ...asList(loan?.taskFiles)].filter(isObject);
  const labels = [...new Set(files.map(file => SCORING_FILES[file.fieldName]).filter(Boolean))];
  const score = finiteAmount(bureau?.creditBureauScore);
  const hasScore = score !== null && score > 0;
  if (!hasScore && !labels.length) return null;
  const provider = labels.join(' / ') || pickText(bureau?.bureauName);
  const reportDate = hasScore || bureau ? pickText(bureau?.reportDate) : '';
  const reportType = REPORT_TYPES[pickText(bureau?.reportType)] || '';
  return {
    ...(provider ? { scoringProvider: provider } : {}), ...(hasScore ? { scoringScore: score } : {}),
    ...(reportDate ? { scoringDate: reportDate } : {}), ...(reportType ? { scoringReportType: reportType } : {}),
  };
}

const latestEmployer = analysis => {
  const employers = asList(analysis?.employers).filter(item => isObject(item) && pickText(item.name));
  return [...employers].sort((x, y) => (Number(y.toYear) * 12 + Number(y.toMonth)) - (Number(x.toYear) * 12 + Number(x.toMonth)))[0] || null;
};

const rowsFrom = (list, map, limit) => asList(list).filter(isObject).slice(0, limit).map(item => {
  const row = {};
  for (const [key, source, kind] of map) {
    const value = kind === 'num' ? signedAmount(item[source]) : pickText(item[source]);
    if (value !== null && value !== '') row[key] = value;
  }
  return Object.keys(row).length ? { ...row, auto: true } : null;
}).filter(Boolean);

const SCALE = { thousand: 1000, million: 1000000 };
// applicationData.financialReports.analysis (AI financial statement result) -> one period row. Foreign currency is skipped.
export function financialsFromAnalysis(analysis) {
  if (!isObject(analysis)) return [];
  const currency = pickText(analysis.currency).toUpperCase();
  if (currency && !['MNT', 'UNKNOWN'].includes(currency)) return [];
  const factor = SCALE[analysis.scale] || 1;
  const bs = isObject(analysis.balanceSheet) ? analysis.balanceSheet : {};
  const is = isObject(analysis.incomeStatement) ? analysis.incomeStatement : {};
  const pick = value => { const number = signedAmount(value); return number === null ? null : Math.round(number * factor); };
  const period = pickText(analysis.periodEnd, analysis.reportingDate).slice(0, 60);
  const row = {};
  for (const [key, value] of [['totalAssets', bs.totalAssets], ['currentAssets', bs.currentAssets], ['totalLiabilities', bs.totalLiabilities], ['bankLoans', bs.totalDebt], ['equity', bs.equity], ['revenue', is.revenue], ['netProfit', is.netProfit]]) {
    const number = pick(value);
    if (number !== null && (number !== 0 || value === 0)) row[key] = number;
  }
  if (!Object.keys(row).length) return [];
  return [{ ...(period ? { period } : {}), ...row, auto: true }];
}

function assetsFromCollaterals(collaterals) {
  const rows = [];
  for (const item of asList(collaterals)) {
    if (!isObject(item)) continue;
    if (item.type === 'vehicle' && isObject(item.vehicle)) {
      const v = item.vehicle;
      const name = ['Тээврийн хэрэгсэл:', pickText(v.make), pickText(v.model), pickText(v.year), pickText(v.plateNumber) && `(${pickText(v.plateNumber)})`].filter(Boolean).join(' ');
      if (pickText(v.make, v.model, v.plateNumber)) rows.push({ name: name.slice(0, 160), ...(pickText(v.ownerName) ? { owner: pickText(v.ownerName) } : {}), auto: true });
    } else if (item.type === 'real_estate' && isObject(item.property)) {
      const p = item.property;
      if (pickText(p.propertyType, p.address, p.certificateNumber)) {
        rows.push({
          name: ['Үл хөдлөх хөрөнгө:', pickText(p.propertyType), pickText(p.address)].filter(Boolean).join(' ').slice(0, 160),
          ...(pickText(p.ownerName) ? { owner: pickText(p.ownerName) } : {}), ...(isoDate(p.registrationDate) ? { startDate: isoDate(p.registrationDate) } : {}), auto: true,
        });
      }
    }
  }
  return rows.slice(0, 10);
}

function repaymentSourcesOf(loan) {
  const income = loan?.taskAnswers?.income_source;
  const map = { salary: ['salary'], business: ['business'], salary_business: ['salary', 'business'], other: ['other'] };
  if (typeof income === 'string' && map[income]) return map[income];
  const free = pickText(loan?.repaymentSource, loan?.applicationData?.loanRequest?.repaymentSource);
  const out = [];
  if (/цалин/i.test(free)) out.push('salary');
  if (/бизнес|худалдаа|борлуулалт/i.test(free)) out.push('business');
  return out;
}

// -> { answers, prefilledKeys }. Only values with a real source are set; unknown sources stay empty.
export function buildPrefill(loan, formType) {
  const app = isObject(loan?.applicationData) ? loan.applicationData : {};
  const b = isObject(app.borrower) ? app.borrower : {};
  const o = isObject(app.org) ? app.org : {};
  const lr = isObject(app.loanRequest) ? app.loanRequest : {};
  const income = isObject(app.incomeResearch) ? app.incomeResearch : {};
  const insurance = isObject(income.socialInsuranceAnalysis) ? income.socialInsuranceAnalysis : null;
  const bureau = isObject(app.creditBureau) && Object.keys(app.creditBureau).length ? app.creditBureau : null;
  const raw = {};
  const set = (key, value) => { if (value !== undefined && value !== null && value !== '' && value !== 0 && !(Array.isArray(value) && !value.length)) raw[key] = value; };

  set('loanType', pickText(loan?.taskForm?.productName, PRODUCTS_MAP[loan?.selectedProduct], PRODUCTS_MAP[lr.product]));
  set('amount', positive(loan?.amount) || positive(lr.amount));
  set('termMonths', positive(loan?.term) || positive(lr.term));
  set('purpose', pickText(loan?.purpose, lr.purpose));
  set('assets', assetsFromCollaterals(app.collaterals));
  for (const [key, value] of Object.entries(scoringFromLoan(loan, bureau) || {})) set(key, value);

  if (formType === 'individual') {
    set('repaymentSources', repaymentSourcesOf(loan));
    set('lastName', pickText(b.lastName, loan?.lastname));
    set('firstName', pickText(b.firstName, loan?.firstname));
    const regNo = pickText(b.regNo, loan?.regNo).replace(/\s+/g, '').toUpperCase();
    set('regNo', regNo);
    set('gender', normalizeGender(b.gender) || genderFromRegister(regNo));
    set('address', pickText(b.address, loan?.address));
    set('phone', pickText(b.phone, loan?.phone));
    set('email', pickText(b.email, loan?.email));
    set('workHistory', workHistoryFromInsurance(insurance));
    const employer = latestEmployer(insurance);
    set('currentEmployer', pickText(b.employer, b.workplace, employer?.name));
    set('currentPosition', pickText(b.position, b.jobTitle));
    set('currentWorkAddress', pickText(b.workAddress));
    set('currentWorkPhone', pickText(b.workPhone));
    if (employer && !pickText(b.employer, b.workplace) && employer.fromYear) set('currentWorkSince', `${employer.fromYear}-${pad2(employer.fromMonth)}`);
    if (insurance) set('incomeBorrower', Math.round(positive(insurance.lastSalary) || positive(insurance.averageSalary)));
    set('loanHistory', loanHistoryFromBureau(bureau, app.otherLoans));
    if (bureau) set('expenseLoanPayment', Math.round(positive(bureau.summary?.estimatedMonthlyPayment)));
  } else {
    set('legalName', pickText(o.orgName, loan?.orgName));
    set('legalForm', pickText(o.legalForm, loan?.legalForm));
    set('orgRegNo', pickText(o.orgRegNo, loan?.orgRegNo));
    set('stateRegNo', pickText(o.stateRegNo, o.certificateNumber));
    set('foundedDate', isoDate(o.foundedDate));
    set('employeeCount', Math.round(positive(o.employeeCount)));
    set('officialAddress', pickText(o.orgAddress, o.address, loan?.orgAddress));
    set('actualAddress', pickText(o.actualAddress));
    set('phone', pickText(o.contactPhone, loan?.contactPhone, loan?.phone));
    set('email', pickText(o.email, loan?.email));
    set('mainActivity', pickText(o.industry));
    set('activityDescription', asList(o.activities).map(item => pickText(item)).filter(Boolean).join('; ') || pickText(o.activities));
    const license = isObject(o.license) ? o.license : {};
    set('licenseNumber', pickText(license.number));
    set('licenseType', pickText(license.type));
    set('licenseExpiry', isoDate(license.expiryDate));
    set('shareholders', rowsFrom(o.shareholders, [['name', 'name'], ['regNo', 'regNo'], ['citizenship', 'citizenship'], ['shares', 'shares', 'num'], ['percent', 'percent', 'num']], 20));
    set('boardMembers', rowsFrom(o.boardMembers, [['name', 'name'], ['role', 'role'], ['regNo', 'regNo'], ['phone', 'phone']], 15));
    const ubo = rowsFrom(o.beneficialOwners, [['name', 'name'], ['regNo', 'regNo'], ['percent', 'percent', 'num'], ['address', 'address']], 10);
    set('beneficialOwners', ubo.length ? ubo : (pickText(o.ownerName) ? [{ name: pickText(o.ownerName), auto: true }] : []));
    const position = pickText(loan?.contactPosition);
    const contactIsDirector = /захирал|гүйцэтгэх|ceo|director|ерөнхийлөгч/i.test(position);
    const directorName = pickText(o.ceoName) || (contactIsDirector ? pickText(o.contactName, loan?.contactName) : '');
    set('dirName', directorName);
    if (directorName) {
      set('dirPosition', position || (pickText(o.ceoName) ? 'Гүйцэтгэх захирал' : ''));
      if (!pickText(o.ceoName)) { set('dirPhone', pickText(o.contactPhone, loan?.contactPhone)); set('dirEmail', pickText(o.email, loan?.email)); }
    }
    set('accName', pickText(o.chiefAccountantName));
    const resolution = isObject(o.boardResolution) ? o.boardResolution : {};
    if (isoDate(resolution.decisionDate) || pickText(resolution.decisionNumber) || positive(resolution.approvedAmount)) set('boardApproved', 'yes');
    set('boardDecisionDate', isoDate(resolution.decisionDate));
    set('boardDecisionNumber', pickText(resolution.decisionNumber));
    set('boardApprovedAmount', positive(resolution.approvedAmount));
    set('financials', financialsFromAnalysis(app.financialReports?.analysis));
    set('loanHistory', loanHistoryFromBureau(bureau, app.otherLoans, 10));
    if (bureau) set('expenseLoanPayment', Math.round(positive(bureau.summary?.estimatedMonthlyPayment)));
  }

  // Keep only fields that exist in the form and pass the same normalization the applicant's submit will use.
  const answers = {};
  const prefilledKeys = [];
  for (const field of questionnaireFields(formType)) {
    if (!Object.hasOwn(raw, field.key) || field.type === 'computed') continue;
    const value = raw[field.key];
    if (field.type === 'table') {
      const rows = asList(value).slice(0, field.maxRows).map(row => {
        const out = {};
        for (const column of field.columns) {
          const result = normalizeScalar(column, row[column.key]);
          if (!result.error && result.value !== undefined) out[column.key] = result.value;
        }
        return Object.keys(out).length ? { ...out, auto: true } : null;
      }).filter(Boolean);
      if (rows.length) { answers[field.key] = rows; prefilledKeys.push(field.key); }
      continue;
    }
    const result = normalizeScalar(field, value);
    // A source value that does not pass validation (e.g. unusual register format) is still shown for the applicant to fix.
    if (result.error) { if (typeof value === 'string' && value.length <= (field.max || 120)) { answers[field.key] = value; prefilledKeys.push(field.key); } continue; }
    if (result.value !== undefined) { answers[field.key] = result.value; prefilledKeys.push(field.key); }
  }
  answers.currency = 'MNT';
  return { answers: computeTotals(formType, answers), prefilledKeys };
}

// ---------- Email ----------
export function applicantQuestionnaire({ reference, productName, formLabel, link, expiresAt, companyPhone } = {}) {
  const ref = clean(reference);
  return {
    template: 'applicant_questionnaire',
    subject: `Дэлгэрэнгүй анкет бөглөнө үү — ${ref}`,
    ...layout([
      'Сайн байна уу,',
      'Таны зээлийн хүсэлтийн дагуу дэлгэрэнгүй анкет бөглөх шаардлагатай байна. Мэдээллийн нэлээд хэсгийг урьдчилан бөглөсөн тул шалгаад, дутууг нөхөж илгээнэ үү.',
      `Хүсэлтийн дугаар: ${ref}`,
      ...(clean(productName) ? [`Бүтээгдэхүүн: ${clean(productName)}`] : []),
      `Анкетын төрөл: ${clean(formLabel)}`,
      ...(ubDateTime(expiresAt) ? [`Холбоос ${ubDateTime(expiresAt)} хүртэл хүчинтэй. Анкетыг зөвхөн нэг удаа илгээнэ.`] : []),
      ...applicantFooter(companyPhone, 'Энэ имэйлд хариу бичих шаардлагагүй, доорх товчоор анкетаа бөглөнө үү.'),
    ], { link: clean(link), linkLabel: 'Анкет бөглөх' }),
  };
}
export function staffQuestionnaireSubmitted({ reference, productName, adminUrl } = {}) {
  const ref = clean(reference);
  return {
    template: 'staff_questionnaire_submitted',
    subject: `Харилцагч дэлгэрэнгүй анкет илгээлээ — ${ref}`,
    ...layout(['Сайн байна уу,', 'Харилцагч дэлгэрэнгүй анкетаа илгээлээ.', `Хүсэлтийн дугаар: ${ref}`, ...(clean(productName) ? [`Бүтээгдэхүүн: ${clean(productName)}`] : [])], { link: clean(adminUrl), linkLabel: 'Админ хэсэгт нээх' }),
  };
}

// ---------- Presentation ----------
export { questionnaireStatus, questionnaireSummary };
const isReceived = isQuestionnaireReceived;
export function toStaffQuestionnaire(q, at, flags = {}) {
  const status = questionnaireStatus(q, at);
  return {
    id: String(q._id || ''), formType: q.formType, formLabel: QUESTIONNAIRE_FORM_LABELS[q.formType] || '', status,
    createdAt: q.createdAt || null, expiresAt: q.expiresAt || null, submittedAt: q.submittedAt || null, draftSavedAt: q.draftSavedAt || null,
    createdBy: { name: q.createdBy?.name || '' }, prefilledKeys: asList(q.prefilledKeys), scoring: scoringOfAnswers(q.answers),
    ...(isReceived(status) ? {
      revision: Number(q.rev) || 0, answers: q.answers || {}, edited: asList(q.editLog).length > 0,
      editLog: asList(q.editLog).map(entry => ({ at: entry.at || null, by: entry.by?.name || '', keys: asList(entry.keys) })),
      confirmedAt: q.confirmedAt || null, confirmedBy: q.confirmedBy?.name || '', printCount: asList(q.printLog).length,
      can: { edit: status === 'submitted' && Boolean(flags.edit), confirm: status === 'submitted' && Boolean(flags.edit), unlock: status === 'confirmed' && Boolean(flags.unlock), print: status === 'confirmed' },
    } : {}),
  };
}

const actorOf = user => ({ userId: String(user?._id || ''), name: String(user?.name || user?.email || 'Ажилтан'), system: false });
const SELECT = '_id fileDetails.fieldName taskFiles.fieldName applicationReference selectedProduct status taskStatus taskOutcome assignee userType applicationData taskAnswers taskForm.productName lastname firstname regNo phone email address orgName orgRegNo orgAddress contactName contactPhone contactPosition amount term purpose repaymentSource loanQuestionnaires';

// ---------- Routes ----------
export function registerLoanQuestionnaireRoutes({
  app, LoanRequest, User, authenticateUser, createLog = async () => {}, mailer, getCompanyPhone = async () => '',
  env = process.env, now = () => new Date(), schedule = setImmediate, randomBytes = crypto.randomBytes, logger = console,
  getPermissions = async user => resolvePermissions(user),
}) {
  const enabled = () => env.LOAN_TASKS_ENABLED === 'true';
  const ensureEnabled = (_req, res, next) => (enabled() ? next() : res.status(503).json({ message: 'Энэ үйлчилгээ түр идэвхгүй байна.', code: 'DISABLED' }));
  const loadPerms = async req => {
    if (req.perms) return req.perms;
    try { req.perms = await getPermissions(req.user); } catch { req.perms = resolvePermissions(req.user); }
    return req.perms;
  };
  const requireStaff = async (req, res, next) => {
    const perms = await loadPerms(req);
    return perms.has('loan_requests.view_all') || perms.has('loan_requests.view_assigned') ? next() : res.status(403).json({ message: 'Хүсэлт харах эрхгүй байна.' });
  };
  const viewsAll = req => Boolean(req.perms?.has('loan_requests.view_all'));
  const scopeOf = req => (viewsAll(req) ? {} : { 'assignee.userId': String(req.user?._id || '') });
  const isAssignee = (req, loan) => Boolean(loan?.assignee?.userId) && String(loan.assignee.userId) === String(req.user?._id || '');
  const readLimiter = createIntakeLimiter({ max: Number.parseInt(env.LOAN_QUESTIONNAIRE_READ_MAX, 10) || 300 });
  const saveLimiter = createIntakeLimiter({ max: Number.parseInt(env.LOAN_QUESTIONNAIRE_SAVE_MAX, 10) || 60 });
  // Writes are limited per client address AND per link (an honest NAT'd applicant retrying one link is not locked out by neighbours):
  // an address-wide ceiling plus a tighter per-(address, link) bucket. Counted only for well-formed tokens.
  const submitCeiling = createIntakeLimiter({ max: Number.parseInt(env.LOAN_QUESTIONNAIRE_SUBMIT_CEILING, 10) || 120 });
  const perLinkLimiter = max => {
    const inner = createIntakeLimiter({ max });
    return (req, res, next) => {
      const token = String(req.params?.token || '');
      if (!TOKEN_RE.test(token)) return next();
      return inner({ ...req, ip: `${req.ip || req.socket?.remoteAddress || 'unknown'}|${hashToken(token).slice(0, 16)}`, socket: req.socket }, res, next);
    };
  };
  const submitLink = perLinkLimiter(Number.parseInt(env.LOAN_QUESTIONNAIRE_SUBMIT_MAX, 10) || 30);
  const submitLimiter = (req, res, next) => submitCeiling(req, res, error => (error ? next(error) : submitLink(req, res, next)));
  // QUESTIONNAIRE_BASE_URL wins; otherwise the fixed public SPA host (never derived from ADMIN_APP_URL, which may point elsewhere).
  const baseUrl = () => String(env.QUESTIONNAIRE_BASE_URL || 'https://www.scm.mn/anket').replace(/[?#].*$/, '').replace(/\/+$/, '');
  if (!env.QUESTIONNAIRE_BASE_URL && env.NODE_ENV !== 'production') logger.warn?.(`[loan-questionnaire] QUESTIONNAIRE_BASE_URL is not set; links will use ${baseUrl()}`);
  const adminUrl = () => env.ADMIN_APP_URL || 'https://www.scm.mn/admin';
  const mailEnabled = () => mailer?.enabled === true && typeof mailer?.send === 'function';

  const fail = (res, error) => {
    const known = error instanceof HttpError;
    const status = known && Number.isInteger(error.status) ? error.status : 500;
    if (status === 500) logger.error?.(`[loan-questionnaire] unexpected error name=${error?.name || 'Error'}`);
    const errors = known && error.errors && Object.keys(error.errors).length ? { errors: error.errors } : {};
    res.status(status).json({ message: status === 500 ? 'Хүсэлтийг боловсруулахад алдаа гарлаа.' : error.message, ...(known && error.code ? { code: error.code } : {}), ...errors });
  };
  const validId = id => { if (!OBJECT_ID_RE.test(id || '')) throw new HttpError('Хүсэлтийн ID буруу байна.', 400); return id; };
  const linkInvalid = () => new HttpError('Холбоос хүчингүй эсвэл хугацаа нь дууссан байна.', 404, { code: 'LINK_INVALID' });
  const productNameOf = loan => loan.taskForm?.productName || PRODUCTS_MAP[loan.selectedProduct] || loan.selectedProduct || '';
  const companyPhone = async () => { try { return String((await getCompanyPhone()) || ''); } catch { return ''; } };

  const recordEmail = async (loanId, template, result, { subject = '', to = '', actor }) => {
    try {
      await LoanRequest.updateOne({ _id: loanId }, { $push: { taskHistory: { at: now(), type: 'email', email: { template, result, subject: String(subject).slice(0, 200), to: String(to).slice(0, 200) }, actor } } });
    } catch { logger.error?.('[loan-questionnaire] email history write failed'); }
  };
  // Never affects the HTTP response; email is sent only when the mailer is enabled.
  const deliver = (loanId, build, actor) => {
    schedule(async () => {
      try {
        const message = await build();
        if (!message?.to) return;
        const outcome = mailEnabled() ? await mailer.send(message) : { result: 'skipped' };
        await recordEmail(loanId, message.template, outcome?.result || 'failed', { subject: message.subject, to: message.to, actor });
      } catch { logger.error?.('[loan-questionnaire] email pipeline failed'); }
    });
  };
  const staffEmail = async userId => {
    if (!OBJECT_ID_RE.test(userId || '') || !User?.findById) return '';
    const staff = await User.findById(userId).select('email notificationEmail isActive').lean();
    if (!staff?.isActive) return '';
    return (typeof staff.notificationEmail === 'string' && staff.notificationEmail.trim()) || (typeof staff.email === 'string' ? staff.email : '');
  };

  // ----- Staff -----
  const loadScoped = async (req, id) => {
    const loan = await LoanRequest.findOne({ _id: id, ...scopeOf(req) }).select(SELECT).lean();
    if (!loan) throw new HttpError('Хүсэлт олдсонгүй.', 404);
    return loan;
  };
  // Same people as "Нэмэлт баримт хүсэх" (request_docs permission + assignee or manager), for every non-rejected request.
  const createCheck = (req, loan) => {
    if (deriveTaskState(loan).taskStatus === 'rejected') return { ok: false, reason: 'Татгалзсан хүсэлтэд анкет авах боломжгүй.', code: 'REJECTED' };
    if (!req.perms?.has('loan_requests.request_docs')) return { ok: false, reason: 'Энэ үйлдлийг хийх эрхгүй байна.', code: 'FORBIDDEN' };
    if (!(viewsAll(req) || isAssignee(req, loan))) return { ok: false, reason: 'Зөвхөн хариуцагч эсвэл менежер анкет авна.', code: 'FORBIDDEN' };
    if (asList(loan.loanQuestionnaires).length >= QUESTIONNAIRE_MAX_PER_REQUEST) return { ok: false, reason: 'Анкетын холбоос үүсгэх дээд хязгаарт хүрсэн байна.', code: 'LIMIT' };
    return { ok: true };
  };
  // Review (edit / confirm): assignee or manager with request_docs, never on rejected / resolved requests.
  const reviewCheck = (req, loan) => {
    if (TERMINAL_TASK_STATUSES.includes(deriveTaskState(loan).taskStatus)) return { ok: false, reason: 'Шийдвэрлэсэн хүсэлтийн анкетыг зөвхөн харна.', code: 'TERMINAL' };
    if (!req.perms?.has('loan_requests.request_docs')) return { ok: false, reason: 'Энэ үйлдлийг хийх эрхгүй байна.', code: 'FORBIDDEN' };
    if (!(viewsAll(req) || isAssignee(req, loan))) return { ok: false, reason: 'Зөвхөн хариуцагч эсвэл менежер засна.', code: 'FORBIDDEN' };
    return { ok: true };
  };
  const flagsOf = (req, loan) => ({ edit: reviewCheck(req, loan).ok, unlock: viewsAll(req) && reviewCheck(req, loan).ok });
  const emailInfo = loan => {
    const to = typeof loan.email === 'string' ? loan.email.trim() : '';
    return { hasEmail: Boolean(to) && isValidEmailAddress(to), maskedTo: to ? maskEmail(to) : '', mailEnabled: mailEnabled() };
  };

  app.get('/api/loan-tasks/:id/questionnaire', ensureEnabled, authenticateUser, requireStaff, async (req, res) => {
    try {
      const loan = await loadScoped(req, validId(req.params.id));
      const at = now();
      const check = createCheck(req, loan);
      res.set('Cache-Control', 'no-store');
      res.json({
        allowed: { create: check.ok, reason: check.ok ? '' : check.reason, code: check.ok ? '' : check.code },
        defaultFormType: borrowerTypeOf(loan), formTypes: QUESTIONNAIRE_FORM_TYPES.map(value => ({ value, label: QUESTIONNAIRE_FORM_LABELS[value] })),
        linkDays: QUESTIONNAIRE_LINK_DAYS, email: emailInfo(loan),
        summary: questionnaireSummary(loan.loanQuestionnaires, at),
        items: asList(loan.loanQuestionnaires).map(q => toStaffQuestionnaire(q, at, flagsOf(req, loan))).reverse(),
      });
    } catch (error) { fail(res, error); }
  });

  app.get('/api/loan-tasks/:id/questionnaire/preview', ensureEnabled, authenticateUser, requireStaff, async (req, res) => {
    try {
      const loan = await loadScoped(req, validId(req.params.id));
      const formType = typeof req.query?.formType === 'string' ? req.query.formType : borrowerTypeOf(loan);
      if (!isQuestionnaireFormType(formType)) throw new HttpError('Анкетын төрөл буруу байна.', 400, { errors: { formType: 'Анкетын төрөл буруу байна.' } });
      const { prefilledKeys, answers: prefillAnswers } = buildPrefill(loan, formType);
      const form = getQuestionnaireForm(formType);
      const labels = questionnaireFields(formType).filter(field => prefilledKeys.includes(field.key)).map(field => field.label);
      res.set('Cache-Control', 'no-store');
      res.json({ formType, prefilledCount: prefilledKeys.length, totalFields: questionnaireFields(formType).filter(field => field.type !== 'computed').length, prefilledLabels: labels, scoring: scoringOfAnswers(prefillAnswers), title: form.title, email: emailInfo(loan) });
    } catch (error) { fail(res, error); }
  });

  // Read-only view of the questionnaire prefilled from the request data. Computed on the fly: no link, no DB write.
  // Allowed for every request the staff member can see (rejected included); sending stays blocked by createCheck.
  app.get('/api/loan-tasks/:id/questionnaire/prefill', ensureEnabled, authenticateUser, requireStaff, async (req, res) => {
    try {
      const loan = await loadScoped(req, validId(req.params.id));
      const formType = typeof req.query?.formType === 'string' ? req.query.formType : borrowerTypeOf(loan);
      if (!isQuestionnaireFormType(formType)) throw new HttpError('Анкетын төрөл буруу байна.', 400, { errors: { formType: 'Анкетын төрөл буруу байна.' } });
      const { answers, prefilledKeys } = buildPrefill(loan, formType);
      res.set('Cache-Control', 'no-store');
      res.json({
        formType, formLabel: QUESTIONNAIRE_FORM_LABELS[formType], defaultFormType: borrowerTypeOf(loan), answers, prefilledKeys,
        scoring: scoringOfAnswers(answers), canSend: createCheck(req, loan).ok, formTypes: QUESTIONNAIRE_FORM_TYPES.map(value => ({ value, label: QUESTIONNAIRE_FORM_LABELS[value] })),
      });
    } catch (error) { fail(res, error); }
  });

  app.post('/api/loan-tasks/:id/questionnaire', ensureEnabled, authenticateUser, requireStaff, async (req, res) => {
    try {
      const id = validId(req.params.id);
      const loan = await loadScoped(req, id);
      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError('Хүсэлт буруу байна.', 400);
      if (Object.keys(body).some(key => key !== 'formType')) throw new HttpError('Зөвшөөрөгдөөгүй талбар байна.', 400);
      const formType = body.formType === undefined ? borrowerTypeOf(loan) : body.formType;
      if (!isQuestionnaireFormType(formType)) throw new HttpError('Мэдээллээ шалгана уу.', 400, { errors: { formType: 'Анкетын төрлийг сонгоно уу.' } });
      const check = createCheck(req, loan);
      if (!check.ok) throw new HttpError(check.reason, check.code === 'LIMIT' ? 409 : 403, { code: check.code });
      const at = now();
      const actor = actorOf(req.user);
      const { answers, prefilledKeys } = buildPrefill(loan, formType);
      const token = randomBytes(32).toString('base64url');
      const expiresAt = new Date(at.getTime() + QUESTIONNAIRE_LINK_DAYS * 24 * 3600 * 1000);
      const entry = {
        _id: new mongoose.Types.ObjectId(), formType, version: QUESTIONNAIRE_VERSION, tokenHash: hashToken(token), createdAt: at, expiresAt,
        createdBy: { userId: actor.userId, name: actor.name }, prefilledKeys, answers,
      };
      const history = { at, type: 'questionnaire_sent', note: `Дэлгэрэнгүй анкет (${QUESTIONNAIRE_FORM_LABELS[formType]}) илгээв · ${QUESTIONNAIRE_LINK_DAYS} хоног хүчинтэй · урьдчилан бөглөсөн ${prefilledKeys.length} талбар`, actor };
      // Only $push the new entry (never rewrite the array, so a concurrent applicant draft/submit cannot be lost); the cap is enforced atomically.
      const updated = await LoanRequest.findOneAndUpdate(
        { _id: id, ...scopeOf(req), loanQuestionnaires: { $not: { $size: QUESTIONNAIRE_MAX_PER_REQUEST } } },
        { $set: { taskUpdatedAt: at }, $push: { loanQuestionnaires: entry, taskHistory: { $each: [history] } } },
        { new: true, lean: true },
      );
      if (!updated) throw new HttpError('Өөр хэрэглэгч өөрчилсөн байна. Дахин оролдоно уу.', 409, { code: 'CONFLICT' });
      // Revoke older active (unsent-for-submit, unrevoked) links; newest wins by _id so concurrent creates never revoke each other. Submitted entries are untouched.
      await LoanRequest.updateOne(
        { _id: id },
        { $set: { 'loanQuestionnaires.$[e].revokedAt': at } },
        { arrayFilters: [{ 'e._id': { $lt: entry._id }, 'e.submittedAt': null, 'e.revokedAt': null }] },
      );
      await safeLog(req.user, 'loan_questionnaire_sent', `${id}: ${formType}`);
      const url = `${baseUrl()}/${token}`;
      const to = typeof loan.email === 'string' ? loan.email.trim() : '';
      const willEmail = Boolean(to) && isValidEmailAddress(to) && mailEnabled();
      const saved = asList(updated.loanQuestionnaires).find(q => String(q._id) === String(entry._id)) || entry;
      res.set('Cache-Control', 'no-store');
      res.json({ url, expiresAt, email: { result: willEmail ? 'queued' : 'skipped' }, questionnaire: toStaffQuestionnaire(saved, at) });
      if (willEmail) {
        const reference = loan.applicationReference || '';
        deliver(id, async () => ({ to, reference, ...applicantQuestionnaire({ reference, productName: productNameOf(loan), formLabel: QUESTIONNAIRE_FORM_LABELS[formType], link: url, expiresAt, companyPhone: await companyPhone() }) }), actor);
      }
    } catch (error) { fail(res, error); }
  });

  // ----- Staff review: edit / confirm / unlock / printed -----
  const QID = /^[a-f\d]{24}$/i;
  const loadReview = async (req, { needStatus, allowTerminal = false, managerOnly = false }) => {
    const id = validId(req.params.id);
    const qid = String(req.params.qid || '');
    if (!QID.test(qid)) throw new HttpError('Анкетын ID буруу байна.', 400);
    const loan = await loadScoped(req, id);
    const q = asList(loan.loanQuestionnaires).find(item => String(item._id) === qid);
    if (!q) throw new HttpError('Анкет олдсонгүй.', 404);
    const check = reviewCheck(req, loan);
    if (!allowTerminal && !check.ok) throw new HttpError(check.reason, check.code === 'TERMINAL' ? 409 : 403, { code: check.code });
    if (managerOnly && !viewsAll(req)) throw new HttpError('Зөвхөн менежер нээнэ.', 403, { code: 'FORBIDDEN' });
    const status = questionnaireStatus(q, now());
    if (!needStatus.includes(status)) throw new HttpError(status === 'confirmed' ? 'Анкет баталгаажсан тул засах боломжгүй. Менежер «Засварлахаар нээх»-ийг дарна.' : 'Энэ төлөвт үйлдэл хийх боломжгүй.', 409, { code: 'BAD_STATE' });
    return { id, qid, loan, q, status };
  };
  const reviewAnswer = async (req, res, { id, qid, loan }, at) => {
    const fresh = await loadScoped(req, id);
    const saved = asList(fresh.loanQuestionnaires).find(item => String(item._id) === qid);
    res.set('Cache-Control', 'no-store');
    res.json({ questionnaire: toStaffQuestionnaire(saved, at, flagsOf(req, fresh)), summary: questionnaireSummary(fresh.loanQuestionnaires, at) });
    return loan;
  };
  const changedKeys = (before, after) => [...new Set([...Object.keys(before || {}), ...Object.keys(after || {})])].filter(key => JSON.stringify(before?.[key] ?? null) !== JSON.stringify(after?.[key] ?? null)).sort();
  const STALE_MSG = 'Анкетыг өөр ажилтан өөрчилсөн байна. Дахин ачаалж шалгана уу.';
  const readRevision = body => {
    const value = body?.expectedRevision;
    if (!Number.isInteger(value) || value < 0) throw new HttpError('Анкетын хувилбар (expectedRevision) шаардлагатай.', 400);
    return value;
  };
  const revFilter = expected => (expected === 0 ? { rev: { $not: { $gt: 0 } } } : { rev: expected });
  const checkRevision = (ctx, expected) => { if ((Number(ctx.q.rev) || 0) !== expected) throw new HttpError(STALE_MSG, 409, { code: 'STALE' }); };
  const safeLog = async (...args) => { try { await createLog(...args); } catch { logger.error?.('[loan-questionnaire] audit log failed'); } };
  const LOG_CAP = -200;
  const elem = (qid, extra = {}) => ({ loanQuestionnaires: { $elemMatch: { _id: new mongoose.Types.ObjectId(qid), ...extra } } });

  app.patch('/api/loan-tasks/:id/questionnaire/:qid/answers', ensureEnabled, authenticateUser, requireStaff, async (req, res) => {
    try {
      const ctx = await loadReview(req, { needStatus: ['submitted'] });
      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => key !== 'answers' && key !== 'expectedRevision')) throw new HttpError('Хүсэлт буруу байна.', 400);
      const expected = readRevision(body);
      checkRevision(ctx, expected);
      const result = validateQuestionnaire(ctx.q.formType, readAnswers(body), { final: true, confirmed: true });
      if (!result.ok) { const errors = { ...result.errors }; delete errors.confirmed; if (Object.keys(errors).length) throw new HttpError('Мэдээллээ шалгана уу.', 400, { errors }); }
      const next = applySystemFields(ctx.q.formType, restoreAuto(ctx.q.formType, result.value, ctx.q.answers), ctx.q.answers);
      const keys = changedKeys(ctx.q.answers, next);
      const at = now();
      if (!keys.length) return reviewAnswer(req, res, ctx, at);
      const actor = actorOf(req.user);
      // Legacy submissions (before this feature) get their immutable snapshot now, once.
      if (!ctx.q.submittedAnswers) await LoanRequest.updateOne({ _id: ctx.id, ...elem(ctx.qid, { submittedAnswers: { $exists: false } }) }, { $set: { 'loanQuestionnaires.$.submittedAnswers': ctx.q.answers || {} } });
      const updated = await LoanRequest.findOneAndUpdate(
        { _id: ctx.id, ...elem(ctx.qid, { submittedAt: { $gt: new Date(0) }, confirmedAt: null, ...revFilter(expected) }) },
        { $set: { 'loanQuestionnaires.$.answers': next, taskUpdatedAt: at }, $inc: { 'loanQuestionnaires.$.rev': 1 }, $push: { 'loanQuestionnaires.$.editLog': { $each: [{ at, by: { userId: actor.userId, name: actor.name }, keys }], $slice: LOG_CAP }, taskHistory: { $each: [{ at, type: 'questionnaire_edited', note: `Ажилтан анкетыг засав (${keys.length} талбар: ${keys.slice(0, 12).join(', ')}${keys.length > 12 ? '…' : ''}).`, actor }] } } },
        { new: true, lean: true, projection: '_id' },
      );
      if (!updated) throw new HttpError(STALE_MSG, 409, { code: 'STALE' });
      await safeLog(req.user, 'loan_questionnaire_edited', `${ctx.id}: keys=${keys.length}`);
      return reviewAnswer(req, res, ctx, at);
    } catch (error) { fail(res, error); }
  });

  app.post('/api/loan-tasks/:id/questionnaire/:qid/confirm', ensureEnabled, authenticateUser, requireStaff, async (req, res) => {
    try {
      const ctx = await loadReview(req, { needStatus: ['submitted'] });
      const expected = readRevision(req.body); checkRevision(ctx, expected);
      const at = now(); const actor = actorOf(req.user);
      const updated = await LoanRequest.findOneAndUpdate(
        { _id: ctx.id, ...elem(ctx.qid, { submittedAt: { $gt: new Date(0) }, confirmedAt: null, ...revFilter(expected) }) },
        { $inc: { 'loanQuestionnaires.$.rev': 1 }, $set: { 'loanQuestionnaires.$.confirmedAt': at, 'loanQuestionnaires.$.confirmedBy': { userId: actor.userId, name: actor.name }, taskUpdatedAt: at }, $push: { taskHistory: { $each: [{ at, type: 'questionnaire_confirmed', note: 'Ажилтан дэлгэрэнгүй анкетыг баталгаажууллаа.', actor }] } } },
        { new: true, lean: true, projection: '_id' },
      );
      if (!updated) throw new HttpError(STALE_MSG, 409, { code: 'STALE' });
      await safeLog(req.user, 'loan_questionnaire_confirmed', `${ctx.id}`);
      return reviewAnswer(req, res, ctx, at);
    } catch (error) { fail(res, error); }
  });

  app.post('/api/loan-tasks/:id/questionnaire/:qid/unlock', ensureEnabled, authenticateUser, requireStaff, async (req, res) => {
    try {
      const ctx = await loadReview(req, { needStatus: ['confirmed'], managerOnly: true });
      const expected = readRevision(req.body); checkRevision(ctx, expected);
      const at = now(); const actor = actorOf(req.user);
      const updated = await LoanRequest.findOneAndUpdate(
        { _id: ctx.id, ...elem(ctx.qid, { confirmedAt: { $gt: new Date(0) }, ...revFilter(expected) }) },
        { $inc: { 'loanQuestionnaires.$.rev': 1 }, $unset: { 'loanQuestionnaires.$.confirmedAt': '', 'loanQuestionnaires.$.confirmedBy': '' }, $set: { taskUpdatedAt: at }, $push: { taskHistory: { $each: [{ at, type: 'questionnaire_unlocked', note: 'Менежер баталгаажсан анкетыг засварлахаар нээв.', actor }] } } },
        { new: true, lean: true, projection: '_id' },
      );
      if (!updated) throw new HttpError(STALE_MSG, 409, { code: 'STALE' });
      await safeLog(req.user, 'loan_questionnaire_unlocked', `${ctx.id}`);
      return reviewAnswer(req, res, ctx, at);
    } catch (error) { fail(res, error); }
  });

  // Printing is allowed for anyone who can see the request (terminal included), only after confirmation.
  app.post('/api/loan-tasks/:id/questionnaire/:qid/printed', ensureEnabled, authenticateUser, requireStaff, async (req, res) => {
    try {
      const ctx = await loadReview(req, { needStatus: ['confirmed'], allowTerminal: true });
      const at = now(); const actor = actorOf(req.user);
      const count = asList(ctx.q.printLog).length + 1;
      const updated = await LoanRequest.findOneAndUpdate(
        { _id: ctx.id, ...elem(ctx.qid, { confirmedAt: { $gt: new Date(0) } }) },
        { $push: { 'loanQuestionnaires.$.printLog': { $each: [{ at, by: { userId: actor.userId, name: actor.name } }], $slice: LOG_CAP }, taskHistory: { $each: [{ at, type: 'questionnaire_printed', note: `Дэлгэрэнгүй анкетыг хэвлэв (${count}-р удаа).`, actor }] } } },
        { new: true, lean: true, projection: '_id' },
      );
      if (!updated) throw new HttpError('Анкет баталгаажаагүй байна.', 409, { code: 'BAD_STATE' });
      await safeLog(req.user, 'loan_questionnaire_printed', `${ctx.id}: #${count}`);
      return reviewAnswer(req, res, ctx, at);
    } catch (error) { fail(res, error); }
  });

  // ----- Public (token) -----
  const findOpen = async token => {
    if (typeof token !== 'string' || !TOKEN_RE.test(token)) return null;
    const tokenHash = hashToken(token);
    const loan = await LoanRequest.findOne({ 'loanQuestionnaires.tokenHash': tokenHash })
      .select('_id applicationReference selectedProduct status taskStatus taskOutcome assignee taskForm.productName loanQuestionnaires').lean();
    const q = asList(loan?.loanQuestionnaires).find(item => item.tokenHash === tokenHash);
    if (!q || q.revokedAt) return null;
    if (deriveTaskState(loan).taskStatus === 'rejected') return null;
    if (q.submittedAt) return { loan, q, tokenHash, submitted: true };
    if (!(new Date(q.expiresAt).getTime() > now().getTime())) return null;
    return { loan, q, tokenHash, submitted: false };
  };
  const activeFilter = (tokenHash, at) => ({ loanQuestionnaires: { $elemMatch: { tokenHash, revokedAt: null, submittedAt: null, expiresAt: { $gt: at } } } });
  // `auto` (prefill hint) is never trusted from the client: keep it only on rows identical to a stored auto row.
  const restoreAuto = (formType, value, stored) => {
    const out = { ...value };
    for (const field of questionnaireFields(formType)) {
      if (field.type !== 'table' || !Array.isArray(out[field.key])) continue;
      const trusted = asList(stored?.[field.key]).filter(row => row?.auto === true).map(({ auto: _a, ...row }) => JSON.stringify(row));
      out[field.key] = out[field.key].map(row => (trusted.includes(JSON.stringify(row)) ? { ...row, auto: true } : row));
    }
    return out;
  };
  // Applicant values for system-sourced fields are ignored; the stored prefill values are kept.
  const applySystemFields = (formType, value, stored) => {
    const out = { ...value };
    for (const field of questionnaireFields(formType)) {
      if (!field.system) continue;
      delete out[field.key];
      if (stored && stored[field.key] !== undefined) out[field.key] = stored[field.key];
    }
    return out;
  };
  const readAnswers = body => {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError('Хүсэлт буруу байна.', 400);
    if (!body.answers || typeof body.answers !== 'object' || Array.isArray(body.answers)) throw new HttpError('Мэдээллээ шалгана уу.', 400, { errors: { _form: 'Мэдээлэл буруу байна.' } });
    return body.answers;
  };

  app.get('/api/loan-questionnaire/:token', ensureEnabled, readLimiter, async (req, res) => {
    try {
      res.set('Cache-Control', 'no-store');
      const found = await findOpen(req.params.token);
      if (!found) throw linkInvalid();
      const { loan, q, submitted } = found;
      const base = { requestNo: loan.applicationReference || '', productName: productNameOf(loan), formType: q.formType, formLabel: QUESTIONNAIRE_FORM_LABELS[q.formType] || '' };
      if (submitted) return res.json({ ...base, status: 'submitted', submittedAt: q.submittedAt });
      res.json({ ...base, status: 'open', expiresAt: q.expiresAt, answers: q.answers || {}, prefilledKeys: asList(q.prefilledKeys), draftSavedAt: q.draftSavedAt || null });
    } catch (error) { fail(res, error); }
  });

  app.post('/api/loan-questionnaire/:token/draft', ensureEnabled, saveLimiter, async (req, res) => {
    try {
      res.set('Cache-Control', 'no-store');
      const found = await findOpen(req.params.token);
      if (!found) throw linkInvalid();
      if (found.submitted) throw new HttpError('Анкет илгээгдсэн байна.', 409, { code: 'ALREADY_SUBMITTED' });
      const result = validateQuestionnaire(found.q.formType, readAnswers(req.body), { final: false });
      if (!result.ok) throw new HttpError('Мэдээллээ шалгана уу.', 400, { errors: result.errors });
      const at = now();
      const updated = await LoanRequest.findOneAndUpdate(
        { _id: found.loan._id, ...activeFilter(found.tokenHash, at) },
        { $set: { 'loanQuestionnaires.$.answers': applySystemFields(found.q.formType, restoreAuto(found.q.formType, result.value, found.q.answers), found.q.answers), 'loanQuestionnaires.$.draftSavedAt': at } },
        { new: true, lean: true, projection: '_id' },
      );
      if (!updated) throw linkInvalid();
      res.json({ ok: true, draftSavedAt: at });
    } catch (error) { fail(res, error); }
  });

  app.post('/api/loan-questionnaire/:token/submit', ensureEnabled, submitLimiter, async (req, res) => {
    try {
      res.set('Cache-Control', 'no-store');
      const found = await findOpen(req.params.token);
      if (!found) throw linkInvalid();
      if (found.submitted) throw new HttpError('Анкет аль хэдийн илгээгдсэн байна.', 409, { code: 'ALREADY_SUBMITTED' });
      const result = validateQuestionnaire(found.q.formType, readAnswers(req.body), { final: true, confirmed: req.body?.confirmed === true });
      if (!result.ok) throw new HttpError('Мэдээллээ шалгана уу.', 400, { errors: result.errors });
      const at = now();
      const form = QUESTIONNAIRE_FORM_LABELS[found.q.formType];
      const updated = await LoanRequest.findOneAndUpdate(
        { _id: found.loan._id, ...activeFilter(found.tokenHash, at) },
        {
          $set: { 'loanQuestionnaires.$.answers': applySystemFields(found.q.formType, restoreAuto(found.q.formType, result.value, found.q.answers), found.q.answers), 'loanQuestionnaires.$.submittedAt': at, 'loanQuestionnaires.$.submittedAnswers': applySystemFields(found.q.formType, restoreAuto(found.q.formType, result.value, found.q.answers), found.q.answers), taskUpdatedAt: at },
          $push: { taskHistory: { $each: [{ at, type: 'questionnaire_submitted', note: `Харилцагч дэлгэрэнгүй анкет (${form}) илгээлээ.`, actor: { name: 'Харилцагч', system: false } }] } },
        },
        { new: true, lean: true, projection: '_id' },
      );
      if (!updated) throw new HttpError('Анкет аль хэдийн илгээгдсэн эсвэл холбоос хүчингүй болсон байна.', 409, { code: 'ALREADY_SUBMITTED' });
      res.json({ ok: true, status: 'submitted', submittedAt: at, requestNo: found.loan.applicationReference || '' });
      const { loan } = found;
      const reference = loan.applicationReference || '';
      deliver(loan._id, async () => {
        const to = (loan.assignee?.userId ? await staffEmail(String(loan.assignee.userId)) : '') || String(env.MAIL_REPLY_TO || '').trim();
        if (!to || !isValidEmailAddress(to)) return null;
        return { to, reference, ...staffQuestionnaireSubmitted({ reference, productName: productNameOf(loan), adminUrl: adminUrl() }) };
      }, { name: 'Систем', system: true });
    } catch (error) { fail(res, error); }
  });

  return { buildPrefill };
}
