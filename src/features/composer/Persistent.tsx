import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon, playIcons } from '@/icons';
import { isMac } from '@/lib/format';
import { reducedMotion } from '@/lib/motion';
import { Tip } from '@/ui';
import { Chip, type ChipPart } from './Chip';
import { persistentKeys } from './effort-track';

/**
 * Persistent on the bar (Codex's `persistent` reasoning effort: the model keeps working on one task
 * for hours). A mode, not a level: a switch of its own beside the phrase, nearest it, where the chat's
 * model offers it (shared/effort.ts `persistentOffered`). Its look is ultracode's (composer.css `.ux`):
 * - Off: its mark alone, the infinity, a bare round chip of 28 in the level word's tone.
 * - On: a chip that is on, the mark ivory and the word "Persistent" after it. While it is on the effort
 *   is fixed: the phrase drops its level word (Phrase.tsx) and the panel's slider row is the quiet
 *   disabled track, so nothing on the bar moves but the two chips on Chip.tsx's one clock.
 * A narrow pane keeps the mark alone, as it does ultracode's. A click, Alt+P from anywhere in the
 * composer, its key beside the effort slider in the panel, or `/persistent`: one switch, four ways.
 */
export const PersistentChip = memo(function PersistentChip({ on, onToggle, late }: { on: boolean; onToggle: (on: boolean) => void; late?: boolean }) {
  // A chip that joins a bar already standing (a model that offers it picked only now) comes in once.
  const [cameLate] = useState(!!late);
  // The word rolls the way the switch went, only in the render that switches it.
  const was = useRef(on);
  const roll = was.current === on ? undefined : on ? 'up' : 'down';
  useLayoutEffect(() => {
    was.current = on;
  });
  const chip = useRef<HTMLButtonElement>(null);
  const pressed = useRef(false);
  const first = useRef(true);
  // Turning off, the chip closes as it opened: its hairline stays while its far end comes home with
  // the mark riding on it (composer.css `data-closing`, as ultracode's).
  const wasOn = useRef(on);
  useLayoutEffect(() => {
    const el = chip.current;
    const closing = wasOn.current && !on;
    wasOn.current = on;
    if (!el || !closing || reducedMotion()) return;
    el.setAttribute('data-closing', '');
    const t = window.setTimeout(() => el.removeAttribute('data-closing'), CLOSE_MS);
    return () => {
      window.clearTimeout(t);
      el.removeAttribute('data-closing');
    };
  }, [on]);
  // Turned on from elsewhere (the key, the panel, `/persistent`): the mark draws its loop once, as it
  // does under the pointer (icons/animated). Pressed here, it already has.
  useEffect(() => {
    const own = pressed.current;
    pressed.current = false;
    if (first.current) {
      first.current = false;
      return;
    }
    if (on && !own && chip.current && !reducedMotion()) playIcons(chip.current);
  }, [on]);
  const parts: ChipPart[] = [{ k: 'mark', className: 'ux-mark', node: <Icon name="persistent" size={14} /> }];
  if (on) parts.push({ k: 'word', className: 'ux-word', node: 'Persistent' });
  return (
    <Tip label="Persistent" keys={persistentKeys(isMac)} side="top">
      <Chip
        ref={chip}
        className="tb-chip ux pz"
        anchor="right"
        data-on={on || undefined}
        data-roll={roll}
        // Switched in this render: the phrase beside it drops or takes back its level in the same
        // commit, and the two glide on one clock (Chip.tsx `PAIR`).
        data-pair={roll ? (on ? 'on' : 'off') : undefined}
        data-late={cameLate || undefined}
        aria-label="Persistent"
        aria-pressed={on}
        aria-keyshortcuts={`${isMac ? 'Meta+Alt' : 'Alt'}+P`}
        parts={parts}
        onClick={() => {
          pressed.current = true;
          onToggle(!on);
        }}
      />
    </Tip>
  );
});

/** How long the closing chip keeps its hairline: until its end is home (as ultracode's). */
const CLOSE_MS = 180;

