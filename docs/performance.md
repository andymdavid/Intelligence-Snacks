# Rendering performance

The December 2026 homepage regression was reproduced at mobile Lighthouse 74 (FCP 2.7s, LCP 6.1s). The 6688×3764 hero was delivered as a 661KB JPEG under a `.png` filename, discovered only after CSS, and became the largest paint. The Google Fonts CSS added a blocking external dependency.

The hero now uses four full-composition WebP sizes, a responsive HTML image and high fetch priority. Regenerate after changing its source with `node scripts/optimize-hero.mjs` (Sharp is provided by Astro). Keep the original as the source, not a rendered URL. The mobile browser should request a 480px or 960px image, not the original. Sizes remain `80vw` to match the existing artwork framing.

Fonts are self-hosted with the same families, weights and fallback behavior; sources and licenses live in `public/fonts`. Small stylesheets are inlined in the static build to remove blocking CSS round trips. This slightly increases each compressed HTML response in exchange for earlier rendering on a cold mobile visit.

Before releasing homepage design or font changes:

1. Run `bun install --frozen-lockfile` and `bun run build`.
2. Test the production build, served with production-equivalent text compression, at mobile and desktop widths. Check the artwork, navigation, signup, episode, Snack and graph pages for missing assets or browser errors.
3. Run mobile Lighthouse against the deployed URL with a cold cache. Record FCP, LCP, CLS and score, plus the LCP element and downloaded hero size. Compare equivalent Lighthouse versions and settings; server response times alone do not measure rendering performance.
4. Investigate LCP over 2.5 seconds or performance below 95 before calling a design change complete. Do not mask a slow visible image by removing it from measurement or hiding it.
