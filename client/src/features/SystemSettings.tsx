import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { Settings, Database, Cloud, Moon, RefreshCw, Power, PanelLeft } from 'lucide-react';
import { optionalTabs, type OptionalTab } from '../sidebarTabs';
import { useTheme } from '../context/ThemeContext';
import { clsx } from 'clsx';
import { useSystemStatus, type ProviderStatus } from '../hooks/useSystemStatus';

const StatusBadge = ({ connected, configuredOnly = false }: { connected?: boolean; configuredOnly?: boolean }) => (
  <div className={clsx(
    "flex items-center gap-2 px-4 py-2 rounded-full font-bold text-sm shadow-sm border transition-all",
    connected === undefined
      ? "bg-surface-inset text-text-secondary border-border-subtle"
      : connected
        ? "bg-success-surface text-success border-success/25"
        : "bg-danger-surface text-danger border-danger/25"
  )}>
    <div className={clsx("w-2.5 h-2.5 rounded-full animate-pulse", connected === undefined ? "bg-text-secondary" : connected ? "bg-success" : "bg-danger")}></div>
    {connected === undefined ? "Status unavailable" : configuredOnly ? (connected ? "Configured" : "Not configured") : (connected ? "Live" : "Disconnected")}
  </div>
);

const syncLabels = {
  unconfigured: 'Not configured',
  waiting: 'Waiting for a fresh sync',
  ready: 'Configured feeds up to date',
  empty: 'Synced · no items from configured feeds',
  failed: 'Sync failed',
};

function SyncConnection({ name, status }: { name: string; status?: ProviderStatus }) {
  const alert = status?.state === 'failed' || status?.stale;
  return (
    <div className="p-6 rounded-3xl bg-surface-inset border border-border-subtle">
      <p className="text-xl font-black text-text-primary">{name}</p>
      <p className={clsx('mt-1 font-bold', alert ? 'text-warning' : 'text-text-secondary')}>
        {status ? syncLabels[status.state] : 'Status unavailable'}
        {status?.stale && ' · Cached data may be out of date'}
      </p>
      {status?.state !== 'unconfigured' && status && (
        <div className="mt-2 text-sm text-text-secondary">
          <div>Last successful sync {status.lastSuccessAt ? new Date(status.lastSuccessAt).toLocaleString() : 'Never'}</div>
          <div>Last failed sync {status.lastFailureAt ? new Date(status.lastFailureAt).toLocaleString() : 'Never'}</div>
        </div>
      )}
    </div>
  );
}

interface SystemSettingsProps {
  hiddenTabs: OptionalTab[];
  toggleTab: (id: OptionalTab) => void;
  tabsSaved: boolean;
}

export function SystemSettings({ hiddenTabs, toggleTab, tabsSaved }: SystemSettingsProps) {
  const { mode, setMode } = useTheme();
  const queryClient = useQueryClient();
  const [inactivityTimeoutMinutes, setInactivityTimeoutMinutes] = useState(() => {
    const saved = localStorage.getItem('screensaver-timeout');
    return saved ? Number(saved) : 15;
  });

  const updateTimeout = (minutes: number) => {
    setInactivityTimeoutMinutes(minutes);
    localStorage.setItem('screensaver-timeout', String(minutes));
  };

  const [screensaverIntervalSeconds, setScreensaverIntervalSeconds] = useState(() => {
    const saved = localStorage.getItem('screensaver-interval');
    return saved ? Number(saved) : 15;
  });

  const updateInterval = (seconds: number) => {
    setScreensaverIntervalSeconds(seconds);
    localStorage.setItem('screensaver-interval', String(seconds));
  };

  const { data, isError } = useSystemStatus();
  const status = isError ? undefined : data;

  const syncMutation = useMutation({
    mutationFn: async () => {
      await axios.post('/api/system/sync');
    },
    onSettled: async () => {
      await Promise.all(['system', 'calendar', 'kanban'].map(key =>
        queryClient.invalidateQueries({ queryKey: [key] }),
      ));
    },
  });
  const syncing = syncMutation.isPending;

  return (
    <div className="p-10 h-full flex flex-col bg-background overflow-hidden">
      <div className="flex items-center gap-5 mb-10">
        <div className="bg-surface-inset p-4 rounded-3xl text-text-primary">
          <Settings size={32} />
        </div>
        <div>
          <h1 className="text-4xl font-black text-text-primary tracking-tight">System Settings</h1>
          <p className="text-text-secondary font-bold uppercase tracking-widest text-xs mt-1">Kiosk Management</p>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pr-4 grid grid-cols-1 xl:grid-cols-2 gap-10 custom-scrollbar pb-10 touch-none" data-pan-scroll>
        <section className="col-span-full bg-surface rounded-[3rem] p-8 shadow-sm border border-border-subtle">
          <h2 className="text-2xl font-black text-text-primary flex items-center gap-4">
            <span className="bg-primary/10 p-3 rounded-2xl text-primary"><PanelLeft size={24} /></span>
            Sidebar tabs
          </h2>
          <p className="mt-3 mb-5 text-text-secondary font-medium">
            Choose which tabs appear in this browser. Home, background sync and the automatic screensaver stay on.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            {optionalTabs.map(({ id, icon: Icon, label }) => {
              const visible = !hiddenTabs.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  role="switch"
                  aria-checked={visible}
                  onClick={() => toggleTab(id)}
                  className="flex items-center gap-3 rounded-2xl bg-surface-inset border border-border-subtle px-4 py-4 font-bold text-text-primary hover:border-primary focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <Icon size={22} className={visible ? 'text-primary' : 'text-text-secondary'} />
                  {label}
                  <span aria-hidden="true" className={clsx('ml-auto rounded-full w-12 shrink-0 p-1', visible ? 'bg-primary' : 'bg-text-secondary')}>
                    <span className={clsx('block size-5 rounded-full transition-transform', visible ? 'translate-x-5 bg-on-primary' : 'bg-surface')} />
                  </span>
                </button>
              );
            })}
          </div>
          {!tabsSaved && <p role="status" className="mt-4 text-warning">Couldn’t save tab choices. Changes apply until reload.</p>}
        </section>

        {/* Connections */}
        <div className="bg-surface rounded-[3rem] p-10 shadow-sm border border-border-subtle h-fit">
          <h2 className="text-2xl font-black text-text-primary mb-8 flex items-center gap-4">
            <div className="bg-primary/10 p-3 rounded-2xl text-primary"><Cloud size={24} /></div>
            API Connections
          </h2>
          
          <div className="flex flex-col gap-6">
            <div className="flex justify-between items-center p-6 rounded-3xl bg-surface-inset border border-border-subtle">
              <div>
                <p className="text-xl font-black text-text-primary">Local Database</p>
                <p className="text-text-secondary font-medium mt-1">{status?.database.type || 'Prisma DB'}</p>
              </div>
              <StatusBadge connected={status?.database.connected} />
            </div>

            <SyncConnection name="Trello" status={status?.trello} />
            <SyncConnection name="Google Calendar" status={status?.googleCalendar} />

            <div className="flex justify-between items-center p-6 rounded-3xl bg-surface-inset border border-border-subtle">
              <div>
                <p className="text-xl font-black text-text-primary">Meal Plan Sheet</p>
                <p className="text-text-secondary font-medium mt-1">Google Sheets API</p>
              </div>
              <StatusBadge connected={status?.mealPlan.connected} configuredOnly />
            </div>

            <div className="flex justify-between items-center p-6 rounded-3xl bg-surface-inset border border-border-subtle">
              <div>
                <p className="text-xl font-black text-text-primary">OpenWeather</p>
                <p className="text-text-secondary font-medium mt-1">{status?.weather.details || 'City Data'}</p>
              </div>
              <StatusBadge connected={status?.weather.connected} configuredOnly />
            </div>
          </div>
        </div>

        {/* Display & Controls */}
        <div className="flex flex-col gap-10">
          
          {/* Display */}
          <div className="bg-surface rounded-[3rem] p-10 shadow-sm border border-border-subtle">
            <h2 className="text-2xl font-black text-text-primary mb-8 flex items-center gap-4">
              <div className="bg-primary/10 p-3 rounded-2xl text-primary"><Moon size={24} /></div>
              Display Settings
            </h2>
            
            <fieldset className="p-6 rounded-3xl bg-surface-inset border border-border-subtle">
              <legend className="px-2 text-xl font-black text-text-primary">Appearance</legend>
              <p className="text-text-secondary font-medium mb-4">
                Auto switches to dark one hour after sunset and back to light at sunrise.
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(['auto', 'light', 'dark'] as const).map(option => (
                  <label key={option} className="cursor-pointer">
                    <input
                      className="peer sr-only"
                      type="radio"
                      name="theme-mode"
                      checked={mode === option}
                      onChange={() => setMode(option)}
                    />
                    <span className="flex min-h-12 items-center justify-center rounded-xl border border-border-subtle bg-surface px-2 font-bold capitalize text-text-primary peer-checked:border-primary peer-checked:bg-primary peer-checked:text-on-primary peer-focus-visible:ring-2 peer-focus-visible:ring-primary">
                      {option}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="flex flex-col gap-4 p-6 rounded-3xl bg-surface-inset border border-border-subtle mt-6">
              <div className="flex justify-between items-center">
                <div>
                  <p className="text-xl font-black text-text-primary">Screensaver Timeout</p>
                  <p className="text-text-secondary font-medium mt-1">Idle duration before screensaver</p>
                </div>
                <span className="text-xl font-black text-primary">
                  {inactivityTimeoutMinutes} min
                </span>
              </div>
              <input
                type="range"
                min="1"
                max="60"
                value={inactivityTimeoutMinutes}
                onChange={(e) => updateTimeout(Number(e.target.value))}
                className="w-full h-2 bg-surface-inset border border-border-subtle rounded-lg appearance-none cursor-pointer accent-primary"
              />
            </div>

            <div className="flex flex-col gap-4 p-6 rounded-3xl bg-surface-inset border border-border-subtle mt-6">
              <div className="flex justify-between items-center">
                <div>
                  <p className="text-xl font-black text-text-primary">Image Display Duration</p>
                  <p className="text-text-secondary font-medium mt-1">Seconds each photo is shown</p>
                </div>
                <span className="text-xl font-black text-primary">
                  {screensaverIntervalSeconds} sec
                </span>
              </div>
              <input
                type="range"
                min="5"
                max="120"
                step="5"
                value={screensaverIntervalSeconds}
                onChange={(e) => updateInterval(Number(e.target.value))}
                className="w-full h-2 bg-surface-inset border border-border-subtle rounded-lg appearance-none cursor-pointer accent-primary"
              />
            </div>
          </div>

          {/* System Actions */}
          <div className="bg-surface rounded-[3rem] p-10 shadow-sm border border-border-subtle">
            <h2 className="text-2xl font-black text-text-primary mb-8 flex items-center gap-4">
              <div className="bg-primary/10 p-3 rounded-2xl text-primary"><Database size={24} /></div>
              System Actions
            </h2>
            
            {syncMutation.isError && (
              <p role="status" className="mb-4 text-warning font-bold">Sync failed. Check the provider status for details.</p>
            )}
            <div className="grid grid-cols-2 gap-6">
              <button 
                onClick={() => syncMutation.mutate()}
                disabled={syncing}
                className={clsx(
                  "flex flex-col items-center justify-center gap-4 p-8 rounded-[2.5rem] font-black text-lg transition-all active:scale-95 shadow-sm border",
                  syncing 
                    ? "bg-surface-inset text-text-secondary border-border-subtle cursor-not-allowed"
                    : "bg-surface text-text-primary border-border-subtle hover:bg-surface-inset hover:border-primary/20"
                )}
              >
                <RefreshCw size={36} className={clsx("text-primary", syncing && "animate-spin")} />
                {syncing ? "Syncing..." : "Force Sync"}
              </button>
              
              <button 
                onClick={() => window.location.reload()}
                className="flex flex-col items-center justify-center gap-4 p-8 rounded-[2.5rem] bg-danger-surface text-danger font-black text-lg border border-danger/25 hover:border-danger transition-all active:scale-95 shadow-sm"
              >
                <Power size={36} />
                Soft Reboot
              </button>
            </div>
          </div>

        </div>

      </div>
    </div>
  );
}
