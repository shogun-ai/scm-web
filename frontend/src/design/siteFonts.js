// Lazy @fontsource loaders: only the chosen font's CSS (and its woff2 files) is requested.
// Montserrat is a local @font-face in index.css, so it needs no loader.
const LOADERS = {
  inter: () => import('@fontsource-variable/inter'),
  manrope: () => import('@fontsource-variable/manrope'),
  golos: () => import('@fontsource-variable/golos-text'),
};

export function loadSiteFont(id) {
  const load = LOADERS[id];
  return load ? load().catch(() => {}) : Promise.resolve();
}
