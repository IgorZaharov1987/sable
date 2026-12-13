import { memo, useEffect, useRef } from 'react';
import { Icon, playIcons } from '@/icons';
import { isMac } from '@/lib/format';
import { reducedMotion } from '@/lib/motion';
import { Tip } from '@/ui';
import { persistentKeys } from './effort-track';

/**
 * Persistent on the bar (Codex's `persistent` reasoning effort: the model keeps working on one task
 * for hours). A mode, not a level: a switch of its own, nearest the phrase, where the chat's model
 * offers it (shared/effort.ts `persistentOffered`). One skin at every width, its mark alone, never a
 * word: off a bare round chip (no fill, no edge) with the infinity in the level word's tone; on the
 * hover fill held and the hairline a step up (`--press-down`), the mark ivory: a control that is on,
 * as every flat control is (composer.css `.pz`). The phrase says the rest: while it is on it reads
 * "GPT-6.3 Astra · Persistent", the level word rolled to Persistent on the reel's clock (Phrase.tsx),
 * and the effort is fixed. A click, Alt+P from anywhere in the composer, its key in the panel, or
 * `/persistent`: one switch, four ways.
 */
export const PersistentChip = memo(function PersistentChip({ on, onToggle, late }: { on: boolean; onToggle: (on: boolean) => void; late?: boolean }) {
  const chip = useRef<HTMLButtonElement>(null);
  const pressed = useRef(false);
  const first = useRef(true);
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
  return (
    <Tip label="Persistent" keys={persistentKeys(isMac)} side="top">
      <button
        ref={chip}
        type="button"
        className="tb-chip pz"
        data-on={on || undefined}
        data-late={late || undefined}
        aria-label="Persistent"
        aria-pressed={on}
        aria-keyshortcuts={`${isMac ? 'Meta+Alt' : 'Alt'}+P`}
        onClick={() => {
          pressed.current = true;
          onToggle(!on);
        }}
      >
        <Icon name="persistent" size={14} />
      </button>
    </Tip>
  );
});
