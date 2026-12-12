import { useEffect, useState } from 'react';
import * as store from '../storage/store';
import { native } from '../storage/driver';
import { Stepper } from './Goal';
import { GoalIcon } from './icons';

function FolderIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M3 7.6A2.1 2.1 0 0 1 5.1 5.5h3.8c.56 0 1.1.22 1.49.62L11.8 7.5h7.1A2.1 2.1 0 0 1 21 9.6v7.8a2.1 2.1 0 0 1-2.1 2.1H5.1A2.1 2.1 0 0 1 3 17.4z"
        fill="#4aa3f5"
      />
      <path d="M3 10h18" stroke="#2e8cf0" strokeWidth="1" />
    </svg>
  );
}
// How long ago `time` was, in words, as of `now`.
function ago(time: number, now: number) {
  const minutes = Math.floor((now - time) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  return new Date(time).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}
// When the folder was last synced, kept current while Settings is open, and
// a button that syncs now.
function SyncStatus({
  syncedAt,
  failed,
}: {
  syncedAt: number;
  failed: boolean;
}) {
  const [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="settings-row">
      <span
        className={`settings-badge sync-badge${failed ? ' is-failed' : ''}`}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 11a7 7 0 0 1 12-4.9L18 8M20 13a7 7 0 0 1-12 4.9L6 16M18 4v4h-4M6 20v-4h4" />
        </svg>
      </span>
      <div className="settings-label" aria-live="polite">
        <strong>{failed ? 'Sync needs attention' : 'Last synced'}</strong>
        <span>
          {failed
            ? `Sunto couldn’t read or write the sync folder${syncedAt ? `; it last synced ${ago(syncedAt, now)}` : ''}. Check that iCloud Drive is on and the folder still exists.`
            : syncedAt
              ? `${ago(syncedAt, now)[0].toUpperCase()}${ago(syncedAt, now).slice(1)}. Sunto checks the folder every ten seconds.`
              : 'Not yet'}
        </span>
      </div>
      <button
        className="settings-button"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void store
            .sync()
            .then(() => setNow(Date.now()))
            .finally(() => setBusy(false));
        }}
      >
        {busy ? 'Syncing…' : 'Sync Now'}
      </button>
    </div>
  );
}
// The sync folder, which the native apps require, when it last synced, and
// the daily target.
export function Settings({
  folder,
  syncedAt,
  syncFailed,
  target,
  setTarget,
}: {
  folder: string;
  syncedAt: number;
  syncFailed: boolean;
  target: number;
  setTarget: (target: number) => void;
}) {
  return (
    <div className="settings">
      <h2 className="settings-heading">
        {native ? 'iCloud Drive' : 'Storage'}
      </h2>
      <div className="settings-group">
        <div className="settings-row">
          <span className="settings-badge">
            <FolderIcon />
          </span>
          <div className="settings-label">
            <strong>{native ? 'Sync folder' : 'This browser'}</strong>
            <span title={folder || undefined}>
              {native
                ? folder || 'No folder selected'
                : 'Open the Mac or iPhone app to sync with iCloud Drive.'}
            </span>
          </div>
          {native && (
            <button
              className="settings-button"
              onClick={() => void store.chooseFolder()}
            >
              Change…
            </button>
          )}
        </div>
        {native && folder && (
          <SyncStatus syncedAt={syncedAt} failed={syncFailed} />
        )}
      </div>
      <p className="settings-note">
        {native
          ? 'Sunto stores your areas, projects and to-dos in this folder, so they stay in sync on your Mac and iPhone. A folder is required; you can move to a different one at any time.'
          : 'To-dos saved in this browser stay on this device.'}
      </p>
      <h2 className="settings-heading">Today’s Goal</h2>
      <div className="settings-group">
        <div className="settings-row">
          <span className="settings-badge is-accent">
            <GoalIcon />
          </span>
          <div className="settings-label">
            <strong>Daily target</strong>
            <span>A guide for how many to-dos you plan each day.</span>
          </div>
          <Stepper value={target} change={setTarget} />
        </div>
      </div>
      <p className="settings-note">
        It is only an indicator. You can always plan more than your target.
      </p>
    </div>
  );
}
// Shown in the native apps until a sync folder is chosen.
export function Welcome() {
  return (
    <div
      className="welcome"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-title"
    >
      <div className="welcome-mark" aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <path d="M5.5 12.5l4.2 4.2L18.5 7.5" />
        </svg>
      </div>
      <h1 id="welcome-title">Welcome to Sunto</h1>
      <p>
        Sunto keeps your areas, projects and to-dos in a folder in iCloud Drive,
        so they are on all your devices. Choose a folder to get started.
      </p>
      <button
        className="welcome-choose"
        autoFocus
        onClick={() => void store.chooseFolder()}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M7.2 18.5h10.3a4 4 0 0 0 .7-7.94A5.6 5.6 0 0 0 7.5 9.05 4.75 4.75 0 0 0 7.2 18.5z" />
        </svg>
        Choose iCloud Folder…
      </button>
      <span className="welcome-hint">
        You can change the folder later in Settings.
      </span>
    </div>
  );
}
