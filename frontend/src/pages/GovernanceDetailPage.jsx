import React, { useEffect } from 'react';
import PublicPageShell from '../components/PublicPageShell';
import { useAppContext } from '../context/AppContext';

const GovernanceDetailPage = () => {
    const { selectedGovernance, navigateTo } = useAppContext();
    const item = selectedGovernance;

    useEffect(() => { window.scrollTo(0, 0); }, []);
    const IconComponent = item.icon;

    return (
      <PublicPageShell title={item.title} eyebrow="Компанийн засаглал" onBack={() => navigateTo('home')}>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 md:p-8">
          <span className="mb-6 grid h-12 w-12 place-items-center rounded-[15px] bg-[color:var(--ink)] text-white"><IconComponent size={20} strokeWidth={1.25} aria-hidden="true" /></span>
          {item.component ? <div className="w-full overflow-x-auto">{item.component}</div> : <p className="max-w-3xl text-base leading-8 text-slate-600">{item.content}</p>}
        </div>
      </PublicPageShell>
    );
};
export default GovernanceDetailPage;
