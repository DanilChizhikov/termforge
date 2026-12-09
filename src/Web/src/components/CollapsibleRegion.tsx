import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { Panel, usePanelRef } from 'react-resizable-panels';
import { getWorkspaceLayoutRevision, isPanelCollapsed, recordPanelCollapsed, usePanelCollapsed, useWorkspaceLayoutRevision } from '../state/workspaceLayout';
import { ChevronDownIcon, ChevronRightIcon } from './icons/Icons';

export interface CollapsibleRegionProps {
  id: string;
  title: string;
  defaultSize: string;
  minSize: string;
  hidden?: boolean;
  keepMounted?: boolean;
  collapseEnabled?: boolean;
  collapsedLayout?: CollapsedLayout;
  children: ReactNode;
}

export type CollapsedLayout = 'header' | 'rail' | 'content';

export interface RegionToggleState {
  title: string;
  collapsed: boolean;
  toggle: () => void;
}

const COLLAPSED_HEADER_SIZE_PX = 28;

const COLLAPSED_RAIL_SIZE_PX = 32;

export const COLLAPSED_CONTENT_SIZE_PX = 60;

const COLLAPSED_SIZES_PX: Record<CollapsedLayout, number> = {
  header: COLLAPSED_HEADER_SIZE_PX,
  rail: COLLAPSED_RAIL_SIZE_PX,
  content: COLLAPSED_CONTENT_SIZE_PX,
};

const RegionToggleContext = createContext<RegionToggleState | null>(null);

export function useRegionToggleState(): RegionToggleState | null {
  return useContext(RegionToggleContext);
}

export function RegionToggle({ state }: { state?: RegionToggleState | null }) {
  const inherited = useRegionToggleState();
  const region = state === undefined ? inherited : state;
  if (region === null) {
    return null;
  }
  return (
    <button
      type="button"
      className="icon-btn icon-btn-sm region-toggle"
      aria-expanded={!region.collapsed}
      aria-label={`${region.collapsed ? 'Expand' : 'Collapse'} ${region.title}`}
      onClick={region.toggle}
    >
      {region.collapsed ? <ChevronRightIcon size={13} /> : <ChevronDownIcon size={13} />}
    </button>
  );
}

export function CollapsibleRegion({
  id,
  title,
  defaultSize,
  minSize,
  hidden = false,
  keepMounted = false,
  collapseEnabled = true,
  collapsedLayout = 'header',
  children,
}: CollapsibleRegionProps) {
  const panelRef = usePanelRef();
  const revision = useWorkspaceLayoutRevision();
  const applied = useRef(-1);
  const savedCollapsed = usePanelCollapsed(id);
  const collapsed = collapseEnabled && savedCollapsed;

  useEffect(() => {
    if (!collapseEnabled) {
      applied.current = -1;
      return;
    }
    const desired = isPanelCollapsed(id);
    const panel = panelRef.current;
    if (desired) panel?.collapse();
    else if (applied.current >= 0 && panel?.isCollapsed()) panel.expand();
    applied.current = revision;
  }, [collapseEnabled, id, panelRef, revision]);

  const toggle = () => {
    const panel = panelRef.current;
    if (collapsed) {
      panel?.expand();
    } else {
      panel?.collapse();
    }
    recordPanelCollapsed(id, !collapsed);
  };

  const syncCollapsedState = () => {
    const panel = panelRef.current;
    if (collapseEnabled && panel && applied.current === getWorkspaceLayoutRevision()) {
      const next = panel.isCollapsed();
      recordPanelCollapsed(id, next);
    }
  };

  const toggleState: RegionToggleState = { title, collapsed, toggle };
  const isRail = collapsedLayout === 'rail';
  const isHeader = collapsedLayout === 'header';
  const rendersOwnCollapsedState = collapsedLayout === 'content';
  const collapsedSize = COLLAPSED_SIZES_PX[collapsedLayout];

  return (
    <Panel
      id={id}
      hidden={hidden}
      panelRef={panelRef}
      collapsible={collapseEnabled}
      collapsedSize={collapsedSize}
      defaultSize={defaultSize}
      minSize={minSize}
      onResize={syncCollapsedState}
      className="region"
    >
      <RegionToggleContext.Provider value={collapseEnabled ? toggleState : null}>
        <section aria-label={title} className="region-content">
          {collapsed && isRail ? (
            <header className="region-rail">
              <RegionToggle />
              <span className="section-label region-rail-label">{title}</span>
            </header>
          ) : null}
          {collapsed && isHeader ? (
            <header className="region-header">
              <span className="section-label">{title}</span>
              <RegionToggle />
            </header>
          ) : null}
          {collapsed && !keepMounted && !rendersOwnCollapsedState ? null : (
            <div className="region-body" hidden={collapsed && !rendersOwnCollapsedState}>
              {children}
            </div>
          )}
        </section>
      </RegionToggleContext.Provider>
    </Panel>
  );
}
