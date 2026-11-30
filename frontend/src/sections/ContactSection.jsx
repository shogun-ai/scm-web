import { motion as Motion } from 'motion/react';
import { MapPin, Phone, Mail, ArrowUpRight, Facebook, MessageCircle } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import SectionTheme from '../design/SectionTheme';
import logoColored from '../assets/logo-colored.png';
import { Magnetic, Reveal, TiltCard } from '../design/Interactive';
import { staggerChild, staggerParent } from '../design/tokens';
import { AnimatedIcon } from '../design/icons';

const Tile = ({ icon, motion, delay = 0 }) => (
  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] border border-white/15 bg-white/[0.08] text-[color:var(--accent-soft)]">
    <AnimatedIcon icon={icon} motion={motion} size="md" stroke="tile" draw="inview" drawDelay={delay} />
  </span>
);

export default function ContactSection({ getSectionTheme }) {
  const { cfg, navigateTo } = useAppContext();
  const address = cfg.contact_address || 'Улаанбаатар хот, Хан-Уул дүүрэг, 20 хороо, Чингисийн өргөн чөлөө, Мишээл оффис төв, М3 цамхаг 12 давхар, 1207 тоот';
  const phones = String(cfg.contact_phone || '7599 1919, 7599 9191').split(/[,;]/).map((phone) => phone.trim()).filter(Boolean);
  const email = cfg.contact_email || 'info@scm.mn';
  const mapsUrl = cfg.maps_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
  const rowClass = 'sc-ai-host group flex items-start gap-4 rounded-[20px] p-3 -mx-3 transition-colors hover:bg-white/[0.06]';

  return (
    <section id="contact" className="sc-section !pb-6 !pt-4">
      <SectionTheme theme={getSectionTheme?.('contact')} />
      <div className="sc-container">
        <Reveal y={30} amount={0.1}>
          <div className="sc-on-dark relative overflow-hidden rounded-[34px] text-white shadow-[0_40px_90px_-40px_rgba(20,16,10,0.6)]">
            <div aria-hidden="true" className="sc-hero-art"><div className="sc-hero-art-pool sc-hero-art-pool-a" /><div className="sc-hero-art-grid" /></div>
            <div className="relative grid gap-12 p-6 md:p-10 lg:grid-cols-[1.25fr_0.9fr] lg:gap-16 lg:p-14">
              <div>
                <span className="sc-kicker sc-kicker-light mb-5">Холбоо барих</span>
                <h2 className="mb-10 text-4xl font-semibold tracking-[-0.035em] md:text-6xl">Ярилцаад эхэлье.</h2>
                <Motion.div className="grid gap-2" variants={staggerParent(0.07)} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.2 }}>
                  <Motion.a variants={staggerChild} href={mapsUrl} target="_blank" rel="noopener noreferrer" className={rowClass}>
                    <Tile icon={MapPin} motion="hop" delay={150} />
                    <div><p className="mb-1.5 text-xs text-white/65">Хаяг · Газрын зураг харах ↗</p><p className="text-sm font-medium leading-relaxed md:text-base">{address}</p></div>
                  </Motion.a>
                  <Motion.div variants={staggerChild} className={rowClass}>
                    <Tile icon={Phone} motion="ring" delay={250} />
                    <div><p className="mb-1.5 text-xs text-white/65">Утас</p><div className="flex flex-wrap gap-x-5 gap-y-2">{phones.map((phone) => <a key={phone} href={`tel:${phone.replace(/[^\d+]/g, '')}`} className="text-lg font-medium tabular-nums hover:text-[color:var(--accent-soft)]">{phone}</a>)}</div></div>
                  </Motion.div>
                  <Motion.div variants={staggerChild} className={rowClass}>
                    <Tile icon={Mail} motion="pop" delay={350} />
                    <div className="min-w-0"><p className="mb-1.5 text-xs text-white/65">И-мэйл</p><a href={`mailto:${email}`} className="break-words text-lg font-medium hover:text-[color:var(--accent-soft)]">{email}</a></div>
                  </Motion.div>
                  <Motion.div variants={staggerChild} className={rowClass}>
                    <Tile icon={Facebook} motion="pop" delay={450} />
                    <div><p className="mb-1.5 text-xs text-white/65">Facebook</p><div className="flex flex-wrap items-center gap-x-5 gap-y-3"><a href="https://www.facebook.com/Solongo.Capital" target="_blank" rel="noopener noreferrer" aria-label="Солонго Капитал Facebook хуудас (шинэ цонхонд нээгдэнэ)" className="text-lg font-medium hover:text-[color:var(--accent-soft)]">Solongo.Capital</a><a href="https://m.me/Solongo.Capital" target="_blank" rel="noopener noreferrer" aria-label="Messenger-ээр бичих (шинэ цонхонд нээгдэнэ)" className="sc-btn sc-btn-glass-dark !min-h-11 !px-4 text-sm"><AnimatedIcon icon={MessageCircle} motion="wiggle" stroke={1.5} />Messenger-ээр бичих</a></div></div>
                  </Motion.div>
                </Motion.div>
              </div>
              <div className="flex flex-col gap-4 lg:self-end">
                {cfg.contact_image && (
                  <TiltCard className="relative hidden h-56 overflow-hidden rounded-[26px] border border-white/15 lg:block" max={5}>
                    <img src={cfg.contact_image} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/55 to-transparent" />
                  </TiltCard>
                )}
                <TiltCard className="sc-glass-dark rounded-[26px] p-6 md:p-7" max={4}>
                  <h3 className="mb-3 text-2xl font-semibold tracking-tight">Дараагийн алхмаа сонгоорой</h3>
                  <p className="mb-7 text-sm leading-relaxed text-white/75">Зээлийн хүсэлтээ онлайнаар илгээх эсвэл итгэлцлийн үйлчилгээний талаар бидэнтэй холбогдоорой.</p>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                    <Magnetic strength={0.18} className="w-full">
                      <button type="button" onClick={() => navigateTo('loan_request')} className="sc-btn sc-btn-light w-full">Зээлийн хүсэлт илгээх <AnimatedIcon icon={ArrowUpRight} motion="nudge" dir="ur" /></button>
                    </Magnetic>
                    <button type="button" onClick={() => navigateTo('trust_request')} className="sc-btn sc-btn-glass-dark w-full">Итгэлцлийн хүсэлт</button>
                  </div>
                </TiltCard>
              </div>
            </div>
          </div>
        </Reveal>

        <footer className="sc-glass mt-4 flex flex-col gap-5 rounded-[26px] px-5 py-5 text-xs text-[color:var(--ink-3)] md:flex-row md:items-center md:justify-between md:px-7">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <img src={logoColored} alt="Solongo Capital" className="h-8 w-auto" />
            <span>&copy; {new Date().getFullYear()} Солонго Капитал ББСБ</span>
            {cfg.license_number && <span>СЗХ лиценз: {cfg.license_number}</span>}
            {cfg.founded_year && <span>{cfg.founded_year} онд байгуулагдсан</span>}
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <a href="/privacy-policy" onClick={(e) => { e.preventDefault(); navigateTo('privacy_policy'); }} className="inline-flex min-h-11 items-center hover:text-[color:var(--ink)]">Нууцлалын бодлого</a>
            <a href="/terms" onClick={(e) => { e.preventDefault(); navigateTo('terms'); }} className="inline-flex min-h-11 items-center hover:text-[color:var(--ink)]">Үйлчилгээний нөхцөл</a>
            <button type="button" onClick={() => navigateTo('shogun_studio')} className="inline-flex min-h-11 items-center hover:text-[color:var(--ink)]">Website by ShogunAi Studio</button>
          </div>
        </footer>
      </div>
    </section>
  );
}
