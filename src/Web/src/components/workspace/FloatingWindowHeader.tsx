import { useId, useRef, useState, type ComponentType, type PointerEvent } from 'react';
import { getGlobalShortcutAvailability } from '../../keyboard/globalShortcuts';
import { workspaceShortcutLabels } from '../../keyboard/shortcutLabels';
import { WORKSPACE_SHORTCUT_CODES } from '../../keyboard/workspaceShortcutCodes';
import { ChevronDownIcon, CloseIcon, DockIcon, type IconProps } from '../icons/Icons';
import { runWorkspacePanelCommand, type WorkspacePanelCommand } from './workspacePanelCommands';
import { useWorkspacePanels } from './WorkspacePanelProvider';

interface FloatingWindowHeaderProps {
  panelId: string;
  title: string;
  Icon: ComponentType<IconProps>;
  onMove: (event: PointerEvent<HTMLDivElement>) => void;
  onDock: () => void;
  onClose: () => void;
}

const actions = [
  { title: 'Dock to nearest zone', command: 'dockNearest' },
  { title: 'Return to tiled layout', command: 'toggleFloating' },
] as const;

export function FloatingWindowHeader({ panelId, title, Icon, onMove, onDock, onClose }: FloatingWindowHeaderProps) {
  const panels = useWorkspacePanels();
  const canvas = panels?.floatingLayer?.closest<HTMLDivElement>('.workspace-canvas');
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const actionsId = useId();
  const availability = getGlobalShortcutAvailability();

  const close = () => {
    trigger.current?.focus();
    setOpen(false);
  };

  const run = (action: WorkspacePanelCommand) => {
    close();
    if (canvas != null && panels !== null) runWorkspacePanelCommand(panels, canvas, { action, id: panelId });
  };

  return (
    <header
      className="floating-window-header"
      onContextMenu={(event) => {
        event.preventDefault();
        trigger.current?.focus();
        setOpen(true);
      }}
    >
      <div className="floating-window-title" onPointerDown={onMove}>
        <Icon />
        <span title={title}>{title}</span>
      </div>
      <button type="button" className="icon-btn" aria-label="Dock" title="Dock" onClick={onDock}>
        <DockIcon />
      </button>
      <div
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || !open) return;
          event.preventDefault();
          event.stopPropagation();
          close();
        }}
      >
        <button
          ref={trigger}
          type="button"
          className="icon-btn"
          aria-label="Floating window actions"
          aria-expanded={open}
          aria-controls={open ? actionsId : undefined}
          onClick={() => {
            trigger.current?.focus();
            setOpen(!open);
          }}
        >
          <ChevronDownIcon />
        </button>
        {open && (
          <div className="floating-window-action-list" id={actionsId} role="group" aria-label="Floating window actions">
            {actions.map(({ title, command }) => {
              const labels = workspaceShortcutLabels(WORKSPACE_SHORTCUT_CODES[command], availability);
              return (
                <button key={command} type="button" className="btn btn-ghost" aria-keyshortcuts={labels?.aria}
                  onClick={() => run(command)}>
                  {title}
                  {labels && <kbd className="kbd shortcut-key" aria-hidden="true">{labels.visual}</kbd>}
                </button>
              );
            })}
          </div>
        )}
      </div>
      <button type="button" className="icon-btn" aria-label="Close floating window" onClick={onClose}>
        <CloseIcon />
      </button>
    </header>
  );
}
