// LOCAL ONLY: seeds an admin user and two demo loan requests (individual + organization) with fake prefill data
// (fake autoIntake / НДШ / ЗМС results) for testing the "Дэлгэрэнгүй анкет" feature.
// Refuses to run unless MONGO_URI points at 127.0.0.1 / localhost.  Usage: MONGO_URI=mongodb://127.0.0.1:27018/scm_local node backend/scripts/seedQuestionnaireDemo.js
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';

const uri = process.env.MONGO_URI || '';
let host = '';
try { host = new URL(uri).hostname; } catch { host = ''; }
if (!['127.0.0.1', 'localhost'].includes(host)) {
  console.error('Refusing to run: MONGO_URI must point at 127.0.0.1 or localhost.');
  process.exit(1);
}

export const DEMO_ADMIN = { email: 'qa-admin@local.test', password: 'LocalQa#2026', name: 'Local QA Admin' };
const at = new Date();
const history = (...entries) => entries.map(entry => ({ at, actor: { name: 'Систем', system: true }, ...entry }));

const individual = {
  applicationReference: 'SCM-2026-DEMO01', intakeVersion: 'quick-v1', formVersion: 'task-v1', source: 'web', channel: 'web',
  userType: 'individual', firstname: 'Болд', lastname: 'Бат', regNo: 'УБ90050112', phone: '99001234', email: 'bold.demo@example.test', address: 'Улаанбаатар, Сүхбаатар дүүрэг, 1-р хороо',
  selectedProduct: 'cons_loan', amount: 12000000, term: 24, purpose: 'Орон сууцны засвар', repaymentSource: 'Цалин',
  status: 'studying', taskStatus: 'in_review', taskRevision: 0, taskUpdatedAt: at, taskForm: { productKey: 'cons_loan', productName: 'Хэрэглээний зээл', steps: [] },
  taskAnswers: { income_source: 'salary' },
  fileDetails: ['file_id', 'file_address', 'file_sainscore'].map(fieldName => ({ fieldName, fileName: `${fieldName.slice(5)}-demo.pdf`, mimeType: 'application/pdf' })),
  taskHistory: history({ type: 'created', to: 'new', actor: { name: 'Вэб маягт', system: true } }),
  applicationData: {
    borrowerType: 'individual',
    borrower: { firstName: 'Болд', lastName: 'Бат', fatherName: 'Бат', regNo: 'УБ90050112', dob: '1990-05-01', gender: 'Эр', citizenship: 'Монгол', address: 'Улаанбаатар хот, Сүхбаатар дүүрэг, 1-р хороо, Сүхбаатарын талбай 3-р байр 12 тоот', phone: '99001234', email: 'bold.demo@example.test', employer: 'Номин Лэнд ХХК', position: 'Борлуулалтын менежер', workAddress: 'Улаанбаатар, Чингэлтэй дүүрэг, 1-р хороо, Номин төв 5 давхар', workPhone: '77112233' },
    // Separately stored AI results: ID card (иргэний үнэмлэх) and address reference (хаягийн лавлагаа). The applicant's own address stays in borrower.address.
    kyc: {
      idCard: { lastName: 'Бат', firstName: 'Болд', clanName: 'Боржигин', regNo: 'УБ90050112', address: 'Улаанбаатар хот, Баянзүрх дүүрэг, 5-р хороо, 12-р байр, 34 тоот' },
      addressReference: { address: 'Улаанбаатар хот, Хан-Уул дүүрэг, 3-р хороо, 7-р байр, 21 тоот', issuedDate: '2026-11-15' },
    },
    loanRequest: { product: 'cons_loan', amount: '12000000', term: '24', purpose: 'Орон сууцны засвар', repaymentSource: 'Цалин' },
    collaterals: [{ type: 'vehicle', files: [], vehicle: { make: 'Toyota', model: 'Prius', year: '2015', plateNumber: '1234УБА', ownerName: 'Бат Болд' } }],
    otherLoans: [], incomeResearch: {
      bankStatementAnalyses: [],
      socialInsuranceAnalysis: {
        employeeName: 'Бат Болд', regNo: 'УБ90050112', totalInsuranceMonths: 93, averageSalary: 2150000, lastSalary: 2400000, isContinuous: true,
        employers: [
          { name: 'Эрдэнэ Трейд ХХК', registrationNumber: '5012345', fromYear: '2019', fromMonth: '3', toYear: '2022', toMonth: '5', monthCount: 39 },
          { name: 'Номин Лэнд ХХК', registrationNumber: '5098765', fromYear: '2022', fromMonth: '6', toYear: '2026', toMonth: '11', monthCount: 54 },
        ],
        insuranceItems: [{ year: '2026', month: '10', employerName: 'Номин Лэнд ХХК', salary: 2400000 }, { year: '2022', month: '4', employerName: 'Эрдэнэ Трейд ХХК', salary: 1500000 }],
      },
    },
    creditBureau: {
      reportDate: '2026-12-01', bureauName: 'SainScore', reportType: 'credit_score_report', creditBureauScore: 742, scoreRatingText: 'Сайн', scoreScaleMin: 300, scoreScaleMax: 850,
      finalRating: 'САЙН', analysis: 'INTERNAL-ONLY: зээлийн шинжээчийн дотоод дүгнэлт (анкетад гарах ёсгүй)',
      primaryLoans: [
        { loanType: 'Хэрэглээний зээл', institution: 'Хаан банк', balance: 3200000, interestRate: 1.8, issueDate: '2025-01-10', dueDate: '2027-01-10', collateralType: 'Барьцаагүй', estimatedMonthlyPayment: 250000 },
        { loanType: 'Автомашины зээл', institution: 'Голомт банк', balance: 9000000, interestRate: 1.5, issueDate: '2024-02-01', dueDate: '2029-02-01', collateralType: 'Автомашин', estimatedMonthlyPayment: 410000 },
        { loanType: 'Хадгаламж барьцаалсан', institution: 'Төрийн банк', balance: 100000, interestRate: 1, issueDate: '2025-06-10', dueDate: '2026-06-10', collateralType: 'Хадгаламж', estimatedMonthlyPayment: 10000 },
      ],
      coLoans: [], summary: { totalActiveLoans: 3, totalBalance: 12300000, hasOverdue: false, estimatedMonthlyPayment: 670000 },
    },
    autoIntake: { status: 'completed', version: 1, generatedAt: at, extracted: ['id', 'social_insurance', 'credit_reference'], errors: [] },
    consents: { dataProcessing: true, acceptedAt: at },
  },
};

const organization = {
  applicationReference: 'SCM-2026-DEMO02', intakeVersion: 'quick-v1', formVersion: 'task-v1', source: 'web', channel: 'web',
  userType: 'organization', orgName: 'Алтан Говь ХХК', orgRegNo: '5551234', contactName: 'Дорж Мөнх', contactPosition: 'Гүйцэтгэх захирал', contactPhone: '99112233', phone: '99112233', email: 'info.demo@example.test',
  selectedProduct: 'biz_loan', amount: 80000000, term: 36, purpose: 'Эргэлтийн хөрөнгө',
  status: 'assigned', taskStatus: 'assigned', taskRevision: 0, taskUpdatedAt: at, taskForm: { productKey: 'biz_loan', productName: 'Бизнесийн зээл', steps: [] },
  fileDetails: ['file_org_cert', 'file_charter', 'file_finance', 'file_board_resolution', 'file_license', 'file_shareholders', 'file_org_bank'].map(fieldName => ({ fieldName, fileName: `${fieldName.slice(5)}-demo.pdf`, mimeType: 'application/pdf' })),
  taskHistory: history({ type: 'created', to: 'new', actor: { name: 'Вэб маягт', system: true } }),
  applicationData: {
    borrowerType: 'organization',
    org: {
      orgName: 'Алтан Говь ХХК', orgRegNo: '5551234', contactName: 'Дорж Мөнх', contactPhone: '99112233', email: 'info.demo@example.test', foundedDate: '2016-04-02', legalForm: 'ХХК', industry: 'Хөдөө аж ахуйн бүтээгдэхүүний худалдаа', orgAddress: 'Улаанбаатар хот, Баянзүрх дүүрэг, 4-р хороо',
      certificateNumber: '9011001234', ceoName: 'Дорж Мөнх', ownerName: 'Дорж Мөнх', registrationAuthority: 'Улсын бүртгэлийн ерөнхий газар', chiefAccountantName: 'Сарнай Бат', employeeCount: 24,
      activities: ['Ноос, ноолуурын худалдаа', 'Агуулах, логистик', 'Хөдөө аж ахуйн түүхий эдийн экспорт'],
      shareholders: [
        { name: 'Дорж Мөнх', regNo: 'УБ80010112', citizenship: 'Монгол', shares: 600, percent: 60 },
        { name: 'Бат Сарнай', regNo: 'УБ85020234', citizenship: 'Монгол', shares: 250, percent: 25 },
        { name: 'Гоби Инвест ХХК', regNo: '2012345', citizenship: 'Монгол', shares: 150, percent: 15 },
      ],
      boardMembers: [{ name: 'Дорж Мөнх', role: 'ТУЗ-ийн дарга' }, { name: 'Бат Сарнай', role: 'Гишүүн' }, { name: 'Оюун Эрдэнэ', role: 'Гишүүн' }],
      beneficialOwners: [{ name: 'Дорж Мөнх', regNo: 'УБ80010112', percent: 60 }, { name: 'Бат Сарнай', regNo: 'УБ85020234', percent: 25 }],
      license: { number: 'ХАА-2021/184', type: 'Хөдөө аж ахуйн түүхий эд худалдах', issuer: 'ХХААХҮЯ', issueDate: '2021-03-01', expiryDate: '2028-03-01' },
      boardResolution: { decisionDate: '2026-11-20', decisionNumber: 'ТУЗ-2026/12', approvedAmount: 80000000, purpose: 'Эргэлтийн хөрөнгө нөхөх', signers: [{ name: 'Дорж Мөнх', role: 'ТУЗ-ийн дарга' }] },
    },
    loanRequest: { product: 'biz_loan', amount: '80000000', term: '36', purpose: 'Эргэлтийн хөрөнгө' },
    collaterals: [{ type: 'real_estate', files: [], property: { propertyType: 'Агуулах', address: 'Дорнод аймаг, Хэрлэн сум', ownerName: 'Алтан Говь ХХК', registrationDate: '2019-07-15', certificateNumber: 'Ү-2200123' } }],
    otherLoans: [], incomeResearch: { bankStatementAnalyses: [], socialInsuranceAnalysis: null },
    financialReports: { analysis: { entityName: 'Алтан Говь ХХК', currency: 'MNT', scale: 'unit', statementType: 'combined', reportingDate: '2025-12-31', periodEnd: '2025-12-31',
      balanceSheet: { totalAssets: 1850000000, currentAssets: 940000000, totalLiabilities: 760000000, totalDebt: 420000000, equity: 1090000000 },
      incomeStatement: { revenue: 2650000000, netProfit: 215000000 }, analysis: 'INTERNAL-ONLY: дотоод дүгнэлт', riskFlags: [], strengths: [] } },
    creditBureau: { reportDate: '2026-12-01', bureauName: 'ЗМС', reportType: 'credit_reference', primaryLoans: [
      { loanType: 'Бизнесийн зээл', institution: 'Худалдаа хөгжлийн банк', balance: 120000000, interestRate: 1.6, issueDate: '2024-05-10', dueDate: '2028-05-10', collateralType: 'Үл хөдлөх хөрөнгө', estimatedMonthlyPayment: 3800000 },
      { loanType: 'Эргэлтийн хөрөнгийн зээл', institution: 'Хас банк', balance: 45000000, interestRate: 1.8, issueDate: '2025-08-01', dueDate: '2026-08-01', collateralType: 'Барьцаагүй', estimatedMonthlyPayment: 4200000 },
    ], coLoans: [], summary: { totalActiveLoans: 2, totalBalance: 165000000, hasOverdue: false, estimatedMonthlyPayment: 8000000 } },
    autoIntake: { status: 'completed', version: 1, generatedAt: at, extracted: ['org'], errors: [] },
    consents: { dataProcessing: true, acceptedAt: at },
  },
};

await mongoose.connect(uri);
const users = mongoose.connection.collection('users');
const requests = mongoose.connection.collection('loanrequests');
const password = await bcrypt.hash(DEMO_ADMIN.password, 10);
await users.updateOne({ email: DEMO_ADMIN.email }, { $set: { name: DEMO_ADMIN.name, password, role: 'admin', roles: ['admin'], isActive: true, isTwoFAEnabled: false }, $setOnInsert: { createdAt: at } }, { upsert: true });
const admin = await users.findOne({ email: DEMO_ADMIN.email });
for (const doc of [individual, organization]) {
  const existing = await requests.findOne({ applicationReference: doc.applicationReference });
  if (existing) { await requests.updateOne({ _id: existing._id }, { $set: { applicationData: doc.applicationData, fileDetails: doc.fileDetails || [] } }); console.log(`refreshed: ${doc.applicationReference} (${existing._id})`); continue; }
  const assignee = { userId: String(admin._id), name: DEMO_ADMIN.name };
  const inserted = await requests.insertOne({ ...doc, assignee, taskAssignedAt: at, createdAt: at, fileDetails: doc.fileDetails || [], fileNames: [], workflowRevision: 0 });
  console.log(`created: ${doc.applicationReference} (${inserted.insertedId})`);
}
console.log(`admin: ${DEMO_ADMIN.email} / ${DEMO_ADMIN.password}`);
await mongoose.disconnect();
