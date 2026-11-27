import RollingNumber from '../design/RollingNumber';
import { calculateAPR, calculateAnnuityPayment, calculateBulletAPR, calculateBulletMonthlyPayment } from '../../../shared/loanApr.js';

const money = value => `${new Intl.NumberFormat('mn-MN', { maximumFractionDigits: 0 }).format(value)} ₮`;

export function LoanAprFields({ settings, feeIndex, onFeeChange, insuranceCost, onInsuranceChange }) {
  return (
    <div className="space-y-5 border-t border-[#1a1612]/[0.08] pt-6">
      <div>
        <label htmlFor="apr-service-fee" className="mb-2 block text-xs font-semibold uppercase tracking-[0.14em] text-[#6b6259]">{settings.serviceFeeLabel}</label>
        <select id="apr-service-fee" value={feeIndex} onChange={event => onFeeChange(Number(event.target.value))}
          className="w-full rounded-[16px] border border-[#1a1612]/15 bg-white/80 px-4 py-3.5 font-semibold text-[#1a1612] transition focus:outline-none focus:ring-4 focus:ring-[#e5583f]/15">
          <option value={-1}>Шимтгэлгүй (0 ₮)</option>
          {settings.serviceFeeOptions.map((fee, index) => <option key={index} value={index}>{money(fee)}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="apr-insurance-cost" className="mb-2 block text-xs font-semibold uppercase tracking-[0.14em] text-[#6b6259]">{settings.insuranceLabel} (₮)</label>
        <input id="apr-insurance-cost" type="number" min="0" step="1" value={insuranceCost}
          onChange={event => onInsuranceChange(event.target.value)}
          className="w-full rounded-[16px] border border-[#1a1612]/15 bg-white/80 px-4 py-3.5 font-semibold text-[#1a1612] focus:outline-none focus:ring-4 focus:ring-[#e5583f]/15" />
      </div>
    </div>
  );
}

export function LoanAprResult({ principal, monthlyRate, months, serviceFee, insuranceCost, settings, method }) {
  const insurance = insuranceCost === '' ? 0 : Number(insuranceCost);
  const validCosts = Number.isSafeInteger(insurance) && insurance >= 0;
  const costs = serviceFee + insurance;
  const isBullet = method === 'bullet';
  const apr = validCosts
    ? (isBullet
        ? calculateBulletAPR(principal, monthlyRate, months, costs)
        : calculateAPR(principal, monthlyRate, months, costs))
    : null;
  const payment = apr === null ? null
    : isBullet
      ? calculateBulletMonthlyPayment(principal, monthlyRate, months, costs)
      : calculateAnnuityPayment(principal + costs, monthlyRate, months);
  const totalPayment = payment === null ? null
    : isBullet ? payment * months + principal : payment * months;
  return (
    <section aria-labelledby="apr-result-heading" className="sc-glass relative space-y-4 overflow-hidden rounded-[26px] p-6">
      <h3 id="apr-result-heading" className="flex items-center gap-3 text-base font-semibold text-[#1a1612]">
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#e5583f]"/>{settings.title}
      </h3>
      <p className="text-xs uppercase tracking-[0.12em] text-[#6b6259]">
        {isBullet ? 'Хугацааны эцэст • жилийн бодит өртөг' : 'Тэнцүү төлбөрийн суурьтай • жилээр'}
      </p>
      <div aria-live="polite" aria-atomic="true">
        {apr === null ? (
          <p role="status" className="text-sm text-[#9a2f17]">Зээлийн дүн, сарын хүү, хугацаа болон зардлаа зөв оруулна уу. Даатгалын зардал 0 буюу түүнээс их бүхэл төгрөг байна.</p>
        ) : (
          <>
            <p className="text-4xl font-semibold tracking-[-0.03em] text-[#1a1612]"><RollingNumber value={`${apr.toFixed(2)}%`} /></p>
            <dl className="mt-5 space-y-3 divide-y divide-[#1a1612]/[0.06] text-sm">
              <div className="flex justify-between gap-4 pb-2"><dt className="text-[#6b6259]">Нийт нэмэлт зардал</dt><dd className="text-right font-semibold tabular-nums text-[#1a1612]">{money(costs)}</dd></div>
              <div className="flex justify-between gap-4 py-2">
                <dt className="text-[#6b6259]">{isBullet ? 'Зардал багтсан сарын хүүний төлбөр' : 'Зардал багтсан сарын тэнцүү төлбөр'}</dt>
                <dd className="text-right font-semibold tabular-nums text-[#1a1612]">{money(payment)}</dd>
              </div>
              <div className="flex justify-between gap-4 pt-2">
                <dt className="text-[#6b6259]">{isBullet ? 'Нийт хүүний төлбөр + үндсэн зээл' : 'Зардал багтсан нийт төлбөр'}</dt>
                <dd className="text-right font-semibold tabular-nums text-[#b5391f]">{money(totalPayment)}</dd>
              </div>
            </dl>
          </>
        )}
      </div>
      <p className="whitespace-pre-line text-xs leading-6 text-[#6b6259]">{isBullet ? settings.bulletCalculationNote : settings.calculationNote}</p>
    </section>
  );
}

export function LoanAprExplanation({ settings }) {
  return (
    <section aria-label="Зээлийн бодит өртгийн тайлбар" className="relative z-10 mx-auto mt-4 max-w-6xl px-4 md:px-6">
      <div className="sc-glass space-y-6 rounded-[30px] p-6 text-sm leading-7 md:p-8">
        <p className="whitespace-pre-line font-semibold text-[#1a1612]">{settings.explanationIntro}</p>
        {[['includedTitle', 'includedText'], ['excludedTitle', 'excludedText']].map(([title, text]) => (
          <div key={title} className="space-y-3">
            <h3 className="whitespace-pre-line font-semibold text-[#b5391f]">{settings[title]}</h3>
            <div className="space-y-2 text-[#3d362e]">{settings[text].split('\n').filter(line => line.trim()).map((line, index) => <p key={index}>{line}</p>)}</div>
          </div>
        ))}
        <a href="https://www.mongolbank.mn/mn/loan-rate-calculator" target="_blank" rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center font-semibold text-[#1a1612] underline underline-offset-4 transition hover:text-[#b5391f]">Монголбанкны зээлийн бодит өртгийн тооцоолуур</a>
      </div>
    </section>
  );
}
