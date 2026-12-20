import { type Tree } from '@nx/devkit';
import { VersionActions } from 'nx/release';

/**
 * VersionActions implementation for Go projects.
 *
 * Go doesn't store its version in source code, so:
 * - No manifest file support (validManifestFilenames = null)
 * - Disk-based version resolution is unsupported
 * - Nx resolves the current version from git tags
 * - Version updates only produce git tags; no source file changes
 * - Dependency updates are no-ops; sibling require directives are updated manually
 */
export default class GoVersionActions extends VersionActions {
  validManifestFilenames: string[] | null = null;

  /**
   * Go doesn't store version in source files, so disk-based resolution is not supported.
   */
  async readCurrentVersionFromSourceManifest(): Promise<{
    currentVersion: string;
    manifestPath: string;
  } | null> {
    return null;
  }

  /**
   * Registry resolution is handled by the configured git-tag resolver.
   */
  async readCurrentVersionFromRegistry(): Promise<{
    currentVersion: string | null;
    logText: string;
  } | null> {
    return null;
  }

  /**
   * Go workspace dependencies are resolved via go.work, not versioned requires.
   * This is a no-op; dependency version updates are not supported for Go.
   */
  async readCurrentVersionOfDependency(): Promise<{
    currentVersion: string | null;
    dependencyCollection: string | null;
  }> {
    return { currentVersion: null, dependencyCollection: null };
  }

  /**
   * Go versions are managed via git tags, not source files.
   * This returns a log message indicating the version will be tagged.
   */
  async updateProjectVersion(
    _tree: Tree,
    newVersion: string,
  ): Promise<string[]> {
    return [
      `Go version ${newVersion} will be recorded by the Nx release git tag.`,
    ];
  }

  /**
   * Go workspace dependencies are not versioned in go.mod files.
   * This is a no-op for workspace dependencies.
   */
  async updateProjectDependencies(): Promise<string[]> {
    return [];
  }
}
