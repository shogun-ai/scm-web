import { useAppContext } from '../context/AppContext';
import ProductCoverflow from '../design/ProductCoverflow';
import SectionTheme from '../design/SectionTheme';
import { Reveal } from '../design/Interactive';

const conditionsOf = item => item.individual?.conditions || item.purchase?.individual?.conditions || item.organization?.conditions || [];

export default function ProductsSection({ getSectionTheme }) {
  const { products, navigateTo } = useAppContext();
  const items = (Array.isArray(products) ? products : []).map(item => ({
    key: item.id,
    title: item.title,
    subtitle: item.id === 4 ? 'Хөрөнгө оруулалт' : 'Зээл',
    description: item.shortDesc,
    Icon: item.icon,
    // CMS product photo (ProductContent.bgImageUrl, merged in useCmsData); generated scene when absent.
    image: item.bgImage || null,
    meta: conditionsOf(item).slice(0, 2),
    product: item,
  }));

  return (
    <section id="products" className="sc-section overflow-hidden">
      <SectionTheme theme={getSectionTheme?.('products')} />
      <div className="sc-container">
        <div className="mb-10 grid gap-6 md:mb-12 md:grid-cols-[1.2fr_0.8fr] md:items-end">
          <Reveal>
            <span className="sc-kicker mb-5">Бүтээгдэхүүн, үйлчилгээ</span>
            <h2 className="sc-h2 sc-ink-gradient pb-1">Таны хэрэгцээнд тохирох<br className="hidden md:block" /> санхүүгийн шийдэл</h2>
          </Reveal>
          <Reveal delay={0.1}>
            <p className="sc-lead max-w-sm md:justify-self-end">Бүтээгдэхүүнээ сонгож, нөхцөл болон бүрдүүлэх материалыг дэлгэрэнгүй хараарай.</p>
          </Reveal>
        </div>
        <Reveal y={36} amount={0.15}>
          <ProductCoverflow
            items={items}
            label="Бүтээгдэхүүн сонгох"
            primaryLabel="Нөхцөлтэй танилцах"
            onPrimary={item => navigateTo('product_detail', item.product)}
            secondaryLabel="Хүсэлт гаргах"
            onSecondary={item => (item.product.id === 4 ? navigateTo('trust_request') : navigateTo('loan_request', item.product))}
          />
        </Reveal>
      </div>
    </section>
  );
}
