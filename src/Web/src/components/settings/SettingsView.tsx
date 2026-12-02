import { useState } from 'react';
import { AiBridgeSection } from './AiBridgeSection';
import { AnvilSettingsSection } from './AnvilSettingsSection';
import { DockerConfirmationsSection } from './DockerConfirmationsSection';
import { ImportExportSection } from './ImportExportSection';
import { KeyboardShortcutsSection } from './KeyboardShortcutsSection';
import { ReadOnlyServersSection } from './ReadOnlyServersSection';
import { RecordingList } from './RecordingList';
import { RecordingSettingsSection } from './RecordingSettingsSection';
import { UpdatesCard } from './UpdatesCard';
import { UpdatesNavLink } from './UpdatesNavLink';

export function SettingsView({ anvilEnabled = true }: { anvilEnabled?: boolean }) {
  const [version, setVersion] = useState(0);

  return (
    <div className="settings-view">
      <nav aria-label="Settings sections" className="settings-nav">
        <a href="#settings-security" aria-current="page" className="settings-nav-link">
          Security
        </a>
        <a href="#settings-import-export" className="settings-nav-link">
          Import &amp; export
        </a>
        <a href="#settings-workspace" className="settings-nav-link">Workspace</a>
        <a href="#settings-keyboard-shortcuts" className="settings-nav-link">Keyboard Shortcuts</a>
        <UpdatesNavLink />
      </nav>
      <main id="settings-security" className="settings-main">
        <div className="settings-content">
          <div className="settings-heading">
            <h1 className="page-title">Security</h1>
            <p className="text-secondary">TermForge runs under your OS user only. Defaults keep everything on this machine.</p>
          </div>
          <RecordingSettingsSection onChanged={() => setVersion((current) => current + 1)} />
          <RecordingList version={version} />
          <ReadOnlyServersSection />
          <DockerConfirmationsSection />
          <AiBridgeSection />
          <ImportExportSection />
          <AnvilSettingsSection />
          <KeyboardShortcutsSection anvilEnabled={anvilEnabled} />
          <UpdatesCard />
        </div>
      </main>
    </div>
  );
}
