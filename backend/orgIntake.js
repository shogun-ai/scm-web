// Organization intake documents (certificate, charter, shareholder register, license, board resolution): AI extraction
// definitions and the non-overwriting merge into applicationData.org. Pure module: the AI call is injected by server.js,
// so tests run with fixtures and never reach OpenAI. Design: docs/design/detailed-questionnaire.md.

export const ORG_FILE_FIELDS = ['file_org_cert', 'file_charter', 'file_finance', 'file_board_resolution', 'file_license', 'file_shareholders', 'file_org_bank'];

const str = { type: 'string' };
const num = { type: 'number' };
const person = (extra = {}) => ({ type: 'object', additionalProperties: false, required: Object.keys({ name: 1, ...extra }), properties: { name: str, ...extra } });

// Charter + shareholder register (strict schema: every property is required, "" / 0 means "not found").
export const orgGovernanceSchema = {
  type: 'object', additionalProperties: false,
  required: ['ceoName', 'chiefAccountantName', 'activities', 'employeeCount', 'shareholders', 'boardMembers', 'beneficialOwners'],
  properties: {
    ceoName: str, chiefAccountantName: str, employeeCount: num,
    activities: { type: 'array', items: str },
    shareholders: { type: 'array', items: person({ regNo: str, citizenship: str, shares: num, percent: num }) },
    boardMembers: { type: 'array', items: person({ role: str }) },
    beneficialOwners: { type: 'array', items: person({ regNo: str, percent: num }) },
  },
};
export const orgLicenseSchema = {
  type: 'object', additionalProperties: false,
  required: ['licenseNumber', 'licenseType', 'issuer', 'issueDate', 'expiryDate'],
  properties: { licenseNumber: str, licenseType: str, issuer: str, issueDate: str, expiryDate: str },
};
export const orgResolutionSchema = {
  type: 'object', additionalProperties: false,
  required: ['decisionDate', 'decisionNumber', 'approvedAmount', 'purpose', 'signers'],
  properties: { decisionDate: str, decisionNumber: str, approvedAmount: num, purpose: str, signers: { type: 'array', items: person({ role: str }) } },
};

// slot = key under applicationData.org; fields = fileDetails.fieldName values read for it.
export const ORG_EXTRACTIONS = [
  {
    key: 'org_governance', slot: 'governance', fields: ['file_charter', 'file_shareholders'], schema: orgGovernanceSchema, schemaName: 'auto_org_governance',
    instructions: 'Та бол Монгол улсын корпорацийн эрх зүйн мэргэжилтэн. Компанийн дүрэм, хувьцаа эзэмшигчдийн бүртгэлээс захирал, ерөнхий нягтлан бодогч, үйл ажиллагааны чиглэл, хувьцаа эзэмшигчид (хувь, хувьцааны тоо), ТУЗ-ийн гишүүд, эцсийн өмчлөгчийг яг таг гарга. Баримтад байхгүй зүйлийг хоосон ("" эсвэл 0, хоосон жагсаалт) үлдээ, таамаглахгүй.',
    prompt: 'Дүрэм, хувьцаа эзэмшигчдийн бүртгэлээс удирдлага, хувьцаа эзэмшигч, ТУЗ, эцсийн өмчлөгчийн мэдээллийг гарга.',
  },
  {
    key: 'org_license', slot: 'license', fields: ['file_license'], schema: orgLicenseSchema, schemaName: 'auto_org_license',
    instructions: 'Та бол Монгол улсын тусгай зөвшөөрлийн мэргэжилтэн. Тусгай зөвшөөрлөөс дугаар, төрөл, олгосон байгууллага, олгосон болон дуусах огноог (ЖЖЖЖ-СС-ӨӨ) яг таг гарга. Байхгүй зүйлийг хоосон үлдээ.',
    prompt: 'Тусгай зөвшөөрлийн мэдээллийг гарга.',
  },
  {
    key: 'org_board_resolution', slot: 'resolution', fields: ['file_board_resolution'], schema: orgResolutionSchema, schemaName: 'auto_org_board_resolution',
    instructions: 'Та бол Монгол улсын корпорацийн эрх зүйн мэргэжилтэн. ТУЗ / хувьцаа эзэмшигчдийн хурлын шийдвэрээс шийдвэрийн огноо (ЖЖЖЖ-СС-ӨӨ), дугаар, зөвшөөрсөн зээлийн дүн, зориулалт, гарын үсэг зурсан хүмүүсийг яг таг гарга. Байхгүй зүйлийг хоосон үлдээ.',
    prompt: 'Зээл авах тухай шийдвэрийн мэдээллийг гарга.',
  },
];

const MAX_ROWS = 20;
const cap = (value, max = 200) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : typeof value === 'number' && Number.isFinite(value) ? String(value) : '');
const amount = value => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0);
const dateOnly = value => (/^\d{4}-\d{2}-\d{2}$/.test(String(value || '').trim()) ? String(value).trim() : '');
const filled = value => value !== undefined && value !== null && String(value).trim() !== '';
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function cleanRows(list, columns) {
  if (!Array.isArray(list)) return [];
  return list.filter(isObject).slice(0, MAX_ROWS).map(item => {
    const row = {};
    for (const [key, kind] of columns) {
      const value = kind === 'num' ? amount(item[key]) : cap(item[key], kind === 'long' ? 250 : 120);
      if (value) row[key] = value;
    }
    return row;
  }).filter(row => Object.keys(row).length);
}

// Existing values always win (same firstTruthy rule as the rest of auto intake): a list is only set when none is stored.
export function mergeOrgExtraction(appData = {}, slot, result) {
  const next = JSON.parse(JSON.stringify(appData || {}));
  if (!isObject(result)) return next;
  const org = { ...(isObject(next.org) ? next.org : {}) };
  const setText = (key, value) => { if (!filled(org[key]) && cap(value)) org[key] = cap(value); };
  const setList = (key, rows) => { if (!(Array.isArray(org[key]) && org[key].length) && rows.length) org[key] = rows; };
  if (slot === 'governance') {
    setText('ceoName', result.ceoName);
    setText('chiefAccountantName', result.chiefAccountantName);
    if (!(Number(org.employeeCount) > 0) && amount(result.employeeCount)) org.employeeCount = Math.round(result.employeeCount);
    setList('activities', (Array.isArray(result.activities) ? result.activities : []).map(item => cap(item, 200)).filter(Boolean).slice(0, 10));
    setList('shareholders', cleanRows(result.shareholders, [['name'], ['regNo'], ['citizenship'], ['shares', 'num'], ['percent', 'num']]));
    setList('boardMembers', cleanRows(result.boardMembers, [['name'], ['role']]));
    setList('beneficialOwners', cleanRows(result.beneficialOwners, [['name'], ['regNo'], ['percent', 'num']]));
  } else if (slot === 'license') {
    const current = isObject(org.license) ? org.license : {};
    const license = { ...current };
    const put = (key, value) => { if (!filled(license[key]) && cap(value)) license[key] = cap(value); };
    put('number', result.licenseNumber); put('type', result.licenseType); put('issuer', result.issuer);
    if (!dateOnly(license.issueDate) && dateOnly(result.issueDate)) license.issueDate = dateOnly(result.issueDate);
    if (!dateOnly(license.expiryDate) && dateOnly(result.expiryDate)) license.expiryDate = dateOnly(result.expiryDate);
    if (Object.keys(license).length) org.license = license;
  } else if (slot === 'resolution') {
    const current = isObject(org.boardResolution) ? org.boardResolution : {};
    const resolution = { ...current };
    if (!dateOnly(resolution.decisionDate) && dateOnly(result.decisionDate)) resolution.decisionDate = dateOnly(result.decisionDate);
    if (!filled(resolution.decisionNumber) && cap(result.decisionNumber, 40)) resolution.decisionNumber = cap(result.decisionNumber, 40);
    if (!(Number(resolution.approvedAmount) > 0) && amount(result.approvedAmount)) resolution.approvedAmount = result.approvedAmount;
    if (!filled(resolution.purpose) && cap(result.purpose, 300)) resolution.purpose = cap(result.purpose, 300);
    if (!(Array.isArray(resolution.signers) && resolution.signers.length)) { const signers = cleanRows(result.signers, [['name'], ['role']]).slice(0, 10); if (signers.length) resolution.signers = signers; }
    if (Object.keys(resolution).length) org.boardResolution = resolution;
  } else return next;
  next.org = org;
  return next;
}

// Basic certificate fields the older merge ignored (certificate number, CEO, owner): added without overwriting.
export function mergeOrgBasics(appData = {}, result) {
  const next = JSON.parse(JSON.stringify(appData || {}));
  if (!isObject(result)) return next;
  const org = { ...(isObject(next.org) ? next.org : {}) };
  let changed = false;
  for (const key of ['certificateNumber', 'ceoName', 'ownerName', 'registrationAuthority']) if (!filled(org[key]) && cap(result[key])) { org[key] = cap(result[key]); changed = true; }
  if (changed) next.org = org;
  return next;
}
