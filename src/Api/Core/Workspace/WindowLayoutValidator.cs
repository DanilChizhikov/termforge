namespace DTech.Core.Workspace;

internal static class WindowLayoutValidator
{
    private const string WorkspaceRoot = "workspace-root";
    private const int MaxPanels = 200;
    private const int MaxDepth = 40;

    public static WorkspaceStateError? Validate(WindowLayout? layout)
    {
        if (layout is null)
        {
            return null;
        }

        if (!HasValidDockLayout(layout)
            || (layout.FilePanes is { } panes && (!IsFilePane(panes.Left) || !IsFilePane(panes.Right))))
        {
            return new WorkspaceStateError("The window layout is invalid.");
        }

        return layout.Workspace is null ? null : WorkspaceStateValidator.ValidateLayoutState(layout.Workspace);
    }

    private static bool HasValidDockLayout(WindowLayout layout)
    {
        if (layout.NextId is < 0 or int.MaxValue
            || layout.Placements is null || layout.Placements.Count > MaxPanels
            || layout.Trees is null || layout.Trees.Count > MaxPanels)
        {
            return false;
        }

        var context = new DockValidationContext(layout.NextId);
        for (var i = 0; i < layout.Placements.Count; i++)
        {
            var panel = layout.Placements[i];
            if (panel is null || !IsDockId(panel.Id) || !IsDockId(panel.OriginSlotId)
                || !IsPlacement(panel.Placement) || !IsResource(panel.Resource)
                || !context.Panels.TryAdd(panel.Id, panel) || !context.Origins.TryAdd(panel.OriginSlotId, panel.Id))
            {
                return false;
            }
        }

        for (var i = 0; i < layout.Trees.Count; i++)
        {
            var tree = layout.Trees[i];
            if (tree is null || tree.OriginId is null || (tree.OriginId != WorkspaceRoot && !context.Origins.ContainsKey(tree.OriginId))
                || !context.TreeOrigins.Add(tree.OriginId))
            {
                return false;
            }

            var root = new DockNodeVisit(tree.OriginId, tree.Root, 1);
            if (!IsNode(root, context))
            {
                return false;
            }
        }

        return true;
    }

    private static bool IsNode(DockNodeVisit visit, DockValidationContext context)
    {
        var node = visit.Node;
        if (node is null || visit.Depth > MaxDepth || !IsDockId(node.Id) || !context.Nodes.Add(node.Id))
        {
            return false;
        }

        if (node.Kind == "stack")
        {
            return IsStack(visit, context);
        }

        if (node.Kind != "split" || node.Orientation is not ("horizontal" or "vertical")
            || node.FirstSize is not (> 0 and < 100) || !IsGeneratedId(node.Id, "dock-split-", context.NextId))
        {
            return false;
        }

        var first = new DockNodeVisit(visit.OriginId, node.First, visit.Depth + 1);
        var second = new DockNodeVisit(visit.OriginId, node.Second, visit.Depth + 1);
        return IsNode(first, context) && IsNode(second, context);
    }

    private static bool IsStack(DockNodeVisit visit, DockValidationContext context)
    {
        var node = visit.Node!;
        if (node.Tabs is null || node.Tabs.Count > MaxPanels || node.Origin is null)
        {
            return false;
        }

        if (node.Origin.Value ? node.Id != visit.OriginId : !IsGeneratedId(node.Id, "dock-stack-", context.NextId))
        {
            return false;
        }

        var hasSelection = node.Selected is null
            || (node.Origin.Value && context.Origins.TryGetValue(node.Id, out var native) && native == node.Selected);
        for (var i = 0; i < node.Tabs.Count; i++)
        {
            var tab = node.Tabs[i];
            if (tab is null || tab.PanelId is null || !context.Panels.TryGetValue(tab.PanelId, out var panel)
                || !IsGeneratedId(tab.SlotId, "dock-slot-", context.NextId)
                || !context.DockedPanels.Add(tab.PanelId) || !context.DockSlots.Add(tab.SlotId)
                || panel.Placement.Mode != "tiled" || panel.Placement.SlotId != tab.SlotId)
            {
                return false;
            }

            hasSelection |= node.Selected == tab.PanelId;
        }

        return hasSelection;
    }

    private static bool IsGeneratedId(string? id, string prefix, int nextId)
    {
        return id is not null && id.StartsWith(prefix, StringComparison.Ordinal)
            && int.TryParse(id.AsSpan(prefix.Length), out var number) && number > 0 && number <= nextId;
    }

    private static bool IsPlacement(WindowPanelPlacement? placement)
    {
        return placement?.Mode switch
        {
            "tiled" => IsDockId(placement.SlotId),
            "floating" => IsRect(placement.Rect) && IsDockId(placement.ReturnSlotId)
                && (placement.ReturnStackId is null || IsDockId(placement.ReturnStackId)),
            _ => false,
        };
    }

    private static bool IsRect(WindowRect? rect)
    {
        return rect is not null
            && double.IsFinite(rect.X) && double.IsFinite(rect.Y)
            && double.IsFinite(rect.Width) && rect.Width > 0
            && double.IsFinite(rect.Height) && rect.Height > 0
            && double.IsFinite(rect.X + rect.Width) && double.IsFinite(rect.Y + rect.Height);
    }

    private static bool IsResource(WindowPanelResource? resource)
    {
        return resource is null || (resource.ConnectionId != Guid.Empty && WorkspaceValueRules.IsPath(resource.ResourceId));
    }

    private static bool IsFilePane(WorkspaceFilePaneLocation? location)
    {
        return location is not null
            && (location.Source is null or "local" || (Guid.TryParseExact(location.Source, "D", out var id) && id != Guid.Empty))
            && (location.Path is null || WorkspaceValueRules.IsPath(location.Path));
    }

    private static bool IsDockId(string? id)
    {
        if (string.IsNullOrEmpty(id) || id.Length > WorkspaceStateLimits.MaxPathLength + 37)
        {
            return false;
        }

        return !id.Any(char.IsControl);
    }

    private sealed class DockValidationContext(int nextId)
    {
        public int NextId { get; } = nextId;
        public Dictionary<string, WindowPanel> Panels { get; } = new(StringComparer.Ordinal);
        public Dictionary<string, string> Origins { get; } = new(StringComparer.Ordinal);
        public HashSet<string> TreeOrigins { get; } = new(StringComparer.Ordinal);
        public HashSet<string> Nodes { get; } = new(StringComparer.Ordinal);
        public HashSet<string> DockedPanels { get; } = new(StringComparer.Ordinal);
        public HashSet<string> DockSlots { get; } = new(StringComparer.Ordinal);
    }

    private readonly record struct DockNodeVisit(string OriginId, WindowDockNode? Node, int Depth);
}
