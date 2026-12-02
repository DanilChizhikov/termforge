using System.Text.Json.Serialization;

namespace DTech.Core.Workspace;

public sealed record WindowLayout
{
    public IReadOnlyList<WindowPanel> Placements { get; init; } = [];

    public IReadOnlyList<WindowDockTree> Trees { get; init; } = [];

    public int NextId { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public WorkspaceLayoutState? Workspace { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public bool? CommandHistoryOpen { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public WorkspaceFilePanes? FilePanes { get; init; }
}
