import { dismissWindowSnapshotWarning, useWindowSnapshotWarning } from '../state/applyWindowSnapshot';

export function WindowSnapshotWarning() {
  const count = useWindowSnapshotWarning();
  if (count === 0) return null;

  return (
    <div role="alert" className="notice notice-caution window-snapshot-warning">
      <span>{count === 1 ? 'Skipped 1 panel from a deleted server.' : `Skipped ${count} panels from deleted servers.`}</span>
      <button type="button" className="btn btn-xs" onClick={dismissWindowSnapshotWarning}>Dismiss</button>
    </div>
  );
}
