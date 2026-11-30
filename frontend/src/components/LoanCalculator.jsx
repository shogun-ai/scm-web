import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Calculator, ArrowLeft, Banknote, Info, Calendar } from 'lucide-react';
import { AnimatedIcon, ChevronIcon } from '../design/icons';
import { DEFAULT_LOAN_APR_CONFIG, LOAN_APR_CONFIG_KEY, normalizeLoanAprConfig } from '../../../shared/loanAprConfig.js';
import { calculateAnnuityPayment } from '../../../shared/loanApr.js';
import { LoanAprFields, LoanAprResult, LoanAprExplanation } from './LoanAprDetails';
import { AnimatePresence, LayoutGroup, motion as Motion } from 'motion/react';
import RollingNumber from '../design/RollingNumber';

function calculateLoanSchedule(amount, rate, months, method, startDate, dti, maxTerm) {
    const rawAmount = amount.toString().replace(/,/g, '');
    const p = parseFloat(rawAmount); // Зээлийн дүн
    const r = parseFloat(rate) / 100; // Сарын хүү
    const n = Number(months); // Хугацаа

    if (!Number.isFinite(p) || p <= 0 || !Number.isFinite(r) || r < 0
      || !Number.isInteger(n) || n < 1 || n > Math.min(maxTerm, 1200)
      || !startDate || !Number.isFinite(new Date(startDate).getTime())) {
        return { result: null, schedule: [] };
    }

    let monthlyPayment = 0;
    let totalPayment = 0;
    let totalInterest = 0;
    
    // Хуваарь бодох хувьсагчид
    let tempSchedule = [];
    let currentBalance = p;
    let currentDate = new Date(startDate);
    
    // Тогтмол төлбөрийг эхэлж олох (Тэнцүү төлбөрт үед)
    const fixedMonthlyPayment = calculateAnnuityPayment(p, r, n);
    if (fixedMonthlyPayment === null) return { result: null, schedule: [] };

    for (let i = 1; i <= n; i++) {
        // Огноо ахиулах
        currentDate.setMonth(currentDate.getMonth() + 1);
        if (!Number.isFinite(currentDate.getTime())) return { result: null, schedule: [] };
        const dateStr = currentDate.toISOString().split('T')[0];

        let interest = currentBalance * r;
        let principal = 0;
        let payment = 0;

        if (method === 'equal') {
            // Тэнцүү төлбөрт
            if (i === n) {
                // Сүүлийн сар: Үлдэгдлээ бүрэн хаана
                payment = currentBalance + interest;
                principal = currentBalance;
                currentBalance = 0;
            } else {
                payment = fixedMonthlyPayment;
                principal = payment - interest;
                currentBalance -= principal;
            }
        } else {
            // Хугацааны эцэст
            if (i === n) {
                principal = currentBalance;
                payment = principal + interest;
                currentBalance = 0;
            } else {
                principal = 0;
                payment = interest;
            }
        }

        // Balance хасах утга руу орохоос сэргийлэх (Rounding error fix)
        if (currentBalance < 0) currentBalance = 0;

        tempSchedule.push({
            num: i,
            date: dateStr,
            payment: payment,
            principal: principal,
            interest: interest,
            balance: currentBalance
        });

        totalInterest += interest;
        totalPayment += payment;
    }

    // Үр дүн хадгалах
    // Тэнцүү төлбөрт үед сарын төлбөр тогтмол, Хугацааны эцэст үед зөвхөн хүү
    monthlyPayment = method === 'equal' ? fixedMonthlyPayment : (p * r);

    // ӨОХ байхын тулд шаардлагатай хамгийн бага орлого
    const minRequiredIncome = monthlyPayment / dti;

    return { result: {
      monthlyPayment,
      totalPayment,
      totalInterest,
      minRequiredIncome, 
      lastPayment: tempSchedule[n-1].payment // Сүүлийн төлбөр
    }, schedule: tempSchedule };
}

const LoanCalculator = ({ onBack }) => {
  const API_URL = window.location.hostname === 'localhost' ? 'http://localhost:5000' : 'https://scm-okjs.onrender.com';

  // --- STATE ---
  const [amount, setAmount] = useState('10000000');
  const [rate, setRate] = useState(2.5);
  const [months, setMonths] = useState(12);
  const [rateMin, setRateMin] = useState(2.5);
  const [rateMax, setRateMax] = useState(3.5);
  const [maxTerm, setMaxTerm] = useState(96);
  const [dti, setDti] = useState(0.6);
  const [method, setMethod] = useState('equal');
  const [aprSettings, setAprSettings] = useState(DEFAULT_LOAN_APR_CONFIG);
  const [feeIndex, setFeeIndex] = useState(-1);
  const [insuranceCost, setInsuranceCost] = useState(String(DEFAULT_LOAN_APR_CONFIG.defaultInsuranceCost));
  const insuranceEdited = useRef(false);
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]); // Эхлэх огноо

  const [showSchedule, setShowSchedule] = useState(false); // Хуваарь харагдах эсэх
  const [configStatus, setConfigStatus] = useState('loading');
  const [configRequest, setConfigRequest] = useState(0);

  // --- ХҮҮНИЙ СОНГОЛТУУД ---
  const rateOptions = [];
  for (let r = rateMin; r <= rateMax + 0.05; r += 0.1) {
    rateOptions.push(parseFloat(r.toFixed(1)));
  }

  // --- CONFIG FETCH ---
  useEffect(() => {
    fetch(`${API_URL}/api/config/flat`)
      .then(r => {
        if (!r.ok) throw new Error('Config request failed');
        return r.json();
      })
      .then(d => {
        if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('Invalid config');
        const settings = normalizeLoanAprConfig(d[LOAN_APR_CONFIG_KEY]);
        setAprSettings(settings);
        if (!insuranceEdited.current) setInsuranceCost(String(settings.defaultInsuranceCost));
        const min = Number(d.loan_rate_min);
        const max = Number(d.loan_rate_max);
        if (d.loan_rate_min != null && d.loan_rate_max != null
          && Number.isFinite(min) && Number.isFinite(max) && min >= 0 && max >= min && max <= 100) {
          setRateMin(min);
          setRateMax(max);
          setRate(min);
        }
        const term = Number(d.loan_max_term);
        if (Number.isInteger(term) && term >= 1 && term <= 1200) setMaxTerm(term);
        const configuredDti = Number(d.dti_individual);
        if (Number.isFinite(configuredDti) && configuredDti > 0 && configuredDti <= 100) setDti(configuredDti / 100);
        setConfigStatus('ready');
      })
      .catch(() => setConfigStatus('error'));
  }, [API_URL, configRequest]);

  // --- ТООЦООЛОХ ---
  const { result, schedule } = useMemo(() => calculateLoanSchedule(amount, rate, months, method, startDate, dti, maxTerm),
    [amount, rate, months, method, startDate, dti, maxTerm]);

  // --- INPUT FORMATTING ---
  const handleAmountChange = (e) => {
    const val = e.target.value.replace(/[^0-9]/g, '');
    if (val) {
        setAmount(parseInt(val).toLocaleString());
    } else {
        setAmount('');
    }
  };

  const formatMoney = (value) => {
    if (!value && value !== 0) return '0 ₮';
    return new Intl.NumberFormat('mn-MN').format(Math.round(value)) + ' ₮';
  };

  const label = 'mb-2 block text-xs font-semibold uppercase tracking-[0.14em] text-[color:var(--ink-3)]';
  const field = 'w-full rounded-[16px] border border-[rgb(var(--ink-rgb)/0.15)] bg-white/80 px-4 py-3.5 font-semibold text-[color:var(--ink)] transition focus:border-[color:var(--ink-2)] focus:outline-none focus:ring-4 focus:ring-[rgb(var(--accent-rgb)/0.15)]';

  return (
    <div className="sc-public-page relative min-h-screen pb-24 font-sans text-[color:var(--ink)]">
      <div className="relative z-10 mx-auto max-w-6xl px-5 pb-10 pt-36 md:px-6 md:pt-40">
         <button type="button" onClick={onBack} className="sc-link mb-6 text-[color:var(--ink-3)]"><AnimatedIcon icon={ArrowLeft} motion="nudge" dir="l" /> Нүүр хуудас</button>
         <span className="sc-kicker mb-5 flex">Тооцоолуур</span>
         <h1 className="sc-h2 sc-ink-gradient flex flex-wrap items-center gap-4 pb-1">
            <span className="grid h-14 w-14 place-items-center rounded-[17px] bg-[color:var(--ink)] text-white"><AnimatedIcon icon={Calculator} size="xl" stroke="tile" draw="inview" drawDelay={300} /></span>
            Зээлийн тооцоолуур
         </h1>
         <p className="sc-lead mt-4 max-w-2xl text-base">
             Та өөрийн санхүүгийн боломжид тулгуурлан зээлийн тооцооллыг хийгээрэй.
         </p>
      </div>

      <div className="relative z-10 mx-auto max-w-6xl px-4 md:px-6">
        <div className="grid gap-4 lg:grid-cols-2">
            <div className="sc-glass-strong rounded-[30px] p-6 md:p-8">
                <h3 className="mb-6 flex items-center gap-3 border-b border-[rgb(var(--ink-rgb)/0.08)] pb-4 text-lg font-semibold tracking-tight">
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[color:var(--accent)]" />Зээлийн нөхцөл оруулах
                </h3>

                <div className="space-y-6">
                    <div>
                        <label htmlFor="calc-amount" className={label}>Зээлийн дүн</label>
                        <div className="relative">
                            <input id="calc-amount" type="text" inputMode="numeric" value={amount} onChange={handleAmountChange} className={`${field} pr-10 text-xl`} />
                            <div className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm font-semibold text-[color:var(--ink-3)]">₮</div>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label htmlFor="calc-rate" className={label}>Сарын хүү (%)</label>
                            <select id="calc-rate" value={rate} onChange={(e) => setRate(e.target.value)} className={`${field} text-lg`}>
                                {rateOptions.map(r => (
                                    <option key={r} value={r}>{r}%</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label htmlFor="calc-months" className={label}>Хугацаа (Сар)</label>
                            <input id="calc-months" type="number" min="1" max={maxTerm} value={months} onChange={(e) => setMonths(e.target.value)} className={`${field} text-lg`} />
                        </div>
                    </div>

                    <div>
                        <label htmlFor="calc-start" className={`${label} flex items-center gap-2`}><Calendar size={13} aria-hidden="true" /> Эхлэх огноо</label>
                        <input id="calc-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={`${field} text-base`} />
                    </div>

                    <div>
                        <p className={label}>Төлбөрийн нөхцөл</p>
                        <LayoutGroup id="calc-method">
                            <div className="grid grid-cols-2 gap-1 rounded-full border border-[rgb(var(--ink-rgb)/0.08)] bg-white/55 p-1" role="group" aria-label="Төлбөрийн нөхцөл">
                                {[['equal', 'Тэнцүү төлбөрт'], ['bullet', 'Хугацааны эцэст']].map(([key, text]) => (
                                    <button key={key} type="button" aria-pressed={method === key} onClick={() => setMethod(key)}
                                        className={`relative min-h-11 rounded-full px-3 text-sm font-semibold transition-colors ${method === key ? 'text-white' : 'text-[color:var(--ink-2)] hover:text-[color:var(--ink)]'}`}>
                                        {method === key && <Motion.span layoutId="calc-method-pill" className="absolute inset-0 rounded-full bg-[color:var(--ink)]" transition={{ type: 'spring', stiffness: 380, damping: 32 }} />}
                                        <span className="relative">{text}</span>
                                    </button>
                                ))}
                            </div>
                        </LayoutGroup>
                    </div>
                    <LoanAprFields settings={aprSettings} feeIndex={feeIndex} onFeeChange={setFeeIndex}
                      insuranceCost={insuranceCost} onInsuranceChange={value => {
                        insuranceEdited.current = true;
                        setInsuranceCost(value);
                      }} />
                </div>
            </div>

            <div className="space-y-4">
                {configStatus !== 'ready' && (
                  <div role="status" className="rounded-[20px] border border-[rgb(var(--accent-rgb)/0.25)] bg-[var(--accent-wash)]/90 p-4 text-sm text-[color:var(--accent-deep)]">
                    {configStatus === 'loading'
                      ? 'Тохиргоог ачаалж байна. Одоогоор анхны тохиргоогоор тооцож байна.'
                      : 'Тохиргоог ачаалж чадсангүй. Анхны тохиргоогоор тооцож байна; шимтгэл, даатгалын дүнгээ шалгана уу.'}
                    {configStatus === 'error' && <button type="button" onClick={() => {
                      setConfigStatus('loading');
                      setConfigRequest(previous => previous + 1);
                    }} className="ml-2 font-semibold underline">Дахин ачаалах</button>}
                  </div>
                )}

                <div className="sc-on-dark relative overflow-hidden rounded-[30px] p-7 text-white md:p-8">
                    <div aria-hidden="true" className="sc-hero-art"><div className="sc-hero-art-pool sc-hero-art-pool-a" /><div className="sc-hero-art-grid" /></div>
                    <div className="relative">
                        <h3 className="sc-kicker sc-kicker-light mb-6 flex">Үндсэн зээлийн төлбөр</h3>
                        <p className="mb-8 text-sm leading-relaxed text-white/75">Энэ хуваарьт үйлчилгээний шимтгэл болон даатгалын зардал ороогүй. Зардал багтсан тэнцүү төлбөрийг бодит өртгийн хэсгээс харна уу.</p>
                        <p className="mb-2 text-sm text-white/75">Сард төлөх дүн {method === 'bullet' && '(Зөвхөн хүү)'}</p>
                        <p className="text-[2.6rem] font-semibold leading-none tracking-[-0.04em] md:text-6xl" aria-live="polite">
                            <RollingNumber value={formatMoney(result?.monthlyPayment)} stagger={0.02} />
                        </p>
                        <div className="mt-8 grid grid-cols-2 gap-4 border-t border-white/15 pt-6">
                            <div>
                                <p className="mb-1.5 text-xs uppercase tracking-[0.12em] text-white/70">Нийт хүү</p>
                                <p className="text-xl font-semibold text-[color:var(--accent-soft)] md:text-2xl"><RollingNumber value={formatMoney(result?.totalInterest)} stagger={0.02} /></p>
                            </div>
                            <div>
                                <p className="mb-1.5 text-xs uppercase tracking-[0.12em] text-white/70">Нийт төлөх</p>
                                <p className="text-xl font-semibold md:text-2xl"><RollingNumber value={formatMoney(result?.totalPayment)} stagger={0.02} /></p>
                            </div>
                        </div>
                        <button type="button" disabled={!result} onClick={() => setShowSchedule(!showSchedule)} aria-expanded={showSchedule}
                            className="sc-btn sc-btn-glass-dark mt-8 w-full disabled:opacity-50">
                            {showSchedule ? 'Хуваарь хаах' : 'Төлбөрийн хуваарь харах'}
                            <ChevronIcon open={showSchedule} />
                        </button>
                    </div>
                </div>

                {!result && <p role="alert" className="rounded-[18px] bg-[color:var(--accent-wash)] p-3 text-sm text-[color:var(--accent-deep)]">Зээлийн дүн, хугацаа (1–{maxTerm} бүтэн сар), сарын хүү болон эхлэх огноог зөв оруулна уу.</p>}

                <LoanAprResult
                  principal={Number(amount.toString().replace(/,/g, ''))}
                  monthlyRate={Number(rate) / 100}
                  months={Number.isInteger(Number(months)) && Number(months) <= maxTerm ? Number(months) : NaN}
                  serviceFee={feeIndex < 0 ? 0 : aprSettings.serviceFeeOptions[feeIndex]}
                  insuranceCost={insuranceCost} settings={aprSettings}
                  method={method}
                />

                <div className="sc-glass flex items-start gap-4 rounded-[26px] p-6">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-[color:var(--ink)] text-white"><AnimatedIcon icon={Banknote} size={19} stroke="tile" draw="inview" /></span>
                    <div>
                        <h4 className="mb-1 text-base font-semibold">Шаардлагатай сарын орлого</h4>
                        <p className="mb-3 text-sm text-[color:var(--ink-3)]">ӨОХ {Math.round(dti * 100)}%-д барихын тулд доод тал нь:</p>
                        <p className="text-3xl font-semibold tracking-[-0.03em] text-[color:var(--accent-ink)]"><RollingNumber value={formatMoney(result?.minRequiredIncome)} stagger={0.02} /></p>
                    </div>
                </div>

                <div className="flex gap-3 rounded-[20px] border border-[rgb(var(--ink-rgb)/0.08)] bg-white/45 p-4 text-xs leading-relaxed text-[color:var(--ink-3)]">
                    <Info className="mt-0.5 shrink-0 text-[color:var(--accent-ink)]" size={16} aria-hidden="true" />
                    <p>Энэхүү тооцоолол нь зөвхөн <strong className="text-[color:var(--ink)]">лавлагааны зориулалттай</strong> бөгөөд бодит зээлийн нөхцөлөөс ялгаатай байж болно.</p>
                </div>
            </div>
        </div>
      </div>

      <LoanAprExplanation settings={aprSettings} />

      <AnimatePresence>
      {showSchedule && schedule.length > 0 && (
          <Motion.div className="relative z-10 mx-auto mt-6 max-w-6xl px-4 pb-20 md:px-6"
            initial={{ opacity: 0, y: 20, filter: 'blur(8px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)', transitionEnd: { filter: 'none' } }} exit={{ opacity: 0, y: 10 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}>
              <div className="sc-glass-strong overflow-hidden rounded-[30px]">
                  <div className="flex items-center justify-between border-b border-[rgb(var(--ink-rgb)/0.08)] p-6">
                      <h3 className="text-base font-semibold">Зээлийн эргэн төлөлтийн хуваарь</h3>
                      <button type="button" onClick={() => setShowSchedule(false)} className="sc-btn sc-btn-ghost !min-h-10 text-xs">Хаах</button>
                  </div>
                  <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                          <thead className="border-b border-[rgb(var(--ink-rgb)/0.08)] text-xs uppercase tracking-[0.08em] text-[color:var(--ink-3)]">
                              <tr>
                                  <th className="px-6 py-4">#</th>
                                  <th className="px-6 py-4">Огноо</th>
                                  <th className="px-6 py-4 text-right">Үндсэн зээл</th>
                                  <th className="px-6 py-4 text-right">Хүү</th>
                                  <th className="px-6 py-4 text-right font-semibold text-[color:var(--accent-ink)]">Нийт төлөх</th>
                                  <th className="px-6 py-4 text-right">Үлдэгдэл</th>
                              </tr>
                          </thead>
                          <tbody className="divide-y divide-[rgb(var(--ink-rgb)/0.06)] tabular-nums">
                              {schedule.map((row) => (
                                  <tr key={row.num} className="transition-colors hover:bg-white/60">
                                      <td className="px-6 py-4 font-medium text-[color:var(--ink-2)]">{row.num}</td>
                                      <td className="px-6 py-4 text-[color:var(--ink-3)]">{row.date}</td>
                                      <td className="px-6 py-4 text-right text-[color:var(--ink-2)]">{formatMoney(row.principal)}</td>
                                      <td className="px-6 py-4 text-right text-[color:var(--ink-2)]">{formatMoney(row.interest)}</td>
                                      <td className="px-6 py-4 text-right font-semibold text-[color:var(--ink)]">{formatMoney(row.payment)}</td>
                                      <td className="px-6 py-4 text-right text-[color:var(--ink-3)]">{formatMoney(row.balance)}</td>
                                  </tr>
                              ))}
                          </tbody>
                      </table>
                  </div>
              </div>
          </Motion.div>
      )}
      </AnimatePresence>

    </div>
  );
};

export default LoanCalculator;
