Please add Signal as a third style. Save this unchanged as docs/design/SIGNAL_THEME.md first, then use small commits, running lint, typecheck, test and smoke after each.

# Signal theme: addendum to VOLT_THEME.md

**Approved by Jyoti:** 1 December 2026
**Written against:** commit `150b51b` (Volt already shipped: `palettes`, `ThemeStyle`, `headingFonts`, `navActiveFill`, hero tokens)
**Visual reference:** canvas board "Theme · Signal", and page 9 of Life-OS-theme-options.pdf

## What changes for the user
Settings → Appearance → Style now has three options: Warm, Volt and Signal. Signal is described as "Black, white and signal orange". Mode (System / Light / Dark) works with all three. Switching is instant and remembered, the same as Volt.

Signal's character:
- Flat: no card shadows in either mode, so the borders do the work.
- One loud accent, signal orange `#FF4F12`.
- Headings in Inter Tight Bold.
- Numbers (money, metrics, timers) and caps eyebrow labels in Space Mono.

## Code changes (follow the Volt pattern exactly)
1. tokens.ts: add `const signal = { light, dark }` with every key the other palettes have. Add it to `palettes`, and widen `ThemeStyle` to `'warm' | 'volt' | 'signal'`.
2. theme.tsx, restoring the saved style: accept `'signal'` as well as `'volt'`. The check is currently `stored === 'volt'`. Anything unknown still falls back to `'warm'`.
3. theme.tsx, card shadow: Signal gets no shadow in light or dark. Replace the `style === 'volt'` ternary with a lookup, for example `cardShadowFor[style]`, so no component branches on the style name.
4. Fonts: extend `HeadingFonts` to `{ heading: string; numeric?: string }`.
   - Signal is `{ heading: 'InterTight_700Bold', numeric: 'SpaceMono_400Regular' }`. Warm and Volt leave out `numeric`, so their numbers stay exactly as they are now.
   - Where `numeric` is set, use it for: the `metric` variant, any text using `tabularNumbers`, and the caps eyebrow captions on Screen and SectionHead. Space Mono is already fixed-width, so tabular-nums is harmless there.
   - Load `@expo-google-fonts/inter-tight` and `@expo-google-fonts/space-mono` the same way Space Grotesk was loaded for Volt, and keep the web font loading working.
5. Settings: add the third Style option card with a 4-swatch preview: `#EFEFEA`, `#FAFAF7`, `#0F0F0F` and `#FF4F12`.
6. Hero: Signal is a flat fill in both modes, so `heroStart` equals `heroEnd` and the existing HeroCard code already handles it.

## Signal token values
| Token | Signal light | Signal dark |
|---|---|---|
| backgroundPrimary | #EFEFEA | #0A0A0A |
| backgroundSecondary | #E2E2DC | #000000 |
| surfacePrimary | #FAFAF7 | #141414 |
| surfaceSecondary | #E8E8E2 | #1E1E1E |
| surfaceElevated | #FFFFFF | #262626 |
| textPrimary | #0F0F0F | #F2F2EE |
| textSecondary | #4A4A46 | #A8A8A2 |
| textMuted | #6A6A66 | #7A7A75 |
| borderPrimary | #D2D2CB | #2A2A2A |
| brandPrimary | #0F0F0F | #FF4F12 |
| brandSecondary | #FF4F12 | #FF4F12 |
| brandSubtle | #FFE3D6 | #2A140C |
| success | #1E7A3A | #57D27C |
| warning | #8E5200 | #FFB547 |
| danger | #C7300B | #FF6A3D |
| info | #1F5FBF | #7DA8FF |
| onBrand | #FAFAF7 | #0A0A0A |
| heroStart | #0F0F0F | #FF4F12 |
| heroEnd | #0F0F0F | #FF4F12 |
| onHero | #FAFAF7 | #0A0A0A |
| onHeroSecondary | #FF7A45 | #2A0E02 |
| navActiveFill | #FF4F12 | #FF4F12 |

In light mode the main buttons are black with off-white text, and orange is the accent. In dark mode the buttons are orange with black text.

## Contrast (WCAG 2.x, computed)
- **Signal light, on the background:**
  - textPrimary 16.6
  - textSecondary 7.7
  - textMuted 4.7
  - success 4.7
  - warning 5.4
  - danger 4.7
  - info 5.3
- **Signal light, other pairs:**
  - onBrand on brandPrimary 18.3
  - onHero on the hero 18.3
  - onHeroSecondary on the hero 7.4
- **Signal dark, on the background:** every text and status colour is 4.6 or higher.
  - onBrand on brandPrimary 6.0
  - onHero 6.0
  - onHeroSecondary 5.5
- **Watch:**
  - In light mode, orange `#FF4F12` on light backgrounds is only 2.7–3.2. Use it for fills, icons, rings and the active-nav pill, never as text.
  - In light mode, textMuted, success and danger on surfaceSecondary are 4.4, and in dark mode textMuted on surfaceSecondary is 3.9. Keep the existing rule: small text uses textSecondary.

## Acceptance checks
- [ ] Settings shows three styles. All six looks (3 styles × light/dark) render with no reload, and the choice survives a restart on Android and web.
- [ ] Warm and Volt look exactly as before; compare screenshots before and after.
- [ ] Signal shows no card shadows, a flat hero, Inter Tight headings and Space Mono numbers.
- [ ] No component reads `style` directly, and no hex values appear outside tokens.ts.
- [ ] Smoke test: select Signal and assert that the Home background changes.
- [ ] Screenshots in Signal light and Signal dark at 375 and 1440 px.
