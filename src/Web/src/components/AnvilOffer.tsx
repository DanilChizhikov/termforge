import { useState } from 'react';
import { setAnvilPreference } from '../state/anvilPreference';

export function AnvilOffer() {
  const [failed, setFailed] = useState(false);
  const choose = (enabled: boolean) => setFailed(!setAnvilPreference(enabled));

  return (
    <aside aria-label="Anvil" className="notice anvil-offer">
      <span>Arrange panels in floating windows, docked tabs and splits with Anvil.</span>
      <button type="button" className="btn btn-sm btn-primary" onClick={() => choose(true)}>Try Anvil</button>
      <button type="button" className="btn btn-sm" onClick={() => choose(false)}>Keep current layout</button>
      {failed && <span role="alert" className="form-error">Could not save the Anvil preference in this browser.</span>}
    </aside>
  );
}
