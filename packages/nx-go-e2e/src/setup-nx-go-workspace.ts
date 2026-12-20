import { readJsonFile, workspaceRoot, writeJsonFile } from '@nx/devkit';
import { ensureNxProject } from '@nx/plugin/testing';
import { join } from 'node:path';

const pluginDistPath = 'dist/packages/nx-go';

export function setupNxGoWorkspace(): void {
  const pluginPackageJsonPath = join(
    workspaceRoot,
    pluginDistPath,
    'package.json',
  );
  const pluginPackageJson = readJsonFile(pluginPackageJsonPath);
  const installedDevkitPackageJson = readJsonFile(
    require.resolve('@nx/devkit/package.json'),
  );

  pluginPackageJson.dependencies['@nx/devkit'] =
    installedDevkitPackageJson.version;
  writeJsonFile(pluginPackageJsonPath, pluginPackageJson);

  ensureNxProject('@nx-go/nx-go', pluginDistPath);
}
