import { useState, useEffect } from 'react';
import { LayoutGroup, motion as Motion } from 'motion/react';
import { ArrowUpRight, Check } from 'lucide-react';
import { AnimatedIcon } from '../design/icons';
import { Magnetic, TiltCard } from '../design/Interactive';
import { EASE_OUT } from '../design/tokens';
import { Helmet } from 'react-helmet-async';
import Breadcrumb from '../components/Breadcrumb';
import { useAppContext } from '../context/AppContext';

const ProductDetailPage = () => {
    const { selectedItem, navigateTo, scrollToSection } = useAppContext();
    const product = selectedItem;

    // Hooks must be called unconditionally — before any early return
    const getInitialTab = () => {
        if (!product) return 'individual';
        const params = new URLSearchParams(window.location.search);
        const t = params.get('tab');
        if (t) return t;
        if (product.isCarLoan) return 'purchase';
        if (product.individual) return 'individual';
        if (product.organization) return 'organization';
        return 'individual';
    };
    const getInitialSubTab = () => {
        const params = new URLSearchParams(window.location.search);
        return params.get('sub') || 'individual';
    };

    const [activeTab, setActiveTab] = useState(getInitialTab);
    const [subTab, setSubTab] = useState(getInitialSubTab);

    useEffect(() => { window.scrollTo(0, 0); }, []);

    if (!product) {
        return (
            <div className="min-h-screen flex items-center justify-center px-4">
                <div className="sc-glass rounded-[28px] p-8 text-center space-y-4">
                    <p className="text-[color:var(--ink-3)]">Бүтээгдэхүүн олдсонгүй.</p>
                    <button
                        type="button"
                        onClick={() => navigateTo('home')}
                        className="sc-btn sc-btn-ink"
                    >
                        Нүүр хуудас руу буцах
                    </button>
                </div>
            </div>
        );
    }

    const productKey = product.productKey || product.id;

    const updateUrl = (tab, sub) => {
        const params = new URLSearchParams();
        params.set('tab', tab);
        if (product.isCarLoan) params.set('sub', sub);
        window.history.pushState({}, '', `/products/${productKey}?${params.toString()}`);
    };

    const handleSetActiveTab = (tab) => {
        setActiveTab(tab);
        updateUrl(tab, subTab);
    };

    const handleSetSubTab = (sub) => {
        setSubTab(sub);
        updateUrl(activeTab, sub);
    };

    const isTrust = product.id === 4;

    const getStandardTabs = () => {
        const tabs = [];
        if (product.individual) tabs.push({ key: 'individual', label: 'Иргэн' });
        if (product.organization) tabs.push({ key: 'organization', label: 'Байгууллага' });
        return tabs;
    };

    const getData = () => {
        if (product.isCarLoan) {
            const base = product[activeTab];
            return base?.[subTab] || null;
        }
        return product[activeTab] || null;
    };
    const currentData = getData();

    const headerBg = product.headerImage || null;
    const ProductIcon = product.icon;

    return (
        <div className="sc-public-page relative min-h-screen px-4 pb-24 pt-32 md:px-6 md:pt-36">
            <Helmet>
                <title>{product?.title || 'Бүтээгдэхүүн'} | Solongo Capital</title>
                <meta name="description" content={product?.description?.slice(0, 150) || ''} />
            </Helmet>

            <div className="relative z-10 mx-auto max-w-6xl">
                <div className="[&_button]:text-[color:var(--ink-3)] [&_span]:text-[color:var(--ink)]"><Breadcrumb items={[
                  { label: 'Нүүр', onClick: () => navigateTo('home') },
                  { label: 'Бүтээгдэхүүн', onClick: () => { navigateTo('home'); setTimeout(() => scrollToSection('products'), 100); } },
                  { label: selectedItem?.name || selectedItem?.title },
                ]} /></div>

                <div className="mt-4 grid gap-4 lg:grid-cols-[1.25fr_0.75fr]">
                    <Motion.div className="sc-on-dark relative overflow-hidden rounded-[32px] p-7 text-white md:p-10"
                        initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: EASE_OUT }}>
                        <div aria-hidden="true" className="sc-hero-art"><div className="sc-hero-art-pool sc-hero-art-pool-a" /><div className="sc-hero-art-grid" /></div>
                        <div className="relative flex min-h-[260px] flex-col justify-end">
                            {ProductIcon && <span className="mb-auto grid h-14 w-14 place-items-center rounded-[17px] border border-white/15 bg-white/10 text-[color:var(--accent-soft)]"><AnimatedIcon icon={ProductIcon} size="xl" stroke="tile" draw="inview" drawDelay={350} /></span>}
                            <h1 className="mt-10 text-4xl font-semibold leading-[1.05] tracking-[-0.035em] md:text-6xl">{product.title}</h1>
                            <p className="mt-5 max-w-2xl text-sm leading-relaxed text-white/80 md:text-lg">{product.description}</p>
                        </div>
                    </Motion.div>
                    {headerBg ? (
                        <Motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.1, ease: EASE_OUT }} className="hidden lg:block">
                            <TiltCard className="relative h-full min-h-[320px] overflow-hidden rounded-[32px] border border-white/70 shadow-[0_30px_60px_-30px_rgba(40,30,20,0.45)]" max={5}>
                                <img src={headerBg} alt="" className="absolute inset-0 h-full w-full object-cover" />
                                <div className="absolute inset-0 bg-gradient-to-t from-black/35 to-transparent" />
                            </TiltCard>
                        </Motion.div>
                    ) : null}
                </div>

                <Motion.div className="sc-glass-strong mt-4 rounded-[32px] p-5 md:p-10" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.2, ease: EASE_OUT }}>
                         {isTrust ? (
                             <div className="py-8 text-center">
                                 <h3 className="mx-auto mb-5 max-w-3xl text-xl font-semibold tracking-tight text-[color:var(--ink)] md:text-2xl">
                                     Та манай итгэлцлийн үйлчилгээг сонирхож байвал доорх товчийг дарж хүсэлт илгээнэ үү.
                                 </h3>
                                 <p className="mx-auto mb-10 max-w-2xl text-[color:var(--ink-3)]">
                                     Бид таны мөнгөн хөрөнгийг найдвартай өсгөж, зах зээлийн өндөр өгөөжийг санал болгож байна.
                                 </p>
                                 <div className="flex flex-col justify-center gap-3 md:flex-row">
                                     <Magnetic strength={0.2}><button type="button" onClick={() => navigateTo('trust_request')} className="sc-btn sc-btn-ink w-full md:w-auto">Итгэлцлийн хүсэлт илгээх <AnimatedIcon icon={ArrowUpRight} motion="nudge" dir="ur" /></button></Magnetic>
                                     <button type="button" onClick={() => navigateTo('trust_calculator')} className="sc-btn sc-btn-ghost">Тооцоолуур</button>
                                 </div>
                             </div>
                         ) : (
                             <>
                                {product.isCarLoan ? (
                                    <div className="mb-10 grid gap-3">
                                        <Segmented layoutId="tab-main" value={activeTab} onChange={handleSetActiveTab} options={[['purchase', 'Автомашины зээл'], ['collateral', 'Автомашин барьцаалсан зээл']]} />
                                        <Segmented layoutId="tab-sub" small value={subTab} onChange={handleSetSubTab} options={[['individual', 'Иргэн'], ['organization', 'Байгууллага']]} />
                                    </div>
                                ) : (
                                    getStandardTabs().length > 0 && (
                                        <div className="mb-10">
                                            <Segmented layoutId="tab-std" value={activeTab} onChange={handleSetActiveTab} options={getStandardTabs().map(tab => [tab.key, tab.label])} />
                                        </div>
                                    )
                                )}

                                {currentData ? (
                                    <Motion.div key={`${activeTab}-${subTab}`} className="grid gap-4 md:grid-cols-2" initial={{ opacity: 0, y: 12, filter: 'blur(6px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)', transitionEnd: { filter: 'none' } }} transition={{ duration: 0.5, ease: EASE_OUT }}>
                                        <div className="rounded-[24px] border border-[rgb(var(--ink-rgb)/0.07)] bg-white/60 p-6">
                                            <h3 className="mb-5 text-lg font-semibold tracking-tight text-[color:var(--ink)]">Нөхцөл</h3>
                                            <ul className="space-y-3">
                                                {(currentData.conditions || []).map((c, i) => (
                                                    <li key={i} className="flex items-start gap-3 text-sm leading-relaxed text-[color:var(--ink-2)]"><span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[color:var(--accent)]" /> {c}</li>
                                                ))}
                                            </ul>
                                        </div>
                                        <div className="rounded-[24px] border border-[rgb(var(--ink-rgb)/0.07)] bg-white/60 p-6">
                                            <h3 className="mb-5 text-lg font-semibold tracking-tight text-[color:var(--ink)]">Тавигдах шаардлага</h3>
                                            <ul className="space-y-3">
                                                {(currentData.requirements || []).map((r, i) => (
                                                    <li key={i} className="flex items-start gap-3 text-sm leading-relaxed text-[color:var(--ink-2)]"><span aria-hidden="true" className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[color:var(--ink)] text-white"><AnimatedIcon icon={Check} size={12} stroke={2.2} draw="inview" drawDelay={i * 80} /></span> {r}</li>
                                                ))}
                                            </ul>
                                        </div>
                                    </Motion.div>
                                ) : (
                                    <div className="py-10 text-center text-sm text-[color:var(--ink-3)]">
                                        Энэ бүтээгдэхүүний мэдээлэл удахгүй нэмэгдэнэ.
                                    </div>
                                )}

                                <div className="mt-10 flex flex-col gap-3 border-t border-[rgb(var(--ink-rgb)/0.08)] pt-8 md:flex-row">
                                    <Magnetic strength={0.15} className="flex-1"><button type="button" onClick={() => navigateTo('loan_request', product)} className="sc-btn sc-btn-ink w-full">Зээлийн хүсэлт илгээх <AnimatedIcon icon={ArrowUpRight} motion="nudge" dir="ur" /></button></Magnetic>
                                    <button type="button" onClick={() => navigateTo('calculator')} className="sc-btn sc-btn-ghost flex-1">Зээлийн тооцоолуур</button>
                                </div>
                             </>
                         )}
                </Motion.div>
            </div>
        </div>
    );
};

function Segmented({ options, value, onChange, layoutId, small = false }) {
    return (
        <LayoutGroup id={layoutId}>
            <div role="tablist" className={`flex w-full max-w-full gap-1 overflow-x-auto rounded-full border border-[rgb(var(--ink-rgb)/0.08)] bg-white/55 p-1 md:w-fit ${small ? 'md:mx-auto' : ''}`}>
                {options.map(([key, label]) => (
                    <button key={key} type="button" role="tab" aria-selected={value === key} onClick={() => onChange(key)}
                        className={`relative flex-1 whitespace-nowrap rounded-full px-5 font-semibold transition-colors md:flex-none ${small ? 'min-h-10 text-xs' : 'min-h-11 text-sm'} ${value === key ? 'text-white' : 'text-[color:var(--ink-2)] hover:text-[color:var(--ink)]'}`}>
                        {value === key && <Motion.span layoutId={`${layoutId}-pill`} className="absolute inset-0 rounded-full bg-[color:var(--ink)]" transition={{ type: 'spring', stiffness: 380, damping: 32 }} />}
                        <span className="relative">{label}</span>
                    </button>
                ))}
            </div>
        </LayoutGroup>
    );
}

export default ProductDetailPage;
