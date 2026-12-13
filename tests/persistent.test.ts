/**
 * Persistent (the owner, 13 Dec: "neuer persistent reasoning mode, designe alles passend"). Codex
 * 0.177.3 and later list `persistent` among GPT-6.3 Astra's reasoning efforts: the model keeps working
 * on one task for hours. In Sable it is a mode of the chat (`SessionMeta.persistent`), never a level of
 * the scale: offered where the chat's model lists it, sent as the effort while it is on, the chosen
 * level untouched meanwhile, and turned off by a model change that loses it. The model list is a real
 * `model/list` answer of Codex 0.177.4 with an empty CODEX_HOME (its bundled catalog, no sign-in).
 * Fake agents only: Codex's app-server is replaced; no real turns.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BridgeEvent, Capabilities } from '@shared/protocol';
import { effortSent, persistentOffered, PERSISTENT_EFFORT } from '@shared/effort';
import { App } from '../server/app';
import { CodexProvider } from '../server/providers/codex';
import { CodexRpc } from '../server/providers/codex-rpc';
import { mapModel } from '../server/providers/codex-map';
import type { Model } from '../server/providers/codex-types';
import { MODELS as DEMO_MODELS } from '../server/providers/demo-catalog';
import { navigate, type Shape } from '../src/features/composer/panel-nav';
import { persistentChord } from '../src/features/composer/effort-track';
import { modelName, visibleModels } from '../src/lib/models';

const fixture = JSON.parse(readFileSync(path.join(__dirname, 'fixtures', 'codex-model-list-0.177.4.json'), 'utf8')) as { data: Model[] };
const listed = fixture.data.map(mapModel);
const byId = (id: string) => listed.find((m) => m.id === id)!;

describe("Codex 0.177.4's model list", () => {
  it('reads Persistent as a mode of GPT-6.3 Astra, never as a level', () => {
    const astra = byId('gpt-6.3-astra');
    expect(astra.persistent).toBe(true);
    expect(astra.efforts).toEqual(['low', 'medium', 'high', 'xhigh', 'max', 'ultra']);
    expect(astra.efforts).not.toContain(PERSISTENT_EFFORT);
    expect(astra.isDefault).toBe(true);
    expect(astra.picker).toBe(true);
    // The models that list up to Ultra have no Persistent.
    for (const id of ['gpt-6.2-sol', 'gpt-6.2-astra', 'gpt-6.1-terra']) expect(byId(id).persistent).toBeUndefined();
  });

  it('lists Astra in the model menu by the picker rule, named in one family with the others', () => {
    const menu = visibleModels('codex', listed, undefined);
    expect(menu.map((m) => m.id)).toContain('gpt-6.3-astra');
    // Superseded and hidden models stay out.
    expect(menu.map((m) => m.id)).not.toContain('gpt-5.6-sol');
    expect(menu.map((m) => m.id)).not.toContain('codex-auto-review');
    const names = menu.map((m) => modelName(m, listed));
    expect(names).toContain('GPT-6.3 Astra');
    expect(names).toContain('GPT-6.1 Terra');
    expect(names).toContain('GPT-6.2 Sol');
    // One family: never "GPT-6.3-Astra" beside "GPT-6.1 Terra".
    for (const n of names) expect(n).not.toMatch(/^GPT-[\d.]+-[A-Z]/);
  });
});

describe('where Persistent is offered, and what a turn carries', () => {
  it('is offered where the model lists it', () => {
    expect(persistentOffered(byId('gpt-6.3-astra'))).toBe(true);
    expect(persistentOffered(byId('gpt-6.2-sol'))).toBe(false);
    expect(persistentOffered(undefined)).toBe(false);
    // The Demo plays it on Demo Deep only, so the default Demo chat's bar is unchanged.
    expect(DEMO_MODELS.filter((m) => m.persistent).map((m) => m.id)).toEqual(['demo-deep']);
  });

  it('sends `persistent` while it is on, and the chosen level when it is off', () => {
    const astra = byId('gpt-6.3-astra');
    expect(effortSent(true, 'xhigh', astra)).toBe('persistent');
    expect(effortSent(false, 'xhigh', astra)).toBe('xhigh');
    expect(effortSent(undefined, 'xhigh', astra)).toBe('xhigh');
    // A model that does not offer it: the level, as if it were off.
    expect(effortSent(true, 'high', byId('gpt-6.2-sol'))).toBe('high');
    // A level the model does not offer goes nowhere (Codex would refuse it).
    expect(effortSent(false, 'minimal', astra)).toBeUndefined();
  });
});

describe('the keys', () => {
  const key = (k: Partial<{ key: string; code: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }>) => ({ key: '', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...k });
  it('Alt+P switches it from the composer (Command+Option+P on a Mac), nothing else does', () => {
    expect(persistentChord(key({ key: 'p', code: 'KeyP', altKey: true }), false)).toBe(true);
    expect(persistentChord(key({ key: 'π', code: 'KeyP', altKey: true, metaKey: true }), true)).toBe(true);
    expect(persistentChord(key({ key: 'p', code: 'KeyP', ctrlKey: true }), false)).toBe(false);
    expect(persistentChord(key({ key: 'p', code: 'KeyP', altKey: true, ctrlKey: true }), false)).toBe(false);
    expect(persistentChord(key({ key: 'P', code: 'KeyP', altKey: true, shiftKey: true }), false)).toBe(false);
    expect(persistentChord(key({ key: 'u', code: 'KeyU', altKey: true }), false)).toBe(false);
  });

  it("the panel's Tab goes scale, Persistent's key, speeds, models; with the scale fixed the key is its row", () => {
    const s: Shape = { side: 'bottom', models: 3, scale: 1, persist: 1, speeds: 2, current: 1, speed: 0 };
    expect(navigate({ col: 'scale', i: 0 }, 'Tab', false, s)).toEqual({ col: 'persist', i: 0 });
    expect(navigate({ col: 'persist', i: 0 }, 'Tab', false, s)).toEqual({ col: 'speeds', i: 0 });
    expect(navigate({ col: 'persist', i: 0 }, 'Tab', true, s)).toEqual({ col: 'scale', i: 0 });
    expect(navigate({ col: 'persist', i: 0 }, 'ArrowLeft', false, s)).toEqual({ col: 'scale', i: 0 });
    // Up and Down see one row: from the key down to the speeds, as from the scale.
    expect(navigate({ col: 'persist', i: 0 }, 'ArrowDown', false, s)).toEqual({ col: 'speeds', i: 0 });
    expect(navigate({ col: 'scale', i: 0 }, 'ArrowDown', false, s)).toEqual({ col: 'speeds', i: 0 });
    // Persistent on: the slider takes no focus, the key stands for the row.
    const fixed: Shape = { ...s, scale: 0 };
    expect(navigate({ col: 'speeds', i: 0 }, 'ArrowUp', false, fixed)).toEqual({ col: 'persist', i: 0 });
    expect(navigate({ col: 'models', i: 2 }, 'Tab', false, fixed)).toEqual({ col: 'persist', i: 0 });
    expect(navigate({ col: 'persist', i: 0 }, 'ArrowLeft', false, fixed)).toBeNull();
    // A model without it: the panel's keys as before.
    const none: Shape = { side: 'bottom', models: 3, scale: 1, speeds: 2, current: 1, speed: 0 };
    expect(navigate({ col: 'scale', i: 0 }, 'Tab', false, none)).toEqual({ col: 'speeds', i: 0 });
  });
});

describe('/persistent', () => {
  it('switches it where the model offers it, and says so where it does not', async () => {
    const { APP_COMMANDS } = await import('../src/features/composer/commands');
    const { useStore } = await import('../src/state/store');
    const cmd = APP_COMMANDS.find((c) => c.name === 'persistent')!;
    expect(cmd).toBeDefined();
    let toggled = 0;
    const base = { sessionId: 's', openModel: () => {}, openMode: () => {}, openEffort: () => {} };
    cmd.run({ ...base, togglePersistent: () => toggled++ }, '');
    expect(toggled).toBe(1);
    const said: string[] = [];
    useStore.setState({ toast: ((t: string) => void said.push(t)) as never });
    cmd.run(base, '');
    expect(said).toEqual(['This model does not run Persistent']);
  });
});

// ── through the bridge, with a fake Codex app-server ──

async function until(pred: () => boolean, what: string, ms = 5000) {
  const start = Date.now();
  while (!pred()) {
    if (Date.now() - start > ms) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 5));
  }
}

let dir: string;
const cleanups: (() => Promise<void> | void)[] = [];
beforeEach(() => {
  dir = mkdtempSync(path.join(process.env.TEMP ?? process.env.TMP ?? '.', 'persistent-'));
  vi.stubEnv('SABLE_CLAUDE_BIN', path.join(dir, 'no-claude'));
});
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
});

async function codexApp() {
  const home = path.join(dir, 'home');
  const cwd = path.join(dir, 'proj');
  mkdirSync(cwd, { recursive: true });
  const calls: { method: string; params: Record<string, unknown> }[] = [];
  let threads = 0;
  let turns = 0;
  const rpc = {
    request: async (method: string, params: Record<string, unknown>, _timeout?: number, written?: () => void) => {
      calls.push({ method, params });
      written?.();
      if (method === 'thread/start') return { thread: { id: `th${++threads}`, model: 'gpt-6.3-astra', reasoningEffort: 'low' }, model: 'gpt-6.3-astra', reasoningEffort: 'low' };
      if (method === 'thread/resume') return { thread: { id: String(params.threadId), model: 'gpt-6.3-astra', reasoningEffort: 'low' }, model: 'gpt-6.3-astra', reasoningEffort: 'low' };
      if (method === 'turn/start') return { turn: { id: `turn${++turns}` } };
      if (method === 'account/read') return { account: { type: 'apiKey' }, requiresOpenaiAuth: true };
      return {};
    },
  };
  const starts = vi.spyOn(CodexRpc, 'start').mockImplementation(async () => ({ ...rpc, alive: true, close: async () => {} }) as unknown as CodexRpc);
  cleanups.push(() => starts.mockRestore());
  const caps = {
    models: [byId('gpt-6.3-astra'), byId('gpt-6.2-sol'), byId('gpt-6.1-terra')],
    modes: [],
    commands: [],
    skills: [],
    agents: [],
    mcpServers: [],
    tools: [],
    skillTrigger: '$',
    features: { steer: true, compact: true },
  } as unknown as Capabilities;
  const app = new App({
    home,
    userHome: dir,
    quiet: true,
    providers: [
      (ctx) => {
        const p = new CodexProvider(ctx);
        const anyP = p as unknown as Record<string, unknown>;
        anyP.version = async () => ({ installed: true, version: '0.177.4' });
        anyP.caps = async () => caps;
        return p;
      },
    ],
  });
  cleanups.push(() => app.dispose());
  const events: BridgeEvent[] = [];
  app.subscribe((e) => events.push(e));
  return { app, cwd, calls, events };
}

const lastTurn = (calls: { method: string; params: Record<string, unknown> }[]) => calls.filter((c) => c.method === 'turn/start').at(-1)!.params;

describe('a Codex chat on GPT-6.3 Astra', () => {
  it('runs Persistent while it is on, and its chosen level again once it is off', async () => {
    const { app, cwd, calls } = await codexApp();
    await app.call('provider.caps', { provider: 'codex', cwd });
    const snap = await app.call('session.create', { provider: 'codex', cwd, mode: 'default', model: 'gpt-6.3-astra', effort: 'xhigh' });
    const id = snap.session.id;
    expect(await app.call('session.setPersistent', { sessionId: id, on: true })).toEqual({ ok: true });
    expect(app.runtime(id).meta.persistent).toBe(true);
    // The level stays as chosen meanwhile.
    expect(app.runtime(id).meta.effort).toBe('xhigh');
    await app.call('session.send', { sessionId: id, text: 'one' });
    await until(() => calls.some((c) => c.method === 'turn/start'), 'the first turn');
    expect(lastTurn(calls).effort).toBe('persistent');
    await app.call('session.setPersistent', { sessionId: id, on: false });
    expect(app.runtime(id).meta.persistent).toBeUndefined();
  });

  it('starts Persistent from home where the model offers it, and refuses it where it does not', async () => {
    const { app, cwd } = await codexApp();
    await app.call('provider.caps', { provider: 'codex', cwd });
    const on = await app.call('session.create', { provider: 'codex', cwd, mode: 'default', model: 'gpt-6.3-astra', persistent: true });
    expect(on.session.persistent).toBe(true);
    const sol = await app.call('session.create', { provider: 'codex', cwd, mode: 'default', model: 'gpt-6.2-sol', persistent: true });
    expect(sol.session.persistent).toBeUndefined();
    expect(await app.call('session.setPersistent', { sessionId: sol.session.id, on: true })).toEqual({ ok: false });
    expect(app.runtime(sol.session.id).meta.persistent).toBeUndefined();
  });

  it('a model that does not offer it turns it off, and the window hears the clear as null', async () => {
    const { app, cwd, calls, events } = await codexApp();
    await app.call('provider.caps', { provider: 'codex', cwd });
    const snap = await app.call('session.create', { provider: 'codex', cwd, mode: 'default', model: 'gpt-6.3-astra', effort: 'high', persistent: true });
    const id = snap.session.id;
    events.length = 0;
    await app.call('session.setModel', { sessionId: id, model: 'gpt-6.2-sol' });
    expect(app.runtime(id).meta.persistent).toBeUndefined();
    const cleared = events.find((e): e is Extract<BridgeEvent, { type: 'session.updated' }> => e.type === 'session.updated' && 'persistent' in e.patch);
    expect(cleared).toBeDefined();
    expect(JSON.parse(JSON.stringify(cleared!.patch)).persistent).toBeNull();
    // The model change goes with the next message, at the level chosen all along.
    await app.call('session.send', { sessionId: id, text: 'go on' });
    await until(() => calls.some((c) => c.method === 'turn/start'), 'the turn');
    expect(lastTurn(calls)).toMatchObject({ model: 'gpt-6.2-sol', effort: 'high' });
  });

  it('keeps it across a change to another model that offers it', async () => {
    const { app, cwd } = await codexApp();
    await app.call('provider.caps', { provider: 'codex', cwd });
    const snap = await app.call('session.create', { provider: 'codex', cwd, mode: 'default', model: 'gpt-6.3-astra', persistent: true });
    // The same model again (an alias row picked): nothing changes.
    await app.call('session.setModel', { sessionId: snap.session.id, model: 'gpt-6.3-astra' });
    expect(app.runtime(snap.session.id).meta.persistent).toBe(true);
  });
});
