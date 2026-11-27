import { useAppContext } from '../context/AppContext';
import PromotionSlider from '../components/PromotionSlider';

export default function HeroSection({ heroText }) {
  const { promotions, cfg, navigateTo, scrollToSection } = useAppContext();

  return (
    <section id="home" className="sc-home-hero relative text-left">
      <PromotionSlider
        promotions={promotions}
        intervalSeconds={cfg.hero_slider_interval ?? 15}
        onOpen={(item) => navigateTo('promotion_detail', item)}
        onProducts={() => scrollToSection('products')}
        onRequest={() => navigateTo('loan_request')}
        onContact={() => scrollToSection('contact')}
        homeSlide={{
          kind: 'home',
          line1: heroText.line1,
          highlight: heroText.highlight,
          line2: heroText.line2,
          description: heroText.description,
          button: heroText.button
        }}
      />
    </section>
  );
}
