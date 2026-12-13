/**
 * Codex keeps itself current (server/services/agent-updates.ts): the owner (13 Dec) saw no GPT-6.3 Astra
 * in the model menu because his Codex CLI was 0.166.0; an old CLI never lists it. The updater's rules
 * against a fake world: no npm, no network, no CLI is run.
 */
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AgentUpdate, ModelInfo } from '@shared/protocol';
import { AgentUpdater, failure, sweepLeftovers, updatedWords, type AgentUpdateHost } from '../server/services/agent-updates';

const ASTRA: ModelInfo = { id: 'gpt-6.3-astra', name: 'GPT-6.3-Astra', isDefault: true, picker: true, persistent: true };
const SOL: ModelInfo = { id: 'gpt-6.2-sol', name: 'GPT-6.2-Sol', picker: true };

function world(over: Partial<AgentUpdateHost> & { version?: string; latestIs?: string } = {}) {
  let version = over.version ?? '0.166.0';
  const calls: string[] = [];
  const toasts: string[] = [];
  const host: AgentUpdateHost = {
    installed: async () => version,
    latest: async () => over.latestIs ?? '0.177.4',
    source: async () => 'npm',
    busy: () => false,
    release: async () => (calls.push('release'), true),
    install: async (v) => {
      calls.push(`install ${v}`);
      version = v;
      return { ok: true, output: '' };
    },
    forget: () => calls.push('forget'),
    models: async (fresh) => (fresh ? [ASTRA, SOL] : [SOL]),
    announce: () => calls.push('announce'),
    toast: (t) => toasts.push(t),
    auto: () => true,
    ...over,
  };
  const states: AgentUpdate[] = [];
  return { host, calls, toasts, states, emit: (s: AgentUpdate) => states.push(s) };
}

const updaters: AgentUpdater[] = [];
const make = (w: ReturnType<typeof world>, supported = true) => {
  const u = new AgentUpdater('codex', w.host, w.emit, { supported, command: 'npm install -g @openai/codex@latest', firstMs: 1e9 });
  updaters.push(u);
  return u;
};
afterEach(() => {
  while (updaters.length) updaters.pop()!.dispose();
  vi.useRealTimers();
});

describe('Codex kept current', () => {
  it('installs npm\'s newer version where it may, reads the models again and says what came with it', async () => {
    const w = world();
    const s = await make(w).run(false);
    expect(w.calls).toEqual(['release', 'install 0.177.4', 'forget', 'announce']);
    expect(s).toMatchObject({ status: 'updated', current: '0.177.4', latest: '0.177.4' });
    expect(w.toasts).toEqual(['Codex updated to 0.177.4. GPT-6.3 Astra is in the model menu.']);
    // Every state was told to the window, the work in between too.
    expect(w.states.map((x) => x.status)).toEqual(['checking', 'checking', 'updating', 'updated']);
  });

  it('never installs in a dev or standalone bridge, and asks nothing there', async () => {
    const latest = vi.fn(async () => '0.177.4');
    const w = world({ latest });
    const s = await make(w, false).run(true);
    expect(s.status).toBe('unsupported');
    expect(latest).not.toHaveBeenCalled();
    expect(w.calls).toEqual([]);
  });

  it('is up to date when the CLI is the newest', async () => {
    const w = world({ version: '0.177.4' });
    expect((await make(w).run(false)).status).toBe('idle');
    expect(w.calls).toEqual([]);
  });

  it('shows the command where the CLI is not npm\'s global package', async () => {
    const w = world({ source: async () => 'other' });
    const s = await make(w).run(true);
    expect(s).toMatchObject({ status: 'manual', latest: '0.177.4', command: 'npm install -g @openai/codex@latest' });
    expect(w.calls).toEqual([]);
  });

  it('waits while Codex works, and goes once the work ended', async () => {
    let busy = true;
    const w = world({ busy: () => busy });
    const u = make(w);
    expect((await u.run(false)).status).toBe('available');
    expect(w.calls).toEqual([]);
    busy = false;
    u.workChanged();
    await vi.waitFor(() => expect(u.state.status).toBe('updated'));
  });

  it('with the switch off, waits for "Update now"', async () => {
    const w = world({ auto: () => false });
    const u = make(w);
    expect((await u.run(false)).status).toBe('available');
    expect((await u.run(true)).status).toBe('updated');
  });

  it('believes nothing half done: a locked binary says why and tries again in 30 minutes, without a toast', async () => {
    const w = world({ install: async () => ({ ok: false, output: 'npm error code EBUSY\nnpm error syscall rename' }) });
    const before = Date.now();
    const s = await make(w).run(false);
    expect(s.status).toBe('error');
    expect(s.current).toBe('0.166.0');
    expect(s.error).toBe('Codex is running elsewhere (a terminal or another app). Sable tries again in 30 minutes.');
    expect(s.retryAt! - before).toBeGreaterThanOrEqual(30 * 60_000 - 50);
    expect(w.toasts).toEqual([]);
  });

  it('an install whose CLI then says another version is no update', async () => {
    const w = world({ install: async () => ({ ok: true, output: '' }) });
    const s = await make(w).run(false);
    expect(s.status).toBe('error');
    expect(s.retryAt! - Date.now()).toBeGreaterThan(60 * 60_000);
  });

  it('words', () => {
    expect(failure('npm ERR! code ENOTFOUND').text).toBe('npm could not be reached.');
    expect(failure('EPERM: operation not permitted, unlink codex.exe').locked).toBe(true);
    expect(updatedWords('Codex', '0.177.4', [SOL], [SOL])).toBe('Codex updated to 0.177.4.');
  });
});

describe("what a locked install left behind", () => {
  it('removes the .codex-* folders npm could not delete, never through a link, at most a few a look', async () => {
    const base = mkdtempSync(path.join(process.env.TEMP ?? process.env.TMP ?? '.', 'codex-leftovers-'));
    try {
      const openai = path.join(base, 'node_modules', '@openai');
      const outside = path.join(base, 'outside');
      mkdirSync(path.join(openai, 'codex', 'bin'), { recursive: true });
      mkdirSync(outside, { recursive: true });
      writeFileSync(path.join(outside, 'keep.txt'), 'mine');
      for (const n of ['.codex-a1B2c3', '.codex-d4E5f6', '.codex-g7H8i9', '.codex-j0K1l2']) {
        mkdirSync(path.join(openai, n, 'vendor'), { recursive: true });
        writeFileSync(path.join(openai, n, 'vendor', 'codex.exe'), 'x');
      }
      // A leftover-looking link (a junction on Windows) to a folder elsewhere, and one inside a leftover.
      symlinkSync(outside, path.join(openai, '.codex-linked'), 'junction');
      symlinkSync(outside, path.join(openai, '.codex-a1B2c3', 'link'), 'junction');
      expect(await sweepLeftovers(openai, 3)).toBe(3);
      expect(await sweepLeftovers(openai, 3)).toBe(1);
      // The real package, the link and what it points to are untouched.
      expect(existsSync(path.join(openai, 'codex', 'bin'))).toBe(true);
      expect(existsSync(path.join(openai, '.codex-linked'))).toBe(true);
      expect(existsSync(path.join(outside, 'keep.txt'))).toBe(true);
      expect(await sweepLeftovers(openai, 3)).toBe(0);
      // A folder that is itself a link is never swept.
      const linkedRoot = path.join(base, 'linked-openai');
      symlinkSync(openai, linkedRoot, 'junction');
      expect(await sweepLeftovers(linkedRoot)).toBe(0);
    } finally {
      rmSync(base, { recursive: true, force: true, maxRetries: 3 });
    }
  });

  it('a look sweeps first, also when there is nothing to install', async () => {
    const sweep = vi.fn(async () => 1);
    const w = world({ version: '0.177.4', sweep });
    await make(w).run(false);
    expect(sweep).toHaveBeenCalledTimes(1);
  });
});
