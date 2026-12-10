import { useContext, useLayoutEffect, useMemo, type ReactNode } from 'react';
import { Group, Panel, Separator, useGroupRef } from 'react-resizable-panels';
import { WORKSPACE_ROOT } from '../../state/dockTarget';
import { originStack, type DockNode, type DockStack } from '../../state/workspaceDocking';
import { usePanelCollapsed } from '../../state/workspaceLayout';
import { COLLAPSED_CONTENT_SIZE_PX, useRegionToggleState } from '../CollapsibleRegion';
import { DetachIcon } from '../icons/Icons';
import { PanelSlot } from './PanelSlot';
import { findServersColumn, SERVERS_PANEL_ID, type ServersColumn } from './serversColumn';
import { FloatingGestureContext } from './WorkspaceCanvas';
import { getDetachRect } from './workspaceDockGeometry';
import { useWorkspacePanels } from './WorkspacePanelProvider';

interface DockOrigin {
  slotId: string;
  panelId?: string;
  root?: ReactNode;
  serversColumn?: ServersColumn;
}

export function DockLayout({ origin, hidden }: { origin: DockOrigin; hidden?: boolean }) {
  const panels = useWorkspacePanels();
  const region = useRegionToggleState();
  if (panels?.anvilEnabled !== true) {
    return origin.panelId === undefined ? origin.root : <PanelSlot id={origin.slotId} panelId={origin.panelId} hidden={hidden ?? false} />;
  }
  const tree = panels?.trees.get(origin.slotId) ?? originStack(origin.slotId);
  const native = origin.panelId === undefined ? undefined : panels?.placements.get(origin.panelId);
  const hasNative = native?.mode === 'tiled' && native.slotId === origin.slotId;
  const visible = visibleTree(tree, hasNative || origin.slotId === WORKSPACE_ROOT, panels?.titles);
  const serversColumn = origin.slotId === WORKSPACE_ROOT ? findServersColumn(tree) : undefined;
  if (visible === null) return null;
  return (
    <div className="workspace-dock-layout" hidden={hidden} data-dock-collapsed={region?.collapsed || undefined}>
      <DockTile node={visible} origin={serversColumn === undefined ? origin : { ...origin, serversColumn }} />
    </div>
  );
}

function visibleTree(node: DockNode, hasNative: boolean, titles?: ReadonlyMap<string, string>): DockNode | null {
  if (node.kind === 'stack') {
    const tabs = node.tabs.filter((tab) => titles?.has(tab.panelId));
    return tabs.length > 0 || (node.origin && hasNative) ? { ...node, tabs } : null;
  }
  const first = visibleTree(node.first, hasNative, titles);
  const second = visibleTree(node.second, hasNative, titles);
  if (first === null) return second;
  if (second === null) return first;
  return { ...node, first, second };
}

function DockTile({ node, origin, collapsed = false }: { node: DockNode; origin: DockOrigin; collapsed?: boolean }) {
  if (node.kind === 'stack') {
    return node.id === WORKSPACE_ROOT ? origin.root : <TileStack stack={node} origin={origin} collapsed={collapsed} />;
  }
  return <SplitTile key={node.id} node={node} origin={origin} />;
}

function SplitTile({ node, origin }: { node: Extract<DockNode, { kind: 'split' }>; origin: DockOrigin }) {
  const panels = useWorkspacePanels();
  const groupRef = useGroupRef();
  const serversCollapsed = usePanelCollapsed(SERVERS_PANEL_ID);
  const serversSide = origin.serversColumn?.splitId === node.id ? origin.serversColumn.side : undefined;
  const firstCollapsed = serversSide === 'first' && serversCollapsed;
  const secondCollapsed = serversSide === 'second' && serversCollapsed;
  const firstId = `${node.id}-first`;
  const secondId = `${node.id}-second`;
  const separator = node.orientation === 'horizontal' ? 'separator-vertical' : 'separator-horizontal';
  const layout = useMemo(() => ({ [firstId]: node.firstSize, [secondId]: 100 - node.firstSize }), [firstId, secondId, node.firstSize]);
  const columnCollapsed = firstCollapsed || secondCollapsed;
  useLayoutEffect(() => {
    const group = groupRef.current;
    if (!columnCollapsed && group !== null && group.getLayout()[firstId] !== undefined) group.setLayout(layout);
  }, [columnCollapsed, firstId, groupRef, layout]);
  return (
    <Group
      groupRef={groupRef}
      id={node.id}
      orientation={node.orientation}
      defaultLayout={layout}
      onLayoutChanged={(measured, meta) => {
        const firstSize = (serversSide === undefined ? measured : meta.requestedLayout ?? measured)[firstId];
        if (meta.isUserInteraction && !columnCollapsed && firstSize !== undefined) panels?.resizeSplit(node.id, firstSize);
      }}
      className="group workspace-dock-split"
    >
      <Panel
        id={firstId}
        minSize={firstCollapsed ? COLLAPSED_CONTENT_SIZE_PX : '10%'}
        maxSize={firstCollapsed ? COLLAPSED_CONTENT_SIZE_PX : undefined}
      >
        <DockTile node={node.first} origin={origin} collapsed={firstCollapsed} />
      </Panel>
      <Separator className={`separator ${separator}`} aria-label="Resize docked panels" />
      <Panel
        id={secondId}
        minSize={secondCollapsed ? COLLAPSED_CONTENT_SIZE_PX : '10%'}
        maxSize={secondCollapsed ? COLLAPSED_CONTENT_SIZE_PX : undefined}
      >
        <DockTile node={node.second} origin={origin} collapsed={secondCollapsed} />
      </Panel>
    </Group>
  );
}

function TileStack({ stack, origin, collapsed }: { stack: DockStack; origin: DockOrigin; collapsed: boolean }) {
  const panels = useWorkspacePanels();
  const gesture = useContext(FloatingGestureContext);
  const native = origin.panelId === undefined ? undefined : panels?.placements.get(origin.panelId);
  const allTabs = stack.origin && origin.panelId !== undefined && native?.mode === 'tiled' && native.slotId === origin.slotId
    ? [{ panelId: origin.panelId, slotId: origin.slotId }, ...stack.tabs] : stack.tabs;
  const selected = allTabs.find((item) => item.panelId === stack.selected) ?? allTabs[0];
  if (selected === undefined || panels === null) return null;
  const title = panels.titles.get(selected.panelId) ?? selected.panelId;
  const tabbed = allTabs.length > 1;
  return (
    <section
      className="workspace-dock-tile"
      data-dock-anchor={stack.id}
      data-dock-native={stack.origin ? origin.panelId : undefined}
      data-dock-active={selected.panelId}
      data-dock-panels={allTabs.length}
      data-dock-collapsed={collapsed || undefined}
    >
      <header className="workspace-dock-header" data-dock-strip>
        {tabbed ? (
          <div className="workspace-dock-tabs" role="tablist" aria-label="Docked panels">
            {allTabs.map(({ panelId, slotId }) => (
              <button
                key={panelId}
                id={`dock-tab-${slotId}`}
                type="button"
                className="workspace-tab"
                role="tab"
                aria-selected={selected.panelId === panelId}
                aria-controls={`dock-body-${slotId}`}
                onClick={() => panels.selectTab(stack.id, panelId)}
                onPointerDown={(event) => gesture?.(event, { panelId, direction: 'detach' })}
              >
                {panels.titles.get(panelId) ?? panelId}
              </button>
            ))}
          </div>
        ) : stack.origin ? null : <span className="workspace-dock-title">{title}</span>}
        <button
          type="button"
          className="icon-btn"
          aria-label={`Detach ${title}`}
          title={`Detach ${title}`}
          onClick={(event) => {
            const tile = event.currentTarget.closest<HTMLElement>('[data-dock-anchor]');
            const canvas = tile?.closest<HTMLElement>('.workspace-canvas');
            if (tile === null || tile === undefined || canvas === null || canvas === undefined) return;
            panels.detachPanel(selected.panelId, getDetachRect(canvas, tile));
          }}
        >
          <DetachIcon />
        </button>
      </header>
      {allTabs.map(({ panelId, slotId }) => (
        <div
          key={slotId}
          id={tabbed ? `dock-body-${slotId}` : undefined}
          role={tabbed ? 'tabpanel' : undefined}
          aria-labelledby={tabbed ? `dock-tab-${slotId}` : undefined}
          className="workspace-dock-body"
          hidden={selected.panelId !== panelId}
        >
          <PanelSlot id={slotId} panelId={panelId} />
        </div>
      ))}
    </section>
  );
}
