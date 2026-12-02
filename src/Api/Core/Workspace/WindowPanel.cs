using System.Text.Json.Serialization;

namespace DTech.Core.Workspace;

public sealed record WindowPanel(string Id, string OriginSlotId, WindowPanelPlacement Placement)
{
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public WindowPanelResource? Resource { get; init; }
}
