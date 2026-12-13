import type { BackdropConfig } from '@shared/protocol';

/**
 * The chat's ground (`<Backdrop surface="ground">`): the person's backdrop across a chat's whole stage. A
 * pattern keeps its light off the reading column; a picture is one even picture (`GROUND_IMAGE_LEVEL`).
 * Pure numbers, shared by the field's look, the stylesheet (`session.css`, the screen's mask) and the tests.
 */

/** The reading column's width: the `--column` token (styles/tokens.css). */
export const READING_COLUMN = 760;
/** The air the column's text keeps on each side before any light begins. */
export const GROUND_AIR = 12;
/** Over how many pixels the light comes up beside the column. */
export const GROUND_FEATHER = 110;

/** The column's foot: the lowest part of the stage, where the dock stands and nothing is read. */
export const GROUND_FOOT = 180;
/**
 * How much of the light the column takes: nearly all of it where text is read (what is left is tone,
 * `Field.levelsAt`, never single cells), and far less in its foot, so the light gathers under the
 * composer on every stage, also one with no room beside the column (the side panel open, a tablet).
 */
export const GROUND_DEPTH = 0.82;
export const GROUND_FOOT_DEPTH = 0.18;

/**
 * A stage with no room beside the column (the side panel open, a tablet) has only what the column
 * lets through: more of the tone there, and a taller foot that takes nothing, so the stage has a
 * field of its own, a glow that rises from under the composer, never a row of cells alone.
 * The foot is 180 px, the roomy stage's (240 until round 8 put the light behind the composer's
 * placeholder); at 420 the default's light (since the low end was lifted) stood under the last
 * lines above the composer at 12.3:1 for mint (tests/ground-contrast.test.ts holds 14:1).
 */
export const GROUND_NARROW_FOOT = 180;
/** How far into the feather a stage must reach on each side before the ground counts it as having room (a pattern's 88 of 110). */
export const GROUND_NARROW_SHARE = 0.8;
export const GROUND_NARROW = READING_COLUMN + 2 * (GROUND_AIR + GROUND_NARROW_SHARE * GROUND_FEATHER);
export const GROUND_COLUMN_NARROW: readonly [number, number, number, number, number] = [READING_COLUMN + 2 * GROUND_AIR, GROUND_FEATHER, 0.72, GROUND_NARROW_FOOT, 0];

/** `DitherField`'s `column`: width, feather, how much of the light the column takes, and its foot. */
export const GROUND_COLUMN: readonly [number, number, number, number, number] = [READING_COLUMN + 2 * GROUND_AIR, GROUND_FEATHER, GROUND_DEPTH, GROUND_FOOT, GROUND_FOOT_DEPTH];

/**
 * A picture in a chat is one even picture across the whole stage (the owner, 13 Dec: "the middle goes dark and
 * blurred"): no column, no feather, no blur, no darker foot, the same light behind the text as beside it, in every
 * style. Only the top bar keeps its ink (session.css). It stands at this share of home's light at the same Amount (the
 * flanks' level before, so the picture beside the text is as it was), up to `GROUND_IMAGE_AMOUNT`; the words over it are
 * lifted to keep their contrast (timeline.css `:root[data-picture] .tl-content`, tests/picture-atmosphere.test.ts).
 */
export const GROUND_IMAGE_LEVEL = 0.5;
/**
 * The most of home's Amount a chat's picture takes (`groundAmount`): past it the picture in a chat is no stronger.
 * Measured with cook/harness/c3.mjs at 1440 x 900 and 1920 x 1080 over a bright, busy picture in its own colours (a
 * white sun and clouds behind the reading column), the brightest 0.5% of 6 px squares behind the text: 37 of 255 at
 * Amount 2, 38 at 8, 40 at 30, 43 at 100 with the light held at 8's (and 57 at 30, 129 at 100 without a cap, where
 * body text read at 3.5:1). At 38 to 40 body text reads at 13:1, the secondary words at 7:1, the tertiary at 4.6:1.
 */
export const GROUND_IMAGE_AMOUNT = 8;
/**
 * A picture in the Halftone style shows its light in fewer, brighter dots: in a chat it stands at this share of the
 * canvas's opacity, so its dots' cores behind the text are no brighter than another style's light (51 to 64 of 255
 * at the owner's settings, against 36 to 40 for Soft and Dither).
 */
export const GROUND_IMAGE_HALFTONE = 0.55;

/**
 * The ground for a reading column of another width than the token's default (a tablet's is 600 px,
 * `web.css`): the same air, feather, depth and foot round the column the text really has. A pattern's
 * only: a picture has no column (`GROUND_IMAGE_LEVEL`).
 */
export function groundColumn(column: number, narrow: boolean): readonly [number, number, number, number, number] {
  const base = narrow ? GROUND_COLUMN_NARROW : GROUND_COLUMN;
  return column === READING_COLUMN ? base : [column + 2 * GROUND_AIR, base[1], base[2], base[3], base[4]];
}

/**
 * A chat's picture in the Dither style keeps more of its colour than its light leaves it (`Look.imageLift`, a tinted
 * picture only: at a chat's level a tinted ink painting was a grey khaki), and its darkest light is fine tone
 * (`Look.imageTone`, 255 levels: at 32 it was a regular dot screen of 8 / 255 steps). The Settings miniature
 * draws it as a chat does; home as it always did.
 */
export const GROUND_IMAGE_LIFT = 2;
export const GROUND_IMAGE_TONE = 255;
/**
 * The share of the dither's step each cell of a chat's picture keeps over its fine tone (`Look.imageDither`), over
 * the whole stage alike: the Dither style's cells, at a contrast that stays under the words. At the full step the
 * cells behind a line of text stood a whole dither step apart (r01, a critic: list numbers, a blockquote's rule and
 * inline code shimmered against the dots).
 */
export const GROUND_IMAGE_DITHER = 0.4;

/**
 * The stage width under which the ground has no room beside the column. A narrower column (a tablet's)
 * does not lower it: the feather needs its room too, and a tablet held level, 885 px of stage, had
 * two thin dim strips beside a dark column in place of the glow under the composer. A pattern's only.
 */
export const groundNarrow = (column: number) => Math.max(column, READING_COLUMN) + 2 * (GROUND_AIR + GROUND_NARROW_SHARE * GROUND_FEATHER);

/**
 * A picture's cells, in CSS pixels, at the default Detail (`backdropCell` of `DEFAULT_BACKDROP.detail`):
 * tone, fine enough to be a picture. The person's Detail sets them, finer or coarser round this.
 */
export const GROUND_IMAGE_CELL = 4;
/** Home shows this share of a picture's height from its top (`Look.imageTop`): its horizon stands under the card, not behind it. */
export const HOME_IMAGE_TOP = 0.86;
/**
 * A still picture is drawn once at rest (it follows no pointer, on home either), so it may have many
 * cells; with a moving effect over it, it keeps the pattern's. What does draw it again: a beat (a
 * send, a turn's end), and in a chat the bloom under a short conversation, which draws only its own
 * rows again (`Field.bloomSpan`).
 */
export const GROUND_IMAGE_CELLS = 160000;

/** The Sessions amount at which the ground is as strong as home at the same Amount (the default's). */
export const GROUND_REFERENCE = 16;

/** The ground against home at the same Amount: the same. The column keeps it off the text, so the margins need no second dimming. */
export const GROUND_CALM = 1;

/**
 * The ground's strength on home's scale: home's Amount, dimmed by a
 * Sessions amount under the default's, so one slider takes the band and the ground down together.
 * Nothing at Sessions 0; never stronger than home; a picture never past `GROUND_IMAGE_AMOUNT`.
 */
export function groundAmount(cfg: Pick<BackdropConfig, 'amount' | 'sessionAmount'>, picture = false): number {
  const a = cfg.amount * GROUND_CALM * Math.min(1, Math.max(0, cfg.sessionAmount) / GROUND_REFERENCE);
  return picture ? Math.min(a, GROUND_IMAGE_AMOUNT) : a;
}

/** What is left of the ground's opacity while the chat waits on the person (the band turns amber then). */
export const GROUND_WAITING = 0.6;
/**
 * A waiting pattern's band where nothing is read (field.ts `Look.clear`): fewer cells are lit
 * (`GROUND_WAITING` on the gain) and those beside the column and deep in its foot are clearer, so the
 * band reads as `--amber` at a calm strength. At the pattern's own light alone its peak was an olive
 * brown; the canvas at 1.5 times its opacity (round 7) was as clear, but lifted the cells behind the
 * text as much and took the last line above the composer under 14:1 (tests/ground-contrast.test.ts).
 */
export const GROUND_WAITING_CLEAR = 0.6;

/**
 * The faint field over the rest of a chat's stage (field.ts Look.upper): outside the reading column the
 * upper stage carries this share of the pattern's light, about a third of the band's under the dock, so
 * a chat is never a sheet of flat ink above a lit foot (round 8). Behind the text only a share of it, as tone
 * (field.ts `UPPER_IN`; tests/ground-contrast.test.ts holds 14:1 with it). While the chat waits on the person
 * the waiting tone keeps to the band's shape alone: faint light in its crisp amber cells was loose specks over the stage.
 * Round 10 chose 0.46 of 0.46 and 0.62 (cook stills r10 strength-sheet): at 0.62 the flanks of a wide stage stood as a
 * lit frame round a column of flat ink. Round 11 lets the field into the column too (one atmosphere), so the frame is
 * gone at any strength, and at 0.46 the wide flanks read as dark as the column: 0.58 carried them at a visible,
 * calm level. Round 13 (the r20 critic: smudged glows in the gutters, the light off the column under a short
 * answer): 0.32, in evener patches (field.ts `UPPER_PATCH`, `FLANK_PATCH`), so the gutters are a quiet, even
 * tone and the band under the dock carries the light.
 * Round 16 (the r27 critic: a darker pillar behind the column at 1920 between lit gutters): 0.24, of which the column
 * keeps four fifths (field.ts `UPPER_IN`), so the faint field is one quiet tone across the stage, not two gutters.
 */
export const GROUND_UPPER = 0.24;
export const GROUND_UPPER_WAITING = 0;

/** The Settings miniature: its reading column and the feather beyond it, as shares of its stage's width. */
export const MINI_COLUMN = 0.64;
export const MINI_FEATHER = 0.11;

/** A ground at rest drifts slower than home: it stands beside text. While the chat's turn runs it drifts as home does while anything works. */
export const GROUND_PACE = 0.6;
export const GROUND_PACE_WORKING = 1.45;

/** How far the ground opens the person's Reach toward the whole stage. */
export const GROUND_OPEN = 0.88;

/**
 * The ground's reach (0..100): home keeps its light off the middle with a short reach, which the
 * reading column does here by itself, so the light may stand further round the stage. The focus stays
 * the person's: the light still gathers where it does on home. A picture reaches the whole stage evenly (the
 * owner, 6 and 13 Dec): the person's Reach darkened it toward the stage's sides and foot (with Reach 70, half
 * its light in the lower corners, where the field's floor then took the dark of an ink picture to black). On
 * home the Reach stays the person's.
 */
export function groundReach(reach: number, picture = false): number {
  return picture ? 100 : reach + (100 - reach) * GROUND_OPEN;
}

/**
 * The band's canvas is this share of the window's height (`64vh` in session.css) and the ground's is
 * the whole of it, both on the stage's lower edge. A pattern's ground takes the band's cell and starts
 * its rows on the band's lines (`DitherField` `under`, `overLayout` in field.ts): one grid on the stage
 * at every window size and Detail. With a cap of its own the two came apart (7 px beside 8 at
 * 1920 x 1080 with the default Detail).
 */
export const GROUND_BAND = 0.64;

/**
 * The most cells of a ground that is not laid over the band: a picture with a moving effect, and the
 * Settings miniature. Behind the column they are evaluated like the rest (only a column that takes
 * all of the light, depth 1, is skipped).
 */
export const GROUND_CELLS = 44000;
