# Algo Lab Local Copy

Upstream: https://byte-sized-algorithms.vercel.app/

Original design and implementation: Dilum Sanjaya (@DilumSanjaya).

This directory contains the public static build, including 86 lessons, all
available translations, diagrams, and local fonts. The original download hashes
are recorded in `upstream-manifest.json`.

Local integration changes:

- Use relative entry, font and lazy preload URLs for GitHub Pages subdirectories.
- Keep only Learn in the top navigation; remove the author link from the header.
- Start in Simplified Chinese and in the light theme. The blog's own dark mode is
  deliberately not inherited, and the theme is never forced dark: a reader who picks
  a theme inside this tool keeps it (`algolab:theme`), everyone else gets light.
  The same rule applies to the other three mirrored tools.
- Header is three parts: brand left, search centred, tools right; the middle
  category buttons are gone. The brand text is fixed to the Chinese name
  「算法可视化实验室」 and does not follow the interface language.
- Only Chinese and English are kept. The other 19 language packs were deleted from
  `assets/` (`removedLanguageChunks` in `upstream-manifest.json`), the language menu
  hides them, and `defaults.js` folds any stale language value back to `zh-Hans`.
- Point sharing metadata to the local published page.

To refresh the upstream files and reapply these changes, run
`node tools/mirror-algorithms.mjs` from the blog repository. The script stops if
the upstream code no longer matches the known patch points. Review and run
`node tools/verify-algorithms.mjs` before publishing a refreshed build.
