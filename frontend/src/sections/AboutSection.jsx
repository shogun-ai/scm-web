import { motion as Motion } from 'motion/react';
import { ArrowUpRight, Compass, Gem, Target } from 'lucide-react';
import { AnimatedIcon } from '../design/icons';
import { useAppContext } from '../context/AppContext';
import { FINANCIAL_DATE } from '../data/constants';
import SectionTheme from '../design/SectionTheme';
import RollingNumber from '../design/RollingNumber';
import { Magnetic, Reveal, TiltCard } from '../design/Interactive';
import { staggerChild, staggerParent } from '../design/tokens';

const VALUE_ICONS = [Target, Compass, Gem];

// "10.8 Тэрбум" → rolling figure + quieter unit, so long units never squeeze the number.
function StatValue({ value }) {
  const text = String(value ?? '');
  const match = text.match(/^([+-]?[\d.,\s]*\d%?)\s*(.*)$/);
  const figure = match ? match[1].trim() : text;
  const unit = match ? match[2] : '';
  return (
    <>
      <span className="sc-stat-figure text-[1.9rem] font-semibold tracking-[-0.04em] md:text-[2.3rem]"><RollingNumber value={figure} /></span>
      {unit && <span className="text-sm font-semibold tracking-tight text-[color:var(--accent-text)]">{unit}</span>}
    </>
  );
}

export default function AboutSection({ governanceItems, handleGovernanceClick, getSectionTheme }) {
  const { cfg, financialStats, navigateTo } = useAppContext();
  const values = [
    [cfg.about_mission_title || 'Эрхэм зорилго', cfg.about_mission_text || 'Харилцагчдын санхүүгийн хэрэгцээг шуурхай, уян хатан шийдлээр хангах.'],
    [cfg.about_vision_title || 'Алсын хараа', cfg.about_vision_text || 'Итгэлд суурилсан, дижитал, хэрэглэгч төвтэй байгууллага болох.'],
    [cfg.about_values_title || 'Үнэ цэнэ', cfg.about_values_text || 'Шударга ёс, Ил тод байдал, Хамтын ажиллагаа, Инноваци.'],
  ];
  const stats = Array.isArray(financialStats) ? financialStats : [];
  const govItems = Array.isArray(governanceItems) ? governanceItems : [];

  return (
    <div id="about-intro" className="text-[color:var(--ink)]">
      <section className="sc-section">
        <SectionTheme theme={getSectionTheme?.('about')} />
        <div className="sc-container">
          <div className="mb-12 grid gap-8 lg:mb-16 lg:grid-cols-[0.9fr_1.4fr] lg:gap-20">
            <Reveal>
              <span className="sc-kicker mb-5">Бидний тухай</span>
              <h2 className="sc-h2 sc-ink-gradient pb-1">{cfg.about_title || 'Бид хэн бэ?'}</h2>
            </Reveal>
            <Reveal delay={0.1}>
              <p className="text-xl leading-[1.6] tracking-[-0.01em] text-[color:var(--ink-2)] md:text-[1.65rem]">
                <span className="font-semibold text-[color:var(--ink)]">Солонго Капитал ББСБ ХХК</span> {cfg.about_intro || 'нь харилцагч төвтэй үйлчилгээг эрхэмлэн, санхүүгийн салбарт шинэ жишиг тогтоохоор зорин ажиллаж байна.'}
              </p>
            </Reveal>
          </div>
          <Motion.div className="grid gap-4 md:grid-cols-3" variants={staggerParent(0.1)} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.25 }}>
            {values.map(([title, text], i) => {
              const Icon = VALUE_ICONS[i];
              return (
                <Motion.div key={title} variants={staggerChild}>
                  <TiltCard className="sc-glass sc-ai-host flex h-full flex-col rounded-[28px] p-6 md:p-7" max={5}>
                    <div className="mb-10 flex items-start justify-between">
                      <span className="grid h-12 w-12 place-items-center rounded-[15px] sc-tile"><AnimatedIcon icon={Icon} motion="draw" size="lg" stroke="tile" draw="inview" drawDelay={200 + i * 180} /></span>
                      <span className="sc-num text-xs font-semibold">0{i + 1}</span>
                    </div>
                    <h3 className="text-xl font-semibold tracking-tight">{title}</h3>
                    <p className="mt-3 text-sm leading-relaxed text-[color:var(--ink-3)]">{text}</p>
                  </TiltCard>
                </Motion.div>
              );
            })}
          </Motion.div>
        </div>
      </section>

      <section id="financials" className="sc-section sc-band sc-dark">
        <SectionTheme theme={getSectionTheme?.('financials')} />
        <div aria-hidden="true" className="sc-hero-art"><div className="sc-hero-art-pool sc-hero-art-pool-a" /><div className="sc-hero-art-pool sc-hero-art-pool-b" /><div className="sc-hero-art-grid" /></div>
        <div className="sc-container">
          <Reveal y={30} amount={0.15}>
            <div className="grid gap-10 lg:grid-cols-[0.8fr_1.4fr] lg:gap-14">
              <div className="flex flex-col">
                <span className="sc-kicker mb-5">{cfg.financial_section_label || 'Бидний амжилт'}</span>
                <h2 className="sc-h2 sc-ink-gradient pb-1">{cfg.financial_section_title || 'Санхүүгийн үзүүлэлтүүд'}</h2>
                <p className="mt-5 text-sm leading-relaxed text-[color:var(--ink-3)]">{cfg.financial_section_desc || 'Бид богино хугацааны өндөр ашигт бус, урт хугацаанд тогтвортой, хүртээмжтэй санхүүгийн экосистемийг бүтээхийг зорьдог.'}</p>
                <p className="mt-4 inline-flex w-fit items-center gap-2 rounded-full border border-[rgb(var(--ink-rgb)/0.14)] bg-white/60 px-3 py-1.5 text-xs font-medium text-[color:var(--ink-3)]">
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[color:var(--accent)]" />{cfg.financial_date || FINANCIAL_DATE}
                </p>
                <Magnetic strength={0.2} className="mt-8 lg:mt-auto lg:pt-8">
                  <button type="button" onClick={() => navigateTo('financials')} className="sc-btn sc-btn-ink">Санхүүгийн тайлан <AnimatedIcon icon={ArrowUpRight} motion="nudge" dir="ur" /></button>
                </Magnetic>
              </div>
              <Motion.dl className="grid grid-cols-2 gap-3 md:grid-cols-3" variants={staggerParent(0.06)} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.2 }}>
                {stats.map((stat, i) => (
                  <Motion.div key={stat._id || i} variants={staggerChild} className="sc-stat flex flex-col justify-between gap-6 rounded-[22px] border border-[rgb(var(--ink-rgb)/0.1)] bg-white/55 p-4 md:p-5">
                    <dt className="order-2 text-xs leading-relaxed text-[color:var(--ink-3)]">{stat.label}</dt>
                    <dd className="order-1 flex flex-wrap items-baseline gap-x-1.5 gap-y-1 leading-none"><StatValue value={stat.val} /></dd>
                  </Motion.div>
                ))}
              </Motion.dl>
            </div>
          </Reveal>
        </div>
      </section>

      <section id="governance" className="sc-section">
        <SectionTheme theme={getSectionTheme?.('governance')} />
        <div className="sc-container">
          <div className="mb-8 flex flex-col justify-between gap-5 md:flex-row md:items-end">
            <Reveal><span className="sc-kicker mb-5">Засаглал</span><h2 className="sc-h2 sc-ink-gradient pb-1">Компанийн засаглал</h2></Reveal>
            <Reveal delay={0.1}><p className="sc-lead max-w-md text-sm">Бид ил тод, нээлттэй байдал болон бизнесийн ёс зүйг дээдэлнэ.</p></Reveal>
          </div>
          <Motion.div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" variants={staggerParent(0.06)} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.2 }}>
            {govItems.map((item, idx) => {
              const Icon = item.icon;
              return (
                <Motion.div key={idx} variants={staggerChild}>
                  <TiltCard as="button" type="button" onClick={() => handleGovernanceClick(item)} max={4}
                    className="sc-glass group flex min-h-[88px] w-full items-center gap-4 rounded-[24px] p-4 pr-5 text-left">
                    <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[15px] border border-[rgb(var(--ink-rgb)/0.1)] bg-white/70 text-[color:var(--accent-ink)]"><AnimatedIcon icon={Icon} motion="draw" size="lg" stroke="tile" /></span>
                    <span className="flex-1 text-[0.95rem] font-semibold leading-snug">{item.title}</span>
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[rgb(var(--ink-rgb)/0.06)] transition-all duration-300 group-hover:bg-[color:var(--cta)] group-hover:text-white">
                      <AnimatedIcon icon={ArrowUpRight} motion="nudge" dir="ur" />
                    </span>
                  </TiltCard>
                </Motion.div>
              );
            })}
          </Motion.div>
        </div>
      </section>
    </div>
  );
}
