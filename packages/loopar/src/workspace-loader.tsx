const Workspaces: Record<string, any> = {};

// Workspace modules by path without extension: a workspace may be .jsx or .tsx.
const workspaceModules = Object.fromEntries(
  Object.entries(import.meta.glob("./workspace/*/*-workspace.{jsx,tsx}"))
    .map(([file, load]) => [file.replace(/\.(jsx|tsx)$/, ""), load])
);

export async function WorkspaceLoader(workspace?): Promise<any> {
  return new Promise((resolve) => {
    if (Workspaces[workspace]) {
      return resolve(Workspaces[workspace]);
    } else {
      const load = workspaceModules[`./workspace/${workspace}/${workspace}-workspace`];
      (load ? load() : Promise.reject(new Error(`Workspace ${workspace} not found`))).then((Workspace) => {
        Workspaces[workspace] = Workspace;
        return resolve(Workspace);
      });
    }
  });
}
