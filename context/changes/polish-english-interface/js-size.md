# JavaScript size

## Method

- Before: the production build without this change. After: `pnpm build` after phase 6.
- Each file is compressed with `gzip -9`. 1 KB is 1024 bytes.
- A page loads its islands, the React renderer, and its script chunks, plus all their static imports. Each file counts
  once.
- Not counted: dynamic imports (for example `left-completion`) and scripts that Astro puts into the HTML.
- `/dashboard` is measured with a planned workout. Without one, it does not load the summary island.

## Table (KB, gzip)

| Page             | Before | After | Change |
| ---------------- | -----: | ----: | -----: |
| `/workouts/new`  |  111.9 | 119.9 |   +8.0 |
| `/workouts/edit` |  109.3 | 118.1 |   +8.7 |
| `/dashboard`     |   87.9 |  91.1 |   +3.2 |
| `/history`       |   88.6 |  93.0 |   +4.4 |
| `/account`       |   82.7 |  86.4 |   +3.6 |
| `/auth/signin`   |   80.5 |  82.0 |   +1.5 |
| `/auth/signup`   |   80.8 |  82.3 |   +1.4 |
| `/`              |    5.0 |   5.0 |    0.0 |
| All JS chunks    |  135.3 | 147.9 |  +12.6 |

## Conclusion

`/workouts/new` grows by 8.0 KB. This is below the limit of 15 KB, so the areas are not split.

The HTML of `/` grows from 15.8 KB to 17.2 KB before compression. It includes the redirect script, the script of the
language link, and the link.
