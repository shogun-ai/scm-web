// Decides how a news card opens. SCM's own posts (isCustom, link like "custom_…") open in the internal
// reader; anything with a real http(s) link opens its source in a new tab.
export const getBlogHref = blog => (typeof blog?.link === 'string' ? blog.link : '#');
export const isExternalBlog = blog => !blog?.isCustom && /^https?:\/\//i.test(getBlogHref(blog));
