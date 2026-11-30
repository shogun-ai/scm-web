// "Солонго News": Facebook Page poster (Graph API /{page-id}/feed). Created with an injected axios so tests never hit Facebook.
// Needs a Page token with pages_manage_posts. The token travels in the POST body only (never in a URL, never logged).

const GRAPH_ID = /^(?:me|\d{3,30})$/;
const trim = (value, max) => String(value || '').replace(/\s+/g, ' ').trim().slice(0, max);

export const facebookConfigured = (env = process.env) => Boolean(env.FB_PAGE_ACCESS_TOKEN || env.MESSENGER_PAGE_ACCESS_TOKEN);

export function createFacebookPoster({ axios, env = process.env }) {
  return async function post({ message, link }) {
    const token = env.FB_PAGE_ACCESS_TOKEN || env.MESSENGER_PAGE_ACCESS_TOKEN;
    if (!token) throw new Error('Facebook Page token тохируулагдаагүй байна.');
    const pageId = String(env.NEWS_FB_PAGE_ID || env.FB_PAGE_ID || 'me').trim();
    if (!GRAPH_ID.test(pageId)) throw new Error('NEWS_FB_PAGE_ID буруу байна.');
    const version = /^v\d+\.\d+$/.test(env.FB_GRAPH_VERSION || '') ? env.FB_GRAPH_VERSION : 'v20.0';
    const body = new URLSearchParams({ message: String(message).slice(0, 5000), link: String(link), access_token: token });
    try {
      const response = await axios.post(`https://graph.facebook.com/${version}/${pageId}/feed`, body.toString(), {
        timeout: 15000, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, maxContentLength: 100000,
      });
      const id = trim(response?.data?.id, 120);
      if (!id) throw new Error('Facebook пост ID буцаасангүй.');
      return { id, url: `https://www.facebook.com/${id}` };
    } catch (error) {
      const fb = error?.response?.data?.error;
      const detail = fb ? `${fb.code ? `#${fb.code} ` : ''}${trim(fb.message, 200)}` : trim(error?.message, 200);
      const failure = new Error(detail.split(token).join('***') || 'Facebook руу нийтлэхэд алдаа гарлаа.');
      // No HTTP answer (timeout / dropped connection / missing id): Facebook may still have created the post.
      failure.ambiguous = !error?.response;
      throw failure;
    }
  };
}

// Post text: title + summary (+ credit for external news) and the scm.mn link.
export function buildFacebookPost(item, baseUrl) {
  const credit = item.type === 'news' && item.sourceName ? `\n\nЭх сурвалж: ${trim(item.sourceName, 80)}` : '';
  return {
    message: `${trim(item.title, 200)}\n\n${trim(item.summary, 1500)}${credit}`,
    link: `${String(baseUrl).replace(/\/+$/, '')}/news/${encodeURIComponent(item.slug)}`,
  };
}
