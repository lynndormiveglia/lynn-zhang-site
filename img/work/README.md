# Project case-study images

Each case study keeps its assets in `img/work/<slug>/`.
Drop a file with the exact name below and it will show on the page (placeholders use `<img onerror="this.remove()">`).

Recommended sizes assume 2× retina. Prefer JPG for photos, PNG for logos/UI screenshots with flat color.

## Shared naming in every folder
| File | Use | Recommended size |
|---|---|---|
| `cover.*` | Homepage Selected Work card | ~1600×900 (or card crop) |
| `thumb.*` | `work.html` index thumbnail | ~800×1000 (portrait-friendly) |
| `hero.*` | Case-study hero (when separate from cover) | ~2400×900–1200 |

---

## `shein/` — work-shein.html
**Existing:** `cover.png`, `thumb.png`

| Expected file | Section | Aspect / size |
|---|---|---|
| `creator-01-christmas-home.jpg` | Creator collabs | 4:5 · ~1200×1500 |
| `creator-02-couple.jpg` | Creator collabs | 4:5 · ~1200×1500 |
| `creator-03-menswear.jpg` | Creator collabs | 4:5 · ~1200×1500 |
| `creator-04-skit.jpg` | Creator collabs | 4:5 · ~1200×1500 |
| `temptation-01-instagram.jpg` | Temptation Island | 4:5 · ~1200×1500 |
| `temptation-02-mcdrive-tiktok.jpg` | Temptation Island | 4:5 · ~1200×1500 |
| `temptation-03-jessica.jpg` | Temptation Island | 4:5 · ~1200×1500 |
| `popup-01-magic-moments-poster.jpg` | Offline pop-ups | 3:4 · ~1200×1600 |
| `popup-02-five-station.jpg` | Offline pop-ups | 3:4 · ~1200×1600 |
| `popup-03-location-reveal.jpg` | Offline pop-ups | 3:4 · ~1200×1600 |
| `initiative-01-shein-day.jpg` | Brand initiatives | 4:5 · ~1200×1500 |
| `initiative-02-quickship.jpg` | Brand initiatives | 4:5 · ~1200×1500 |
| `initiative-03-fashion-shops.jpg` | Brand initiatives | 4:5 · ~1200×1500 |
| `ad-01-christmas-film.jpg` | Christmas ad film | 16:9 · ~1920×1080 |

**Placeholders: 14**

---

## `doordash/` — work-doordash.html
**On disk:** `cover.png`, `hero.png`, `thumb.png`,
`idea-press-preview-dinner.png`,
`gallery-golden-invitation-print.png`, `gallery-standard-invitation-print.png`,
`gallery-app-check-your-bag.png`, `gallery-instagram-youre-invited.png`,
`gallery-bavel-ooh-poster.png`,
`approach-01-strategy-pillars.jpg`, `approach-02-spark-spread-convert-grow.jpg`,
`approach-03-diner-journey.jpg`, `approach-03-funnel-metrics.jpg`,
`approach-04-mini-lynn-audit.png`

| File | Section |
|---|---|
| `hero.png` | Hero (native aspect, uncropped) |
| `idea-press-preview-dinner.png` | Our idea |
| `gallery-golden-invitation-print.png` | How it works gallery |
| `gallery-standard-invitation-print.png` | How it works gallery |
| `gallery-app-check-your-bag.png` | How it works gallery |
| `gallery-instagram-youre-invited.png` | How it works gallery |
| `gallery-bavel-ooh-poster.png` | How it works gallery |
| `approach-01-strategy-pillars.jpg` | Approach 01 |
| `approach-02-spark-spread-convert-grow.jpg` | Approach 02 |
| `approach-03-diner-journey.jpg` | Approach 03 (pair) |
| `approach-03-funnel-metrics.jpg` | Approach 03 (pair) |
| `approach-04-mini-lynn-audit.png` | Approach 04 source (kept) |
| `approach-04-mini-lynn-audit-soft.png` | Approach 04 (page; soft `#f5f4f0` mat) |

Shared lightbox + phone scroll-snap carousel. **Placeholders: 0**

---

## `poppi/` — work-poppi.html
**On disk:** `$cover.png`, `thumb.png`, `poppi-hero.jpg` (case hero; cover/thumb cropped from hero),
`approach-01-survey-methodology.jpg`,
`approach-02-china-aesthetic-insights.jpg`,
`approach-03-brand-voice-authenticity.jpg`,
`approach-04-engagement-trial-funnel.jpg`,
`approach-05-deck-review-illustration.png`

| File | Section |
|---|---|
| `cover.png` | Hero |
| `approach-01-survey-methodology.jpg` | Approach 01 |
| `approach-02-china-aesthetic-insights.jpg` | Approach 02 |
| `approach-03-brand-voice-authenticity.jpg` | Approach 03 |
| `approach-04-engagement-trial-funnel.jpg` | Approach 04 |
| `approach-05-deck-review-illustration.png` | Approach 05 |

16/9 product-shot frames, captions, lightbox. **Placeholders: 0**

---

## `premortem/` — work-premortem.html
**Existing:**
`cover.jpg`, `hero.jpg`, `thumb.png`, `focus-group.jpg`,
`launch-no-pretesting.jpg`, `simulate-campaign-plan.jpg`,
`results-audience-segments.jpg`, `results-backlash-risk.jpg`,
`results-before-after-copy.jpg`, `crisis-media-backlash.jpg`,
`focus-group-personas.jpg`, `results-risk-brief.jpg`

| File | Section | Native size |
|---|---|---|
| `launch-no-pretesting.jpg` | Approach 05 (Early concept) | 2560×1307 |
| `simulate-campaign-plan.jpg` | Source for display crop (kept) | 2560×1307 |
| `simulate-campaign-plan-display.jpg` | How it works gallery (4-up row) | product shot |
| `simulate-campaign-plan-wide-display.jpg` | Approach 05 (Current design) | product shot |
| `launch-no-pretesting-display.jpg` | Approach 05 (Early concept) | product shot |
| `results-audience-segments-display.jpg` | How it works gallery | product shot |
| `results-backlash-risk-display.jpg` | How it works gallery | product shot |
| `results-before-after-copy-display.jpg` | How it works gallery | product shot |
| `focus-group.jpg` | Source (kept) | 1672×941 |
| `focus-group-display.jpg` | How it works · synthetic focus group setup | product shot |
| `crisis-media-backlash.jpg` | Source (kept) | 2560×1307 |
| `crisis-media-backlash-display.jpg` | Approach 01 | product shot |
| `focus-group-personas.jpg` | Source (kept) | 2560×1307 |
| `focus-group-personas-display.jpg` | Approach 02 | product shot |
| `results-risk-brief.jpg` | Source (kept) | 629×947 |
| `results-risk-brief-display.jpg` | Approach 03 | product shot |

Gallery is a 4-across lightbox row (`css/case-lightbox.css`, `js/case-lightbox.js`). **Placeholders: 0**

---

## `clinique/` — work-clinique.html
**Existing:** `thumb.png`, campaign webps below (native aspect, uncropped)

| File | Section |
|---|---|
| `clinique-wang-yuan-302-hero.webp` | Hero |
| `clinique-302-limited-gift-set.webp` | What I Did 02 |
| `clinique-wang-yuan-302-portrait.webp` | What I Did 03 (lightbox) |
| `clinique-wang-yuan-gift-boxes.webp` | What I Did 03 (lightbox) |
| `clinique-weibo-post-2022.webp` | What I Did 03 supporting Weibo screenshot |

**Placeholders: 0**

---

## `su-a-bistro/`
**Existing:** `thumb.png` (work index only; no case page yet).

**Placeholders: 0**

---

## Also see
- Shared site photos: `img/site/`
- Blog photos: `img/blog/`
- Mini Lynn GLBs: `models/` (unchanged)
