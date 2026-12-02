namespace DTech.Core.Workspace;

public sealed record WorkspaceRestore(WorkspaceSnapshot Snapshot, WorkspaceRestoreWarning? Warning)
{
    public WorkspaceState StateWithWindowSnapshots()
    {
        return WindowSnapshotCatalog.WithCatalog(Snapshot.State);
    }
}
