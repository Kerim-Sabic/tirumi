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
});
