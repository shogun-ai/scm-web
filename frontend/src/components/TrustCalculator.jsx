import React, { useState, useEffect, useMemo } from 'react';
import RollingNumber from '../design/RollingNumber';
import { TrendingUp, ArrowLeft, PiggyBank, Coins, Info, Calendar } from 'lucide-react';
import { AnimatedIcon, ChevronIcon } from '../design/icons';

const TrustCalculator = ({ onBack }) => {
  // --- STATE ---
  const [initialAmount, setInitialAmount] = useState('10000000'); // Анхны дүн
  const [monthlyContribution, setMonthlyContribution] = useState('0'); // Сар бүр нэмэх
  const [duration, setDuration] = useState(12); // Хугацаа (6 or 12)
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]); // Эхлэх огноо
  
  const API_URL = window.location.hostname === 'localhost' ? 'http://localhost:5000' : 'https://scm-okjs.onrender.com';
  const [rate, setRate] = useState(1.8);

  const [showSchedule, setShowSchedule] = useState(false); // Хуваарь харагдах эсэх

  // --- CONFIG FETCH ---
  useEffect(() => {
    fetch(`${API_URL}/api/config/flat`)
      .then(r => r.json())
      .then(d => { if (d.trust_rate) setRate(parseFloat(d.trust_rate)); })
      .catch(() => {});
  }, [API_URL]);

  // --- ТОЙМ ТООЦООЛОЛ ---
  const { result, chartData, schedule } = useMemo(() => {
    const principal = parseFloat(initialAmount.toString().replace(/,/g, '')) || 0;
    const monthlyAdd = parseFloat(monthlyContribution.toString().replace(/,/g, '')) || 0;

    let currentBalance = principal;
    let totalInvested = principal;
    let history = []; // Графикийн дата
    let tempSchedule = []; // Хүснэгтийн дата
    
    let currentDate = new Date(startDate);

    // Хугацааны давталт
    for (let i = 1; i <= duration; i++) {
        // Огноо ахиулах
        currentDate.setMonth(currentDate.getMonth() + 1);
        const dateStr = currentDate.toISOString().split('T')[0];

        // Энэ сарын хүү (Эхний үлдэгдлээс бодогдоно)
        const interestEarned = currentBalance * (rate / 100);
        
        // Хуваарьт бүртгэх (Өсөлтөөс өмнөх үлдэгдэл дээр бичих нь ойлгомжтой байдаг)
        const openingBalance = currentBalance;

        // Шинэ үлдэгдэл = Хуучин + Хүү + Нэмэлт орлого
        currentBalance += interestEarned + monthlyAdd;
        totalInvested += monthlyAdd;

        // График дата
        history.push({
            month: i,
            balance: currentBalance,
            interest: interestEarned
        });

        // Хүснэгт дата
        tempSchedule.push({
            num: i,
            date: dateStr,
            openingBalance: openingBalance,
            interest: interestEarned,
            contribution: monthlyAdd,
            closingBalance: currentBalance
        });
    }

    const totalBalance = currentBalance;
    const grossInterest = totalBalance - totalInvested; // Нийт хүүгийн орлого
    const tax = grossInterest * 0.10; // 10% татвар
    const netInterest = grossInterest - tax; // Гарт олгох хүү
    const netBalance = totalInvested + netInterest; // Гарт олгох нийт мөнгө

    return { result: {
        totalInvested,
        grossInterest,
        tax,
        netInterest,
        netBalance
    }, chartData: history, schedule: tempSchedule };
  }, [initialAmount, monthlyContribution, duration, startDate, rate]);

  // --- HELPER ---
  const handleMoneyInput = (val, setter) => {
    const raw = val.replace(/[^0-9]/g, '');
    if (raw) {
        setter(parseInt(raw).toLocaleString());
    } else {
        setter('');
    }
  };

  const formatMoney = (value) => {
    if (!value && value !== 0) return '0 ₮';
    return new Intl.NumberFormat('mn-MN').format(Math.round(value)) + ' ₮';
  };

  return (
    <div className="sc-public-page min-h-screen relative font-sans text-slate-800 pb-20 bg-transparent">
      
      {/* 1. BACKGROUND */}


      {/* 2. HEADER */}
      <div className="relative z-10 mx-auto max-w-6xl px-5 pb-10 pt-36 md:px-6 md:pt-40">
        <button type="button" onClick={onBack} className="sc-link mb-6 text-[color:var(--ink-3)]"><AnimatedIcon icon={ArrowLeft} motion="nudge" dir="l" /> Нүүр хуудас</button>
        <span className="sc-kicker mb-5 flex">Хөрөнгө оруулалт</span>
        <h1 className="sc-h2 sc-ink-gradient flex flex-wrap items-center gap-4 pb-1">
           <span className="grid h-14 w-14 place-items-center rounded-[17px] bg-[color:var(--ink)] text-white"><AnimatedIcon icon={TrendingUp} size="xl" stroke="tile" draw="inview" drawDelay={300} /></span> Итгэлцлийн тооцоолуур
        </h1>
        <p className="sc-lead mt-4 max-w-2xl text-base">
            Таны мөнгө сар бүр хэрхэн өсөхийг тооцоолж үзээрэй.
        </p>
      </div>

      {/* 3. MAIN CONTENT */}
      <div className="relative z-10 max-w-6xl mx-auto px-4 md:px-6">
        <div className="flex flex-col lg:flex-row gap-8">
            
            {/* LEFT: INPUTS */}
            <div className="w-full lg:w-1/3 space-y-6">
                <div className="bg-white rounded-2xl shadow-sm p-6 border border-slate-200">
                    <h3 className="font-display font-bold text-lg mb-6 text-[color:var(--ink)] border-b border-gray-100 pb-4">
                        Хөрөнгө оруулалт
                    </h3>
                    
                    <div className="space-y-6">
                        {/* Анхны дүн */}
                        <div>
                            <label className="block text-sm font-medium text-[color:var(--ink-3)] mb-2">
                                Анх байршуулах дүн (₮)
                            </label>
                            <input 
                                type="text" 
                                value={initialAmount}
                                onChange={(e) => handleMoneyInput(e.target.value, setInitialAmount)}
                                className="w-full p-4 bg-slate-50 border border-gray-200 rounded-xl focus:outline-none focus:border-[color:var(--accent-ink)] transition font-bold text-xl text-[color:var(--ink)]"
                            />
                        </div>

                        {/* Сар бүр нэмэх */}
                        <div>
                            <label className="block text-sm font-medium text-[color:var(--ink)] mb-2 flex items-center gap-2">
                                <Coins size={14} /> Сар бүр нэмэх (Сонголттой)
                            </label>
                            <input 
                                type="text" 
                                value={monthlyContribution}
                                onChange={(e) => handleMoneyInput(e.target.value, setMonthlyContribution)}
                                className="w-full p-4 bg-[color:var(--accent-wash)] border border-[color:var(--accent-line)] rounded-xl focus:outline-none focus:border-[color:var(--ink)] transition font-bold text-xl text-[color:var(--ink)]"
                            />
                        </div>

                        {/* Хугацаа */}
                        <div>
                            <label className="block text-sm font-medium text-[color:var(--ink-3)] mb-2 flex items-center gap-2">
                                <Calendar size={14} /> Хугацаа (Сар)
                            </label>
                            <div className="grid grid-cols-2 gap-4">
                                <button 
                                    onClick={() => setDuration(6)}
                                    className={`p-3 rounded-xl border text-sm font-bold transition-all ${duration === 6 ? 'bg-[color:var(--ink)] text-white border-[color:var(--ink)] shadow-lg' : 'bg-white text-[color:var(--ink-3)] border-gray-200 hover:border-[color:var(--accent-ink)]'}`}
                                >
                                    6 Сар
                                </button>
                                <button 
                                    onClick={() => setDuration(12)}
                                    className={`p-3 rounded-xl border text-sm font-bold transition-all ${duration === 12 ? 'bg-[color:var(--ink)] text-white border-[color:var(--ink)] shadow-lg' : 'bg-white text-[color:var(--ink-3)] border-gray-200 hover:border-[color:var(--accent-ink)]'}`}
                                >
                                    12 Сар
                                </button>
                            </div>
                        </div>

                        {/* Огноо */}
                        <div>
                            <label className="block text-sm font-medium text-[color:var(--ink-3)] mb-2">
                                Эхлэх огноо
                            </label>
                            <input 
                                type="date"
                                value={startDate}
                                onChange={(e) => setStartDate(e.target.value)}
                                className="w-full p-4 bg-slate-50 border border-gray-200 rounded-xl focus:outline-none focus:border-[color:var(--accent-ink)] transition font-bold text-base text-[color:var(--ink)]"
                            />
                        </div>

                        {/* Жишээ хүү */}
                        <div className="mt-4 bg-slate-50 p-4 rounded-xl border border-gray-200 text-center">
                            <p className="text-xs text-[color:var(--ink-3)] uppercase tracking-widest mb-1">Жишээ хүү (Сар)</p>
                            <p className="text-2xl font-bold text-[color:var(--accent-ink)]">{rate}%</p>
                        </div>
                    </div>
                </div>

                {/* Info */}
                <div className="bg-[rgb(var(--accent-rgb)/0.1)] p-4 rounded-xl border border-[rgb(var(--accent-ink-rgb)/0.3)] text-xs text-[color:var(--accent-deep)] flex gap-3">
                    <Info className="flex-shrink-0" size={18} />
                    <p className="font-medium">
                        Итгэлцлийн хүүгийн орлогод хуулийн дагуу 10%-ийн татвар ногддог болохыг анхаарна уу.
                    </p>
                </div>
            </div>

            {/* RIGHT: RESULTS & CHART */}
            <div className="w-full lg:w-2/3 space-y-6">
                
                {/* 1. RESULTS SUMMARY */}
                <div className="bg-white rounded-2xl shadow-sm overflow-hidden">
                    <div className="sc-on-dark relative overflow-hidden p-6 text-white flex justify-between items-center md:p-8">
                        <div aria-hidden="true" className="sc-hero-art"><div className="sc-hero-art-pool sc-hero-art-pool-a" /><div className="sc-hero-art-grid" /></div>
                        <div className="relative">
                            <p className="text-white/75 text-xs uppercase tracking-wider mb-2">Нийт хүлээж авах дүн</p>
                            <p className="text-4xl font-semibold tracking-[-0.03em] text-white md:text-5xl"><RollingNumber value={formatMoney(result?.netBalance)} stagger={0.02} /></p>
                        </div>
                        <AnimatedIcon icon={PiggyBank} size={48} stroke={1} className="relative text-[rgb(var(--accent-soft-rgb)/0.6)]" draw="inview" />
                    </div>
                    
                    <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-6">
                        <div className="border-b md:border-b-0 md:border-r border-gray-100 pb-4 md:pb-0">
                            <p className="text-xs text-[color:var(--ink-3)] uppercase tracking-wider mb-1">Нийт хүүгийн орлого</p>
                            <p className="text-xl font-bold text-[color:var(--ink)]"><RollingNumber value={formatMoney(result?.grossInterest)} stagger={0.02} /></p>
                        </div>
                        <div className="border-b md:border-b-0 md:border-r border-gray-100 pb-4 md:pb-0">
                            <p className="text-xs text-[color:var(--ink-3)] uppercase tracking-wider mb-1">ХХОАТ (10%)</p>
                            <p className="text-xl font-bold text-[color:var(--accent-ink)]"><RollingNumber value={`-${formatMoney(result?.tax)}`} stagger={0.02} /></p>
                        </div>
                        <div>
                            <p className="text-xs text-[color:var(--ink-3)] uppercase tracking-wider mb-1">Цэвэр ашиг</p>
                            <p className="text-xl font-bold text-[color:var(--ink)]"><RollingNumber value={formatMoney(result?.netInterest)} stagger={0.02} /></p>
                        </div>
                    </div>

                    {/* Хуваарь харах товч */}
                    <div className="px-6 pb-6">
                        <button 
                            onClick={() => setShowSchedule(!showSchedule)}
                            className="w-full py-3 bg-slate-50 hover:bg-slate-100 border border-gray-200 rounded-xl text-[color:var(--ink)] font-bold text-sm flex items-center justify-center gap-2 transition-all"
                        >
                            {showSchedule ? 'Хуваарь хаах' : 'Өсөлтийн хуваарь харах'}
                            <ChevronIcon open={showSchedule} />
                        </button>
                    </div>
                </div>

                {/* Disclaimer */}
                {result && (
                  <div className="mt-4 p-3 rounded-lg bg-[rgb(var(--accent-rgb)/0.05)] border border-[rgb(var(--accent-ink-rgb)/0.2)] flex items-start gap-2">
                    <svg className="w-4 h-4 text-[color:var(--accent-ink)] mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <p className="text-xs text-[color:var(--ink-3)]">
                      Энэхүү тооцоолол нь <strong className="text-[color:var(--ink)]">зөвхөн лавлагааны зориулалттай</strong> бөгөөд бодит зээлийн нөхцөлөөс ялгаатай байж болно. Нарийвчилсан мэдээлэлд манай мэргэжилтнүүдтэй холбоо барина уу.
                    </p>
                  </div>
                )}

                {/* 2. CUSTOM BAR CHART */}
                <div className="bg-white rounded-2xl shadow-sm p-6 md:p-8 border border-slate-200">
                     <div className="flex justify-between items-center mb-8">
                        <h3 className="font-display font-bold text-sm uppercase tracking-widest text-[color:var(--ink)]">
                            Өсөлтийн график ({duration} сар)
                        </h3>
                        <div className="flex items-center gap-2">
                            <div className="w-3 h-3 bg-[color:var(--ink)] rounded-sm"></div>
                            <span className="text-xs text-[color:var(--ink-3)]">Үндсэн дүн</span>
                            <div className="w-3 h-3 bg-[color:var(--accent)] rounded-sm ml-2"></div>
                            <span className="text-xs text-[color:var(--ink-3)]">Хүү</span>
                        </div>
                     </div>
                     
                     {/* Графикын талбар */}
                     <div className="h-64 w-full flex items-end justify-between gap-2 md:gap-4 px-2">
                        {chartData.map((data, index) => {
                            const maxVal = chartData[chartData.length - 1]?.balance || 1;
                            let heightPercent = (data.balance / maxVal) * 100;
                            if (heightPercent < 5) heightPercent = 5; 

                            return (
                                <div key={index} className="flex flex-col items-center gap-2 group w-full h-full justify-end relative">
                                    <div className="absolute bottom-full mb-2 opacity-0 group-hover:opacity-100 transition-opacity bg-[color:var(--ink)] text-white text-[10px] py-1 px-2 rounded pointer-events-none whitespace-nowrap z-20 shadow-lg">
                                        Сар {data.month}: {formatMoney(data.balance)}
                                    </div>
                                    <div 
                                        className="w-full max-w-[40px] bg-gray-100 rounded-t-sm relative overflow-hidden transition-all duration-500 group-hover:shadow-lg"
                                        style={{ height: `${heightPercent}%` }}
                                    >
                                        <div className="absolute inset-0 bg-gradient-to-t from-[var(--ink)] via-[var(--accent-mid)] to-[var(--accent)] opacity-90 group-hover:opacity-100 transition-opacity"></div>
                                        <div className="absolute top-0 left-0 w-full h-[1px] bg-white/50"></div>
                                    </div>
                                    <span className="text-[10px] font-bold text-[color:var(--ink-3)] group-hover:text-[color:var(--ink)] transition-colors">{data.month}</span>
                                </div>
                            )
                        })}
                     </div>
                </div>

            </div>
        </div>
      </div>

      {/* 4. SCHEDULE TABLE (TOGGLE) */}
      {showSchedule && schedule.length > 0 && (
          <div className="relative z-10 max-w-6xl mx-auto px-4 md:px-6 mt-8 animate-fade-in-up pb-20">
              <div className="bg-white rounded-2xl shadow-sm overflow-hidden border border-gray-100">
                  <div className="bg-slate-50 p-6 border-b border-gray-100 flex justify-between items-center">
                      <h3 className="font-display font-bold text-lg text-[color:var(--ink)]">Өсөлтийн дэлгэрэнгүй хуваарь</h3>
                      <button onClick={() => setShowSchedule(false)} className="text-[color:var(--ink-3)] hover:text-[color:var(--accent-ink)] font-bold text-xs uppercase">Хаах</button>
                  </div>
                  <div className="overflow-x-auto">
                      <table className="w-full text-sm text-left">
                          <thead className="text-xs text-[color:var(--ink-3)] uppercase bg-slate-50 border-b border-gray-100">
                              <tr>
                                  <th className="px-6 py-4">Сар</th>
                                  <th className="px-6 py-4">Огноо</th>
                                  <th className="px-6 py-4 text-right">Эхний үлдэгдэл</th>
                                  <th className="px-6 py-4 text-right text-[color:var(--accent-ink)] font-bold">Хүүгийн орлого</th>
                                  <th className="px-6 py-4 text-right text-[color:var(--ink)]">Нэмсэн</th>
                                  <th className="px-6 py-4 text-right text-[color:var(--ink)] font-bold">Эцсийн үлдэгдэл</th>
                              </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100">
                              {schedule.map((row) => (
                                  <tr key={row.num} className="hover:bg-slate-50 transition-colors">
                                      <td className="px-6 py-4 font-medium text-gray-900">{row.num}</td>
                                      <td className="px-6 py-4 text-[color:var(--ink-3)]">{row.date}</td>
                                      <td className="px-6 py-4 text-right">{formatMoney(row.openingBalance)}</td>
                                      <td className="px-6 py-4 text-right text-[color:var(--accent-ink)] font-bold">+{formatMoney(row.interest)}</td>
                                      <td className="px-6 py-4 text-right text-[color:var(--ink)]">+{formatMoney(row.contribution)}</td>
                                      <td className="px-6 py-4 text-right text-[color:var(--ink)] font-bold">{formatMoney(row.closingBalance)}</td>
                                  </tr>
                              ))}
                          </tbody>
                      </table>
                  </div>
              </div>
          </div>
      )}

    </div>
  );
};

export default TrustCalculator;
