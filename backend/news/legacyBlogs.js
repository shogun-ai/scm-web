// One-off cleanup of OLD scraped external news kept in the Blog collection (created by the removed scrapeNews).
// SCM's own posts have isCustom === true and are never touched; NewsItem is a different collection and is not referenced here.
export const LEGACY_BLOG_FILTER = Object.freeze({ isCustom: Object.freeze({ $ne: true }) });
export const LEGACY_PURGE_CONFIRM = 'УСТГАХ';

export function createLegacyBlogCleanup(Blog) {
  return {
    count: async () => Number(await Blog.countDocuments({ isCustom: { $ne: true } })) || 0,
    purge: async () => {
      const result = await Blog.deleteMany({ isCustom: { $ne: true } });
      return { deleted: Number(result?.deletedCount) || 0 };
    },
  };
}
