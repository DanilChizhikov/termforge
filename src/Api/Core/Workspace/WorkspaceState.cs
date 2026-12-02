using System.Text.Json.Serialization;

namespace DTech.Core.Workspace;

public sealed record WorkspaceState : WorkspaceLayoutState
{
    public static WorkspaceState Empty { get; } = new();

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public WindowLayout? WindowLayout { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<WindowSnapshot>? Snapshots { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? ActiveSnapshotId { get; init; }

    public WorkspaceState WithoutWindowState()
    {
        return this with { WindowLayout = null, Snapshots = null, ActiveSnapshotId = null };
    }
}
