import test from 'node:test';
import assert from 'node:assert/strict';
import { PRINT_CONFIRM_TEXT, buildPrintHtml, esc, ubDate } from './printTemplate.js';
import { getQuestionnaireForm, isFieldVisible } from '../../../../../shared/loanQuestionnaireSchema.js';

const base = { requestNo: 'SCM-2026-ABC123', productName: 'Хэрэглээний зээл', submittedAt: '2026-12-10T05:00:00Z', confirmedAt: '2026-12-11T20:00:00Z', confirmedBy: 'Сараа', logoUrl: 'http://x/logo.png' };

test('escapes untrusted values and converts dates to Ulaanbaatar days', () => {
  assert.equal(esc('<img src=x onerror="1">&\''), '&lt;img src=x onerror=&quot;1&quot;&gt;&amp;&#39;');
  assert.equal(ubDate('2026-12-11T20:00:00Z'), '2026-12-12');
  assert.equal(ubDate(null), '');
  const html = buildPrintHtml({ ...base, formType: 'individual', answers: { firstName: '<script>alert(1)</script>' }, requestNo: 'A"B' });
  assert.equal(html.includes('<script>alert(1)'), false); assert.ok(html.includes('&lt;script&gt;'));
  assert.equal(/content: "[^"]*"[^;]*;/.test(html), true);
});

test('individual print has every non-system section, blank lines/rows, logo, header texts and the signature block', () => {
  const html = buildPrintHtml({ ...base, formType: 'individual', answers: { firstName: 'Болд', regNo: 'УБ90050112', phone: '99001234', amount: 5000000, workHistory: [{ organization: 'Номин ХХК', position: 'Менежер', salary: 2400000 }], scoringScore: 742 } });
  for (const section of getQuestionnaireForm('individual').sections.filter(item => !item.system && isFieldVisible(item, {}))) assert.ok(html.includes(`. ${section.title}</h2>`), section.title);
  assert.equal(html.includes('Эзэмшсэн мэргэжил'), true); assert.equal(html.includes('Зээлийн хүү /сараар/'), false, 'monthly rate is no longer printed'); assert.equal(html.includes('Цалингийн хэмжээ'), false);
  assert.equal(html.includes('скоринг'), false, 'system scoring group is not part of the printed form');
  assert.ok(html.includes('ЗЭЭЛДЭГЧИЙН АНКЕТ</h1>')); assert.ok(html.includes('Зээлийн бодлого журмын хавсралт 1.3')); assert.ok(html.includes('src="http://x/logo.png"'));
  assert.ok(html.includes('SCM-2026-ABC123')); assert.ok(html.includes('Хэрэглээний зээл')); assert.ok(html.includes('2026-12-10')); assert.ok(html.includes('2026-12-12'));
  assert.ok(html.includes('УБ90050112'), 'register is not masked on the printout');
  assert.ok(html.includes('5 000 000 ₮')); assert.ok(html.includes('Номин ХХК'));
  assert.ok(html.includes(PRINT_CONFIRM_TEXT)); assert.ok(html.includes('Өргөдөл гаргагчийн гарын үсэг:')); assert.ok(html.includes('Хүсэлт хүлээн авсан ажилтан:')); assert.ok(html.includes('Баталгаажуулсан ажилтан: <b>Сараа</b> 2026-12-12'));
  assert.ok(html.includes('class="b"'), 'empty cells are blank for handwriting'); assert.ok(html.includes('@page { size: A4'));
  assert.equal((html.match(/<td class="b">/g) || []).length > 20, true);
});

test('organization print uses the legal-entity title and shows the shareholder total', () => {
  const html = buildPrintHtml({ ...base, formType: 'organization', answers: { legalName: 'Алтан Говь ХХК', shareholders: [{ name: 'А', percent: 60 }, { name: 'Б', percent: 40 }], financials: [{ period: '2025', equity: -5 }] } });
  assert.ok(html.includes('ЗЭЭЛДЭГЧИЙН АНКЕТ – Хуулийн этгээд</h1>')); assert.ok(html.includes('Нийт эзлэх хувь: <b>100%</b>')); assert.ok(html.includes('-5 ₮') || html.includes('-5'));
  assert.throws(() => buildPrintHtml({ formType: 'x' }));
  assert.ok(buildPrintHtml({ formType: 'organization' }).includes('<b>Солонго Капитал ББСБ ХХК</b>'), 'text fallback without a logo url');
});

test('print follows conditional visibility, prints all three addresses and the chosen residence', () => {
  const answers = { lastName: 'Бат', addressSources: { application: 'БЗД 1-р хороо', idCard: 'СБД 3-р хороо', reference: 'ХУД 5-р хороо' }, residenceChoice: 'idCard', residenceAddress: 'СБД 3-р хороо', repaymentSources: ['salary'], currentBusiness: [{ type: 'Дэлгүүр' }] };
  const html = buildPrintHtml({ ...base, formType: 'individual', answers });
  assert.ok(html.includes('Өөрийн оруулсан хаяг: БЗД 1-р хороо')); assert.ok(html.includes('Иргэний үнэмлэхний хаяг: СБД 3-р хороо')); assert.ok(html.includes('Хаягийн лавлагааны хаяг: ХУД 5-р хороо'));
  assert.ok(html.includes('Иргэний үнэмлэхний хаяг: СБД 3-р хороо'), 'chosen residence printed with its address');
  assert.equal(html.includes('Дэлгүүр'), false, 'business section is hidden when business is not a repayment source');
  const withBusiness = buildPrintHtml({ ...base, formType: 'individual', answers: { ...answers, repaymentSources: ['salary', 'business'] } });
  assert.ok(withBusiness.includes('Дэлгүүр'));
});
