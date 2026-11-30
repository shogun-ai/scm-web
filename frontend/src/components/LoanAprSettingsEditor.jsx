import { DEFAULT_LOAN_APR_CONFIG } from '../../../shared/loanAprConfig.js';

const textFields = [
  ['title', 'Бодит өртгийн гарчиг', 1],
  ['serviceFeeLabel', 'Үйлчилгээний шимтгэлийн талбарын нэр', 2],
  ['insuranceLabel', 'Даатгалын талбарын нэр', 1],
  ['calculationNote', 'Тооцооллын тайлбар (тэнцүү төлбөрт)', 4],
  ['bulletCalculationNote', 'Тооцооллын тайлбар (хугацааны эцэст)', 4],
  ['explanationIntro', 'Журмын тайлбарын эхлэл', 3],
  ['includedTitle', '2.4 — Оруулах зардлын гарчиг', 3],
  ['includedText', '2.4.1–2.4.5 — Оруулах зардлууд (мөр бүрээр)', 10],
  ['excludedTitle', '2.5 — Оруулахгүй зардлын гарчиг', 3],
  ['excludedText', '2.5.1–2.5.5 — Оруулахгүй зардлууд (мөр бүрээр)', 8],
];

export default function LoanAprSettingsEditor({ value, onChange }) {
  const settings = { ...DEFAULT_LOAN_APR_CONFIG, ...value };
  if (!Array.isArray(settings.serviceFeeOptions) || settings.serviceFeeOptions.length !== 2) {
    settings.serviceFeeOptions = DEFAULT_LOAN_APR_CONFIG.serviceFeeOptions;
  }
  const update = (key, next) => onChange({ ...settings, [key]: next });
  return (
    <section aria-labelledby="apr-settings-heading" className="space-y-5 border-t border-white/[0.08] pt-6">
      <h4 id="apr-settings-heading" className="text-[15px] font-semibold tracking-tight text-white md:text-base">Зээлийн бодит өртгийн тохиргоо</h4>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {settings.serviceFeeOptions.map((fee, index) => (
          <div key={index}>
            <label htmlFor={`apr-fee-option-${index}`} className="adm-label mb-1.5 block">Шимтгэлийн сонголт {index + 1} (₮)</label>
            <input id={`apr-fee-option-${index}`} type="number" min="0" step="1" value={Number.isFinite(fee) ? fee : ''}
              onChange={event => update('serviceFeeOptions', settings.serviceFeeOptions.map((entry, i) => i === index ? (event.target.value === '' ? NaN : Number(event.target.value)) : entry))}
              className="adm-field w-full py-2.5 leading-relaxed" />
          </div>
        ))}
      </div>
      <div>
        <label htmlFor="apr-default-insurance" className="adm-label mb-1.5 block">Даатгалын анхны дүн (₮)</label>
        <input id="apr-default-insurance" type="number" min="0" step="1" value={Number.isFinite(settings.defaultInsuranceCost) ? settings.defaultInsuranceCost : ''}
          onChange={event => update('defaultInsuranceCost', event.target.value === '' ? NaN : Number(event.target.value))}
          className="adm-field w-full py-2.5 leading-relaxed" />
      </div>
      {textFields.map(([key, label, rows]) => (
        <div key={key}>
          <label htmlFor={`apr-config-${key}`} className="adm-label mb-1.5 block">{label}</label>
          <textarea id={`apr-config-${key}`} rows={rows} value={settings[key]} onChange={event => update(key, event.target.value)}
            className="adm-field w-full py-2.5 leading-relaxed" />
        </div>
      ))}
    </section>
  );
}
