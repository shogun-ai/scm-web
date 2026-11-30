// ======================================================================
// pathToState — P2.2 refactor
// URL pathname-г app view state болгон хөрвүүлнэ
// ======================================================================

import { VIEW_PATHS } from './paths';

/**
 * @param {string} pathname  — window.location.pathname
 * @param {string} hash      — window.location.hash
 * @param {Array}  prods     — products state массив
 * @param {Array}  promos    — promotions state массив
 * @param {Array}  govItems  — governanceItems массив
 * @returns {{ view: string, item: any, governance: any, scrollTo: string|null }}
 */
export function pathToState(pathname, hash, prods, promos, govItems) {
  if (pathname === '/' || pathname === '') {
    if (hash && hash !== '#home') return { view: 'home', item: null, governance: null, scrollTo: hash.replace('#', '') };
    return { view: 'home', item: null, governance: null, scrollTo: null };
  }
  if (pathname.startsWith('/products/')) {
    const key = pathname.replace('/products/', '');
    const item = prods.find(p => p.productKey === key || String(p.id) === key);
    return { view: item ? 'product_detail' : 'home', item: item || null, governance: null, scrollTo: null };
  }
  if (pathname.startsWith('/chat-info/')) {
    const [, , key, section, audience] = pathname.split('/');
    const item = prods.find(p => p.productKey === key || String(p.id) === key);
    return { view: item ? 'chat_info' : 'home', item: item ? { product: item, section, audience } : null, governance: null, scrollTo: null };
  }
  if (pathname.startsWith('/promo/')) {
    const slug = pathname.replace('/promo/', '');
    const item = promos.find(p => p.slug === slug);
    return { view: item ? 'promotion_detail' : 'home', item: item || null, governance: null, scrollTo: null };
  }
  if (pathname.startsWith('/governance/')) {
    const slug = pathname.replace('/governance/', '');
    const gov = govItems.find(g => g.slug === slug);
    if (gov?.isLink) return { view: gov.linkType, item: null, governance: null, scrollTo: null };
    return { view: gov ? 'governance_detail' : 'home', item: null, governance: gov || null, scrollTo: null };
  }
  // Мэдээ: /news (жагсаалт; хуучин /blog холбоос ажиллана), /news/:slug (нэг мэдээ)
  if (pathname === '/blog' || pathname === '/blog/') return { view: 'blog_list', item: null, governance: null, scrollTo: null };
  if (pathname.startsWith('/news/')) {
    const raw = pathname.slice('/news/'.length).replace(/\/+$/, '');
    if (!raw) return { view: 'blog_list', item: null, governance: null, scrollTo: null }; // "/news/" -> list
    let slug = '';
    try { slug = decodeURIComponent(raw); } catch { slug = ''; }
    return /^(?:c-[a-f0-9]{24}|[a-z0-9][a-z0-9-]{0,119})$/.test(slug)
      ? { view: 'news_detail', item: { slug }, governance: null, scrollTo: null }
      : { view: 'not_found', item: null, governance: null, scrollTo: null };
  }
  // Урилгын холбоос: /admin?setPassword=<token> → нэвтрэх хуудас (Login нууц үг үүсгэх маягтыг үзүүлнэ)
  if (pathname === '/admin' && typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('setPassword')) {
    return { view: 'login', item: null, governance: null, scrollTo: null };
  }
  const entry = Object.entries(VIEW_PATHS).find(([, p]) => p === pathname);
  if (entry) return { view: entry[0], item: null, governance: null, scrollTo: null };
  return { view: 'not_found', item: null, governance: null, scrollTo: null };
}
