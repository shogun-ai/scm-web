import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { trackLead } from '../utils/metaPixel';
import PublicPageShell from './PublicPageShell';
import { Send, CheckCircle, Loader, AlertCircle } from 'lucide-react';
import { AnimatedIcon } from '../design/icons';
import TaskUploadForm from './loanTask/TaskUploadForm';

const TRUST_API_URL = import.meta.env.VITE_API_URL || (['localhost', '127.0.0.1'].includes(window.location.hostname) ? 'http://localhost:5000' : 'https://scm-okjs.onrender.com');

// Removes the one-time upload token from the address bar/history (it stays in component state).
const stripUploadTokenFromUrl = () => {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('upload')) return;
    url.searchParams.delete('upload');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  } catch { /* keep the page usable even if history is unavailable */ }
};

const TrustRequest = ({ onBack }) => {
  const [formData, setFormData] = useState({
    lastname: '',
    firstname: '',
    phone: '',
    email: '',
    amount: ''
  });
  const [loading, setLoading] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [error, setError] = useState('');
  // D24: /trust-request?upload=<token> is the applicant's additional material page.
  const [uploadToken] = useState(() => new URLSearchParams(window.location.search).get('upload'));
  useEffect(() => { if (uploadToken) stripUploadTokenFromUrl(); }, [uploadToken]);

  // ==========================================
  // ✅ 1. ЭНД НЭМЭГДЭЖ БАЙНА:
  // (State-үүдийн дараа, handleChange-ийн өмнө)
  // ==========================================
  const isLocal = window.location.hostname === 'localhost';
  const API_BASE_URL = isLocal 
    ? 'http://localhost:5000' 
    : 'https://scm-okjs.onrender.com';
  // ==========================================

  // --- HANDLERS (VALIDATION) ---
  const handleChange = (e) => {
    const { name, value } = e.target;
    setError(''); 

    // 1. ЗӨВХӨН ТОО (Утас)
    if (name === 'phone') {
        const numeric = value.replace(/[^0-9]/g, '');
        if (numeric.length > 8) return; 
        setFormData(prev => ({ ...prev, [name]: numeric }));
        return;
    }

    // 2. МӨНГӨН ДҮН (Мянганы нарийвчлалтай)
    if (name === 'amount') {
        const rawValue = value.replace(/[^0-9]/g, '');
        if (rawValue) {
            const formatted = parseInt(rawValue, 10).toLocaleString();
            setFormData(prev => ({ ...prev, [name]: formatted }));
        } else {
            setFormData(prev => ({ ...prev, [name]: '' }));
        }
        return;
    }

    // 3. ЗӨВХӨН КИРИЛ ҮСЭГ (Овог, Нэр)
    if (name === 'lastname' || name === 'firstname') {
        if (value !== '' && !/^[\u0400-\u04FF\s-]+$/.test(value)) {
            return; // Латин үсэг бичигдэхгүй
        }
        setFormData(prev => ({ ...prev, [name]: value }));
        return;
    }

    // Бусад (Email)
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault(); // ⚠️ Энэ мөр "Mailto" цонх гарахаас сэргийлнэ

    if(!formData.lastname || !formData.firstname || !formData.phone || !formData.amount) {
        setError("Та мэдээллээ бүрэн бөглөнө үү!");
        return;
    }

    setLoading(true);
    try {
        // Backend руу илгээх
        // ==========================================
        // ✅ 2. ЭНД ӨӨРЧЛӨГДӨЖ БАЙНА:
        // (http://localhost:5000 гэсэн хатуу линкийг ${API_BASE_URL} болгов)
        // ==========================================
        const sourceParam = new URLSearchParams(window.location.search).get('source');
        const channel = ['messenger', 'webchat'].includes(sourceParam) ? sourceParam : 'web'; // D23: where the applicant came from
        await axios.post(`${API_BASE_URL}/api/trusts`, { ...formData, channel });
        // ==========================================
        setShowSuccess(true);
        trackLead('trust');
    } catch (error) {
        console.error("API Error:", error);
        setError("Сервертэй холбогдож чадсангүй. Та сервер ажиллаж байгаа эсэхийг шалгана уу.");
    } finally {
        setLoading(false);
    }
  };

  if (uploadToken) return <TaskUploadForm kind="trust" token={uploadToken} apiUrl={TRUST_API_URL} onBack={onBack} />;

  if (showSuccess) return (
    <PublicPageShell title="Хүсэлт амжилттай илгээгдлээ" onBack={onBack}>
      <div role="status" className="max-w-xl bg-white border border-slate-200 rounded-2xl p-8">
        <AnimatedIcon icon={CheckCircle} size={40} stroke={1.5} className="text-[color:var(--ink)] mb-4" draw />
        <p className="text-slate-600 leading-7">Таны итгэлцлийн хүсэлтийг хүлээн авлаа. Бид тантай удахгүй холбогдох болно.</p>
        <button type="button" onClick={onBack} className="mt-6 rounded-xl bg-[color:var(--cta)] text-white px-6 py-3">Нүүр хуудас</button>
      </div>
    </PublicPageShell>
  );
  const fields = [
    { name: 'lastname', label: 'Овог', autoComplete: 'family-name' },
    { name: 'firstname', label: 'Нэр', autoComplete: 'given-name' },
    { name: 'phone', label: 'Утасны дугаар', type: 'tel', autoComplete: 'tel', inputMode: 'numeric', pattern: '[0-9]{8}' },
    { name: 'email', label: 'Имэйл хаяг', type: 'email', autoComplete: 'email' },
    { name: 'amount', label: 'Итгэлцлийн дүн (₮)', inputMode: 'numeric' },
  ];
  return (
    <PublicPageShell title="Итгэлцлийн хүсэлт" description="Холбоо барих мэдээлэл болон хөрөнгө оруулах дүнгээ оруулна уу. Манай ажилтан тантай холбогдож дэлгэрэнгүй мэдээлэл өгнө." eyebrow="Хөрөнгө оруулалт" onBack={onBack}>
      <form onSubmit={handleSubmit} className="max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 md:p-8">
        {error && <p role="alert" className="mb-6 flex items-center gap-2 rounded-xl bg-red-50 p-4 text-sm text-red-700"><AlertCircle size={18} />{error}</p>}
        <div className="grid gap-5 sm:grid-cols-2">
          {fields.map(field => <label key={field.name} className={field.name === 'amount' ? 'sm:col-span-2' : ''}>
            <span className="mb-2 block text-sm font-medium">{field.label}{field.name !== 'email' && ' *'}</span>
            <input name={field.name} type={field.type || 'text'} autoComplete={field.autoComplete} inputMode={field.inputMode} pattern={field.pattern} required={field.name !== 'email'} value={formData[field.name]} onChange={handleChange} className="w-full rounded-xl border border-slate-300 bg-white p-3.5 text-base text-[color:var(--ink)] focus:outline-none focus:ring-2 focus:ring-[rgb(var(--ink-rgb)/0.2)]" />
          </label>)}
        </div>
        <button type="submit" disabled={loading} className="mt-7 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[color:var(--cta)] px-6 py-4 font-semibold text-white hover:bg-[color:var(--accent-ink)] disabled:opacity-60">{loading ? <><Loader size={18} className="animate-spin" /> Илгээж байна...</> : <>Хүсэлт илгээх <AnimatedIcon icon={Send} motion="nudge" dir="ur" size="md" /></>}</button>
      </form>
    </PublicPageShell>
  );
};
export default TrustRequest;
