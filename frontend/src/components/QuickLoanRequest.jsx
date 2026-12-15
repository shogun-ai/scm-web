import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Landmark, Loader2, Paperclip, ShieldCheck, Trash2 } from 'lucide-react';
import { AnimatedIcon } from '../design/icons';
import { useAppContext } from '../context/AppContext';
import ProductCoverflow from '../design/ProductCoverflow';
import PageHero from '../design/PageHero';
import { LOAN_PRODUCTS } from '@shared/loanFormConfig';
import TaskLoanForm from './loanTask/TaskLoanForm';
import TaskUploadForm from './loanTask/TaskUploadForm';
import { trackLead } from '../utils/metaPixel';
import { fetchPublicProduct, fetchPublicProducts } from './loanTask/api';

const PRODUCT_IDS = { 1: 'biz_loan', 2: 'car_purchase_loan', 3: 'cons_loan', 5: 'credit_card', 6: 're_loan', 7: 'line_loan' };
const DOCUMENTS = [
  { key: 'file_id', label: 'Иргэний үнэмлэх / лавлагаа' },
  { key: 'file_address', label: 'Хаягийн лавлагаа' },
  { key: 'file_social', label: 'НДШ-ийн лавлагаа' },
  { key: 'file_bank', label: 'Дансны хуулгууд' },
  { key: 'file_credit', label: 'Зээлийн мэдээллийн лавлагаа / ЗМС' },
  { key: 'file_car_cert', label: 'Тээврийн хэрэгслийн гэрчилгээ', collateral: 'vehicle' },
  { key: 'file_car_photos', label: 'Тээврийн хэрэгслийн зураг', collateral: 'vehicle' },
  { key: 'file_prop_cert', label: 'Үл хөдлөх хөрөнгийн гэрчилгээ', collateral: 'real_estate' },
  { key: 'file_prop_photos', label: 'Үл хөдлөх хөрөнгийн зураг', collateral: 'real_estate' },
  { key: 'file_prop_map', label: 'Кадастрын зураг (байгаа бол)', collateral: 'real_estate' },
  { key: 'file_court_debt', label: 'Шүүхийн шийдвэрээр бусдад өр төлбөргүй эсэх лавлагаа' },
  { key: 'file_criminal_record', label: 'Эрүүгийн хэрэгт холбогдож байгаа эсэх лавлагаа' },
];
const ORG_DOCUMENTS = [
  { key: 'file_org_cert', label: 'Улсын бүртгэлийн гэрчилгээ', required: true },
  { key: 'file_charter', label: 'Компанийн дүрэм', required: true },
  { key: 'file_finance', label: 'Санхүүгийн тайлан (сүүлийн жил + сүүлийн улирал)', required: true },
  { key: 'file_board_resolution', label: 'Хувьцаа эзэмшигчдийн хурлын / ТУЗ-ийн шийдвэр (зээл авах тухай)', required: true },
  { key: 'file_license', label: 'Тусгай зөвшөөрөл (байгаа бол)' },
  { key: 'file_shareholders', label: 'Хувьцаа эзэмшигчдийн бүртгэл / эцсийн өмчлөгчийн мэдээлэл' },
  { key: 'file_org_bank', label: 'Байгууллагын дансны хуулга' },
];
const ORG_SHARED_DOCUMENTS = ['file_credit', 'file_car_cert', 'file_car_photos', 'file_prop_cert', 'file_prop_photos', 'file_prop_map', 'file_court_debt', 'file_criminal_record'];
const STEPS = ['Холбоо барих', 'Зээлийн хэрэгцээ', 'Баримт ба илгээлт'];
const MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const INPUT = 'w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base font-normal text-[color:var(--ink)] placeholder:text-slate-400 focus:border-[color:var(--cta)] focus:outline-none focus:ring-2 focus:ring-[rgb(var(--accent-rgb)/0.2)] disabled:opacity-60';

function Field({ label, error, children, optional = false }) {
  const errorId = children?.props?.id ? `${children.props.id}-error` : undefined;
  return <label className="block text-sm font-medium text-[color:var(--ink)]">
    <span className="mb-2 flex items-center gap-2">{label}{optional && <span className="text-xs font-normal text-slate-500">Заавал биш</span>}</span>
    {children}
    {error && <span id={errorId} className="mt-2 block text-xs text-red-700" role="alert">{error}</span>}
  </label>;
}

function LegacyQuickLoanRequest({ onBack, initialProduct }) {
  const queryProduct = new URLSearchParams(window.location.search).get('product');
  const productKey = (initialProduct?.picked ? initialProduct.productKey : '') || queryProduct || PRODUCT_IDS[initialProduct?.id] || initialProduct?.productKey || '';
  const loanType = productKey === 'car_loan' ? 'car_purchase_loan' : productKey;
  const [form, setForm] = useState({ borrowerType: loanType === 'line_loan' ? 'organization' : 'individual', name: '', orgName: '', phone: '', email: '', loanType, amount: '', term: '', repaymentSource: '', purpose: '', collateralType: '', consent: false });
  const [step, setStep] = useState(0);
  const [files, setFiles] = useState({});
  const [errors, setErrors] = useState({});
  const [uploadError, setUploadError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [reference, setReference] = useState('');
  const formRef = useRef(null);
  const successRef = useRef(null);
  const submittingRef = useRef(false);
  const isOrg = form.borrowerType === 'organization';
  // Collateral documents depend on the chosen collateral type (vehicle: certificate + photos; real estate: certificate + photos + cadastre).
  const byCollateral = document => !document.collateral || document.collateral === form.collateralType;
  const visibleDocuments = (isOrg ? [...ORG_DOCUMENTS, ...DOCUMENTS.filter(document => ORG_SHARED_DOCUMENTS.includes(document.key))] : DOCUMENTS).filter(byCollateral);
  const allFiles = visibleDocuments.flatMap(document => files[document.key] || []);
  const apiUrl = import.meta.env.VITE_API_URL || (['localhost', '127.0.0.1'].includes(window.location.hostname) ? 'http://localhost:5000' : 'https://scm-okjs.onrender.com');

  useEffect(() => { if (reference) successRef.current?.focus(); }, [reference]);

  const update = (key, value) => {
    setForm(previous => ({ ...previous, [key]: value }));
    setErrors(previous => ({ ...previous, [key]: undefined }));
    setSubmitError('');
  };
  const validate = currentStep => {
    const next = {};
    if (currentStep === 0 || currentStep === 'all') {
      if (!form.name.trim()) next.name = 'Нэрээ оруулна уу.';
      if (form.borrowerType === 'organization' && !form.orgName.trim()) next.orgName = 'Байгууллагын нэрээ оруулна уу.';
      if (!/^\+?\d{8,15}$/.test(form.phone.replace(/[\s()-]/g, ''))) next.phone = 'Утасны дугаараа зөв оруулна уу.';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) next.email = 'Зөв имэйл хаяг оруулна уу.';
    }
    if (currentStep === 1 || currentStep === 'all') {
      if (!LOAN_PRODUCTS.some(product => product.id === form.loanType)) next.loanType = 'Зээлийн төрлөө сонгоно уу.';
      if (!Number.isSafeInteger(Number(form.amount)) || Number(form.amount) <= 0 || Number(form.amount) > 1e12) next.amount = 'Хүсэж буй зээлийн дүнгээ зөв оруулна уу.';
      if (!Number.isInteger(Number(form.term)) || Number(form.term) < 1 || Number(form.term) > 120) next.term = '1–120 сарын хугацаа оруулна уу.';
      if (!form.repaymentSource.trim()) next.repaymentSource = 'Зээлээ ямар орлогоос төлөхөө бичнэ үү.';
    }
    if ((currentStep === 2 || currentStep === 'all') && form.borrowerType === 'organization') {
      for (const document of ORG_DOCUMENTS) if (document.required && !(files[document.key]?.length)) next[document.key] = `${document.label} заавал хавсаргана уу.`;
    }
    if ((currentStep === 2 || currentStep === 'all') && !form.consent) next.consent = 'Мэдээллээ хүсэлт судлуулах зорилгоор боловсруулахыг зөвшөөрнө үү.';
    setErrors(next);
    if (Object.keys(next).length) {
      if (currentStep === 'all') setStep(next.name || next.phone || next.email || next.orgName ? 0 : next.loanType || next.amount || next.term || next.repaymentSource ? 1 : 2);
      requestAnimationFrame(() => formRef.current?.querySelector('[aria-invalid="true"]')?.focus());
      return false;
    }
    return true;
  };
  const move = next => {
    setStep(next);
    setErrors({});
    requestAnimationFrame(() => { formRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); formRef.current?.querySelector('input, select, textarea')?.focus({ preventScroll: true }); });
  };
  const attach = (key, incoming) => {
    setUploadError('');
    const additions = Array.from(incoming);
    if (additions.some(file => !MIME_TYPES.includes(file.type))) { setUploadError('PDF, JPG, PNG, WEBP файл сонгоно уу.'); return; }
    if (additions.some(file => file.size > 10 * 1024 * 1024 || file.size === 0)) { setUploadError('Файл бүр хоосон биш, 10 MB хүртэл хэмжээтэй байна.'); return; }
    if ((files[key]?.length || 0) + additions.length > (['file_bank', 'file_org_bank'].includes(key) ? 4 : 3)) { setUploadError(['file_bank', 'file_org_bank'].includes(key) ? 'Дансны хуулга 4 хүртэл файл байна.' : 'Энэ хэсэгт 3 хүртэл файл нэмнэ үү.'); return; }
    if (allFiles.length + additions.length > 12 || [...allFiles, ...additions].reduce((sum, file) => sum + file.size, 0) > 50 * 1024 * 1024) { setUploadError('Нийт 12 файл, 50 MB хүртэл хавсаргах боломжтой.'); return; }
    setFiles(previous => ({ ...previous, [key]: [...(previous[key] || []), ...additions] }));
  };
  const submit = async event => {
    event.preventDefault();
    if (step < 2) { if (validate(step)) move(step + 1); return; }
    if (submittingRef.current || !validate('all')) return;
    submittingRef.current = true;
    setLoading(true);
    setSubmitError('');
    setProgress(0);
    try {
      const payload = new FormData();
      for (const key of ['borrowerType', 'orgName', 'phone', 'email', 'loanType', 'amount', 'term', 'repaymentSource', 'purpose', 'collateralType']) payload.append(key, String(form[key]).trim());
      payload.append(form.borrowerType === 'organization' ? 'contactName' : 'firstName', form.name.trim());
      payload.append('consent', 'true');
      visibleDocuments.forEach(document => (files[document.key] || []).forEach(file => payload.append(document.key, file)));
      const response = await axios.post(`${apiUrl}/api/loans/quick`, payload, { onUploadProgress: event => { if (event.total) setProgress(Math.round(event.loaded / event.total * 100)); } });
      if (!response.data?.applicationReference) throw new Error('Хүсэлтийн дугаар буцаж ирсэнгүй.');
      setReference(response.data.applicationReference);
      trackLead(form.loanType);
      setFiles({});
    } catch (error) {
      setSubmitError(error.response?.status === 429 ? 'Хүсэлт илгээх давтамжийн хязгаарт хүрлээ. Түр хүлээгээд дахин оролдоно уу.' : error.response?.data?.message || 'Хүсэлт илгээж чадсангүй. Мэдээлэл, файлууд тань энэ дэлгэцэд хадгалагдсан тул дахин оролдоорой.');
    } finally { submittingRef.current = false; setLoading(false); }
  };
  const props = key => ({ id: key, name: key, value: form[key], onChange: event => update(key, event.target.value), 'aria-invalid': Boolean(errors[key]), 'aria-describedby': errors[key] ? `${key}-error` : undefined, disabled: loading, className: INPUT });

  return <main className="sc-public-page min-h-screen bg-transparent pb-20 text-[color:var(--ink)]">
    <PageHero onBack={onBack} backDisabled={loading} eyebrow="Зээлийн хүсэлт" title={reference ? 'Зээлийн хүсэлт' : <>Хэрэгцээгээ хэлээрэй.<br />Бид хамт шийдэл хайя.</>} description={reference ? undefined : 'Эхний хүсэлтэд үндсэн мэдээлэл хангалттай. Бэлэн байгаа баримтаа хавсаргаад илгээгээрэй.'} />
    <div className="mx-auto max-w-6xl px-5 pt-8 md:px-8 md:pt-10">
      {reference ? <section ref={successRef} tabIndex={-1} className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-7 text-center md:p-12" role="status">
        <AnimatedIcon icon={CheckCircle2} size={48} stroke={1.5} className="mx-auto mb-6 text-[color:var(--accent-text)]" draw /><h2 className="text-3xl font-semibold">Хүсэлт бүртгэгдлээ</h2>
        <p className="mt-4 text-base leading-relaxed text-slate-600">Таны хүсэлт, хавсаргасан баримтууд бүртгэгдсэн. Ажилтан судалж, шаардлагатай нэмэлт мэдээллийн талаар тантай холбогдоно.</p>
        <p className="mt-7 rounded-xl bg-slate-50 p-4 text-sm">Хүсэлтийн дугаар <strong className="mt-2 block text-lg font-semibold tracking-wide">{reference}</strong></p>
        <button type="button" onClick={onBack} className="mt-8 rounded-xl bg-[color:var(--cta)] px-6 py-3 font-medium text-white">Нүүр хуудас руу буцах</button>
      </section> : <>
        <div className="grid items-start gap-8 lg:grid-cols-[1fr_300px]">
          <div>
            <ol className="mb-6 grid grid-cols-3 gap-3" aria-label="Хүсэлтийн алхмууд">{STEPS.map((label, index) => <li key={label} aria-current={index === step ? 'step' : undefined} className={`border-t-2 pt-3 text-xs leading-relaxed md:text-sm ${index <= step ? 'border-[color:var(--cta)] text-[color:var(--ink)]' : 'border-slate-200 text-slate-500'}`}><span className="mb-2 flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-xs">{index < step ? <AnimatedIcon icon={Check} size="xs" stroke={2} draw /> : index + 1}</span>{label}</li>)}</ol>
            <form ref={formRef} onSubmit={submit} noValidate className="scroll-mt-28 rounded-2xl border border-slate-200 bg-white p-5 md:p-8">
              <fieldset disabled={loading}>
                <legend className="mb-6 text-xl font-semibold">{STEPS[step]}</legend>
                {step === 0 && <div className="space-y-5">
                  <div className="grid grid-cols-2 gap-3" role="group" aria-label="Хүсэлт гаргагчийн төрөл">{[['individual', 'Иргэн'], ['organization', 'Байгууллага']].map(([value, label]) => <button key={value} type="button" aria-pressed={form.borrowerType === value} onClick={() => update('borrowerType', value)} className={`min-h-12 rounded-xl border px-4 py-3 text-sm font-medium ${form.borrowerType === value ? 'border-[color:var(--cta)] bg-[color:var(--cta)] text-white' : 'border-slate-200 text-slate-600'}`}>{label}</button>)}</div>
                  {form.borrowerType === 'organization' && <Field label="Байгууллагын нэр" error={errors.orgName}><input {...props('orgName')} autoComplete="organization" maxLength={200} /></Field>}
                  <Field label={form.borrowerType === 'organization' ? 'Холбоо барих хүний нэр' : 'Таны нэр'} error={errors.name}><input {...props('name')} autoComplete="name" maxLength={100} /></Field>
                  <div className="grid gap-5 sm:grid-cols-2"><Field label="Утасны дугаар" error={errors.phone}><input {...props('phone')} type="tel" autoComplete="tel" placeholder="9911 2233" maxLength={30} /></Field><Field label="Имэйл хаяг" error={errors.email}><input {...props('email')} type="email" autoComplete="email" placeholder="name@example.com" maxLength={254} /></Field></div>
                  <p className="text-sm leading-relaxed text-slate-500">Эдгээр мэдээллээр бид таны хүсэлтийн талаар холбогдоно.</p>
                </div>}
                {step === 1 && <div className="space-y-5">
                  <Field label="Ямар зээл хэрэгтэй вэ?" error={errors.loanType}><select {...props('loanType')}><option value="">Зээлийн төрөл сонгох</option>{LOAN_PRODUCTS.map(product => <option key={product.id} value={product.id}>{product.name}</option>)}</select></Field>
                  <div className="grid gap-5 sm:grid-cols-2"><Field label="Зээлийн дүн · ₮" error={errors.amount}><input {...props('amount')} type="number" inputMode="numeric" min="1" max="1000000000000" step="1" placeholder="20000000" /></Field><Field label="Хугацаа · сар" error={errors.term}><input {...props('term')} type="number" inputMode="numeric" min="1" max="120" step="1" placeholder="24" /></Field></div>
                  <Field label="Ямар эх үүсвэрээс эргэн төлөх вэ?" error={errors.repaymentSource}><textarea {...props('repaymentSource')} rows={3} maxLength={1000} placeholder="Жишээ: цалин, бизнесийн орлого, түрээсийн орлого…" /></Field>
                  <Field label="Зээлийн зориулалт" optional><textarea {...props('purpose')} rows={2} maxLength={1000} /></Field>
                  <Field label="Барьцаа хөрөнгө" optional><select {...props('collateralType')}><option value="">Одоогоор тодорхойгүй</option><option value="real_estate">Үл хөдлөх хөрөнгө</option><option value="vehicle">Тээврийн хэрэгсэл</option><option value="account_revenue">Дансны орлого</option><option value="contract">Гэрээ / бусад</option><option value="none">Барьцаа хөрөнгөгүй</option></select></Field>
                </div>}
                {step === 2 && <div className="space-y-6">
                  <p className="text-sm leading-relaxed text-slate-600">{isOrg ? 'Байгууллагын бүртгэл, дүрэм, санхүүгийн тайлан, ТУЗ-ийн шийдвэр (*) заавал хавсаргана. Бусад баримтыг бэлэн бол нэмнэ үү.' : 'Бэлэн байгаа баримтаа нэмээрэй. Одоогоор байхгүй материалыг ажилтантай холбогдсоны дараа нөхөж болно.'}</p>
                  <p className="rounded-xl bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">PDF, JPG, PNG, WEBP · файл бүр 10 MB хүртэл · нийт 12 файл, 50 MB хүртэл. Дансны хуулга 4, бусад төрөл тус бүр 3 хүртэл файл байна.</p>
                  <details open={isOrg || undefined} className="rounded-xl border border-slate-200 p-4"><summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">Баримт хавсаргах · {allFiles.length} файл</summary><div className="mt-4 space-y-5">
                  {visibleDocuments.map(document => <div key={document.key} className="border-b border-slate-200 pb-5"><label className="mb-3 block text-sm font-medium" htmlFor={document.key}>{document.label}{document.required ? <span className="text-red-700" aria-hidden="true"> *</span> : isOrg && document.key !== 'file_credit' && <span className="ml-2 text-xs font-normal text-slate-500">Заавал биш</span>}</label><input id={document.key} name={document.key} aria-invalid={Boolean(errors[document.key])} aria-describedby={errors[document.key] ? `${document.key}-error` : undefined} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" multiple onChange={event => { attach(document.key, event.target.files); event.target.value = ''; }} className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-4 file:py-3 file:text-sm file:font-medium file:text-[color:var(--ink)]" />
                    {errors[document.key] && <p id={`${document.key}-error`} role="alert" className="mt-2 text-xs text-red-700">{errors[document.key]}</p>}
                    {(files[document.key] || []).map((file, index) => <div key={`${file.name}-${index}`} className="mt-2 flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs"><Paperclip size={14} className="shrink-0" aria-hidden="true" /><span className="min-w-0 flex-1 break-all">{file.name} <span className="text-slate-500">({(file.size / 1024 / 1024).toFixed(1)} MB)</span></span><button type="button" onClick={() => setFiles(previous => ({ ...previous, [document.key]: previous[document.key].filter((_, position) => position !== index) }))} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-red-50 hover:text-red-700" aria-label={`${file.name} файлыг хасах`}><Trash2 size={16} /></button></div>)}
                  </div>)}
                  </div></details>
                  {uploadError && <p role="alert" className="text-sm text-red-700">{uploadError}</p>}
                  <label className="flex items-start gap-3 text-sm leading-relaxed text-slate-600"><input type="checkbox" checked={form.consent} onChange={event => update('consent', event.target.checked)} aria-invalid={Boolean(errors.consent)} aria-describedby={errors.consent ? 'consent-error' : undefined} className="mt-1 h-5 w-5 shrink-0 accent-[color:var(--cta)]" /><span>Миний мэдээлэл, баримтыг зээлийн хүсэлт судлах зорилгоор боловсруулахыг <a href="/privacy-policy" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">нууцлалын бодлогын</a> дагуу зөвшөөрч байна.</span></label>
                  {errors.consent && <p id="consent-error" role="alert" className="text-xs text-red-700">{errors.consent}</p>}
                </div>}
              </fieldset>
              {submitError && <p role="alert" className="mt-6 rounded-xl bg-red-50 p-4 text-sm leading-relaxed text-red-700">{submitError}</p>}
              {loading && <p role="status" className="mt-6 text-sm text-slate-600">{progress < 100 ? `Файл, мэдээлэл илгээж байна… ${progress}%` : 'Хүсэлт бүртгэж байна…'} Энэ дэлгэцийг нээлттэй байлгана уу.</p>}
              <div className="mt-8 flex flex-wrap justify-between gap-4 border-t border-slate-200 pt-6"><button type="button" disabled={loading || step === 0} onClick={() => move(step - 1)} className="inline-flex min-h-12 items-center gap-2 rounded-xl px-3 py-3 text-sm text-slate-600 disabled:opacity-30"><AnimatedIcon icon={ArrowLeft} motion="nudge" dir="l" />Буцах</button><button type="submit" disabled={loading} className="inline-flex min-h-12 items-center gap-3 rounded-xl bg-[color:var(--cta)] px-6 py-3 text-sm font-medium text-white transition hover:bg-[color:var(--accent-ink)] disabled:opacity-60">{loading ? <Loader2 size={17} className="animate-spin" aria-hidden="true" /> : null}{step === 2 ? 'Хүсэлт илгээх' : 'Үргэлжлүүлэх'}<AnimatedIcon icon={ArrowRight} motion="nudge" dir="r" size={17} /></button></div>
            </form>
          </div>
          <aside className="sc-panel-dark rounded-2xl p-6 text-white lg:sticky lg:top-28"><ShieldCheck size={26} className="mb-4 text-[color:var(--accent-soft)]" aria-hidden="true" /><h2 className="text-lg font-semibold">Таны хүсэлтийн тойм</h2>
            <dl className="mt-5 space-y-4 text-sm"><div><dt className="mb-1 text-white/65">Зээлийн төрөл</dt><dd>{LOAN_PRODUCTS.find(product => product.id === form.loanType)?.name || 'Сонгоогүй'}</dd></div><div><dt className="mb-1 text-white/65">Хүссэн дүн</dt><dd className="text-xl font-semibold tabular-nums">{Number(form.amount) > 0 ? `${Number(form.amount).toLocaleString('mn-MN')} ₮` : '—'}</dd></div><div><dt className="mb-1 text-white/65">Хугацаа</dt><dd>{form.term ? `${form.term} сар` : '—'}</dd></div><div><dt className="mb-1 text-white/65">Хавсаргасан баримт</dt><dd>{allFiles.length} файл</dd></div></dl>
            <p className="mt-6 border-t border-white/20 pt-5 text-xs leading-relaxed text-white/70">Хүсэлт бүртгэгдэх нь зээл батлагдсан гэсэн үг биш. Эцсийн нөхцөл, шийдвэрийг судалгааны дараа ажилтан танилцуулна.</p>
          </aside>
        </div>
      </>}
    </div>
  </main>;
}

const PUBLIC_API_URL = import.meta.env.VITE_API_URL || (['localhost', '127.0.0.1'].includes(window.location.hostname) ? 'http://localhost:5000' : 'https://scm-okjs.onrender.com');

// Removes the one-time upload token from the address bar/history (it stays in component state).
const stripUploadTokenFromUrl = () => {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('upload')) return;
    url.searchParams.delete('upload');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  } catch { /* keep the page usable even if history is unavailable */ }
};

function ProductClosed({ name, message, onBack }) {
  return <main className="sc-public-page min-h-screen bg-transparent pb-20 text-[color:var(--ink)]">
    <PageHero onBack={onBack} backLabel="Буцах" eyebrow="Зээлийн хүсэлт" title={name || 'Зээлийн хүсэлт'} width="max-w-2xl" />
    <div className="mx-auto max-w-2xl px-5 pt-8 md:px-8">
      <section role="status" className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:p-8">
        <h2 className="mt-1 text-2xl font-semibold">{message || 'Одоогоор хүсэлт хүлээн авахгүй байна'}</h2>
        <p className="mt-3 text-slate-600">Энэ бүтээгдэхүүнд одоогоор шинэ хүсэлт хүлээн авахгүй байна. Дэлгэрэнгүй мэдээллийг манай утсаар лавлана уу.</p>
      </section>
    </div>
  </main>;
}

// Form products (from the loan-task API) borrow the matching site product's icon and summary for the coverflow.
const SITE_KEY = { biz_loan: 'biz_loan', car_purchase_loan: 'car_loan', car_coll_loan: 'car_loan', cons_loan: 'cons_loan', credit_card: 'credit_card', re_loan: 're_loan', line_loan: 'line_loan' };

function ProductPicker({ products, onPick, onBack }) {
  const { products: siteProducts } = useAppContext();
  const items = products.map(product => {
    const site = (Array.isArray(siteProducts) ? siteProducts : []).find(item => item.productKey === SITE_KEY[product.productKey]);
    const conditions = site?.individual?.conditions || site?.purchase?.individual?.conditions || site?.organization?.conditions || [];
    return { key: product.productKey, title: product.name, subtitle: 'Зээл', description: site?.shortDesc || '', image: site?.bgImage || null, Icon: site?.icon || Landmark, meta: conditions.slice(0, 2) };
  });
  return <main className="sc-public-page min-h-screen overflow-x-clip bg-transparent pb-24 text-[color:var(--ink)]">
    <PageHero onBack={onBack} backLabel="Буцах" eyebrow="Зээлийн хүсэлт" title="Зээлийн хүсэлт" description="Хүсэлт гаргах зээлийн бүтээгдэхүүнээ сонгоно уу." />
    <div className="mx-auto max-w-6xl px-5 md:px-8">
      <div className="mt-8 md:mt-10">
        <ProductCoverflow items={items} label="Зээлийн бүтээгдэхүүн сонгох" primaryLabel="Сонгох" onPrimary={item => onPick(item.key)} />
      </div>
      <ul className="mt-8 flex flex-wrap justify-center gap-2" aria-label="Бүх бүтээгдэхүүн">
        {products.map(product => <li key={product.productKey}><button type="button" onClick={() => onPick(product.productKey)} className="sc-btn sc-btn-ghost !min-h-11 text-sm">{product.name}<AnimatedIcon icon={ArrowRight} motion="nudge" dir="r" size={15} /></button></li>)}
      </ul>
    </div>
  </main>;
}

// D23: ProductContent "car_loan" is two form products; the applicant chooses instead of the site silently picking one.
const CAR_CHOICES = LOAN_PRODUCTS.filter(product => ['car_purchase_loan', 'car_coll_loan'].includes(product.id));

function CarLoanChoice({ onPick, onBack }) {
  return <main className="sc-public-page min-h-screen bg-transparent pb-20 text-[color:var(--ink)]">
    <PageHero onBack={onBack} backLabel="Буцах" eyebrow="Зээлийн хүсэлт" title="Автомашины зээл" description="Аль зээлд хүсэлт гаргахаа сонгоно уу." width="max-w-3xl" />
    <div className="mx-auto max-w-3xl px-5 md:px-8">
      <ul className="mt-8 grid gap-3 sm:grid-cols-2">
        {CAR_CHOICES.map(product => <li key={product.id}><button type="button" onClick={() => onPick(product.id)} className="flex min-h-16 w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 text-left font-medium shadow-sm transition hover:border-[color:var(--cta)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--ink-rgb)/0.3)]"><span>{product.name}</span><AnimatedIcon icon={ArrowRight} motion="nudge" dir="r" size="md" className="text-slate-400" /></button></li>)}
      </ul>
    </div>
  </main>;
}

// Wrapper: ?upload=<token> -> applicant upload page; otherwise the dynamic task form
// when the feature is enabled for the product. An explicitly closed product shows a notice;
// flag off / not found / network errors fall back to the legacy quick form.
export default function QuickLoanRequest({ onBack, initialProduct }) {
  const params = new URLSearchParams(window.location.search);
  const [uploadToken] = useState(() => params.get('upload'));
  const queryProduct = params.get('product');
  const subProductId = params.get('sub') || '';
  const rawKey = queryProduct || PRODUCT_IDS[initialProduct?.id] || initialProduct?.productKey || '';
  const needsCarChoice = rawKey === 'car_loan';
  const presetKey = needsCarChoice ? '' : rawKey;
  // No product chosen yet: when the task flow is on, let the applicant pick from the live products.
  const [pickedKey, setPickedKey] = useState('');
  const productKey = presetKey || pickedKey;
  const [list, setList] = useState({ status: uploadToken || presetKey || needsCarChoice ? 'skip' : 'loading', products: [] });
  const [state, setState] = useState({ status: uploadToken || !productKey ? 'done' : 'loading', product: null, closed: null });

  useEffect(() => { if (uploadToken) stripUploadTokenFromUrl(); }, [uploadToken]);

  useEffect(() => {
    if (uploadToken || presetKey || needsCarChoice) return undefined;
    let cancelled = false;
    fetchPublicProducts(PUBLIC_API_URL, 5000)
      .then(data => { if (!cancelled) setList({ status: 'done', products: data?.enabled && Array.isArray(data.products) ? data.products.filter(item => item?.productKey && item?.name) : [] }); })
      .catch(() => { if (!cancelled) setList({ status: 'done', products: [] }); });
    return () => { cancelled = true; };
  }, [uploadToken, presetKey, needsCarChoice]);

  const pick = key => { setState({ status: 'loading', product: null, closed: null }); setPickedKey(key); };
  const backToPicker = () => { setPickedKey(''); setState({ status: 'done', product: null, closed: null }); };

  useEffect(() => {
    if (uploadToken || !productKey) return undefined;
    let cancelled = false;
    fetchPublicProduct(PUBLIC_API_URL, productKey, 5000)
      .then(data => {
        if (cancelled) return;
        if (data?.enabled && data.closed) { setState({ status: 'done', product: null, closed: { name: typeof data.name === 'string' ? data.name : '', message: typeof data.message === 'string' ? data.message : '' } }); return; }
        setState({ status: 'done', product: data?.enabled && data.product?.productKey && Array.isArray(data.product.steps) ? data.product : null, closed: null });
      })
      .catch(() => { if (!cancelled) setState({ status: 'done', product: null, closed: null }); });
    return () => { cancelled = true; };
  }, [uploadToken, productKey]);

  if (uploadToken) return <TaskUploadForm token={uploadToken} onBack={onBack} apiUrl={PUBLIC_API_URL} />;
  const loadingView = <main className="sc-public-page min-h-screen bg-transparent pb-20 pt-28 text-[color:var(--ink)] md:pt-32"><div className="mx-auto max-w-6xl px-5 md:px-8"><p role="status" className="inline-flex items-center gap-3 text-slate-600"><Loader2 size={20} className="animate-spin" aria-hidden="true" />Ачаалж байна…</p><div className="mt-8 h-72 animate-pulse rounded-2xl bg-white" aria-hidden="true" /></div></main>;
  if (!productKey) {
    if (needsCarChoice) return <CarLoanChoice onPick={pick} onBack={onBack} />;
    if (list.status === 'loading') return loadingView;
    if (list.products.length) return <ProductPicker products={list.products} onPick={pick} onBack={onBack} />;
    return <LegacyQuickLoanRequest onBack={onBack} initialProduct={initialProduct} />;
  }
  const formBack = pickedKey ? backToPicker : onBack;
  if (state.status === 'loading') return <main className="sc-public-page min-h-screen bg-transparent pb-20 pt-28 text-[color:var(--ink)] md:pt-32"><div className="mx-auto max-w-6xl px-5 md:px-8"><p role="status" className="inline-flex items-center gap-3 text-slate-600"><Loader2 size={20} className="animate-spin" aria-hidden="true" />Ачаалж байна…</p><div className="mt-8 h-72 animate-pulse rounded-2xl bg-white" aria-hidden="true" /></div></main>;
  if (state.closed) return <ProductClosed name={state.closed.name} message={state.closed.message} onBack={formBack} />;
  if (state.product) return <TaskLoanForm product={state.product} subProductId={subProductId} onBack={formBack} apiUrl={PUBLIC_API_URL} />;
  return <LegacyQuickLoanRequest onBack={onBack} initialProduct={pickedKey ? { productKey: pickedKey, picked: true } : initialProduct} />;
}
