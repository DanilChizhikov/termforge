import type { DockNode } from '../../state/workspaceDocking';

export const SERVERS_PANEL_ID = 'servers';

export interface ServersColumn {
  splitId: string;
  side: 'first' | 'second';
}

export function hasDockedTabs(node: DockNode | undefined): boolean {
  if (node === undefined) return false;
  if (node.kind === 'stack') return node.tabs.length > 0;
  return hasDockedTabs(node.first) || hasDockedTabs(node.second);
}

function findEdgeColumn(tree: DockNode | undefined, side: ServersColumn['side']): ServersColumn | undefined {
  let node = tree;
  while (node?.kind === 'split' && node.orientation === 'horizontal') {
    const child: DockNode = node[side];
    if (child.kind === 'stack' && !child.origin && child.tabs.length === 1 && child.tabs[0]?.panelId === SERVERS_PANEL_ID) {
      return { splitId: node.id, side };
    }
    node = child;
  }
  return undefined;
}

export function findServersColumn(tree: DockNode | undefined): ServersColumn | undefined {
  return findEdgeColumn(tree, 'first') ?? findEdgeColumn(tree, 'second');
}
