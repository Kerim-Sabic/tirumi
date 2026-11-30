import { defineConfig } from 'astro/config';

// The site URL also lives in src/brand.ts (brand.site). tirumi.app is a placeholder domain.
export default defineConfig({
  site: 'https://tirumi.app',
  output: 'static',
  trailingSlash: 'always',
  build: { format: 'directory', inlineStylesheets: 'always' },
  compressHTML: true,
  devToolbar: { enabled: false },
  image: { responsiveStyles: false },
  // The site has no PostCSS plugins of its own. Without this, Vite walks up to the app's
  // postcss.config.js at the repository root (Tailwind) and the build fails wherever only the
  // site's dependencies are installed, which is what a host building from website/site does.
  vite: { css: { postcss: { plugins: [] } } },
});
