import { getGlobalShortcutAvailability } from '../../keyboard/globalShortcuts';
import { legacyShortcutLabels, workspaceShortcutLabels, type ShortcutLabels } from '../../keyboard/shortcutLabels';
import { WORKSPACE_SHORTCUT_CODES } from '../../keyboard/workspaceShortcutCodes';
import { useWindowSnapshots } from '../../state/windowSnapshots';

export function KeyboardShortcutsSection({ anvilEnabled }: { anvilEnabled: boolean }) {
  const availability = getGlobalShortcutAvailability();
  const { snapshots } = useWindowSnapshots();
  const { focusSnapshots, applySnapshots, dockNearest, toggleFloating } = WORKSPACE_SHORTCUT_CODES;

  return (
    <section id="settings-keyboard-shortcuts" className="settings-section" aria-labelledby="settings-keyboard-shortcuts-title">
      <h2 id="settings-keyboard-shortcuts-title" className="settings-section-title">Keyboard Shortcuts</h2>
      <dl className="settings-card settings-shortcuts">
        <ShortcutRow title="Filter servers" labels={legacyShortcutLabels('filterServers', availability.isMac)} />
        <ShortcutRow title="Save remote file" labels={legacyShortcutLabels('saveRemoteFile', availability.isMac)} />
        {anvilEnabled && (
          <>
            <ShortcutRow title="Focus Layout" labels={workspaceShortcutLabels(focusSnapshots, availability)} />
            {snapshots?.slice(0, applySnapshots.length).map((snapshot, index) => (
              <ShortcutRow key={snapshot.id} title={`Apply layout “${snapshot.name}”`}
                labels={workspaceShortcutLabels(applySnapshots[index], availability)} />
            ))}
            <ShortcutRow title="Dock to nearest zone" labels={workspaceShortcutLabels(dockNearest, availability)} />
            <ShortcutRow title="Toggle floating window" labels={workspaceShortcutLabels(toggleFloating, availability)} />
          </>
        )}
      </dl>
    </section>
  );
}

function ShortcutRow({ title, labels }: { title: string; labels: ShortcutLabels | undefined }) {
  return (
    <div className="settings-row">
      <dt className="settings-row-text settings-row-title">{title}</dt>
      <dd className="settings-shortcut-key">
        {labels === undefined
          ? <span className="settings-row-hint">Reserved by browser or OS</span>
          : <kbd className="kbd shortcut-key">{labels.visual}</kbd>}
      </dd>
    </div>
  );
}
