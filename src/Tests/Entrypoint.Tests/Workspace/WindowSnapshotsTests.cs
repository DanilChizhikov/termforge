using System.Net;
using System.Text.Json;
using DTech.Core.Workspace;
using DTech.Entrypoint.Tests.Terminals.Support;
using FluentAssertions;

namespace DTech.Entrypoint.Tests.Workspace;

[TestClass]
public sealed class WindowSnapshotsTests
{
    private const string WorkspacePath = "/api/workspace";

    public TestContext TestContext { get; set; } = null!;

    [TestMethod]
    public async Task Save_WindowLayoutsPersistWithStableOrderAndSurviveALegacyWrite()
    {
        await using var api = await TerminalApiHarness.StartAsync(TestContext);
        var initial = await LoadAsync(api);
        var builtIn = initial.Snapshots.Should().ContainSingle().Subject;
        builtIn.Id.Should().Be("default");
        builtIn.Name.Should().Be("Default");
        builtIn.Layout.Placements.Should().OnlyContain(panel => panel.Placement.Mode == "tiled");
        builtIn.Layout.Workspace!.TerminalTabs.Should().BeEmpty();

        var rect = new WindowRect { X = 80, Y = 48, Width = 400, Height = 280 };
        var floating = new WindowPanelPlacement("floating") { Rect = rect, ReturnSlotId = "servers" };
        var panel = new WindowPanel("servers", "servers", floating);
        var layout = new WindowLayout { Placements = [panel] };
        var first = new WindowSnapshot("first", "  Admin  ", layout);
        var second = new WindowSnapshot("second", "Monitoring", new WindowLayout());
        var updated = initial with { WindowLayout = layout, Snapshots = [builtIn, first, second], ActiveSnapshotId = first.Id };
        await SaveSuccessfullyAsync(api, updated);

        var restored = await LoadAsync(api);
        restored.WindowLayout.Should().BeEquivalentTo(layout);
        restored.Snapshots![1].Name.Should().Be("Admin");
        restored.Snapshots![1].Layout.Should().BeEquivalentTo(layout);
        var reordered = updated with { Snapshots = [builtIn, second, first] };
        await SaveSuccessfullyAsync(api, reordered);

        var legacy = new WorkspaceState { ActiveView = "diagnostics" };
        await SaveSuccessfullyAsync(api, legacy);

        restored = await LoadAsync(api);
        restored.ActiveView.Should().Be("diagnostics");
        restored.ActiveSnapshotId.Should().Be("first");
        restored.Snapshots!.Select(snapshot => snapshot.Id).Should().Equal("default", "first", "second");
    }

    [TestMethod]
    public async Task Save_RestoresADeletedSnapshotToItsOriginalPosition()
    {
        await using var api = await TerminalApiHarness.StartAsync(TestContext);
        var initial = await LoadAsync(api);
        var builtIn = initial.Snapshots![0];
        var layout = new WindowLayout();
        var first = new WindowSnapshot("first", "First", layout);
        var deleted = new WindowSnapshot("deleted", "Deleted", layout);
        var last = new WindowSnapshot("last", "Last", layout);
        var added = new WindowSnapshot("added", "Added", layout);
        var original = initial with { Snapshots = [builtIn, first, deleted, last] };
        await SaveSuccessfullyAsync(api, original);
        var afterDeletion = initial with { Snapshots = [builtIn, first, last, added], ActiveSnapshotId = added.Id };
        await SaveSuccessfullyAsync(api, afterDeletion);

        var restoredState = afterDeletion with { Snapshots = [builtIn, first, deleted, last, added] };
        var undo = new WorkspaceSnapshot(restoredState, []) { RestoredSnapshotId = deleted.Id };
        using var response = await api.SendAsync(HttpMethod.Put, WorkspacePath, undo);
        response.StatusCode.Should().Be(HttpStatusCode.NoContent);

        var restored = await LoadAsync(api);
        restored.Snapshots!.Select(snapshot => snapshot.Id).Should().Equal("default", "first", "deleted", "last", "added");
        restored.ActiveSnapshotId.Should().Be(added.Id);

        var invalidUndo = undo with { RestoredSnapshotId = builtIn.Id };
        using var invalidResponse = await api.SendAsync(HttpMethod.Put, WorkspacePath, invalidUndo);
        invalidResponse.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [TestMethod]
    public async Task Save_EnforcesCatalogLimitUniqueNamesAndImmutableDefault()
    {
        await using var api = await TerminalApiHarness.StartAsync(TestContext);
        var initial = await LoadAsync(api);
        var builtIn = initial.Snapshots![0];
        var empty = new WindowLayout();
        var users = Enumerable.Range(1, 10).Select(index => new WindowSnapshot($"snapshot-{index}", $"Layout {index}", empty));
        var atLimit = initial with { Snapshots = [builtIn, ..users] };
        await SaveSuccessfullyAsync(api, atLimit);

        var extra = new WindowSnapshot("extra", "Extra", empty);
        var reserved = new WindowSnapshot("reserved", " default ", empty);
        var duplicate = new WindowSnapshot("duplicate", " LAYOUT 1 ", empty);
        var tooLong = new WindowSnapshot("long", new string('x', 51), empty);
        var invalidStates = new[]
        {
            atLimit with { Snapshots = [..atLimit.Snapshots!, extra] },
            atLimit with { Snapshots = [builtIn, reserved] },
            atLimit with { Snapshots = [builtIn, atLimit.Snapshots![1], duplicate] },
            atLimit with { Snapshots = [builtIn, tooLong] },
            atLimit with { Snapshots = [builtIn with { Layout = empty }] },
            atLimit with { Snapshots = [] },
        };
        for (var i = 0; i < invalidStates.Length; i++)
        {
            var snapshot = new WorkspaceSnapshot(invalidStates[i], []);
            using var response = await api.SendAsync(HttpMethod.Put, WorkspacePath, snapshot);
            response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        }

        var restored = await LoadAsync(api);
        restored.Snapshots.Should().HaveCount(11);
    }

    private static async Task<WorkspaceState> LoadAsync(TerminalApiHarness api)
    {
        using var response = await api.SendAsync(HttpMethod.Get, WorkspacePath, null);
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var body = await api.ReadJsonAsync(response);
        var state = body.GetProperty("state");
        return state.Deserialize<WorkspaceState>(WorkspaceStateSchema.JsonOptions)!;
    }

    private static async Task SaveSuccessfullyAsync(TerminalApiHarness api, WorkspaceState state)
    {
        var snapshot = new WorkspaceSnapshot(state, []);
        using var response = await api.SendAsync(HttpMethod.Put, WorkspacePath, snapshot);
        response.StatusCode.Should().Be(HttpStatusCode.NoContent);
    }
}
