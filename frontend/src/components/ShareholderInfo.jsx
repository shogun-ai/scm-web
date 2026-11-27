import React, { useState, useEffect } from 'react';

const API_URL = window.location.hostname === 'localhost' ? 'http://localhost:5000' : 'https://scm-okjs.onrender.com';

const ShareholderInfo = () => {
  const [cfg, setCfg] = useState({
    shareholder_name: 'Б.Дөлгөөн',
    shareholder_percent: '100',
    shareholder_description: '"Солонго Капитал ББСБ" ХХК нь Монгол Улсын иргэний 100% өмчлөлд байдаг, дотоодын хөрөнгө оруулалттай компани юм.'
  });

  useEffect(() => {
    fetch(`${API_URL}/api/config/flat`)
      .then(r => r.json())
      .then(d => { if (d.shareholder_name) setCfg(prev => ({ ...prev, ...d })); })
      .catch(() => {});
  }, []);

  return (
    <section className="py-20 w-full flex flex-col items-center justify-center relative overflow-hidden">
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-[color:var(--ink)] opacity-10 blur-[100px] rounded-full pointer-events-none"></div>
      <div className="relative w-56 h-56 md:w-64 md:h-64 mb-12 group cursor-default z-10">
        <div className="absolute inset-0 rounded-full border-4 border-[rgb(var(--accent-ink-rgb)/0.2)] scale-110"></div>
        <div className="absolute inset-0 rounded-full border-[10px] border-white/5"></div>
        <svg className="absolute inset-0 w-full h-full -rotate-90 drop-shadow-[0_0_20px_rgb(var(--accent-rgb)/0.6)]" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="46" fill="transparent" stroke="#D4AF37" strokeWidth="6"
            strokeDasharray="289.02" strokeDashoffset="0" strokeLinecap="round" className="transition-all duration-1000 ease-out"/>
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center animate-fade-in">
          <span className="text-5xl md:text-6xl font-display font-bold text-[color:var(--ink)] drop-shadow-lg tracking-tighter">
            {cfg.shareholder_percent}<span className="text-3xl text-[color:var(--accent-ink)]">%</span>
          </span>
          <span className="text-[10px] md:text-xs text-[color:var(--accent-ink)] uppercase tracking-[0.3em] mt-2 font-bold border-t border-[rgb(var(--accent-ink-rgb)/0.5)] pt-2 px-4">Эзэмшил</span>
        </div>
      </div>
      <div className="max-w-4xl text-center space-y-8 animate-fade-in-up z-10 px-4">
        <div className="space-y-2">
          <h3 className="text-slate-500 text-sm uppercase tracking-[0.2em] font-sans">Хувьцаа эзэмшигч</h3>
          <h1 className="text-4xl md:text-6xl font-display font-bold text-[color:var(--ink)] leading-tight">
            <span className="text-[color:var(--ink)]">{cfg.shareholder_name}</span>
          </h1>
        </div>
        <div className="flex items-center justify-center gap-4 opacity-50">
          <div className="w-12 h-[1px] bg-gradient-to-r from-transparent to-[var(--accent-ink)]"></div>
          <div className="w-2 h-2 rotate-45 border border-[color:var(--accent-ink)]"></div>
          <div className="w-12 h-[1px] bg-gradient-to-l from-transparent to-[var(--accent-ink)]"></div>
        </div>
        <p className="text-slate-600 font-sans leading-relaxed text-lg md:text-xl max-w-2xl mx-auto font-normal">
          {cfg.shareholder_description}
        </p>
      </div>
    </section>
  );
};

export default ShareholderInfo;
