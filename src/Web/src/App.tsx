import { useEffect } from 'react';
import { Group, Panel, Separator } from 'react-resizable-panels';
import { installGlobalShortcuts, type GlobalShortcutBinding } from './keyboard/globalShortcuts';
import { AppHeader } from './components/AppHeader';
import { CollapsibleRegion } from './components/CollapsibleRegion';
import { AiApprovalPrompt } from './components/AiApprovalPrompt';
import { HostKeyPrompt } from './components/HostKeyPrompt';
import { ServerSidebar } from './components/ServerSidebar';
import { SessionBanner } from './components/SessionBanner';
import { SettingsView } from './components/settings/SettingsView';
import { WindowSnapshotWarning } from './components/WindowSnapshotWarning';
import { WorkspaceRestoreNotice } from './components/WorkspaceRestoreNotice';
import { WorkspaceTabs } from './components/WorkspaceTabs';
import { ListIcon } from './components/icons/Icons';
import { MovablePanel } from './components/workspace/MovablePanel';
import { WorkspaceCanvas } from './components/workspace/WorkspaceCanvas';
import { WorkspacePanelProvider } from './components/workspace/WorkspacePanelProvider';
import { useAppView } from './state/appView';
import { useConnections } from './state/connections';
import { usePersistentLayout } from './state/workspaceLayout';

const DEFAULT_SIDEBAR_WIDTH = 264;

function defaultAppLayout(width: number) {
  const servers = Math.min(70, DEFAULT_SIDEBAR_WIDTH / Math.max(1, width) * 100);
  return { servers, main: 100 - servers };
}

const globalShortcuts: readonly GlobalShortcutBinding[] = [];

export function App({ persistWorkspace = false }: { persistWorkspace?: boolean }) {
  const view = useAppView();
  useConnections();
  const layout = usePersistentLayout('app-layout', defaultAppLayout);

  useEffect(() => installGlobalShortcuts(globalShortcuts), []);

  return (
    <div className="app">
      <AppHeader />
      <SessionBanner />
      <WorkspaceRestoreNotice />
      <WindowSnapshotWarning />
      <WorkspacePanelProvider persistent={persistWorkspace}>
        <WorkspaceCanvas hidden={view !== 'workspace'}>
          <Group orientation="horizontal" id="app-layout" className="group" {...layout}>
            <CollapsibleRegion id="servers" title="Servers" defaultSize={`${DEFAULT_SIDEBAR_WIDTH}px`} minSize="200px" collapsedLayout="content">
              <MovablePanel id="servers" title="Servers" Icon={ListIcon}>
                <ServerSidebar />
              </MovablePanel>
            </CollapsibleRegion>
            <Separator className="separator separator-vertical" aria-label="Resize panels" />
            <Panel id="main" minSize="30%">
              <WorkspaceTabs />
            </Panel>
          </Group>
        </WorkspaceCanvas>
      </WorkspacePanelProvider>
      {view === 'settings' ? <SettingsView /> : null}
      <HostKeyPrompt />
      <AiApprovalPrompt />
    </div>
  );
}
