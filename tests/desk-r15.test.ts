import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BAND_REACH, WAIT_REACH, WAIT_STEPS } from '../src/art/field';
import { GROUND_IMAGE_DITHER, GROUND_IMAGE_LIFT, GROUND_IMAGE_TONE } from '../src/art/ground';

/**
 * Desk round 15 (`cook/briefs/desk-r15.md`, the r24 critic): the owner's picture in a chat, the waiting band, "Show
 * all" on a plan, and the band's lower corners.
 */
const read = (p: string) => readFileSync(p, 'utf8');

describe('the owner’s picture in a chat (Dither style)', () => {
  // Round 15 made it one wide wash behind the text; since C3 (13 Dec) a chat's picture has no wash and no column at all.
  it('has no wash: one even picture, its colour kept and fine tone in its darkest light, the miniature the same', () => {
    const ground = read('src/art/ground.ts');
    expect(ground).not.toContain('pictureWash');
    expect(ground).not.toContain('PICTURE_WASH');
    expect(GROUND_IMAGE_LIFT).toBeGreaterThan(1);
    expect(GROUND_IMAGE_TONE).toBe(255);
    // C3 round 2: each cell keeps a share of its step over the tone, over the whole stage alike. Measured behind the
    // column (cook/harness/c3.mjs, the owner's picture at 1440): a line's spread 5.95 at the whole step, 4.22 at 0.4
    // (Soft, the picture itself: 4.15); the grain between neighbours 2.93 and 1.31 (Soft 0.91). Still cells, never tone.
    expect(GROUND_IMAGE_DITHER).toBeGreaterThan(0.25);
    expect(GROUND_IMAGE_DITHER).toBeLessThan(0.6);
    const src = read('src/art/Backdrop.tsx');
    expect(src).toContain("{...(tonal ? { imageTone: GROUND_IMAGE_TONE, imageDither: GROUND_IMAGE_DITHER, ...(cfg.colour !== 'image' ? { imageLift: GROUND_IMAGE_LIFT } : null) } : null)}");
    // Home's field draws it as it always did.
    const home = src.slice(src.indexOf('const homePicture'));
    expect(home).not.toContain('imageLift');
    expect(home).not.toContain('imageTone');
  });
});

describe('the band behind the dock', () => {
  it('falls off toward the stage’s sides, waiting more so: its corners are dim, its middle carries it', () => {
    // At 1440 x 900 the stage's side stands 0.2 canvas heights past the column's edge.
    const side = (reach: number) => 1 / (1 + (0.2 / reach) ** 2);
    expect(side(BAND_REACH)).toBeLessThan(0.4);
    expect(side(BAND_REACH * WAIT_REACH)).toBeLessThan(0.2);
    expect(WAIT_STEPS).toBeGreaterThan(0.4);
  });
});

describe('"Show all" on a plan', () => {
  it('stands in a row of the well’s own ink under the fade, never on a faded line', () => {
    const css = read('src/features/prompts/prompts.css');
    const at = css.indexOf('.pc-plan > .pc-fade[data-row]');
    expect(at).toBeGreaterThan(0);
    const rule = css.slice(at, css.indexOf('}', at));
    // Solid in the well’s lowest 32 px at least (more where a line would be cut, desk-r19.test.ts): the 22 px button,
    // 3 px over the edge, and its air stand on ink, under a 38 px fade.
    expect(rule).toContain('height: calc(var(--pc-row, 32px) + 38px)');
    expect(rule).toMatch(/#000\) 38px\)/);
    expect(read('src/features/prompts/PermissionCard.tsx')).toContain('data-row={(expand && more && !whole) || undefined}');
  });
});
