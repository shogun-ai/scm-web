// Public CMS config endpoints (GET /api/config, /api/config/flat). They are unauthenticated, so anything stored in SiteConfig
// for server-side use (group 'internal', news_*/internal_* settings and run markers, '_'-prefixed migration markers) must never be returned.
export const INTERNAL_CONFIG_GROUP = 'internal';
// Keys reserved for server-side use: the generic admin CMS write routes must never create or overwrite them.
export const isReservedConfigKey = key => /^(news_|internal_|_)/.test(String(key ?? ''));
export const isPublicConfigRow = row => Boolean(row)
  && row.group !== INTERNAL_CONFIG_GROUP
  && !/^(news_|internal_|_)/.test(String(row.key || ''));

// Mongo-side filter (the in-memory check above stays as a second layer).
export const PUBLIC_CONFIG_FILTER = Object.freeze({ group: { $ne: INTERNAL_CONFIG_GROUP }, key: { $not: /^(news_|internal_|_)/ } });

export function createPublicConfigHandlers({ SiteConfig, extendFlat = () => {} }) {
  const load = async () => (await SiteConfig.find(PUBLIC_CONFIG_FILTER)).filter(isPublicConfigRow);
  return {
    async grouped(_req, res) {
      try {
        const grouped = {};
        for (const row of await load()) {
          if (!grouped[row.group]) grouped[row.group] = {};
          grouped[row.group][row.key] = { value: row.value, label: row.label };
        }
        res.json(grouped);
      } catch { res.status(500).json({ message: 'Тохиргоо ачаалж чадсангүй.' }); }
    },
    async flat(_req, res) {
      try {
        const flat = {};
        for (const row of await load()) flat[row.key] = row.value;
        extendFlat(flat);
        res.json(flat);
      } catch { res.status(500).json({ message: 'Тохиргоо ачаалж чадсангүй.' }); }
    },
  };
}
