export interface NxGoPluginOptions {
  /**
   * If true, the plugin will not require
   * to have Go installed to compute a Nx workspace graph.
   *
   * Be aware that if Go is not installed, the plugin will not be able
   * to detect dependencies between Go projects and this is source of misunderstanding.
   */
  skipGoDependencyCheck?: boolean;
  /**
   * Common Go module path prefix (e.g. `github.com/org/repo`) used when
   * generating go.mod files for new libraries/applications.
   *
   * If not set, nx-go tries to auto-detect it from sibling projects' existing go.mod files.
   */
  modulePrefix?: string;
  /**
   * Glob patterns of the directories to turn into projects
   * when a single go.mod file is located at the workspace root (e.g. `["apps/*", "libs/*"]`).
   *
   * Each matching directory with Go files becomes a project named after its path.
   * Default is no pattern, projects are only created from go.mod files.
   *
   * Experimental for now: This option may change or be removed.
   */
  projectGlobs?: string[];
  /**
   * Custom target name for the build target.
   * Default is 'build'.
   */
  buildTargetName?: string;
  /**
   * Custom target name for the serve target.
   * Default is 'serve'.
   */
  serveTargetName?: string;
  /**
   * Custom target name for the serve-air target.
   * When an Air config file exists and air is available, an Air serve target will be automatically created.
   * Default is 'serve:air'.
   */
  serveAirTargetName?: string;
  /**
   * Custom target name for the test target.
   * Default is 'test'.
   */
  testTargetName?: string;
  /**
   * Custom target name for the lint target.
   * Default is 'lint'.
   */
  lintTargetName?: string;
  /**
   * Custom target name for the tidy target.
   * Default is 'tidy'.
   */
  tidyTargetName?: string;
  /**
   * Custom target name for the generate target.
   * Default is 'generate'.
   */
  generateTargetName?: string;
}

/**
 * All normalized options for the Graph system.
 */
export type NxGoPluginNodeOptions = Required<
  Omit<NxGoPluginOptions, 'skipGoDependencyCheck' | 'modulePrefix'>
>;
