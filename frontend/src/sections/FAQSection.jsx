import { useState, useId } from 'react';
import { motion as Motion } from 'motion/react';
import { Plus } from 'lucide-react';
import { Reveal } from '../design/Interactive';
import { EASE_OUT, staggerChild, staggerParent } from '../design/tokens';

const FAQ_ITEMS = [
  {
    question: 'Зээлийн өргөдлийг яаж илгээх вэ?',
    answer:
      'Манай вэбсайтын "Зээлийн хүсэлт" товчийг дараад онлайн маягтыг бөглөнө үү. Маягтыг дүүргэж, шаардлагатай баримт бичгүүдийг хавсаргаад илгээнэ үү. Хүсэлтийн явц, шийдвэрлэх хугацааг манай ажилтнаас тодруулна уу.',
  },
  {
    question: 'Зээл батлагдахад хэр хугацаа шаардлагатай вэ?',
    answer:
      'Шийдвэрлэх хугацаа нь баримт бичгийн бүрдэл, нягталт болон барьцаа хөрөнгийн үнэлгээнээс хамаарна. Өөрийн хүсэлтийн хугацааг зээлийн ажилтнаас тодруулна уу.',
  },
  {
    question: 'Зээлийн хүү хэд вэ?',
    answer:
      'Зээлийн хүү нь сонгосон бүтээгдэхүүн, хугацаа, барьцаа хөрөнгөөс хамаарна. Бүтээгдэхүүний дэлгэрэнгүй хэсэгт нийтэлсэн нөхцөлтэй танилцаж, зээлийн ажилтнаас тодруулна уу. Тооцоолуур хэсгээс жишиг тооцоо харж болно.',
  },
  {
    question: 'Итгэлцлийн хөрөнгө оруулалт гэж юу вэ?',
    answer:
      'Итгэлцлийн хөрөнгө оруулалт нь таны мөнгийг мэргэжлийн баг удирдаж, зах зээлийн дунджаас өндөр өгөөж авах боломжтой санхүүгийн бүтээгдэхүүн юм. Бид таны хөрөнгийг найдвартай, ил тод байдлаар удирдана.',
  },
  {
    question: 'Онлайн маягт дүүргэхэд ямар баримт бичиг хэрэгтэй вэ?',
    answer:
      'Иргэний үнэмлэх (скан эсвэл зураг), оршин суугаа хаягийн лавлагаа, НДШ-ийн 3 сарын лавлагаа, дансны 12 сарын хуулга, зээлийн мэдээллийн лавлагаа шаардлагатай. Байгууллагын хувьд нэмэлтээр улсын бүртгэлийн гэрчилгээ, санхүүгийн тайлан хэрэгтэй.',
  },
  {
    question: 'Холбоо барих утас, цагийн хуваарь?',
    answer:
      'Утас: 7599 1919, 7599 9191 — Даваа-Баасан: 09:00-18:00 цаг. И-мэйл: info@scm.mn. Хан-Уул дүүрэг, Мишээл оффис төв, М3 цамхаг 12 давхар, 1207 тоот.',
  },
];

const FAQItem = ({ item, index, isOpen, onToggle }) => {
  const answerId = useId();
  const headingId = useId();

  return (
    <div className={`overflow-hidden rounded-[22px] border transition-colors duration-300 ${isOpen ? 'border-white bg-white/85 shadow-[0_18px_40px_-24px_rgba(40,30,20,0.35)]' : 'border-white/60 bg-white/45 hover:bg-white/65'}`}>
      <button
        id={headingId}
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-controls={answerId}
        className="flex w-full items-center gap-4 px-5 py-5 text-left md:px-6"
      >
        <span className="w-6 shrink-0 text-xs font-semibold tabular-nums text-[color:var(--ink-3)]">{String(index + 1).padStart(2, '0')}</span>
        <span className="flex-1 text-base font-semibold leading-snug tracking-tight text-[color:var(--ink)] md:text-lg">
          {item.question}
        </span>
        <Motion.span
          aria-hidden="true"
          animate={{ rotate: isOpen ? 45 : 0 }}
          transition={{ type: 'spring', stiffness: 300, damping: 22 }}
          className={`grid h-9 w-9 shrink-0 place-items-center rounded-full transition-colors duration-300 ${isOpen ? 'bg-[color:var(--ink)] text-white' : 'bg-[rgb(var(--ink-rgb)/0.06)] text-[color:var(--ink)]'}`}
        >
          <Plus size={16} strokeWidth={1.75} />
        </Motion.span>
      </button>

      <Motion.div
        id={answerId}
        role="region"
        aria-labelledby={headingId}
        initial={false}
        animate={{ height: isOpen ? 'auto' : 0, opacity: isOpen ? 1 : 0 }}
        transition={{ duration: 0.45, ease: EASE_OUT }}
        style={{ overflow: 'hidden' }}
        inert={!isOpen}
        aria-hidden={!isOpen}
      >
        <p className="pb-6 pl-[3.75rem] pr-6 text-sm leading-relaxed text-[color:var(--ink-3)] md:pr-16 md:text-base">
          {item.answer}
        </p>
      </Motion.div>
    </div>
  );
};

export default function FAQSection() {
  const [openIndex, setOpenIndex] = useState(null);

  const toggle = (idx) => setOpenIndex((prev) => (prev === idx ? null : idx));

  return (
    <section id="faq" className="sc-section !pt-4 text-[color:var(--ink)]">
      <div className="sc-container grid gap-10 lg:grid-cols-[0.8fr_1.4fr] lg:gap-16">
        <Reveal className="lg:sticky lg:top-32 lg:self-start">
          <span className="sc-kicker mb-5">Түгээмэл асуулт</span>
          <h2 className="sc-h2 sc-ink-gradient pb-1">Танд ямар асуулт байна вэ?</h2>
        </Reveal>

        <Motion.div className="grid gap-2.5" role="list" variants={staggerParent(0.06)} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.15 }}>
          {FAQ_ITEMS.map((item, idx) => (
            <Motion.div key={idx} role="listitem" variants={staggerChild}>
              <FAQItem
                item={item}
                index={idx}
                isOpen={openIndex === idx}
                onToggle={() => toggle(idx)}
              />
            </Motion.div>
          ))}
        </Motion.div>
      </div>
    </section>
  );
}
