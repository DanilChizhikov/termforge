using System.Text.Json;

namespace DTech.Core.Workspace;

internal static class WindowSnapshotCatalog
{
    private const int MaxUserSnapshots = 10;
    private const int MaxNameLength = 50;
    private const string DefaultId = "default";
    private const string DefaultName = "Default";

    private static readonly IReadOnlyList<WindowSnapshot> DefaultCatalog = Array.AsReadOnly(new[] { CreateDefault() });
    private static readonly string DefaultLayoutJson = SerializeLayout(DefaultCatalog[0].Layout);

    public static WorkspaceStateError? Validate(WorkspaceState state)
    {
        if (state.ActiveSnapshotId is not null && !WorkspaceValueRules.IsIdentifier(state.ActiveSnapshotId))
        {
            return new WorkspaceStateError("The active window snapshot id is invalid.");
        }

        if (state.Snapshots is not { } snapshots)
        {
            return null;
        }

        if (snapshots.Count > MaxUserSnapshots + 1)
        {
            return new WorkspaceStateError($"Up to {MaxUserSnapshots} user window snapshots can be saved.");
        }

        if (snapshots.Count == 0 || !IsUnchangedDefault(snapshots[0]))
        {
            return new WorkspaceStateError("The Default window snapshot is required and cannot be changed.");
        }

        var ids = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { DefaultId };
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { DefaultName };
        for (var i = 1; i < snapshots.Count; i++)
        {
            var snapshot = snapshots[i];
            var name = snapshot?.Name?.Trim();
            if (snapshot is null || !WorkspaceValueRules.IsIdentifier(snapshot.Id) || !ids.Add(snapshot.Id)
                || string.IsNullOrEmpty(name) || name.Length > MaxNameLength || name.Any(char.IsControl) || !names.Add(name)
                || snapshot.Layout is null || WindowLayoutValidator.Validate(snapshot.Layout) is not null)
            {
                return new WorkspaceStateError("A window snapshot is invalid or has a duplicate id or name.");
            }
        }

        return state.ActiveSnapshotId is null || snapshots.Any(snapshot => snapshot.Id == state.ActiveSnapshotId)
            ? null
            : new WorkspaceStateError("The active window snapshot does not exist.");
    }

    public static WorkspaceState WithCatalog(WorkspaceState state, WorkspaceState? previous = null, string? restoredSnapshotId = null)
    {
        var snapshots = NormalizeSnapshots(state.Snapshots, previous?.Snapshots, restoredSnapshotId);
        var previousId = previous?.ActiveSnapshotId;
        var activeId = state.ActiveSnapshotId ?? (snapshots.Any(snapshot => snapshot.Id == previousId) ? previousId : DefaultId);
        return state with { Snapshots = snapshots, ActiveSnapshotId = activeId };
    }

    private static IReadOnlyList<WindowSnapshot> NormalizeSnapshots(
        IReadOnlyList<WindowSnapshot>? incoming, IReadOnlyList<WindowSnapshot>? previous, string? restoredSnapshotId)
    {
        if (incoming is null)
        {
            return previous ?? DefaultCatalog;
        }

        var remaining = incoming.Skip(1).ToDictionary(snapshot => snapshot.Id, StringComparer.Ordinal);
        var ordered = new List<WindowSnapshot>(incoming.Count) { DefaultCatalog[0] };
        if (previous is not null)
        {
            for (var i = 1; i < previous.Count; i++)
            {
                if (remaining.Remove(previous[i].Id, out var snapshot))
                {
                    ordered.Add(snapshot with { Name = snapshot.Name.Trim() });
                }
            }
        }

        WindowSnapshot? restored = null;
        var restoredIndex = 0;
        for (var i = 1; i < incoming.Count; i++)
        {
            var snapshot = incoming[i];
            if (remaining.ContainsKey(snapshot.Id))
            {
                var normalized = snapshot with { Name = snapshot.Name.Trim() };
                if (snapshot.Id == restoredSnapshotId)
                {
                    restored = normalized;
                    restoredIndex = i;
                }
                else
                {
                    ordered.Add(normalized);
                }
            }
        }

        if (restored is not null)
        {
            var index = Math.Min(restoredIndex, ordered.Count);
            ordered.Insert(index, restored);
        }

        return ordered.AsReadOnly();
    }

    private static bool IsUnchangedDefault(WindowSnapshot? snapshot)
    {
        return snapshot is { Id: DefaultId, Name: DefaultName, Layout: { } layout }
            && WindowLayoutValidator.Validate(layout) is null && SerializeLayout(layout) == DefaultLayoutJson;
    }

    private static string SerializeLayout(WindowLayout layout)
    {
        return JsonSerializer.Serialize(layout, WorkspaceStateSchema.JsonOptions);
    }

    private static WindowSnapshot CreateDefault()
    {
        var panelIds = new[] { "servers", "local-files", "remote-files", "transfers", "docker", "diagnostics", "network-diagnostics", "history" };
        var placement = new WindowPanelPlacement("tiled");
        var placements = panelIds.Select(id => new WindowPanel(id, id, placement with { SlotId = id })).ToArray();
        var state = new WorkspaceLayoutState { ActiveView = "workspace" };
        var layout = new WindowLayout { Placements = Array.AsReadOnly(placements), Workspace = state, CommandHistoryOpen = true };
        return new WindowSnapshot(DefaultId, DefaultName, layout);
    }
}
