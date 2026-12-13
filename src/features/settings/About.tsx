import type { AgentUpdate, ProviderId } from '@shared/protocol';
import { DitherField } from '@/art/DitherField';
import { LogoMark, ProviderMark, PROVIDER_NAME, Wordmark } from '@/art/Logo';
import { connectableAgents, planLabel, signedInAccount } from '@/features/connect/plan';
import { checkForUpdate, installUpdate, restartNow, runAgentUpdate, setSettings } from '@/state/actions';
import { waitChats, waitLabel } from '@/features/sidebar/update-wait';
import { useStore } from '@/state/store';
import { Spinner, Switch } from '@/ui';
import { tildePath } from '@/lib/format';
import { Card, CodeChip, Row } from './parts';
import { customized, useCustom } from '@/features/customize/custom-store';

const PLATFORM: Record<string, string> = { win32: 'Windows', darwin: 'macOS', linux: 'Linux' };

export function About() {
  const version = useStore((s) => s.version);
  const platform = useStore((s) => s.platform);
  const home = useStore((s) => s.home);
  const dataDir = useStore((s) => s.dataDir);
  const providers = useStore((s) => s.providers);
  const conn = useStore((s) => s.conn);
  const setUi = useStore((s) => s.setUi);
  const custom = customized(useCustom());
  const agentUpdates = useStore((s) => s.agentUpdates);
  const autoAgents = useStore((s) => s.settings.updateAgents !== false);
  // The switch only where Sable keeps an agent current itself (the desktop app).
  const keepsAgents = !!agentUpdates && Object.values(agentUpdates).some((u) => u && u.status !== 'unsupported');
  // Whatever agents the bridge reports, Claude Code and Codex first; any other (OpenCode) only where it is installed.
  const agents: ProviderId[] = [...connectableAgents(providers), ...(Object.keys(providers) as ProviderId[]).filter((id) => !connectableAgents(providers).includes(id) && providers[id]?.installed)];

  return (
    <div className="set-stack">
      <div className="about-hero card">
        <div className="about-light">
          <DitherField variant="streak" palette="mono" focus={[0.5, 1.05]} gain={0.9} cell={5} opacity={0.75} speed={0.6} />
        </div>
        <div className="about-veil" />
        <LogoMark size={48} />
        <Wordmark className="about-word" />
        <span className="about-ver num">
          Version {version || 'unknown'}
          {custom && ' · Customized'}
        </span>
        <p className="about-line">Your coding agents in one place: every session, step and change in one timeline.</p>
      </div>

      <Updates />

      <Card title="Agents">
        {agents.map((id) => {
          const p = providers[id];
          const plan = planLabel(signedInAccount(p)?.auth);
          return (
            <Row
              key={id}
              label={
                <span className="prov-label">
                  <ProviderMark provider={id} size={15} />
                  {PROVIDER_NAME[id]}
                </span>
              }
            >
              <span className="about-val about-upd">
                <span className="num">{!p ? 'Checking' : !p.installed ? 'Not installed' : [plan, p.version && `Version ${p.version}`].filter(Boolean).join(' · ') || 'Installed'}</span>
                {p?.installed && <AgentState u={agentUpdates?.[id]} provider={id} />}
              </span>
            </Row>
          );
        })}
        {keepsAgents && (
          <Row label="Update agents automatically">
            <Switch label="Update agents automatically" checked={autoAgents} onChange={(updateAgents) => setSettings({ updateAgents })} />
          </Row>
        )}
      </Card>

      <Card title="This computer">
        <Row label="Data" help="Sessions, projects and settings are stored here, on this computer only.">
          {/* The real folder (SABLE_HOME moves it), shown with ~ for the home folder; copy gives the full path. */}
          <CodeChip text={dataDir || '~/.sable'} shown={dataDir ? tildePath(dataDir, home) : '~/.sable'} />
        </Row>
        <Row label="Platform">
          <span className="about-val">{PLATFORM[platform] ?? (platform || 'Unknown')}</span>
        </Row>
        <Row label="Bridge">
          <span className="about-val about-conn" data-conn={conn}>
            <span className="cc-dot" />
            {conn === 'open' ? 'Connected' : conn === 'connecting' ? 'Connecting' : 'Disconnected'}
          </span>
        </Row>
      </Card>

      <Card>
        <Row label="Welcome">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setUi({ settings: null });
              void setSettings({ onboarded: false });
            }}
          >
            Show the welcome again
          </button>
        </Row>
      </Card>
    </div>
  );
}

/**
 * An agent's CLI as Sable keeps it current (services/agent-updates.ts), after its version on the row:
 * a word for where it stands and the one thing to do next. Nothing where Sable does not look (a dev
 * bridge, an agent it does not update).
 */
function AgentState({ u, provider }: { u: AgentUpdate | undefined; provider: ProviderId }) {
  if (!u || u.status === 'unsupported') return null;
  const now = (
    <button type="button" className="btn btn-sm" onClick={() => void runAgentUpdate(provider)}>
      Update now
    </button>
  );
  switch (u.status) {
    case 'checking':
      return (
        <span className="about-agent-state">
          <Spinner size={13} />
          Checking
        </span>
      );
    case 'updating':
      return (
        <span className="about-agent-state">
          <Spinner size={13} />
          <span className="num">Updating to {u.latest}</span>
        </span>
      );
    case 'updated':
      return <span className="about-agent-state num">Updated to {u.latest ?? u.current}</span>;
    case 'available':
      return (
        <>
          <span className="about-agent-state num">{u.latest} available</span>
          {now}
        </>
      );
    case 'manual':
      return (
        <>
          <span className="about-agent-state num">{u.latest} available</span>
          {u.command && <CodeChip text={u.command} />}
        </>
      );
    case 'error':
      return (
        <>
          <span className="about-agent-state about-upd-error">Could not update: {lower(u.error ?? 'npm did not finish.')}</span>
          {now}
        </>
      );
    default:
      return <span className="about-agent-state">Up to date</span>;
  }
}

/** A reason after "Could not update:" reads on in the sentence ("Codex is running…" keeps its name). */
const lower = (s: string) => (/^(Codex|Claude|OpenCode|npm)/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));

/** Updates of the desktop app: where it stands, and the one thing to do next. Hidden where Sable cannot update itself. */
function Updates() {
  const u = useStore((s) => s.update);
  const one = u?.pending ? waitChats(u.waits) : [];
  const name = useStore((s) => (one.length === 1 ? s.sessions[one[0].sessionId!]?.title : undefined));
  if (!u || u.status === 'unsupported') return null;
  const value =
    u.status === 'checking' ? (
      <span className="about-val about-upd">
        <Spinner size={13} />
        Checking
      </span>
    ) : u.status === 'downloading' ? (
      <span className="about-val about-upd">
        <span className="num">Downloading {u.latest} · {Math.round((u.progress ?? 0) * 100)}%</span>
        <span className="meter about-upd-meter" aria-hidden>
          <span className="meter-fill" style={{ '--p': u.progress ?? 0 } as React.CSSProperties} />
        </span>
      </span>
    ) : u.status === 'ready' ? (
      u.pending ? (
        <span className="about-val about-upd">
          {waitLabel(u.waits, () => name)}
          <button type="button" className="btn btn-sm" onClick={() => void restartNow()}>
            Restart now
          </button>
        </span>
      ) : (
        <button type="button" className="btn btn-sm btn-primary" onClick={() => void installUpdate()}>
          Restart to update to {u.latest}
        </button>
      )
    ) : (
      <span className="about-val about-upd">
        <span className={u.status === 'error' ? 'about-upd-error' : undefined}>{u.status === 'error' ? u.error || 'The check failed' : 'Up to date'}</span>
        <button type="button" className="btn btn-sm" onClick={() => void checkForUpdate()}>
          {u.status === 'error' ? 'Try again' : 'Check now'}
        </button>
      </span>
    );
  return (
    <Card>
      <Row label="Updates" help="New versions download in the background and install when you restart.">
        {value}
      </Row>
    </Card>
  );
}
