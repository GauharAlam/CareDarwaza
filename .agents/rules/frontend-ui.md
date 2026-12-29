---
trigger: glob
globs: "src/components/**, src/app/**/*.tsx"
description: "Frontend accessibility, responsive layout, and canvas rendering standards."
---
- Support `devicePixelRatio` scaling on all HTML5 `<canvas>` components so dots remain sharp on Retina/HiDPI displays.
- Sync search query, mode, state/district, map cell, and filters to URL search params.
- Ensure zero horizontal overflow at 375px mobile width.
- Never use `any`; narrow unknown types explicitly.
