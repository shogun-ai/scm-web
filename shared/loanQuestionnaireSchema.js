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
const OTHER = { value: 'other', label: 'Бусад' };

// Licensed Mongolian commercial banks (general knowledge, to be re-checked against the Bank of Mongolia register before release).
export const BANK_OPTIONS = [
  { value: 'khan', label: 'Хаан банк' }, { value: 'golomt', label: 'Голомт банк' }, { value: 'state', label: 'Төрийн банк' },
  { value: 'tdb', label: 'Худалдаа хөгжлийн банк' }, { value: 'xac', label: 'Хас банк' }, { value: 'capitron', label: 'Капитрон банк' },
  { value: 'bogd', label: 'Богд банк' }, { value: 'nib', label: 'Үндэсний хөрөнгө оруулалтын банк' }, { value: 'arig', label: 'Ариг банк' },
  { value: 'transport', label: 'Тээвэр хөгжлийн банк' }, { value: 'mbank', label: 'М банк' }, { value: 'chinggis', label: 'Чингис хаан банк' },
  { value: 'credit', label: 'Кредит банк' }, { value: 'ubcity', label: 'Улаанбаатар хотын банк' }, OTHER,
];
export const PROFESSION_OPTIONS = [
  { value: 'economist', label: 'Эдийн засагч' }, { value: 'accountant', label: 'Нягтлан бодогч' }, { value: 'finance', label: 'Санхүүч' },
  { value: 'engineer', label: 'Инженер' }, { value: 'teacher', label: 'Багш' }, { value: 'doctor', label: 'Эмч' }, { value: 'nurse', label: 'Сувилагч' },
  { value: 'lawyer', label: 'Хуульч' }, { value: 'software', label: 'Програм хангамжийн инженер' }, { value: 'manager', label: 'Менежер' },
  { value: 'sales', label: 'Худалдаа, борлуулалт' }, { value: 'driver', label: 'Жолооч' }, { value: 'builder', label: 'Барилгачин' },
  { value: 'cook', label: 'Тогооч' }, { value: 'service', label: 'Үйлчилгээ' }, { value: 'civil_servant', label: 'Төрийн албан хаагч' },
  { value: 'herder', label: 'Малчин' }, { value: 'self_employed', label: 'Хувиараа хөдөлмөр эрхлэгч' }, { value: 'student', label: 'Оюутан' },
  { value: 'pensioner', label: 'Тэтгэврийн' }, OTHER,
];
export const DEGREE_OPTIONS = [
  { value: 'secondary', label: 'Бүрэн дунд' }, { value: 'vocational', label: 'Тусгай мэргэжлийн (ТМС/МСҮТ)' }, { value: 'diploma', label: 'Диплом' },
  { value: 'bachelor', label: 'Бакалавр' }, { value: 'master', label: 'Магистр' }, { value: 'doctor', label: 'Доктор (Ph.D)' },
  { value: 'certificate', label: 'Мэргэжлийн үнэмлэх/сертификат' }, OTHER,
];
const COLLATERAL_TYPES = [{ value: 'real_estate', label: 'Үл хөдлөх хөрөнгө' }, { value: 'vehicle', label: 'Автомашин' }, { value: 'deposit', label: 'Хадгаламж / итгэлцэл' }, OTHER];
const PROPERTY_TYPES = [{ value: 'apartment', label: 'Орон сууц' }, { value: 'land', label: 'Газар' }, { value: 'house', label: 'Хашаа байшин' }, { value: 'office', label: 'Оффис / худалдааны талбай' }, OTHER];
export const RESIDENCE_CHOICES = ['application', 'idCard', 'reference', 'other'];
export const ADDRESS_SOURCE_LABELS = { application: 'Өөрийн оруулсан хаяг', idCard: 'Иргэний үнэмлэхний хаяг', reference: 'Хаягийн лавлагааны хаяг' };

const text = (key, label, extra = {}) => ({ key, label, type: 'text', max: 120, ...extra });
const area = (key, label, extra = {}) => ({ key, label, type: 'textarea', max: 500, ...extra });
const money = (key, label, extra = {}) => ({ key, label, type: 'money', ...extra });
const select = (key, label, options, extra = {}) => ({ key, label, type: 'select', options, ...extra });
const col = (key, label, type = 'text', extra = {}) => ({ key, label, type, ...(type === 'text' ? { max: 160 } : {}), ...extra });
const table = (key, label, columns, maxRows, extra = {}) => ({ key, label, type: 'table', columns, maxRows, ...extra });
const when = (key, equals) => ({ showWhen: { key, equals } });

// Select + "Бусад" with a free-text companion (shown only when "Бусад" is chosen; stored companion is dropped otherwise).
const withOther = (field, otherKey, otherLabel = 'Бусад бол тодруулна уу', extra = {}) => [{ ...field, otherKey }, text(otherKey, otherLabel, { max: 120, required: true, ...when(field.key, 'other'), ...extra })];

const LOAN_FIELDS = [
  text('loanType', 'Зээлийн төрөл', { max: 120 }),
  money('amount', 'Зээлийн хэмжээ'),
  select('currency', 'Валют', CURRENCIES, { defaultValue: 'MNT' }),
  { key: 'termMonths', label: 'Зээлийн хугацаа /сараар/', type: 'int', min: 1, maxValue: 600 },
  area('purpose', 'Зээлийн зориулалт', { max: 1000 }),
];
const BANK_FIELDS = [
  ...withOther(select('bankName', 'Банк', BANK_OPTIONS, { required: true }), 'bankNameOther', 'Банкны нэр'),
  { key: 'accountNumber', label: 'Зээл авах дансны дугаар (IBAN)', type: 'iban', required: true, placeholder: 'MN12 3456 7890 1234 5678' },
];

// System-sourced (credit bureau scoring): shown only when a score / scoring file exists, read-only for the applicant,
// never accepted from input (the stored prefill value is kept).
const SCORING_SECTION = { id: 'scoring', title: 'Зээлийн мэдээллийн сангийн скоринг', note: 'Энэ хэсгийг систем автоматаар бөглөсөн тул засах боломжгүй.', system: true, fields: [
  text('scoringProvider', 'Скоринг гаргасан байгууллага / төрөл', { max: 160, system: true }),
  { key: 'scoringScore', label: 'Скорингийн оноо', type: 'decimal', min: 0, maxValue: 100000, system: true },
  text('scoringDate', 'Лавлагааны огноо', { max: 40, system: true }),
  text('scoringReportType', 'Лавлагааны төрөл', { max: 80, system: true }),
  { key: 'scoringExplanation', label: 'Онооны тайлбар', type: 'textarea', max: 500, system: true },
] };

const ACTIVE_LOANS_SECTION = { id: 'loanHistory', title: 'Идэвхтэй зээлийн мэдээлэл', note: 'Зээлийн мэдээллийн сангаас идэвхтэй бүх зээлийг автоматаар оруулсан. Шалгаад засна уу.', fields: [
  table('loanHistory', 'Идэвхтэй зээлүүд', [
    col('institution', 'Санхүүгийн байгууллагын нэр'), col('balance', 'Зээлийн үлдэгдэл', 'money'), col('loanType', 'Зээлийн төрөл'),
    col('term', 'Зээлийн хугацаа'), col('rate', 'Зээлийн хүү /сар/', 'decimal', { min: 0, maxValue: 100 }),
    col('payment', 'Эргэн төлөлтийн дүн', 'money'),
  ], 20),
] };

const isKind = (...kinds) => ({ key: 'type', in: kinds });
const COLLATERAL_SECTION = { id: 'collateral', title: 'Барьцаа хөрөнгийн мэдээлэл', note: 'Барьцаалах хөрөнгө бүрийг тусад нь мөр болгон нэмнэ (олон хөрөнгө байж болно).', fields: [
  table('collaterals', 'Барьцаа хөрөнгө', [
    col('type', 'Барьцааны төрөл', 'select', { options: COLLATERAL_TYPES }),
    col('propertyType', 'Үл хөдлөх хөрөнгийн төрөл', 'select', { options: PROPERTY_TYPES, showWhen: isKind('real_estate') }),
    col('certificateNumber', 'Гэрчилгээний дугаар', 'text', { max: 60, showWhen: isKind('real_estate', 'vehicle') }),
    col('registryNumber', 'Улсын бүртгэлийн дугаар', 'text', { max: 60, showWhen: isKind('real_estate') }),
    col('address', 'Хаяг', 'text', { max: 250, showWhen: isKind('real_estate') }),
    col('area', 'Талбай (м²)', 'decimal', { min: 0, maxValue: 1e9, showWhen: isKind('real_estate') }),
    col('make', 'Марк', 'text', { max: 60, showWhen: isKind('vehicle') }),
    col('model', 'Загвар', 'text', { max: 60, showWhen: isKind('vehicle') }),
    col('year', 'Үйлдвэрлэсэн он', 'int', { min: 1950, maxValue: 2100, showWhen: isKind('vehicle') }),
    col('plateNumber', 'Улсын дугаар', 'text', { max: 20, showWhen: isKind('vehicle') }),
    col('chassisNumber', 'Арлын дугаар', 'text', { max: 40, showWhen: isKind('vehicle') }),
    col('color', 'Өнгө', 'text', { max: 30, showWhen: isKind('vehicle') }),
    col('depositBank', 'Хадгаламжийн банк / байгууллага', 'text', { max: 120, showWhen: isKind('deposit') }),
    col('depositAccount', 'Дансны дугаар / гэрээний дугаар', 'text', { max: 60, showWhen: isKind('deposit') }),
    col('description', 'Тайлбар', 'text', { max: 250, showWhen: isKind('deposit', 'other') }),
    col('ownerName', 'Өмчлөгч', 'text', { max: 120, showWhen: isKind('real_estate', 'vehicle', 'deposit') }),
    col('ownerRegNo', 'Өмчлөгчийн регистр', 'register', { showWhen: isKind('real_estate', 'vehicle', 'deposit') }),
    col('acquiredDate', 'Эзэмшсэн огноо', 'date', { showWhen: isKind('real_estate', 'vehicle') }),
    col('valuation', 'Үнэлгээ', 'money'),
    col('pledged', 'Барьцаанд байгаа эсэх', 'yesno', { showWhen: isKind('real_estate', 'vehicle') }),
  ], 10, { suggestedRows: 1, layout: 'cards' }),
] };

const BUSINESS_SECTION = { id: 'business', title: 'Одоогийн бизнес эрхлэлт', note: 'Зээл төлөх эх үүсвэрт «Бизнесийн орлого» сонгосон тохиолдолд бөглөнө.', showWhen: { key: 'repaymentSources', includes: 'business' }, fields: [
  table('currentBusiness', 'Одоогийн бизнес', [
    col('type', 'Бизнесийн төрөл'), col('period', 'Эрхэлж буй хугацаа'), col('partner', 'Хамтран эрхлэгчийн овог нэр'), col('address', 'Байршил хаяг', 'text', { max: 250 }),
  ], 5),
] };

const INDIVIDUAL_SECTIONS = [
  { id: 'loan', title: 'Зээлийн мэдээлэл', fields: [
    ...LOAN_FIELDS,
    { key: 'repaymentSources', label: 'Зээл төлөх эх үүсвэр', type: 'multiselect', options: REPAYMENT_SOURCES },
    select('repaymentDay', 'Сар бүрийн эргэн төлөлт хийх өдөр (1–20)', REPAYMENT_DAYS),
    ...BANK_FIELDS,
  ] },
  SCORING_SECTION,
  BUSINESS_SECTION,
  { id: 'personal', title: 'Хувийн мэдээлэл', fields: [
    text('clanName', 'Ургийн овог', { max: 80 }),
    text('lastName', 'Овог', { max: 80 }),
    text('firstName', 'Нэр', { max: 80, required: true }),
    select('gender', 'Хүйс', GENDER),
    select('education', 'Боловсрол', EDUCATION),
    ...withOther(select('profession', 'Мэргэжил', PROFESSION_OPTIONS), 'professionOther', 'Мэргэжил (тодруулна уу)'),
    { key: 'regNo', label: 'Регистрийн дугаар', type: 'register', required: true },
    { key: 'addressSources', label: 'Хаягийн эх сурвалж', type: 'addresses', system: true },
    { key: 'residenceChoice', label: 'Одоо амьдарч буй хаяг (аль нь вэ?)', type: 'residence', required: true },
    area('residenceAddress', 'Амьдарч буй хаяг', { max: 300, required: true, showWhen: { key: 'residenceChoice', equals: 'other' } }),
    { key: 'phone', label: 'Гар утас', type: 'phone', required: true },
    { key: 'otherPhone', label: 'Бусад утас', type: 'phone' },
    { key: 'email', label: 'Цахим хаяг (email)', type: 'email' },
    text('facebook', 'Facebook хаяг', { max: 200 }),
    { key: 'isPep', label: 'Улс төрд нөлөө бүхий этгээд эсэх', type: 'yesno' },
  ] },
  { id: 'education', title: 'Боловсрол', fields: [
    table('educationHistory', 'Боловсролын мэдээлэл', [
      col('school', 'Төгссөн сургууль'), col('startMonth', 'Элссэн огноо (сар/он)', 'month'), col('endMonth', 'Төгссөн огноо (сар/он)', 'month'),
      ...withOther(col('profession', 'Эзэмшсэн мэргэжил', 'select', { options: PROFESSION_OPTIONS }), 'professionOther', 'Мэргэжил (тодруулна уу)', { type: 'text', max: 120 }),
      ...withOther(col('degree', 'Цол, зэрэг', 'select', { options: DEGREE_OPTIONS }), 'degreeOther', 'Цол, зэрэг (тодруулна уу)', { type: 'text', max: 120 }),
    ], 6, { columnsLayout: 'row', dateRange: ['startMonth', 'endMonth'] }),
  ] },
  { id: 'currentWork', title: 'Одоогийн ажлын газар', note: 'Одоо ажиллаж буй байгууллагын мэдээллийг бөглөнө үү.', fields: [
    text('currentEmployer', 'Ажлын газрын нэр', { max: 200 }),
    text('currentPosition', 'Албан тушаал', { max: 120 }),
    area('currentWorkAddress', 'Ажлын газрын хаяг, байршил', { max: 300 }),
    { key: 'currentWorkPhone', label: 'Ажлын газрын утас', type: 'phone' },
    text('currentWorkSince', 'Ажиллаж эхэлсэн огноо / хугацаа', { max: 60 }),
  ] },
  { id: 'work', title: 'Өмнөх ажлын туршлага', note: 'Өмнөх болон одоогийн ажлын газруудаа мөр тус бүрт бөглөнө үү.', fields: [
    table('workHistory', 'Ажлын туршлага', [
      col('organization', 'Байгууллагын нэр'), col('position', 'Албан тушаал'), col('period', 'Ажилласан хугацаа'),
      col('address', 'Байгууллагын хаяг, байршил', 'text', { max: 250 }), col('phone', 'Байгууллагын утас', 'phone'),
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
  COLLATERAL_SECTION,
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
  ACTIVE_LOANS_SECTION,
  { id: 'notes', title: 'Нэмэлт тайлбар', fields: [area('notes', 'Нэмэлт тайлбар', { max: 2000 })] },
];

const ORGANIZATION_SECTIONS = [
  { id: 'loan', title: 'Зээлийн мэдээлэл', fields: [
    ...LOAN_FIELDS,
    ...BANK_FIELDS,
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
    ...withOther(select('dirProfession', 'Мэргэжил', PROFESSION_OPTIONS), 'dirProfessionOther', 'Мэргэжил (тодруулна уу)'),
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
  ACTIVE_LOANS_SECTION,
  COLLATERAL_SECTION,
  { id: 'boardApproval', title: 'ТУЗ / хувьцаа эзэмшигчдийн зөвшөөрөл', fields: [
    { key: 'boardApproved', label: 'Зээл авах ТУЗ-ын (хувьцаа эзэмшигчдийн) зөвшөөрөлтэй эсэх', type: 'yesno' },
    { key: 'boardDecisionDate', label: 'Шийдвэрийн огноо', type: 'date' },
    text('boardDecisionNumber', 'Шийдвэрийн дугаар', { max: 40 }),
    money('boardApprovedAmount', 'Зөвшөөрсөн зээлийн дүн'),
  ] },
  { id: 'notes', title: 'Нэмэлт тайлбар', fields: [area('notes', 'Нэмэлт тайлбар', { max: 2000 })] },
];

// Layout hints for the designer (no styling here): `width` 'full' | 'half' | 'third' | 'quarter', `group` = fields meant to share one row.
const WIDTH_BY_TYPE = {
  textarea: 'full', table: 'full', multiselect: 'full', option_text: 'full', addresses: 'full', residence: 'full', text: 'half', email: 'half', iban: 'half',
  select: 'third', yesno: 'third', date: 'third', month: 'quarter', int: 'quarter', phone: 'quarter', register: 'quarter', money: 'third', decimal: 'quarter', computed: 'third',
};
const FIELD_LAYOUT = {
  clanName: ['quarter', 'identity'], lastName: ['quarter', 'identity'], firstName: ['quarter', 'identity'], gender: ['quarter', 'identity'],
  regNo: ['third', 'id'], education: ['third', 'id'], profession: ['third', 'id'], professionOther: ['third', 'id'],
  phone: ['quarter', 'contact'], otherPhone: ['quarter', 'contact'], email: ['quarter', 'contact'], facebook: ['quarter', 'contact'],
  bankName: ['third', 'bank'], bankNameOther: ['third', 'bank'], accountNumber: ['third', 'bank'],
  amount: ['third', 'loan'], currency: ['third', 'loan'], termMonths: ['third', 'loan'], loanType: ['half', 'loanType'],
  dirClanName: ['quarter', 'dir'], dirName: ['quarter', 'dir'], dirGender: ['quarter', 'dir'], dirEducation: ['quarter', 'dir'],
  dirPhone: ['half', 'dirContact'], dirEmail: ['half', 'dirContact'],
  school: ['quarter', 'edu'], startMonth: ['quarter', 'edu'], endMonth: ['quarter', 'edu'], degree: ['quarter', 'edu'],
};
const withLayout = field => {
  const [width, group] = FIELD_LAYOUT[field.key] || [];
  const out = { ...field, width: field.width || width || WIDTH_BY_TYPE[field.type] || 'half', ...(group && !field.group ? { group } : {}) };
  if (out.type === 'table') out.columns = out.columns.map(withLayout);
  return out;
};
// A section-level showWhen applies to every field of that section (so validation only needs to know fields).
const prepare = sections => sections.map(section => ({ ...section, fields: section.fields.map(field => withLayout(section.showWhen && !field.showWhen ? { ...field, showWhen: section.showWhen } : field)) }));

const FORMS = {
  individual: { formType: 'individual', title: 'Иргэний дэлгэрэнгүй анкет', sections: prepare(INDIVIDUAL_SECTIONS) },
  organization: { formType: 'organization', title: 'Хуулийн этгээдийн дэлгэрэнгүй анкет', sections: prepare(ORGANIZATION_SECTIONS) },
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

// Conditional visibility: { key, equals } | { key, in: [...] } | { key, includes } evaluated on sibling values (form answers or one table row).
export function isFieldVisible(field, values) {
  const cond = field?.showWhen;
  if (!cond) return true;
  const current = values?.[cond.key];
  if (cond.equals !== undefined) return current === cond.equals;
  if (Array.isArray(cond.in)) return cond.in.includes(current);
  if (cond.includes !== undefined) return Array.isArray(current) && current.includes(cond.includes);
  return true;
}

// Mongolian IBAN: MN + 2 check digits + 4 bank code + 12 account digits = 20 characters, ISO 13616 mod-97 check.
export const IBAN_RE = /^MN\d{18}$/;
export const normalizeIban = value => String(value ?? '').replace(/[\s-]+/g, '').toUpperCase();
export function ibanChecksumValid(iban) {
  const rearranged = `${iban.slice(4)}${iban.slice(0, 4)}`;
  let remainder = 0;
  for (const char of rearranged) {
    const digits = /[A-Z]/.test(char) ? String(char.charCodeAt(0) - 55) : char;
    for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}
export const formatIban = value => normalizeIban(value).replace(/(.{4})/g, '$1 ').trim();
export function ibanCheckDigits(bankAndAccount) { // helper for tests / seeds: 16 digits -> 2 check digits
  const rearranged = `${bankAndAccount}2223${'00'}`; // M=22 N=23, check digits placeholder 00
  let remainder = 0;
  for (const digit of rearranged) remainder = (remainder * 10 + Number(digit)) % 97;
  return String(98 - remainder).padStart(2, '0');
}
const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
const ADDRESS_KEYS = ['application', 'idCard', 'reference'];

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
  if (type === 'month') {
    const match = typeof raw === 'string' ? MONTH_RE.exec(raw.trim()) : null;
    if (!match || Number(match[1]) < 1900 || Number(match[1]) > 2100) return { error: 'Сар, оноо ЖЖЖЖ-СС хэлбэрээр сонгоно уу.' };
    return { value: raw.trim() };
  }
  if (type === 'iban') {
    if (typeof raw !== 'string') return { error: 'Дансны дугаараа оруулна уу.' };
    const value = normalizeIban(raw);
    if (!value) return { value: undefined };
    if (!IBAN_RE.test(value)) return { error: 'Дансны дугаар MN-ээр эхэлсэн 20 тэмдэгт (IBAN) байх ёстой. Жишээ: MN12 3456 7890 1234 5678' };
    if (!ibanChecksumValid(value)) return { error: 'IBAN-ы шалгах тоо буруу байна. Дансны дугаараа дахин шалгана уу.' };
    return { value };
  }
  if (type === 'residence') {
    if (typeof raw !== 'string' || !RESIDENCE_CHOICES.includes(raw)) return { error: 'Амьдарч буй хаягаа сонгоно уу.' };
    return { value: raw };
  }
  if (type === 'addresses') {
    if (!isObject(raw)) return { error: 'Хаяг буруу байна.' };
    const out = {};
    for (const key of ADDRESS_KEYS) if (typeof raw[key] === 'string' && cleanText(raw[key], false)) out[key] = cleanText(raw[key], false).slice(0, 300);
    return { value: Object.keys(out).length ? out : undefined };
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

function normalizeTable(field, raw, errors, final = false) {
  if (isEmpty(raw)) return undefined;
  if (!Array.isArray(raw)) { errors[field.key] = 'Мөрүүд буруу байна.'; return undefined; }
  if (raw.length > field.maxRows) { errors[field.key] = `Хамгийн ихдээ ${field.maxRows} мөр оруулна.`; return undefined; }
  const rows = [];
  raw.forEach((row, index) => {
    if (!isObject(row)) { errors[`${field.key}.${index}`] = 'Мөр буруу байна.'; return; }
    const out = {};
    const rowErrors = {};
    for (const column of field.columns) {
      const result = normalizeScalar(column, Object.hasOwn(row, column.key) ? row[column.key] : undefined);
      if (result.error) rowErrors[column.key] = result.error;
      else if (result.value !== undefined) out[column.key] = result.value;
    }
    // Columns hidden by the row's own values (e.g. "Бусад" text, type-specific collateral fields) are dropped.
    for (const column of field.columns) {
      if (isFieldVisible(column, out)) continue;
      delete out[column.key]; delete rowErrors[column.key];
    }
    if (Object.keys(out).length && final) {
      for (const column of field.columns) if (column.required && isFieldVisible(column, out) && isEmpty(out[column.key]) && !rowErrors[column.key]) rowErrors[column.key] = 'Заавал бөглөнө үү.';
    }
    if (field.dateRange) {
      const [from, to] = field.dateRange;
      if (out[from] && out[to] && out[from] > out[to] && !rowErrors[to]) rowErrors[to] = 'Төгссөн огноо элссэн огнооноос өмнө байж болохгүй.';
    }
    for (const [key, message] of Object.entries(rowErrors)) errors[`${field.key}.${index}.${key}`] = message;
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
// `system` = the stored answers (system-sourced values such as addressSources); used to resolve the chosen residence address.
export function validateQuestionnaire(formType, raw, { final = false, confirmed = false, system = null } = {}) {
  const errors = {};
  const form = getQuestionnaireForm(formType);
  if (!form) return { ok: false, errors: { _form: 'Анкетын төрөл буруу байна.' }, value: {} };
  if (!isObject(raw)) return { ok: false, errors: { _form: 'Мэдээлэл буруу байна.' }, value: {} };
  const value = {};
  const fields = questionnaireFields(formType);
  for (const field of fields) {
    if (field.type === 'computed' || field.system) continue; // system-sourced values are never read from input
    const input = Object.hasOwn(raw, field.key) ? raw[field.key] : undefined;
    if (field.type === 'table') {
      const rows = normalizeTable(field, input, errors, final);
      if (rows) value[field.key] = rows;
      continue;
    }
    const result = normalizeScalar(field, input);
    if (result.error) errors[field.key] = result.error;
    else if (result.value !== undefined) value[field.key] = result.value;
  }
  // Conditional fields (e.g. business only when the repayment source includes business): hidden values are ignored server-side.
  for (const field of fields) {
    if (field.system || field.type === 'computed' || isFieldVisible(field, value)) continue;
    delete value[field.key];
    for (const key of Object.keys(errors)) if (key === field.key || key.startsWith(`${field.key}.`)) delete errors[key];
  }
  // Residence: a chosen source address is copied from the (system) address sources; "other" keeps the typed address.
  if (value.residenceChoice && value.residenceChoice !== 'other') {
    const source = system?.addressSources?.[value.residenceChoice];
    if (source) value.residenceAddress = source;
    else if (system) { delete value.residenceAddress; errors.residenceChoice = 'Энэ хаяг олдсонгүй. Өөр хаяг сонгоно уу.'; }
  }
  if (!value.currency && getField(formType, 'currency')) value.currency = 'MNT';
  const computed = computeTotals(formType, value);
  if (final) {
    for (const field of fields) {
      if (!field.required || field.system || !isFieldVisible(field, computed)) continue;
      if (isEmpty(computed[field.key]) && !errors[field.key]) errors[field.key] = 'Заавал бөглөнө үү.';
    }
    if (confirmed !== true) errors.confirmed = 'Баталгаажуулах хайрцгийг чагтална уу.';
  }
  if (!Object.keys(errors).length && JSON.stringify(computed).length > QUESTIONNAIRE_MAX_JSON_BYTES) errors._form = 'Анкетын хэмжээ хэт том байна.';
  return { ok: Object.keys(errors).length === 0, errors, value: computed };
}

// Staff edit of a received questionnaire: same rules as the applicant's submit, but a problem in a field the staff did not change
// (e.g. a legacy answer that lacks the later-required bank / IBAN) is a warning, not a blocker; the stored value is kept as is.
export function validateStaffEdit(formType, raw, stored) {
  const result = validateQuestionnaire(formType, raw, { final: true, confirmed: true, system: stored });
  if (!isObject(raw) || !getQuestionnaireForm(formType)) return { ok: false, errors: result.errors, warnings: {}, value: result.value };
  const base = migrateLegacyAnswers(formType, isObject(stored) ? stored : {});
  const errors = {}; const warnings = {}; const value = { ...result.value };
  const same = (left, right) => (isEmpty(left) && isEmpty(right)) || JSON.stringify(left) === JSON.stringify(right);
  for (const [key, message] of Object.entries(result.errors)) {
    if (key === 'confirmed') continue;
    const top = key.split('.')[0];
    if (top !== '_form' && (same(raw[top], base[top]) || (isObject(stored) && same(raw[top], stored[top])))) {
      warnings[key] = message;
      if (base[top] !== undefined) value[top] = base[top]; else delete value[top];
    } else errors[key] = message;
  }
  return { ok: Object.keys(errors).length === 0, errors, warnings, value };
}

// Old stored answers (before the bank / profession lists, the residence choice and the education dates) shown in the new form:
// free text that is not a list value becomes "Бусад" + that text; the old address becomes a typed residence. Pure; never mutates.
export function migrateLegacyAnswers(formType, answers) {
  if (!isObject(answers)) return answers;
  const out = { ...answers };
  delete out.monthlyRate;
  const moveOther = (obj, field) => {
    const current = obj[field.key];
    if (typeof current !== 'string' || !current.trim() || field.options.some(option => option.value === current)) return;
    const byLabel = field.options.find(option => option.value !== 'other' && String(option.label).toLowerCase() === current.trim().toLowerCase());
    if (byLabel) { obj[field.key] = byLabel.value; return; }
    obj[field.otherKey] = obj[field.otherKey] || current.trim();
    obj[field.key] = 'other';
  };
  for (const field of questionnaireFields(formType)) {
    if (field.otherKey && field.type === 'select') moveOther(out, field);
    if (field.type === 'table' && Array.isArray(out[field.key]) && field.columns.some(column => column.otherKey)) {
      out[field.key] = out[field.key].map(row => {
        if (!isObject(row)) return row;
        const next = { ...row };
        delete next.period;
        for (const column of field.columns) if (column.otherKey && column.type === 'select') moveOther(next, column);
        return next;
      });
    }
  }
  if (formType === 'individual' && typeof out.address === 'string' && out.address.trim()) {
    if (!out.residenceChoice) { out.residenceChoice = 'other'; out.residenceAddress = out.residenceAddress || out.address.trim(); }
    delete out.address;
  }
  return out;
}

// Fields still empty (and visible) after a submission: required ones plus a short list of "recommended" ones. For staff: «Дутуу талбар: N».
const RECOMMENDED = {
  individual: ['lastName', 'gender', 'education', 'profession', 'educationHistory', 'currentEmployer', 'currentPosition', 'familySize', 'maritalStatus', 'contactPersons', 'incomeBorrower', 'collaterals'],
  organization: ['legalForm', 'stateRegNo', 'officialAddress', 'mainActivity', 'shareholders', 'dirName', 'dirRegNo', 'accName', 'financials', 'incomeSales', 'collaterals'],
};
export function missingFields(formType, answers) {
  const values = isObject(answers) ? answers : {};
  const fields = questionnaireFields(formType);
  const recommended = new Set(RECOMMENDED[formType] || []);
  const out = [];
  for (const field of fields) {
    if (field.system || field.type === 'computed' || !isFieldVisible(field, values)) continue;
    const required = Boolean(field.required);
    if (!required && !recommended.has(field.key)) continue;
    const value = values[field.key];
    const rows = field.type === 'table' ? (Array.isArray(value) ? value.filter(row => isObject(row) && Object.keys(row).some(key => key !== 'auto')).length : 0) : null;
    const missing = field.type === 'table' ? rows < (required ? 1 : Math.max(1, field.suggestedRows || 1)) : isEmpty(value);
    if (missing) out.push({ key: field.key, label: field.label, required });
  }
  return out;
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
    case 'iban': return formatIban(value);
    case 'month': return String(value);
    case 'residence': return value === 'other' ? 'Өөр хаяг' : (ADDRESS_SOURCE_LABELS[value] || String(value));
    case 'addresses': return isObject(value) ? ADDRESS_KEYS.filter(key => value[key]).map(key => `${ADDRESS_SOURCE_LABELS[key]}: ${value[key]}`).join('\n') : '';
    default: return String(value);
  }
}

// ---------- Status (shared by the request list and the staff panel) ----------
export const isQuestionnaireReceived = status => status === 'submitted' || status === 'confirmed';
export const questionnaireStatus = (q, at) => {
  if (q?.submittedAt) return q.confirmedAt ? 'confirmed' : 'submitted';
  if (q?.revokedAt) return 'revoked';
  if (q?.returnedAt) return new Date(q?.expiresAt).getTime() > at.getTime() ? 'returned' : 'expired'; // returned to the applicant for completion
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
