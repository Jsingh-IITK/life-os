# Volt theme and theme switcher: spec for Claude Code

**Approved by Jyoti:** 30 November 2026. Keep the current palette and add Volt as a second one the user can switch to.
**Written against:** commit `bedfc67`

## What changes for the user
Settings → Appearance gets a second choice next to the existing System / Light / Dark one:
- **Style:** "Warm" (the current sage palette, still the default) or "Volt" (near-black, electric lime and violet).
- **Mode:** System / Light / Dark. Stays as it is today and works with either style.

Four looks: Warm light, Warm dark, Volt light, Volt dark. Switching applies right away with no reload and is remembered on the device, like mode is today.

Settings UI: two segmented rows under "Appearance". The Style row has two option cards, each with a 4-swatch preview strip (background, surface, brand, accent) and the label. Selected = 2px brandPrimary border plus "✓ Selected". Controls at least 44 px tall, with accessibility labels such as "Volt style, selected".

## Code shape (follow the existing theme.tsx pattern)
1. tokens.ts: rename nothing. Change `palette` into `palettes = { warm: { light, dark }, volt: { light, dark } }`. Keep `export const palette = palettes.warm` so existing imports keep working.
2. Add `export type ThemeStyle = 'warm' | 'volt'`.
3. theme.tsx: add `style` and `setStyle` next to mode and setMode. Store it under a new key, `life-os.theme-style`, with the same rules as mode: apply first, persist as a side effect, and treat an unknown stored value as 'warm'. `colors` becomes `palettes[style][scheme]`.
4. Four new colour tokens, added to every palette so `Colors` stays one shape:
   - `heroStart` and `heroEnd`: the hero card background. Warm uses brandSubtle for both, a flat fill exactly like today.
   - `onHero`: hero title text. Warm uses textPrimary.
   - `onHeroSecondary`: hero body text. Warm uses textSecondary.
5. HeroCard: when heroStart !== heroEnd, draw a 135° linear gradient, otherwise a plain fill. expo-linear-gradient is not installed. Add it with `npx expo install expo-linear-gradient` so the version matches Expo 58, and check that it works on web.
6. Fonts (Volt only): headings (display, pageHeading, sectionHeading, cardHeading, metric) use Space Grotesk 600/700, and body text stays Inter. Expose this through the theme as `fonts`, not a second typography object. Load it the same way Inter is loaded, and keep the web font fix from 843f4ac working. If this is a large change, ship colours first and fonts in a later commit.
7. No component may branch on `style`; everything goes through tokens. The one exception is the active bottom-nav/sidebar icon, which gets a filled pill in Volt. Do that with a token, `navActiveFill`: 'transparent' for Warm.
8. Shadows: Volt light uses elevation.card with shadowColor #11140F and opacity 0.08. Volt dark has no shadow, the same as Warm dark.

## Volt token values
| Token | Volt light | Volt dark |
|---|---|---|
| backgroundPrimary | #F2F4EC | #0B0D0A |
| backgroundSecondary | #E6E9DD | #050605 |
| surfacePrimary | #FFFFFF | #151913 |
| surfaceSecondary | #ECEFE3 | #1E241B |
| surfaceElevated | #FFFFFF | #232A20 |
| textPrimary | #11140F | #F2F7EA |
| textSecondary | #4E5447 | #A9B39E |
| textMuted | #6B7163 | #7E8875 |
| borderPrimary | #D9DDCF | #273022 |
| brandPrimary | #11140F | #C6F432 |
| brandSecondary | #C6F432 | #8B7CFF |
| brandSubtle | #E9F8C2 | #1F2A12 |
| success | #2F7D32 | #7DDB6A |
| warning | #9A6400 | #FFC24B |
| danger | #C0392B | #FF7A6B |
| info | #2659C0 | #7EB2FF |
| onBrand | #C6F432 | #0B0D0A |
| heroStart | #11140F | #C6F432 |
| heroEnd | #26301A | #7FE07A |
| onHero | #F4FFE0 | #0B0D0A |
| onHeroSecondary | #C6F432 | #26301A |
| navActiveFill | #C6F432 | #8B7CFF |

In Volt light the main buttons are near-black with lime text. In Volt dark they are lime with black text.

## Contrast (WCAG 2.x, computed)
- Volt light on the background: textPrimary 16.7, textSecondary 7.1, textMuted 4.5, success 4.6, warning 4.5, danger 4.9, info 5.8. onBrand on brandPrimary 14.5. onHero on the hero gradient 13.3 to 17.9.
- Volt dark on the background: every text and status colour is 5.3 or higher. onBrand on brandPrimary 15.2. onHero on the hero gradient 11.9 to 15.2.
- Watch: textMuted on surfaceSecondary is 4.3 in both modes, below 4.5, so the existing rule still applies: small text uses textSecondary.
- brandSecondary lime on a light background is for fills and icons only, never text.

## Acceptance checks
- [ ] Settings shows Style (Warm / Volt) and Mode (System / Light / Dark); all four looks render with no reload.
- [ ] The choice survives an app restart on Android and web.
- [ ] Warm looks exactly as it does today; compare before and after screenshots.
- [ ] No component reads `style` directly, and no hex values appear outside tokens.ts.
- [ ] The HeroCard gradient shows on Android and web in Volt, and a flat fill in Warm.
- [ ] Smoke test: switch Style and Mode on Settings, and assert the background colour changes on Home.
- [ ] Screenshots in Volt light and Volt dark at 375 and 1440 px after each step.
