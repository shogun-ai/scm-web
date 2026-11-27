/**
 * Soft per-section underlay that honours the CMS theme setting
 * (theme_type "image" → blurred section photo, "color" → faint section colour wash).
 * Default theme renders nothing so the shared backdrop shows through the glass.
 */
export default function SectionTheme({ theme }) {
  if (!theme || (!theme.image && !theme.color)) return null;
  return (
    <div aria-hidden="true" className="sc-section-theme">
      <div
        className={theme.image ? '' : 'is-color'}
        style={theme.image ? { backgroundImage: `url(${theme.image})` } : { backgroundColor: theme.color }}
      />
    </div>
  );
}
