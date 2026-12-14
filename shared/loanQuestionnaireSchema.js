// "Дэлгэрэнгүй анкет" (detailed borrower questionnaire): declarative schema + validation. Browser safe, pure.
// Design: docs/design/detailed-questionnaire.md. The same module drives the public form, the staff read-only view and the API.

export const QUESTIONNAIRE_VERSION = 1;
export const QUESTIONNAIRE_FORM_TYPES = ['individual', 'organization'];
export const QUESTIONNAIRE_FORM_LABELS = { individual: 'Иргэн', organization: 'Хуулийн этгээд' };
export const QUESTIONNAIRE_LINK_DAYS = 3;
export const QUESTIONNAIRE_CONFIRM_LABEL = 'Дээрх мэдээллийг үнэн зөв болохыг баталж байна';
export const QUESTIONNAIRE_MAX_JSON_BYTES = 120 * 1024;
export const QUESTIONNAIRE_MAX_MONEY = 1e12;

const YES_NO = [{ value: 'yes', label: 'Тийм' }, { value: 'no', label: 'Үгүй' }];
const GENDER = [{ value: 'male', label: 'Эр' }, { value: 'female', label: 'Эм' }];
const EDUCATION = [
  { value: 'primary', label: 'Бага' }, { value: 'basic', label: 'Суурь' }, { value: 'secondary', label: 'Бүрэн дунд' },
  { value: 'vocational', label: 'Тусгай дунд' }, { value: 'bachelor', label: 'Дээд (бакалавр)' },
  { value: 'master', label: 'Магистр' }, { value: 'doctor', label: 'Доктор' },
];
const MARITAL = [{ value: 'married', label: 'Гэрлэсэн' }, { value: 'single', label: 'Гэрлээгүй' }, { value: 'divorced', label: 'Салсан' }, { value: 'widowed', label: 'Бэлэвсэн' }];
const CURRENCIES = [{ value: 'MNT', label: '₮ (MNT)' }, { value: 'USD', label: '$ (USD)' }, { value: 'CNY', label: '¥ (CNY)' }, { value: 'EUR', label: '€ (EUR)' }];
const REPAYMENT_SOURCES = [{ value: 'salary', label: 'Цалингийн орлого' }, { value: 'business', label: 'Бизнесийн орлого' }, { value: 'other', label: 'Бусад' }];
const REPAYMENT_DAYS = Array.from({ length: 20 }, (_, index) => ({ value: String(index + 1), label: String(index + 1) }));
const OWNERSHIP = [{ value: 'own', label: 'Өөрийн эзэмшлийн' }, { value: 'rent', label: 'Түрээсийн' }, { value: 'other', label: 'Бусад' }];

const text = (key, label, extra = {}) => ({ key, label, type: 'text', max: 120, ...extra });
const area = (key, label, extra = {}) => ({ key, label, type: 'textarea', max: 500, ...extra });
const money = (key, label, extra = {}) => ({ key, label, type: 'money', ...extra });
const select = (key, label, options, extra = {}) => ({ key, label, type: 'select', options, ...extra });
const col = (key, label, type = 'text', extra = {}) => ({ key, label, type, ...(type === 'text' ? { max: 160 } : {}), ...extra });
const table = (key, label, columns, maxRows, extra = {}) => ({ key, label, type: 'table', columns, maxRows, ...extra });

const ASSET_TABLE = table('assets', 'Хөрөнгө', [
  col('name', 'Хөрөнгийн нэр төрөл'), col('owner', 'Эзэмшигчийн овог нэр'), col('source', 'Бий болгосон эх үүсвэр'),
  col('valuation', 'Үнэлгээ', 'money'), col('startDate', 'Ашиглаж эхэлсэн огноо', 'date'),
], 10);

const LOAN_FIELDS = [
  text('loanType', 'Зээлийн төрөл', { max: 120 }),
  money('amount', 'Зээлийн хэмжээ'),
  select('currency', 'Валют', CURRENCIES, { defaultValue: 'MNT' }),
  { key: 'monthlyRate', label: 'Зээлийн хүү /сараар/ (%)', type: 'decimal', min: 0, maxValue: 100 },
  { key: 'termMonths', label: 'Зээлийн хугацаа /сараар/', type: 'int', min: 1, maxValue: 600 },
  area('purpose', 'Зээлийн зориулалт', { max: 1000 }),
];

// System-sourced (credit bureau scoring): shown only when a score / scoring file exists, read-only for the applicant,
// never accepted from input (the stored prefill value is kept).
const SCORING_SECTION = { id: 'scoring', title: 'Зээлийн мэдээллийн сангийн скоринг', note: 'Энэ хэсгийг систем автоматаар бөглөсөн тул засах боломжгүй.', system: true, fields: [
  text('scoringProvider', 'Скоринг гаргасан байгууллага / төрөл', { max: 160, system: true }),
  { key: 'scoringScore', label: 'Скорингийн оноо', type: 'decimal', min: 0, maxValue: 100000, system: true },
  text('scoringDate', 'Лавлагааны огноо', { max: 40, system: true }),
  text('scoringReportType', 'Лавлагааны төрөл', { max: 80, system: true }),
] };

const INDIVIDUAL_SECTIONS = [
  { id: 'loan', title: 'Зээлийн мэдээлэл', fields: [
    ...LOAN_FIELDS,
    { key: 'repaymentSources', label: 'Зээл төлөх эх үүсвэр', type: 'multiselect', options: REPAYMENT_SOURCES },
    select('repaymentDay', 'Сар бүрийн эргэн төлөлт хийх өдөр (1–20)', REPAYMENT_DAYS),
    text('accountNumber', 'Зээл авах дансны дугаар', { max: 40 }),
    text('bankName', 'Банк', { max: 80 }),
  ] },
  SCORING_SECTION,
  { id: 'personal', title: 'Хувийн мэдээлэл', fields: [
    text('clanName', 'Ургийн овог', { max: 80 }),
    text('lastName', 'Овог', { max: 80 }),
    text('firstName', 'Нэр', { max: 80, required: true }),
    select('gender', 'Хүйс', GENDER),
    select('education', 'Боловсрол', EDUCATION),
    text('profession', 'Мэргэжил', { max: 120 }),
    { key: 'regNo', label: 'Регистрийн дугаар', type: 'register', required: true },
    area('address', 'Гэрийн хаяг', { max: 300 }),
    { key: 'phone', label: 'Гар утас', type: 'phone', required: true },
    { key: 'otherPhone', label: 'Бусад утас', type: 'phone' },
    { key: 'email', label: 'Цахим хаяг (email)', type: 'email' },
    text('facebook', 'Facebook хаяг', { max: 200 }),
    { key: 'isPep', label: 'Улс төрд нөлөө бүхий этгээд эсэх', type: 'yesno' },
  ] },
  { id: 'education', title: 'Боловсрол', fields: [
    table('educationHistory', 'Боловсролын мэдээлэл', [
      col('school', 'Төгссөн их, дээд сургууль'), col('profession', 'Эзэмшсэн мэргэжил'), col('degree', 'Цол хэргэм'), col('period', 'Суралцсан хугацаа'),
    ], 6),
  ] },
  { id: 'currentWork', title: 'Одоогийн ажлын газар', note: 'Одоо ажиллаж буй байгууллагын мэдээллийг бөглөнө үү.', fields: [
    text('currentEmployer', 'Ажлын газрын нэр', { max: 200 }),
    text('currentPosition', 'Албан тушаал', { max: 120 }),
    area('currentWorkAddress', 'Ажлын газрын хаяг, байршил', { max: 300 }),
    { key: 'currentWorkPhone', label: 'Ажлын газрын утас', type: 'phone' },
    text('currentWorkSince', 'Ажиллаж эхэлсэн огноо / хугацаа', { max: 60 }),
  ] },
  { id: 'work', title: 'Ажлын туршлага', note: 'Өмнөх болон одоогийн ажлын газруудаа мөр тус бүрт бөглөнө үү.', fields: [
    table('workHistory', 'Ажлын туршлага', [
      col('organization', 'Байгууллагын нэр'), col('position', 'Албан тушаал'), col('period', 'Ажилласан хугацаа'),
      col('salary', 'Цалингийн хэмжээ', 'money'), col('address', 'Байгууллагын хаяг, байршил', 'text', { max: 250 }), col('phone', 'Байгууллагын утас', 'phone'),
    ], 8),
  ] },
  { id: 'family', title: 'Гэр бүл', fields: [
    { key: 'familySize', label: 'Ам бүлийн тоо', type: 'int', min: 1, maxValue: 30 },
    select('maritalStatus', 'Гэрлэлтийн байдал', MARITAL),
    table('familyMembers', 'Гэр бүлийн гишүүд', [
      col('name', 'Овог, нэр'), col('regNo', 'Регистрийн дугаар', 'register'), col('occupation', 'Ажил эрхлэлт, тэтгэвэр, сургууль, цэцэрлэг'),
      col('phone', 'Утас', 'phone'), col('relation', 'Таны хэн болох'), col('address', 'Хаяг', 'text', { max: 250 }),
    ], 12),
  ] },
  { id: 'contacts', title: 'Холбоо барих хүмүүс', note: 'Гэр бүлээс бусад 3 хүний мэдээллийг бөглөнө үү (3 мөр бэлэн байна).', fields: [
    table('contactPersons', 'Холбоо барих хүмүүс', [
      col('name', 'Овог, нэр'), col('occupation', 'Ажил эрхлэлт'), col('phone', 'Утас', 'phone'), col('relation', 'Таны хэн болох'), col('address', 'Хаяг', 'text', { max: 250 }),
    ], 3, { suggestedRows: 3 }),
  ] },
  { id: 'property', title: 'Орон сууц, автомашин', fields: [
    { key: 'housing', label: 'Амьдарч буй орон сууц', type: 'option_text', options: OWNERSHIP },
    { key: 'vehicle', label: 'Автомашин', type: 'option_text', options: OWNERSHIP },
  ] },
  { id: 'finance', title: 'Орлого, зарлага', note: 'Дүнг сараар, төгрөгөөр оруулна уу.', fields: [
    money('incomeBorrower', 'Зээлдэгчийн сарын орлого'),
    money('incomePension', 'Тэтгэвэр, тэтгэмж'),
    money('incomeOther', 'Бусад орлого'),
    { key: 'incomeHousehold', label: 'Өрхийн сарын нийт орлого', type: 'computed', op: 'sum', of: ['incomeBorrower', 'incomePension', 'incomeOther'] },
    money('expenseAverage', 'Сарын дундаж зардал'),
    money('expenseLoanPayment', 'Зээлийн төлбөр'),
    money('expenseOther', 'Бусад зардал'),
    { key: 'expenseHousehold', label: 'Өрхийн сарын нийт зардал', type: 'computed', op: 'sum', of: ['expenseAverage', 'expenseLoanPayment', 'expenseOther'] },
  ] },
  { id: 'loanHistory', title: 'Сүүлийн 3 зээлийн түүх', note: 'Хадгаламж барьцаалсан зээл тооцогдохгүй.', fields: [
    table('loanHistory', 'Зээлийн түүх', [
      col('institution', 'Санхүүгийн байгууллагын нэр'), col('balance', 'Зээлийн үлдэгдэл', 'money'), col('loanType', 'Зээлийн төрөл'),
      col('term', 'Зээлийн хугацаа'), col('rate', 'Зээлийн хүү /сар/', 'decimal', { min: 0, maxValue: 100 }),
      col('payment', 'Эргэн төлөлтийн дүн', 'money'), col('collateral', 'Барьцаа хөрөнгийн мэдээлэл', 'text', { max: 250 }),
    ], 5),
  ] },
  { id: 'assets', title: 'Хөрөнгө', fields: [ASSET_TABLE] },
  { id: 'business', title: 'Бизнес', fields: [
    table('currentBusiness', 'Одоогийн бизнес', [
      col('type', 'Бизнесийн төрөл'), col('period', 'Эрхэлж буй хугацаа'), col('partner', 'Хамтран эрхлэгчийн овог нэр'), col('address', 'Байршил хаяг', 'text', { max: 250 }),
    ], 5),
    table('previousBusiness', 'Өмнөх бизнес', [
      col('type', 'Бизнесийн төрөл'), col('period', 'Эрхэлж байсан хугацаа'), col('partner', 'Хамтран эрхлэгчийн овог нэр'), col('address', 'Байршил хаяг', 'text', { max: 250 }),
    ], 5),
  ] },
  { id: 'notes', title: 'Нэмэлт тайлбар', fields: [area('notes', 'Нэмэлт тайлбар', { max: 2000 })] },
];

const ORGANIZATION_SECTIONS = [
  { id: 'loan', title: 'Зээлийн мэдээлэл', fields: [
    ...LOAN_FIELDS,
    text('accountNumber', 'Зээл авах дансны дугаар', { max: 40 }),
    text('bankName', 'Банк', { max: 80 }),
  ] },
  SCORING_SECTION,
  { id: 'company', title: 'Байгууллагын ерөнхий мэдээлэл', fields: [
    text('legalName', 'Хуулийн этгээдийн нэр', { max: 200, required: true }),
    text('legalForm', 'Хуулийн этгээдийн хэлбэр', { max: 60 }),
    text('orgRegNo', 'Регистрийн дугаар', { max: 20, required: true, pattern: 'orgReg' }),
    text('stateRegNo', 'Улсын бүртгэлийн гэрчилгээний дугаар', { max: 30 }),
    { key: 'foundedDate', label: 'Байгуулагдсан огноо', type: 'date' },
    { key: 'employeeCount', label: 'Ажилтны тоо', type: 'int', min: 0, maxValue: 1000000 },
    area('officialAddress', 'Хуулийн хаяг', { max: 300 }),
    area('actualAddress', 'Бодит үйл ажиллагаа явуулдаг хаяг', { max: 300 }),
    { key: 'phone', label: 'Утас', type: 'phone', required: true },
    { key: 'email', label: 'И-мэйл', type: 'email' },
    text('website', 'Вэб сайт / нийгмийн сүлжээ', { max: 200 }),
  ] },
  { id: 'activity', title: 'Үйл ажиллагааны тодорхойлолт', fields: [
    text('mainActivity', 'Үйл ажиллагааны үндсэн чиглэл', { max: 200 }),
    area('activityDescription', 'Үйл ажиллагааны товч тодорхойлолт (бүтээгдэхүүн, үйлчилгээ, үндсэн худалдан авагч, нийлүүлэгч)', { max: 1500 }),
    text('licenseNumber', 'Тусгай зөвшөөрлийн дугаар (байгаа бол)', { max: 60 }),
    text('licenseType', 'Тусгай зөвшөөрлийн төрөл', { max: 120 }),
    { key: 'licenseExpiry', label: 'Тусгай зөвшөөрлийн дуусах огноо', type: 'date' },
  ] },
  { id: 'shareholders', title: 'Хувьцаа эзэмшигчид', note: 'Эзэмшлийн хувийн нийлбэр 100% байх ёстой.', fields: [
    table('shareholders', 'Хувьцаа эзэмшигчид', [
      col('name', 'Нэр (хувь хүн / байгууллага)'), col('regNo', 'Регистрийн дугаар', 'text', { max: 20 }), col('citizenship', 'Иргэншил', 'text', { max: 60 }),
      col('shares', 'Хувьцааны тоо', 'int', { min: 0, maxValue: 1e12 }), col('percent', 'Эзлэх хувь (%)', 'decimal', { min: 0, maxValue: 100 }),
    ], 20, { percentTotal: true }),
  ] },
  { id: 'board', title: 'Захирлуудын зөвлөл / ТУЗ-ийн гишүүд', fields: [
    table('boardMembers', 'ТУЗ-ийн гишүүд', [
      col('name', 'Овог нэр'), col('role', 'Албан тушаал / үүрэг'), col('regNo', 'Регистрийн дугаар', 'register'), col('phone', 'Утас', 'phone'),
    ], 15),
  ] },
  { id: 'owner', title: 'Эцсийн өмчлөгч (шууд бус эзэмшигч орно)', note: 'Байгууллагыг эцэст нь хянаж буй хувь хүн(үүд).', fields: [
    table('beneficialOwners', 'Эцсийн өмчлөгчид', [
      col('name', 'Овог нэр'), col('clanName', 'Ургийн овог', 'text', { max: 80 }), col('gender', 'Хүйс', 'select', { options: GENDER }), col('regNo', 'Регистрийн дугаар', 'register'),
      col('percent', 'Эзлэх хувь (%)', 'decimal', { min: 0, maxValue: 100 }), col('address', 'Гэрийн хаяг', 'text', { max: 250 }),
    ], 10),
  ] },
  { id: 'director', title: 'Гүйцэтгэх удирдлага (захирал)', fields: [
    text('dirClanName', 'Ургийн овог', { max: 80 }),
    text('dirName', 'Овог нэр', { max: 120 }),
    select('dirGender', 'Хүйс', GENDER),
    select('dirEducation', 'Боловсрол', EDUCATION),
    text('dirProfession', 'Мэргэжил', { max: 120 }),
    text('dirPosition', 'Албан тушаал', { max: 120 }),
    { key: 'dirRegNo', label: 'Регистр', type: 'register' },
    area('dirAddress', 'Гэрийн хаяг', { max: 300 }),
    { key: 'dirPhone', label: 'Гар утас', type: 'phone' },
    { key: 'dirEmail', label: 'И-мэйл', type: 'email' },
  ] },
  { id: 'accountant', title: 'Ерөнхий нягтлан бодогч', fields: [
    text('accName', 'Овог нэр', { max: 120 }),
    { key: 'accRegNo', label: 'Регистр', type: 'register' },
    { key: 'accPhone', label: 'Гар утас', type: 'phone' },
    { key: 'accEmail', label: 'И-мэйл', type: 'email' },
    text('accExperience', 'Мэргэшсэн байдал / ажилласан жил', { max: 120 }),
  ] },
  { id: 'financials', title: 'Санхүүгийн үзүүлэлт (2 үеийн)', note: 'Санхүүгийн тайлангийн дүнгээр, төгрөгөөр. Эхний мөр — сүүлийн жил, хоёр дахь мөр — өмнөх үе.', fields: [
    table('financials', 'Санхүүгийн үзүүлэлт', [
      col('period', 'Тайлант үе (жишээ: 2025 он)', 'text', { max: 60 }), col('totalAssets', 'Нийт хөрөнгө', 'money'), col('currentAssets', 'Эргэлтийн хөрөнгө', 'money'),
      col('totalLiabilities', 'Нийт өр төлбөр', 'money'), col('bankLoans', 'Банк, ББСБ-ийн зээл', 'money'), col('equity', 'Эздийн өмч', 'money', { allowNegative: true }),
      col('revenue', 'Борлуулалтын орлого', 'money'), col('netProfit', 'Цэвэр ашиг (алдагдал)', 'money', { allowNegative: true }),
    ], 2, { suggestedRows: 2 }),
  ] },
  { id: 'finance', title: 'Сарын орлого, зарлага', note: 'Дүнг сараар, төгрөгөөр оруулна уу. Цэвэр ашиг = орлого − зарлага.', fields: [
    money('incomeSales', 'Борлуулалтын орлого'),
    money('incomeOther', 'Бусад орлого'),
    { key: 'incomeTotal', label: 'Нийт орлого', type: 'computed', op: 'sum', of: ['incomeSales', 'incomeOther'] },
    money('expenseSalary', 'Цалин'),
    money('expenseRent', 'Түрээс'),
    money('expenseFuel', 'Шатахуун'),
    money('expenseLoanPayment', 'Зээлийн төлбөр'),
    money('expenseOther', 'Бусад'),
    { key: 'expenseTotal', label: 'Нийт зарлага', type: 'computed', op: 'sum', of: ['expenseSalary', 'expenseRent', 'expenseFuel', 'expenseLoanPayment', 'expenseOther'] },
    { key: 'netProfit', label: 'Цэвэр ашиг', type: 'computed', op: 'diff', of: ['incomeTotal', 'expenseTotal'] },
  ] },
  { id: 'loanHistory', title: 'Бусад зээл, өр төлбөр', note: 'Хадгаламж барьцаалсан зээл тооцогдохгүй.', fields: [
    table('loanHistory', 'Одоогийн зээлүүд', [
      col('institution', 'Санхүүгийн байгууллагын нэр'), col('balance', 'Зээлийн үлдэгдэл', 'money'), col('loanType', 'Зээлийн төрөл'),
      col('term', 'Зээлийн хугацаа'), col('rate', 'Зээлийн хүү /сар/', 'decimal', { min: 0, maxValue: 100 }),
      col('payment', 'Эргэн төлөлтийн дүн', 'money'), col('collateral', 'Барьцаа хөрөнгийн мэдээлэл', 'text', { max: 250 }),
    ], 10),
  ] },
  { id: 'assets', title: 'Хөрөнгө', fields: [ASSET_TABLE] },
  { id: 'boardApproval', title: 'ТУЗ / хувьцаа эзэмшигчдийн зөвшөөрөл', fields: [
    { key: 'boardApproved', label: 'Зээл авах ТУЗ-ын (хувьцаа эзэмшигчдийн) зөвшөөрөлтэй эсэх', type: 'yesno' },
    { key: 'boardDecisionDate', label: 'Шийдвэрийн огноо', type: 'date' },
    text('boardDecisionNumber', 'Шийдвэрийн дугаар', { max: 40 }),
    money('boardApprovedAmount', 'Зөвшөөрсөн зээлийн дүн'),
  ] },
  { id: 'notes', title: 'Нэмэлт тайлбар', fields: [area('notes', 'Нэмэлт тайлбар', { max: 2000 })] },
];

const FORMS = {
  individual: { formType: 'individual', title: 'Иргэний дэлгэрэнгүй анкет', sections: INDIVIDUAL_SECTIONS },
  organization: { formType: 'organization', title: 'Хуулийн этгээдийн дэлгэрэнгүй анкет', sections: ORGANIZATION_SECTIONS },
};

// Tables are shown with at least this many (empty) rows so the applicant never faces a blank table.
export const defaultTableRows = field => (field?.type === 'table' ? Math.min(field.maxRows || 1, field.suggestedRows || 1) : 0);
export const SHAREHOLDER_TOTAL_WARNING = 'Хувьцаа эзэмшигчдийн эзлэх хувийн нийлбэр 100% биш байна. Шалгана уу.';
// Sum of the share percentages (rounded to 2 decimals) + whether a warning applies (only when any percent is given).
export function shareholderPercentTotal(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const values = list.map(row => Number(String(row?.percent ?? '').replace(/[\s,]/g, ''))).filter(value => Number.isFinite(value) && value > 0);
  const total = Math.round(values.reduce((sum, value) => sum + value, 0) * 100) / 100;
  return { total, hasValues: values.length > 0, warn: values.length > 0 && Math.abs(total - 100) > 0.01 };
}

export const isQuestionnaireFormType = value => QUESTIONNAIRE_FORM_TYPES.includes(value);
export const getQuestionnaireForm = formType => FORMS[formType] || null;
export const questionnaireFields = formType => (FORMS[formType]?.sections || []).flatMap(section => section.fields);
// Fields that must be non-empty on final submit (kept minimal on purpose: name / register / phone).
export const requiredFieldKeys = formType => questionnaireFields(formType).filter(field => field.required).map(field => field.key);

// ---------- Validation / normalization ----------
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const PHONE_RE = /^[0-9+\-\s()]{6,20}$/;
const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;
const REGISTER_RE = /^\p{L}{2}\d{8}$/u;
const ORG_REG_RE = /^[0-9A-Za-zА-ЯЁӨҮа-яёөү-]{4,20}$/u;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isEmpty = value => value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);

const cleanText = (value, multiline) => {
  const base = String(value).replace(CONTROL, '').replace(/\r\n?/g, '\n');
  return (multiline ? base.replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n') : base.replace(/\s+/g, ' ')).trim();
};

function parseNumber(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : Number.NaN;
  if (typeof raw !== 'string') return Number.NaN;
  const cleaned = raw.replace(/[\s,'₮]/g, '');
  return /^-?\d+(\.\d+)?$/.test(cleaned) ? Number(cleaned) : Number.NaN;
}

const validDate = value => {
  const match = DATE_RE.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (year < 1900 || year > 2100) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};

// -> { value } (value undefined = empty) | { error }
export function normalizeScalar(field, raw) {
  if (isEmpty(raw)) return { value: undefined };
  const type = field.type;
  if (['text', 'textarea', 'phone', 'email', 'register'].includes(type)) {
    if (typeof raw !== 'string') return { error: 'Текст оруулна уу.' };
    let value = cleanText(raw, type === 'textarea');
    if (!value) return { value: undefined };
    const max = field.max || (type === 'textarea' ? 500 : 120);
    if (value.length > max) return { error: `${max} тэмдэгтээс хэтрэхгүй.` };
    if (type === 'phone' && !PHONE_RE.test(value)) return { error: 'Утасны дугаараа зөв оруулна уу.' };
    if (type === 'email') { value = value.toLowerCase(); if (value.length > 254 || !EMAIL_RE.test(value)) return { error: 'И-мэйл хаягаа зөв оруулна уу.' }; }
    if (type === 'register') { value = value.replace(/\s+/g, '').toUpperCase(); if (!REGISTER_RE.test(value)) return { error: 'Регистрийн дугаар буруу байна (жишээ: УБ90050112).' }; }
    if (field.pattern === 'orgReg' && !ORG_REG_RE.test(value)) return { error: 'Регистрийн дугаар буруу байна.' };
    return { value };
  }
  if (type === 'money' || type === 'decimal' || type === 'int') {
    const number = parseNumber(raw);
    if (Number.isNaN(number)) return { error: 'Тоо оруулна уу.' };
    const min = field.allowNegative ? -QUESTIONNAIRE_MAX_MONEY : (field.min ?? 0);
    const max = field.maxValue ?? QUESTIONNAIRE_MAX_MONEY;
    if (number < min || number > max) return { error: `${min}–${max} хооронд байна.` };
    if (type === 'int' && !Number.isInteger(number)) return { error: 'Бүхэл тоо оруулна уу.' };
    return { value: type === 'money' ? Math.round(number * 100) / 100 : number };
  }
  if (type === 'date') {
    if (typeof raw !== 'string' || !validDate(raw.trim())) return { error: 'Огноог ЖЖЖЖ-СС-ӨӨ хэлбэрээр оруулна уу.' };
    return { value: raw.trim() };
  }
  if (type === 'select') {
    const value = typeof raw === 'number' ? String(raw) : raw;
    if (typeof value !== 'string' || !field.options.some(option => option.value === value)) return { error: 'Жагсаалтаас сонгоно уу.' };
    return { value };
  }
  if (type === 'yesno') {
    if (raw !== 'yes' && raw !== 'no') return { error: 'Тийм эсвэл үгүй гэж сонгоно уу.' };
    return { value: raw };
  }
  if (type === 'multiselect') {
    if (!Array.isArray(raw) || raw.length > field.options.length) return { error: 'Жагсаалтаас сонгоно уу.' };
    const values = [];
    for (const item of raw) {
      if (typeof item !== 'string' || !field.options.some(option => option.value === item)) return { error: 'Жагсаалтаас сонгоно уу.' };
      if (!values.includes(item)) values.push(item);
    }
    return { value: values.length ? values : undefined };
  }
  if (type === 'option_text') {
    if (!isObject(raw)) return { error: 'Сонголт буруу байна.' };
    const kind = raw.type === '' || raw.type === undefined || raw.type === null ? '' : raw.type;
    if (kind && !field.options.some(option => option.value === kind)) return { error: 'Жагсаалтаас сонгоно уу.' };
    const note = typeof raw.note === 'string' ? cleanText(raw.note, false) : '';
    if (raw.note !== undefined && typeof raw.note !== 'string') return { error: 'Тайлбар буруу байна.' };
    if (note.length > 200) return { error: '200 тэмдэгтээс хэтрэхгүй.' };
    if (!kind && !note) return { value: undefined };
    return { value: { ...(kind ? { type: kind } : {}), ...(note ? { note } : {}) } };
  }
  return { error: 'Талбар буруу байна.' };
}

function normalizeTable(field, raw, errors) {
  if (isEmpty(raw)) return undefined;
  if (!Array.isArray(raw)) { errors[field.key] = 'Мөрүүд буруу байна.'; return undefined; }
  if (raw.length > field.maxRows) { errors[field.key] = `Хамгийн ихдээ ${field.maxRows} мөр оруулна.`; return undefined; }
  const rows = [];
  raw.forEach((row, index) => {
    if (!isObject(row)) { errors[`${field.key}.${index}`] = 'Мөр буруу байна.'; return; }
    const out = {};
    for (const column of field.columns) {
      const result = normalizeScalar(column, Object.hasOwn(row, column.key) ? row[column.key] : undefined);
      if (result.error) errors[`${field.key}.${index}.${column.key}`] = result.error;
      else if (result.value !== undefined) out[column.key] = result.value;
    }
    if (Object.keys(out).length) rows.push(out); // `auto` is a server-side prefill marker, never accepted from input
  });
  return rows.length ? rows : undefined;
}

// computed fields are always recalculated from their inputs (client values ignored).
export function computeTotals(formType, answers) {
  const out = { ...answers };
  for (const field of questionnaireFields(formType)) {
    if (field.type !== 'computed') continue;
    const values = field.of.map(key => Number(out[key]) || 0);
    const total = field.op === 'diff' ? values[0] - values.slice(1).reduce((sum, value) => sum + value, 0) : values.reduce((sum, value) => sum + value, 0);
    const rounded = Math.round(total * 100) / 100;
    const touched = field.of.some(key => out[key] !== undefined);
    if (touched || rounded !== 0) out[field.key] = rounded; else delete out[field.key];
  }
  return out;
}

// raw answers -> { ok, errors: { [path]: message }, value }. final=true enforces required fields + confirmation.
export function validateQuestionnaire(formType, raw, { final = false, confirmed = false } = {}) {
  const errors = {};
  const form = getQuestionnaireForm(formType);
  if (!form) return { ok: false, errors: { _form: 'Анкетын төрөл буруу байна.' }, value: {} };
  if (!isObject(raw)) return { ok: false, errors: { _form: 'Мэдээлэл буруу байна.' }, value: {} };
  const value = {};
  for (const field of questionnaireFields(formType)) {
    if (field.type === 'computed' || field.system) continue; // system-sourced values are never read from input
    const input = Object.hasOwn(raw, field.key) ? raw[field.key] : undefined;
    if (field.type === 'table') {
      const rows = normalizeTable(field, input, errors);
      if (rows) value[field.key] = rows;
      continue;
    }
    const result = normalizeScalar(field, input);
    if (result.error) errors[field.key] = result.error;
    else if (result.value !== undefined) value[field.key] = result.value;
  }
  if (!value.currency && getField(formType, 'currency')) value.currency = 'MNT';
  const computed = computeTotals(formType, value);
  if (final) {
    for (const key of requiredFieldKeys(formType)) if (isEmpty(computed[key]) && !errors[key]) errors[key] = 'Заавал бөглөнө үү.';
    if (confirmed !== true) errors.confirmed = 'Баталгаажуулах хайрцгийг чагтална уу.';
  }
  if (!Object.keys(errors).length && JSON.stringify(computed).length > QUESTIONNAIRE_MAX_JSON_BYTES) errors._form = 'Анкетын хэмжээ хэт том байна.';
  return { ok: Object.keys(errors).length === 0, errors, value: computed };
}

export function getField(formType, key) {
  return questionnaireFields(formType).find(field => field.key === key) || null;
}

// ---------- Display helpers (staff read-only view / print) ----------
const optionLabel = (field, value) => field.options?.find(option => option.value === value)?.label || String(value);
export const formatMoneyMn = value => (Number.isFinite(Number(value)) ? new Intl.NumberFormat('en-US').format(Number(value)).replace(/,/g, ' ') : String(value ?? ''));

// Scalar -> readable string ('' when empty). Tables are rendered by the caller (rows x columns).
export function displayScalar(field, value) {
  if (isEmpty(value)) return '';
  switch (field.type) {
    case 'select': return optionLabel(field, value);
    case 'yesno': return value === 'yes' ? 'Тийм' : 'Үгүй';
    case 'multiselect': return Array.isArray(value) ? value.map(item => optionLabel(field, item)).join(', ') : '';
    case 'option_text': return isObject(value) ? [value.type ? optionLabel(field, value.type) : '', value.note || ''].filter(Boolean).join(' — ') : '';
    case 'money': case 'computed': return `${formatMoneyMn(value)} ₮`;
    default: return String(value);
  }
}

// ---------- Status (shared by the request list and the staff panel) ----------
export const isQuestionnaireReceived = status => status === 'submitted' || status === 'confirmed';
export const questionnaireStatus = (q, at) => {
  if (q?.submittedAt) return q.confirmedAt ? 'confirmed' : 'submitted';
  if (q?.revokedAt) return 'revoked';
  return new Date(q?.expiresAt).getTime() > at.getTime() ? 'sent' : 'expired';
};
// Request-level state for the action button / list badge. No answers. Received (confirmed > submitted, latest) beats the newest link state.
export function questionnaireSummary(list, at) {
  const items = (Array.isArray(list) ? list : []).filter(item => item && typeof item === 'object');
  if (!items.length) return { state: 'none' };
  const withStatus = items.map(q => ({ q, status: questionnaireStatus(q, at) }));
  const newest = withStatus[withStatus.length - 1];
  const reversed = [...withStatus].reverse();
  const received = reversed.find(item => item.status === 'confirmed') || reversed.find(item => item.status === 'submitted');
  const pick = received || newest;
  const pending = Boolean(received) && newest !== received && newest.status === 'sent';
  const state = pick.status === 'revoked' ? 'sent' : pick.status;
  return {
    state, id: String(pick.q._id || ''), formType: pick.q.formType || '', createdAt: pick.q.createdAt || null, expiresAt: pick.q.expiresAt || null,
    submittedAt: pick.q.submittedAt || null, confirmedAt: pick.q.confirmedAt || null, ...(pending ? { pendingNew: true } : {}),
  };
}
