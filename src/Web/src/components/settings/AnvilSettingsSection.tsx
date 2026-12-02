import { useState } from 'react';
import { setAnvilPreference, useAnvilPreference } from '../../state/anvilPreference';
import { Switch } from '../Switch';

export function AnvilSettingsSection() {
  const enabled = useAnvilPreference() === true;
  const [failed, setFailed] = useState(false);

  return (
    <section id="settings-workspace" className="settings-section" aria-labelledby="settings-workspace-title">
      <h2 id="settings-workspace-title" className="settings-section-title">Workspace</h2>
      <div className="settings-card">
        <div className="settings-row">
          <div className="settings-row-text">
            <span className="settings-row-title">Anvil</span>
            <span className="settings-row-hint">Use floating windows, docked panels and saved layouts.</span>
            {failed && <span role="alert" className="form-error">Could not save the Anvil preference in this browser.</span>}
          </div>
          <Switch label="Anvil" checked={enabled} onChange={(checked) => setFailed(!setAnvilPreference(checked))} />
        </div>
      </div>
    </section>
  );
}
