import React, { useEffect } from 'react';
import { useAppContext } from '../context/AppContext';

const ChatInfoDetailPage = () => {
    const { selectedItem, navigateTo } = useAppContext();
    const { product, section, audience } = selectedItem;

    useEffect(() => { window.scrollTo(0, 0); }, []);
    const isDocuments = section === 'documents';
    const field = isDocuments ? 'requirements' : 'conditions';
    const title = isDocuments ? 'Бүрдүүлэх баримт бичиг' : 'Үйлчилгээний нөхцөл';
    const productIntro = !isDocuments ? (product.chatbotText || product.description || product.shortDesc || '') : '';

    const collectGroups = (type) => {
        const groups = [];
        const baseItems = product?.[type]?.[field] || [];
        if (baseItems.length) groups.push({ label: null, items: baseItems });
        if (product?.purchase?.[type]?.[field]?.length) {
            groups.push({ label: product.purchase.label || 'Автомашины зээл', items: product.purchase[type][field] });
        }
        if (product?.collateral?.[type]?.[field]?.length) {
            groups.push({ label: product.collateral.label || 'Автомашин барьцаалсан зээл', items: product.collateral[type][field] });
        }
        return groups;
    };

    const sections = [
        { key: 'individual', label: 'Иргэн' },
        { key: 'organization', label: 'Байгууллага' }
    ].filter(item => !audience || item.key === audience)
      .map(item => ({ ...item, groups: collectGroups(item.key) }))
      .filter(item => item.groups.length);

    return (
        <div className="sc-public-page min-h-screen bg-transparent px-3 pb-14 pt-24 text-[color:var(--ink)]">
            <div className="sc-on-dark relative mx-auto h-56 max-w-xl overflow-hidden rounded-[28px]">
                <div aria-hidden="true" className="sc-hero-art"><div className="sc-hero-art-pool sc-hero-art-pool-a" /><div className="sc-hero-art-grid" /></div>
                <button type="button" onClick={() => navigateTo('home')} className="absolute left-4 top-4 z-10 min-h-11 rounded-full border border-white/20 bg-white/10 px-4 text-sm font-semibold text-white">Буцах</button>
                <div className="absolute inset-x-0 bottom-0 z-10 p-5 text-white">
                    <p className="sc-kicker sc-kicker-light">Солонго Капитал</p>
                    <h1 className="mt-2 text-2xl font-bold">{product.title}</h1>
                    <p className="mt-2 text-sm text-white/85">{title}</p>
                </div>
            </div>
            <main className="mx-auto max-w-xl space-y-3 py-4">
                {productIntro && (
                    <section className="rounded-[22px] border border-[rgb(var(--ink-rgb)/0.1)] bg-white p-4 shadow-sm">
                        <p className="text-xs font-bold uppercase tracking-wide text-[color:var(--ink)]">Товч танилцуулга</p>
                        <div className="mt-3 space-y-1 text-sm leading-relaxed text-slate-700">
                            {productIntro.split('\n').filter(Boolean).map((line, index) => (
                                <p key={index}>{line.replace(/\*\*/g, '')}</p>
                            ))}
                        </div>
                    </section>
                )}
                {sections.map(sectionItem => (
                    <section key={sectionItem.key} className="overflow-hidden rounded-[22px] border border-slate-200 bg-white shadow-sm">
                        <div className="border-b border-slate-100 bg-[color:var(--ink)] px-4 py-3 text-sm font-bold text-white">{sectionItem.label}</div>
                        <div className="space-y-4 p-4">
                            {sectionItem.groups.map((group, groupIndex) => (
                                <div key={`${sectionItem.key}-${groupIndex}`}>
                                    {group.label && <h3 className="mb-2 text-sm font-bold text-[color:var(--ink)]">{group.label}</h3>}
                                    <ul className="space-y-2">
                                        {group.items.map((item, index) => (
                                            <li key={index} className="flex gap-3 rounded-2xl bg-slate-50 px-3 py-2.5 text-sm leading-relaxed text-slate-700">
                                                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[color:var(--ink)] text-xs font-bold text-white">{index + 1}</span>
                                                <span>{item}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            ))}
                        </div>
                    </section>
                ))}
                {!sections.length && (
                    <div className="rounded-[22px] border border-slate-200 bg-white p-5 text-sm text-slate-500">Мэдээлэл одоогоор бүртгэгдээгүй байна.</div>
                )}
            </main>
        </div>
    );
};

export default ChatInfoDetailPage;
