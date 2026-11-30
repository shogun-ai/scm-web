import { ArrowUpRight } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import BlogList from '../components/BlogList';
import SectionTheme from '../design/SectionTheme';
import { Magnetic, Reveal } from '../design/Interactive';
import { useNews } from '../hooks/useNews';
import { AnimatedIcon } from '../design/icons';

// News on home: published news, financial-literacy articles and SCM's own posts; the whole section stays out of the page when there are none.
export default function BlogSection({ getSectionTheme }) {
  const { navigateTo } = useAppContext();
  const { status, posts } = useNews();
  if (status !== 'done' || posts.length === 0) return null;
  return (
    <section id="blog" className="sc-section !pt-4">
      <SectionTheme theme={getSectionTheme?.('blog')} />
      <div className="sc-container">
        <div className="mb-10 flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <Reveal><span className="sc-kicker mb-5">Мэдээ ба боловсрол</span><h2 className="sc-h2 sc-ink-gradient pb-1">Мэдээ, мэдээлэл</h2></Reveal>
          {posts.length > 3 && (
            <Reveal delay={0.1}>
              <Magnetic strength={0.2}>
                <button type="button" onClick={() => navigateTo('blog_list')} className="sc-btn sc-btn-ghost">Бүх мэдээг харах <AnimatedIcon icon={ArrowUpRight} motion="nudge" dir="ur" /></button>
              </Magnetic>
            </Reveal>
          )}
        </div>
        <BlogList limit={3} embedded />
      </div>
    </section>
  );
}
