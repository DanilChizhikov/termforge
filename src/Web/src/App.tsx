import { Group, Panel, Separator } from 'react-resizable-panels';
import { AppHeader } from './components/AppHeader';
import { CollapsibleRegion } from './components/CollapsibleRegion';
import { AiApprovalPrompt } from './components/AiApprovalPrompt';
import { AnvilOffer } from './components/AnvilOffer';
import { HostKeyPrompt } from './components/HostKeyPrompt';
import { ServerSidebar } from './components/ServerSidebar';
import { SessionBanner } from './components/SessionBanner';
import { SettingsView } from './components/settings/SettingsView';
import { WindowSnapshotWarning } from './components/WindowSnapshotWarning';
import { WorkspaceRestoreNotice } from './components/WorkspaceRestoreNotice';
import { WorkspaceTabs } from './components/WorkspaceTabs';
import { ListIcon } from './components/icons/Icons';
import { MovablePanel } from './components/workspace/MovablePanel';
import { hasDockedTabs, SERVERS_PANEL_ID } from './components/workspace/serversColumn';
import { WorkspaceCanvas } from './components/workspace/WorkspaceCanvas';
import { isPanelAway, useWorkspacePanels, WorkspacePanelProvider } from './components/workspace/WorkspacePanelProvider';
import { WorkspaceShortcuts } from './components/workspace/WorkspaceShortcuts';
import { useAnvilPreference } from './state/anvilPreference';
import { useAppView } from './state/appView';
import { useConnections } from './state/connections';
import { usePersistentLayout } from './state/workspaceLayout';

const DEFAULT_SIDEBAR_WIDTH = 264;

function defaultAppLayout(width: number) {
  const servers = Math.min(70, DEFAULT_SIDEBAR_WIDTH / Math.max(1, width) * 100);
  return { servers, main: 100 - servers };
}

function ServersRegion() {
  const panels = useWorkspacePanels();
  const away = isPanelAway(panels?.placements.get(SERVERS_PANEL_ID), SERVERS_PANEL_ID);
  const hidden = away && !hasDockedTabs(panels?.trees.get(SERVERS_PANEL_ID));
  return (
    <>
      <CollapsibleRegion
        id={SERVERS_PANEL_ID}
        title="Servers"
        defaultSize={`${DEFAULT_SIDEBAR_WIDTH}px`}
        minSize="200px"
        hidden={hidden}
        collapseEnabled={!away}
        collapsedLayout="content"
      >
        <MovablePanel id={SERVERS_PANEL_ID} title="Servers" Icon={ListIcon}>
          <ServerSidebar />
        </MovablePanel>
      </CollapsibleRegion>
      <Separator hidden={hidden} className="separator separator-vertical" aria-label="Resize panels" />
    </>
  );
}

export function App({ persistWorkspace = false }: { persistWorkspace?: boolean }) {
  const view = useAppView();
  const preference = useAnvilPreference();
  const anvilEnabled = preference === true;
  useConnections();
  const layout = usePersistentLayout('app-layout', defaultAppLayout);

  return (
    <div className="app">
      <AppHeader anvilEnabled={anvilEnabled} />
      <SessionBanner />
      {preference === null && view === 'workspace' && <AnvilOffer />}
      <WorkspaceRestoreNotice />
      {anvilEnabled && <WindowSnapshotWarning />}
      <WorkspacePanelProvider persistent={persistWorkspace} anvilEnabled={anvilEnabled}>
        <WorkspaceCanvas hidden={view !== 'workspace'}>
          <Group orientation="horizontal" id="app-layout" className="group" {...layout}>
            <ServersRegion />
            <Panel id="main" minSize="30%">
              <WorkspaceTabs />
            </Panel>
          </Group>
        </WorkspaceCanvas>
        <WorkspaceShortcuts hidden={view !== 'workspace'} />
      </WorkspacePanelProvider>
      {view === 'settings' ? <SettingsView anvilEnabled={anvilEnabled} /> : null}
      <HostKeyPrompt />
      <AiApprovalPrompt />
    </div>
  );
}
