import { nextRedirects } from './lib/ops/redirects.mjs';

/** @type {import('next').NextConfig} */
const nextConfig = {
  // forbidden() answers 403 for places a role may not open (Staff, Business)
  experimental: { authInterrupts: true },
  // The card renderer reads its bundled fonts from disk at run time
  // and the translations social posts are made from (data/translations)
  outputFileTracingIncludes: { '/api/ops/social/render': ['./lib/ops/fonts/**', './public/brand/ep-mark-*.png', './data/translations/**', './data/sanskrit-library.json'], '/api/ops/social/translations': ['./data/translations/**', './data/sanskrit-library.json'] },
  // Every old /ops address redirects to its new home (lib/ops/redirects.js)
  async redirects() { return nextRedirects(); },
  async rewrites() {
    return {
      afterFiles: [
        // Kalighat cutouts are shared with the Practice Report app (used in course page previews).
        { source: '/kalighat/:file', destination: 'https://report.embodiedphilosophy.com/img/:file' },
      ],
    };
  },
};
export default nextConfig;
