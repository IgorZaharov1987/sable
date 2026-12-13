import { execFile } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { lstat, readdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import type { App } from '../app';
import type { AgentUpdate, ModelInfo, ProviderId } from '../../shared/protocol';
import { gptName } from '../../shared/model-name';
import { findProgram, inside } from '../util/which';
import { CodexProvider, holdCodexStarts } from '../providers/codex';
import { resolveCodexCommand } from '../providers/codex-rpc';
import { newer } from './update';

/**
 * The agents' CLIs kept current (the owner, 13 Dec: a new Codex model "sollte eigentlich automatisch"
 * in the model menu; an old CLI never lists it). Generic over agents; Codex is the only one now: Claude
 * Code updates itself, OpenCode can follow.
 *
 * It looks 2 minutes after start, then every 6 hours, and on "Update now" in Settings › About: the
 * installed version (the CLI's own `--version`) against npm's latest (a GET of the registry, 10 s, no
 * credentials). It installs only
 * - in the desktop app (a dev or standalone bridge, and every test server, reports `unsupported` and
 *   never asks the network: `SABLE_NO_AGENT_UPDATES=1` keeps it so in any run),
 * - when the CLI Sable runs is npm's global package (its real path lies under `npm root -g`'s
 *   `@openai/codex`; any other install shows the command to run instead, `manual`),
 * - with `AppSettings.updateAgents` on (absent means on; off, a newer version waits for "Update now"),
 * - when no Codex work runs anywhere (`CodexProvider.holdsWork` for every account, and no Codex chat
 *   with a turn, background work, commands or a start).
 * Then every Codex app-server Sable holds is let go (chats at rest load their thread again with their
 * next message), starts wait for the install (`holdCodexStarts`), npm installs that exact version
 * (5 minutes at most, the end of its output kept), and the CLI must then say that version. npm is run
 * as `node npm-cli.js` beside the `node` found on the trusted PATH (`findProgram` finds programs only,
 * and npm on Windows is a .cmd script): no shell. Success: every Codex account's models are read again,
 * `provider.updated` carries the new version, and one toast names the version and a model it brought.
 * Failure (Windows keeps codex.exe locked while any runs, a terminal's too; EPERM; offline) believes
 * nothing half done: the state says why, the next try comes in 30 minutes for a lock, 6 hours otherwise,
 * and no toast is shown per try.
 */

export const FIRST_LOOK_MS = 2 * 60_000;
export const EVERY_MS = 6 * 3600_000;
export const LOCKED_RETRY_MS = 30 * 60_000;
export const INSTALL_MS = 5 * 60_000;
const REGISTRY = 'https://registry.npmjs.org/@openai%2fcodex/latest';
const PACKAGE = '@openai/codex';

/** What the updater needs of the world, so its rules can be tested without npm or a CLI. */
export interface AgentUpdateHost {
  /** The CLI's version as it answers now (read again after `forget`). */
  installed(): Promise<string | undefined>;
  /** npm's latest version of the package. */
  latest(): Promise<string>;
  /** Where the CLI Sable runs comes from: npm's global package, or anything else. */
  source(): Promise<'npm' | 'other'>;
  /** Any of the agent's work running anywhere. */
  busy(): boolean;
  /** Lets go of every idle process of the agent; false when one holds work. */
  release(): Promise<boolean>;
  /** Installs that version; the end of npm's output on failure. */
  install(version: string): Promise<{ ok: boolean; output: string }>;
  /** Forgets the CLI's version, so `installed` reads it again. */
  forget(): void;
  /** The models every account lists now (read again when `fresh`). */
  models(fresh: boolean): Promise<ModelInfo[]>;
  /** The agent's info goes to the window again (its version). */
  announce(): void;
  toast(text: string): void;
  /** The automatic updates' switch (`AppSettings.updateAgents`). */
  auto(): boolean;
  /** Removes what an earlier install left behind (`sweepLeftovers`); how many went. */
  sweep?(): Promise<number>;
}

/**
 * npm installs a new version beside the old one and renames the old folder to `.codex-<random>` to
 * delete it; while any codex.exe of it runs (a terminal's too) that delete fails with EPERM, the
 * install still succeeds, and the folder stays for good. On a later look each such folder directly
 * in the global `@openai` folder goes: renamed first (a folder Windows still holds open refuses the
 * rename, and is left for the next look whole, never half deleted), then removed. Never through a
 * link: neither `@openai` nor a leftover may be one (junctions read as links), and `rm` removes a link
 * found inside without following it. At most `max` folders a look.
 */
export async function sweepLeftovers(openai: string, max = 3): Promise<number> {
  let dir: string;
  try {
    const top = await lstat(openai);
    if (!top.isDirectory() || top.isSymbolicLink() || path.resolve(realpathSync(openai)).toLowerCase() !== path.resolve(openai).toLowerCase()) return 0;
    dir = path.resolve(openai);
  } catch {
    return 0;
  }
  const names = (await readdir(dir).catch(() => [] as string[])).filter((n) => /^\.codex-[A-Za-z0-9_-]{2,40}$/.test(n)).slice(0, 16);
  let gone = 0;
  for (const name of names) {
    if (gone >= max) break;
    const at = path.join(dir, name);
    try {
      const st = await lstat(at);
      if (!st.isDirectory() || st.isSymbolicLink()) continue;
      const doomed = name.endsWith('-sable-gone') ? at : `${at}-sable-gone`;
      if (doomed !== at) await rename(at, doomed);
      await rm(doomed, { recursive: true, force: true, maxRetries: 0 });
      gone++;
    } catch {
      // Still held (EPERM, EBUSY) or already gone: the next look tries again.
    }
  }
  return gone;
}

/** Why an install failed, in a plain sentence, and whether it is the lock that a running Codex holds. */
export function failure(output: string): { text: string; locked: boolean } {
  if (/\b(EBUSY|EPERM|EACCES)\b|resource busy|operation not permitted|being used by another process/i.test(output)) {
    return { text: 'Codex is running elsewhere (a terminal or another app). Sable tries again in 30 minutes.', locked: true };
  }
  if (/\b(ENOTFOUND|ETIMEDOUT|ECONNRESET|EAI_AGAIN|ENETUNREACH)\b|network/i.test(output)) return { text: 'npm could not be reached.', locked: false };
  if (/timed out|SIGTERM/i.test(output)) return { text: 'npm took longer than 5 minutes.', locked: false };
  const line = output.split('\n').map((l) => l.replace(/^npm (ERR!|error)\s*/i, '').trim()).find((l) => l && !/^(code|errno|syscall|path)\b/i.test(l));
  return { text: line ? `npm: ${line.slice(0, 120)}` : 'npm did not finish.', locked: false };
}

/** The toast after an update: the version, and the newest model it brought that the menu lists. */
export function updatedWords(agent: string, version: string, before: ModelInfo[], after: ModelInfo[]): string {
  const had = new Set(before.map((m) => m.id));
  const fresh = after.filter((m) => !had.has(m.id) && m.picker !== false);
  const lead = fresh.find((m) => m.isDefault) ?? fresh[0];
  return `${agent} updated to ${version}${lead ? `. ${gptName(lead.name)} is in the model menu.` : '.'}`;
}

export class AgentUpdater {
  state: AgentUpdate;
  private timer?: NodeJS.Timeout;
  private running?: Promise<AgentUpdate>;
  private disposed = false;

  constructor(
    readonly provider: ProviderId,
    private host: AgentUpdateHost,
    private emit: (state: AgentUpdate) => void,
    private opts: { supported: boolean; command: string; firstMs?: number; everyMs?: number; lockedMs?: number },
  ) {
    this.state = { provider, status: opts.supported ? 'idle' : 'unsupported' };
    if (opts.supported) this.arm(opts.firstMs ?? FIRST_LOOK_MS);
  }

  dispose() {
    this.disposed = true;
    clearTimeout(this.timer);
  }

  private set(patch: Partial<AgentUpdate>) {
    const next = { ...this.state, ...patch } as AgentUpdate;
    for (const k of Object.keys(next) as (keyof AgentUpdate)[]) if (next[k] === undefined) delete next[k];
    this.state = next;
    this.emit({ ...next });
  }

  private arm(ms: number) {
    clearTimeout(this.timer);
    if (this.disposed) return;
    this.timer = setTimeout(() => void this.run(false).catch(() => {}), ms);
    this.timer.unref?.();
  }

  /** Looks now and installs a newer version where it may. `asked`: the person's click (installs with the switch off too). */
  run(asked: boolean): Promise<AgentUpdate> {
    if (this.state.status === 'unsupported') return Promise.resolve(this.state);
    return (this.running ??= this.look(asked).finally(() => (this.running = undefined)));
  }

  /** Work ended somewhere: a version that waited for it goes now (`available` and the switch on). */
  workChanged() {
    if (this.state.status === 'available' && !this.running && this.host.auto() && !this.host.busy()) void this.run(false).catch(() => {});
  }

  private async look(asked: boolean): Promise<AgentUpdate> {
    const every = this.opts.everyMs ?? EVERY_MS;
    // What an earlier install could not delete (a running codex.exe held it): gone now if it can be.
    await this.host.sweep?.().catch(() => 0);
    const before = this.state.status;
    this.set({ status: 'checking' });
    let current: string | undefined;
    let latest: string;
    try {
      current = await this.host.installed();
      latest = await this.host.latest();
    } catch {
      // Offline, or the registry did not answer: nothing changes; the next look is the usual one.
      this.set({ status: before === 'checking' ? 'idle' : before === 'updated' ? 'idle' : before, ...(asked ? { status: 'error' as const, error: 'npm could not be reached.' } : {}) });
      this.arm(every);
      return this.state;
    }
    const checkedAt = Date.now();
    if (!current || !newer(latest, current)) {
      this.set({ status: before === 'updated' && current === this.state.latest ? 'updated' : 'idle', current, latest: undefined, error: undefined, retryAt: undefined, command: undefined, checkedAt });
      this.arm(every);
      return this.state;
    }
    if ((await this.host.source()) !== 'npm') {
      this.set({ status: 'manual', current, latest, command: this.opts.command, error: undefined, retryAt: undefined, checkedAt });
      this.arm(every);
      return this.state;
    }
    this.set({ current, latest, checkedAt, command: undefined });
    if ((!asked && !this.host.auto()) || this.host.busy() || !(await this.host.release())) {
      // Waits for the agent's work to end (workChanged), or for the person's click with the switch off.
      this.set({ status: 'available', error: undefined });
      this.arm(every);
      return this.state;
    }
    return this.install(latest);
  }

  private async install(version: string): Promise<AgentUpdate> {
    this.set({ status: 'updating', latest: version, error: undefined, retryAt: undefined });
    const before = await this.host.models(false).catch(() => [] as ModelInfo[]);
    const work = this.host.install(version);
    holdCodexStarts(work);
    let result: { ok: boolean; output: string };
    try {
      result = await work;
    } catch (err) {
      result = { ok: false, output: (err as Error).message };
    }
    this.host.forget();
    const now = await this.host.installed().catch(() => undefined);
    if (!result.ok || now !== version) {
      // Nothing half done is believed: the version the CLI says is the one it has.
      const why = failure(result.ok ? 'The new version did not start.' : result.output);
      const wait = why.locked ? (this.opts.lockedMs ?? LOCKED_RETRY_MS) : (this.opts.everyMs ?? EVERY_MS);
      this.set({ status: 'error', current: now, latest: version, error: why.text, retryAt: Date.now() + wait });
      this.arm(wait);
      this.host.announce();
      return this.state;
    }
    this.set({ status: 'updated', current: now, latest: version, error: undefined, retryAt: undefined });
    this.host.announce();
    const after = await this.host.models(true).catch(() => [] as ModelInfo[]);
    this.host.toast(updatedWords('Codex', version, before, after));
    this.arm(this.opts.everyMs ?? EVERY_MS);
    return this.state;
  }
}

// ── the real world: npm and Codex ──

function run(file: string, args: string[], ms: number): Promise<{ ok: boolean; output: string }> {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout: ms, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
      const output = `${stdout ?? ''}\n${stderr ?? ''}\n${err && (err as NodeJS.ErrnoException).code ? String((err as NodeJS.ErrnoException).code) : ''}${err?.killed ? ' timed out' : ''}`;
      resolve({ ok: !err, output: output.split('\n').filter((l) => l.trim()).slice(-20).join('\n') });
    });
  });
}

/** npm as `node npm-cli.js` beside the node on the trusted PATH (no shell, no .cmd): undefined where it is not there. */
function npm(): { node: string; cli: string } | undefined {
  const node = findProgram('node');
  if (!node) return undefined;
  const dir = path.dirname(node);
  const cli = [path.join(dir, 'node_modules', 'npm', 'bin', 'npm-cli.js'), path.join(dir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js')].find((f) => existsSync(f));
  return cli ? { node, cli } : undefined;
}

const real = (p: string) => {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
};

/** The command a person runs where Sable does not update Codex itself. */
export const CODEX_COMMAND = `npm install -g ${PACKAGE}@latest`;

export function registerAgentUpdates(app: App, opts: { supported: boolean }) {
  const supported = opts.supported && process.env.SABLE_NO_AGENT_UPDATES !== '1';
  const codex = () => app.agentProviders('codex').filter((p): p is CodexProvider => p instanceof CodexProvider);
  const host: AgentUpdateHost = {
    installed: () => (app.provider('codex') as CodexProvider).cliVersion(),
    async latest() {
      const res = await fetch(REGISTRY, { headers: { accept: 'application/json', 'user-agent': 'Sable' }, signal: AbortSignal.timeout(10_000) });
      if (!res.ok) throw new Error(`npm answered ${res.status}`);
      const v = (await res.json()) as { version?: unknown };
      if (typeof v.version !== 'string' || !/^\d+\.\d+\.\d+/.test(v.version)) throw new Error('npm gave no version');
      return v.version;
    },
    async source() {
      const n = npm();
      if (!n) return 'other';
      const root = await run(n.node, [n.cli, 'root', '-g'], 15_000);
      const dir = root.ok ? root.output.split('\n').find((l) => l.trim() && !/^\s*npm/i.test(l))?.trim() : undefined;
      if (!dir) return 'other';
      const cmd = resolveCodexCommand(['--version']);
      const file = cmd.shell ? findProgram('codex') : path.isAbsolute(cmd.file) ? cmd.file : findProgram(cmd.file);
      if (!file) return 'other';
      const pkg = path.join(dir, '@openai', 'codex');
      return inside(real(pkg), real(file)) || inside(pkg, file) ? 'npm' : 'other';
    },
    busy: () => app.agentBusy('codex') || codex().some((p) => p.holdsWork()),
    async release() {
      for (const p of codex()) if (!(await p.releaseForUpdate())) return false;
      return !app.agentBusy('codex');
    },
    async install(version) {
      const n = npm();
      if (!n) return { ok: false, output: 'npm was not found.' };
      return run(n.node, [n.cli, 'install', '-g', `${PACKAGE}@${version}`], INSTALL_MS);
    },
    forget: () => {
      for (const p of codex()) p.forgetVersion();
    },
    models: (fresh) => app.agentModels('codex', fresh),
    announce: () => void app.reannounce('codex'),
    toast: (text) => app.emit({ type: 'toast', level: 'success', text }),
    auto: () => app.store.state.settings.updateAgents !== false,
    async sweep() {
      const n = npm();
      if (!n) return 0;
      const root = await run(n.node, [n.cli, 'root', '-g'], 15_000);
      const dir = root.ok ? root.output.split('\n').find((l) => l.trim() && !/^\s*npm/i.test(l))?.trim() : undefined;
      return dir && path.isAbsolute(dir) ? sweepLeftovers(path.join(dir, '@openai')) : 0;
    },
  };
  const updater = new AgentUpdater('codex', host, (state) => app.emit({ type: 'agentUpdate.state', state }), { supported, command: CODEX_COMMAND });
  app.agentUpdates = [updater];
  app.subscribe((e) => {
    if (e.type === 'session.updated' && ('status' in e.patch || 'background' in e.patch || 'commands' in e.patch)) updater.workChanged();
  });
  app.register('agentUpdate.run', ({ provider }) => {
    const u = app.agentUpdates?.find((x) => x.provider === provider);
    if (!u) return { provider, status: 'unsupported' } as AgentUpdate;
    return u.run(true);
  });
  app.onDispose(() => updater.dispose());
  return updater;
}
