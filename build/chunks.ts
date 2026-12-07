const groups = new Map([
  ["react", "vendor-react"],
  ["react-dom", "vendor-react"],
  ["scheduler", "vendor-react"],
  ["react-router", "vendor-router"],
  ["react-router-dom", "vendor-router"],
  ["react-select", "vendor-select"],
]);

export const getVendorChunk = (id: string): string | undefined => {
  const packagePath = id.replaceAll("\\", "/").split("/node_modules/").at(-1);
  if (!packagePath || packagePath === id.replaceAll("\\", "/")) return undefined;
  return groups.get(packagePath.split("/")[0]);
};

export const getApplicationChunk = (id: string): string | undefined => {
  const normalized = id.replaceAll("\\", "/");
  // Keep this shared predicate outside the registry chunk used by private pages.
  if (normalized.endsWith("/src/domain/accountAccessState.ts")) return "shared-account-access";
  if (normalized.endsWith("/src/domain/backupRegistryComparison.ts")) return "feature-backup-registries";
  return getVendorChunk(id);
};
