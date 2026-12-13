import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Field, SPOT_PICTURE_FLOOR, type Look } from '../src/art/field';
import { GROUND_COLUMN, GROUND_IMAGE_AMOUNT, GROUND_IMAGE_HALFTONE, GROUND_IMAGE_LEVEL, groundAmount } from '../src/art/ground';

/**
 * A picture in a chat is one even picture across the stage (C3, the owner, 13 Dec: "the middle goes dark and
 * blurred"): no column, no feather, no blur behind the text, no darker foot, in every style (its edges:
 * tests/picture-edges.test.ts). Body text over it is full ivory and the secondary words step up, so they keep their
 * contrast at the brightest spot a picture can put behind them. Home over a picture keeps its Reach but never goes
 * to black at an edge; the sheet's rim is drawn over the picture as a light hairline. (The fades' whole-line covers:
 * tests/whole-edges.test.ts; the markdown tones through the cascade: picture-md-cascade.test.ts.)
 */

/** The grey the fake picture is drawn in (0..255). */
const grey = 90;
class FakeCanvas {
  constructor(public width: number, public height: number) {}
  getContext() {
    return {
      imageSmoothingQuality: 'low',
      drawImage() {},
      // One even grey: whatever the field draws darker or lighter is the field's, not the picture's.
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(grey) }),
    };
  }
}
const had = (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas;
beforeAll(() => {
  (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = FakeCanvas;
});
afterAll(() => {
  (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = had;
});
const picture = { width: 1600, height: 900 } as unknown as CanvasImageSource & { width: number; height: number };
const out = new Float32Array(4);
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

describe('a chat’s picture is one even picture', () => {
  it('is given no column, no bloom and one even light; the Settings miniature the same', () => {
    const src = read('src/art/Backdrop.tsx');
    expect(src).toContain('const col = wantsImage ? null : (column ?? groundColumn(reading, narrow));');
    expect(src).toContain('even={wantsImage}');
    expect(src).toContain('bloom={wantsImage ? null : bloom}');
    expect(src).not.toContain('imageSides');
    // Nothing of the old column is left for a picture: no blurred brightness, no evened sides, no feather.
    const field = read('src/art/field.ts');
    expect(field).not.toContain('soft?: Float32Array');
    expect(field).not.toContain('sideGains');
    const ground = read('src/art/ground.ts');
    for (const gone of ['GROUND_IMAGE_DEPTH', 'GROUND_IMAGE_FEATHER', 'GROUND_COLUMN_IMAGE', 'pictureFeather', 'GROUND_IMAGE_BLOOM']) expect(ground).not.toContain(gone);
    expect(read('src/features/session/SessionView.tsx')).not.toContain('--picture-feather');
  });

  it('lights the middle of the stage as it lights the flanks, also behind the composer', () => {
    const W = 1440;
    const H = 900;
    const aspect = W / H;
    const look: Look = { variant: 'streaks', palette: 'mint', focus: [0.5, 0.5], gain: 0.4, speed: 0, seed: 3.7, full: true, react: 0, spot: [0.5, 0.5, 1], imageColour: true, even: true };
    const f = new Field(look);
    f.setImage(picture);
    for (let t = 0; t <= 3000; t += 50) f.step(look, t, aspect);
    const at = (x0: number, x1: number, y0: number, y1: number) => {
      let s = 0;
      let n = 0;
      for (let i = 0; i <= 16; i++)
        for (let j = 0; j <= 30; j++) {
          f.shade(x0 + ((x1 - x0) * i) / 16, y0 + ((y1 - y0) * j) / 30, out);
          s += out[3];
          n++;
        }
      return s / n;
    };
    const middle = at(aspect / 2 - 0.2, aspect / 2 + 0.2, 0.1, 0.8);
    const flank = at(0.2, 0.4, 0.1, 0.8);
    const foot = at(aspect / 2 - 0.2, aspect / 2 + 0.2, 0.85, 1);
    expect(middle).toBeGreaterThan(0.05);
    expect(middle / flank).toBeGreaterThan(0.95);
    expect(middle / flank).toBeLessThan(1.05);
    expect(foot / middle).toBeGreaterThan(0.95);
  });

  it('takes no more of home’s Amount than the words over it allow; Halftone’s dots a step quieter', () => {
    // Measured (cook/harness/c3.mjs, cook/stills/c3): the brightest 0.5% behind the text stood at 37 to 41 of 255 at
    // Amount 2 and 8; at 30 it was 57 and at 100 it was 129 before the hold, 40 with it.
    expect(GROUND_IMAGE_AMOUNT).toBeLessThanOrEqual(8);
    expect(groundAmount({ amount: 100, sessionAmount: 100 }, true)).toBe(GROUND_IMAGE_AMOUNT);
    expect(groundAmount({ amount: 2, sessionAmount: 100 }, true)).toBe(2);
    // A pattern is not held: its column keeps the text on ink (tests/ground-contrast.test.ts).
    expect(groundAmount({ amount: 100, sessionAmount: 100 })).toBe(100);
    // The flanks' level of 0.3.23, now the whole stage's.
    expect(GROUND_IMAGE_LEVEL).toBeLessThanOrEqual(0.5);
    expect(GROUND_IMAGE_HALFTONE).toBeLessThan(0.7);
    expect(read('src/art/Backdrop.tsx')).toContain("opacity: cfg.style === 'halftone' ? opacity * GROUND_IMAGE_HALFTONE : opacity");
  });
});

describe('the text keeps its contrast over the picture', () => {
  const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const L = ([r, g, b]: number[]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const contrast = (fg: number, bg: number) => (fg + 0.05) / (bg + 0.05);
  const tokens = read('src/styles/tokens.css');
  const hex = (name: string) => {
    const h = new RegExp(`${name}: #([0-9a-f]{6});`).exec(tokens)![1];
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  };
  /** A `color-mix(in srgb, var(--a) p%, var(--b))` token, mixed as the browser mixes it (srgb, by channel). */
  const mixed = (name: string) => {
    const m = new RegExp(`${name}: color-mix\\(in srgb, var\\((--[\\w-]+)\\) (\\d+)%, var\\((--[\\w-]+)\\)\\);`).exec(tokens)!;
    const a = hex(m[1]);
    const b = hex(m[3]);
    const p = Number(m[2]) / 100;
    return a.map((v, i) => v * p + b[i] * (1 - p));
  };
  /**
   * The brightest ground a picture puts behind the text, measured in the page (cook/harness/c3.mjs: the 99.5th
   * percentile of 6 px squares behind the reading column with the conversation hidden): 41 of 255, a white sun and
   * clouds in the Dither style at the held Amount, 1440 x 900 and 1920 x 1080. The owner's picture: 36 to 38.
   */
  const BRIGHTEST = L([41, 41, 41]);

  it('body text reads at 12.5:1 or better, the secondary words at 7:1 (AAA), the tertiary at 4.5:1 (AA)', () => {
    // 0.3.4's floors (15.7, 8.7 and 4.5) were taken over a near-black column, the dark middle the owner turned down;
    // body text is full ivory already, so over the even picture the floors are reading ones: AA for the tertiary
    // words, AAA for the secondary, body text well past AAA.
    expect(contrast(L(hex('--text')), BRIGHTEST)).toBeGreaterThanOrEqual(12.5);
    expect(contrast(L(mixed('--text-2-lift')), BRIGHTEST)).toBeGreaterThanOrEqual(7);
    expect(contrast(L(mixed('--text-3-lift')), BRIGHTEST)).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps three tones: each lift a step under the next tone up, over its own tone', () => {
    const t2 = L(mixed('--text-2-lift'));
    const t3 = L(mixed('--text-3-lift'));
    expect(t3).toBeGreaterThan(L(hex('--text-3')));
    expect(t3).toBeLessThan(L(hex('--text-2')));
    expect(t2).toBeGreaterThan(L(hex('--text-2')));
    expect(t2).toBeLessThan(L(hex('--text')));
    // Apart enough to read as two tones (relative luminance at least 1.4 times).
    expect(t2 / t3).toBeGreaterThan(1.4);
  });
});

describe('home over a picture and the sheet’s rim', () => {
  it('a picture under home’s Reach keeps at least a share of its light at the stage’s far edge', () => {
    const W = 1440;
    const H = 900;
    const aspect = W / H;
    const base: Look = { variant: 'streaks', palette: 'mint', focus: [0.5, 0.5], gain: 1, speed: 0, seed: 3.7, full: true, react: 0, imageColour: true, spot: null };
    const lit = (spot: Look['spot']) => {
      const l = { ...base, spot };
      const f = new Field(l);
      f.setImage(picture);
      for (let t = 0; t <= 3000; t += 50) f.step(l, t, aspect);
      let s = 0;
      for (let j = 0; j <= 40; j++) {
        f.shade(0.01, 0.2 + (0.6 * j) / 40, out);
        s += out[3];
      }
      return s;
    };
    // The owner's focus (far right) and a short Reach: the left edge is far past the spot.
    const far = lit([0.858, 0.542, 0.3]);
    const even = lit(null);
    // The floor is on the light before the field's own floor and curve: what shows is 0.38 of the picture there
    // (at the owner's Reach and focus home's left edge was at 13 of 255, black, before the floor).
    expect(SPOT_PICTURE_FLOOR).toBeGreaterThanOrEqual(0.4);
    expect(far).toBeGreaterThan(even * 0.3);
  });

  it('draws the sheet’s rim over a picture as a light hairline, the lower corners too', () => {
    const css = readFileSync(new URL('../src/app/app.css', import.meta.url), 'utf8');
    expect(css).toMatch(/:root\[data-picture\] \.stage \{\s*background-clip: padding-box;\s*border-color: var\(--rim-light\);/);
    expect(css).toMatch(/:root\[data-picture\] \.stage::before,\s*:root\[data-picture\] \.stage::after \{\s*border-color:/);
  });

  it('a pattern’s light beside a chat’s column is the same on both sides (the wide flanks leaned right)', () => {
    // A 1920 x 1080 window: the field over both flanks of the column, mirrored, over several seeds.
    const W = 1920;
    const H = 1080;
    const aspect = W / H;
    const col = GROUND_COLUMN;
    let left = 0;
    let right = 0;
    for (const seed of [1.3, 2.9, 3.7, 5.1, 7.7, 9.2]) {
      const look: Look = { variant: 'streaks', palette: 'mint', focus: [0.5, 0.5], gain: 1, speed: 0, seed, full: true, react: 0, spot: null, upper: 0.58, column: [col[0] / 2 / H, col[1] / H, col[2], col[3] / H, col[4]] };
      const f = new Field(look);
      for (let t = 0; t <= 1000; t += 50) f.step(look, t, aspect);
      for (let i = 0; i <= 10; i++)
        for (let j = 0; j <= 20; j++) {
          const dx = 0.05 + (0.35 * i) / 10;
          const y = 0.15 + (0.45 * j) / 20;
          f.shade(dx, y, out);
          left += out[3];
          f.shade(aspect - dx, y, out);
          right += out[3];
        }
    }
    expect(right / left).toBeGreaterThan(0.85);
    expect(right / left).toBeLessThan(1.15);
  });
});
