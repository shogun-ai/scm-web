import { motion as Motion } from 'motion/react';
import { ArrowRight, FileCheck2, LayoutGrid, MessagesSquare } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { Magnetic, Reveal, TiltCard } from '../design/Interactive';
import { EASE_OUT, staggerChild, staggerParent } from '../design/tokens';
import { AnimatedIcon } from '../design/icons';

// Three neutral process steps; descriptions reuse copy that already exists on the site
// (products section, loan request intro, loan request summary). No timing or approval claims.
const STEPS = [
  { title: 'Бүтээгдэхүүнээ сонгох', text: 'Бүтээгдэхүүнээ сонгож, нөхцөл болон бүрдүүлэх материалыг дэлгэрэнгүй хараарай.', Icon: LayoutGrid },
  { title: 'Хүсэлтээ илгээх', text: 'Эхний хүсэлтэд үндсэн мэдээлэл хангалттай. Бэлэн байгаа баримтаа хавсаргаад илгээгээрэй.', Icon: FileCheck2 },
  { title: 'Ажилтан холбогдоно', text: 'Хүсэлт бүртгэгдэх нь зээл батлагдсан гэсэн үг биш. Эцсийн нөхцөл, шийдвэрийг судалгааны дараа ажилтан танилцуулна.', Icon: MessagesSquare },
];

export default function HowToApplySection() {
  const { navigateTo } = useAppContext();
  return (
    <section id="how" className="sc-section !pt-4">
      <div className="sc-container">
        <div className="mb-10 flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <Reveal>
            <span className="sc-kicker mb-5">Зээлийн хүсэлт</span>
            <h2 className="sc-h2 sc-ink-gradient pb-1">Хэрхэн хүсэлт гаргах вэ</h2>
          </Reveal>
          <Reveal delay={0.1}>
            <Magnetic strength={0.2}>
              <button type="button" onClick={() => navigateTo('loan_request')} className="sc-btn sc-btn-ink">Зээл хүсэх <AnimatedIcon icon={ArrowRight} motion="nudge" dir="r" /></button>
            </Magnetic>
          </Reveal>
        </div>
        <div className="relative">
          {/* Connector that draws once as the steps enter. */}
          <svg aria-hidden="true" className="pointer-events-none absolute left-0 right-0 top-[52px] hidden h-2 w-full md:block" preserveAspectRatio="none" viewBox="0 0 100 2">
            <Motion.line x1="8" y1="1" x2="92" y2="1" stroke="var(--accent)" strokeOpacity="0.45" strokeWidth="0.25" strokeDasharray="1 1.2"
              initial={{ pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true, amount: 0.6 }} transition={{ duration: 1.4, ease: EASE_OUT, delay: 0.2 }} />
          </svg>
          <Motion.ol className="relative grid gap-4 md:grid-cols-3" variants={staggerParent(0.12)} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.25 }}>
            {STEPS.map(({ title, text, Icon }, index) => (
              <Motion.li key={title} variants={staggerChild}>
                <TiltCard className="sc-glass sc-ai-host flex h-full flex-col rounded-[28px] p-6 md:p-7" max={5}>
                  <div className="mb-8 flex items-center justify-between">
                    <span className="grid h-14 w-14 place-items-center rounded-[17px] bg-[color:var(--ink)] text-white shadow-[0_14px_30px_-14px_rgb(var(--ink-rgb)/0.7)]"><AnimatedIcon icon={Icon} motion="draw" size={22} stroke="tile" draw="inview" drawDelay={250 + index * 220} /></span>
                    <span className="text-sm font-semibold tabular-nums text-[color:var(--ink-3)]">0{index + 1}</span>
                  </div>
                  <h3 className="text-xl font-semibold tracking-tight">{title}</h3>
                  <p className="mt-3 text-sm leading-relaxed text-[color:var(--ink-3)]">{text}</p>
                </TiltCard>
              </Motion.li>
            ))}
          </Motion.ol>
        </div>
      </div>
    </section>
  );
}
