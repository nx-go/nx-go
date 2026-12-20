import {
  filterUsingGlobPatterns,
  globWithWorkspaceContext,
} from '@nx/devkit/internal';
import { posix } from 'node:path';
import { GO_MOD_FILE } from '../../constants';

/** Directories ignored by the Go tool. */
const IGNORED_DIRECTORIES = [
  '**/vendor/**',
  '**/testdata/**',
  '**/node_modules/**',
  '**/.*/**',
  '**/_*/**',
];

/**
 * A project found in the Go module located at the workspace root.
 */
export interface GlobProject {
  /** The relative path to the project from the workspace root. */
  root: string;
  /** Go packages left to the project when some of its directories are other projects. */
  packages?: string[];
}

/** Directories of the root module, the workspace root being ".". */
interface DirectoryTree {
  /** Direct sub directories of each directory. */
  children: Map<string, Set<string>>;
  /** Directories containing at least one Go file. */
  goDirectories: Set<string>;
}

/** Outcome of the visit of a directory. */
interface DirectoryResult {
  /** Go packages left to the parent of the directory once projects are taken out. */
  packages: string[];
  /** Projects found in the directory and its sub directories, nested ones first. */
  projects: GlobProject[];
  /** Whether this directory or one of its sub directories is a project boundary. */
  hasProjectBoundary: boolean;
}

const isGoSourceFile = (file: string): boolean => {
  const basename = posix.basename(file);
  return (
    file.endsWith('.go') &&
    !basename.startsWith('_') &&
    !basename.startsWith('.')
  );
};

/**
 * Builds the directory tree from Go files, leaving out nested modules.
 */
const buildDirectoryTree = (files: string[]): DirectoryTree => {
  const nestedModules = files
    .filter((file) => posix.basename(file) === GO_MOD_FILE)
    .map((file) => posix.dirname(file))
    .filter((directory) => directory !== '.');

  const tree: DirectoryTree = {
    children: new Map([['.', new Set()]]),
    goDirectories: new Set(),
  };

  const addDirectory = (directory: string): void => {
    if (tree.children.has(directory)) {
      return;
    }
    const parent = posix.dirname(directory);
    tree.children.set(directory, new Set());
    addDirectory(parent);
    tree.children.get(parent)?.add(directory);
  };

  for (const file of files.filter(isGoSourceFile)) {
    const directory = posix.dirname(file);
    const isInNestedModule = nestedModules.some(
      (module) => directory === module || directory.startsWith(`${module}/`),
    );
    if (!isInNestedModule) {
      addDirectory(directory);
      tree.goDirectories.add(directory);
    }
  }
  return tree;
};

/**
 * Collects projects of a directory and its sub directories, depth first,
 * so nested projects come before their parent.
 *
 * @param directory - The directory to visit
 * @param tree - The directories of the module
 * @param projectDirectories - The directories which may become projects
 */
const collectProjects = (
  directory: string,
  tree: DirectoryTree,
  projectDirectories: Set<string>,
  explicitProjectDirectories: Set<string>,
): DirectoryResult => {
  const packages = tree.goDirectories.has(directory) ? ['.'] : [];
  const projects: GlobProject[] = [];
  let hasNestedProjectBoundaries = false;

  for (const child of [...(tree.children.get(directory) ?? [])].sort()) {
    const name = posix.basename(child);
    const result = collectProjects(
      child,
      tree,
      projectDirectories,
      explicitProjectDirectories,
    );
    projects.push(...result.projects);

    if (result.hasProjectBoundary) {
      hasNestedProjectBoundaries = true;
      // The sub directory is not entirely ours, so its packages are listed one by one
      packages.push(
        ...result.packages.map((path) =>
          path === '.' ? `./${name}` : `./${name}/${path.slice(2)}`,
        ),
      );
    } else if (result.packages.length > 0) {
      packages.push(`./${name}/...`);
    }
  }

  const isProject =
    directory === '.' ||
    (packages.length > 0 && projectDirectories.has(directory));
  const isProjectBoundary =
    isProject || explicitProjectDirectories.has(directory);
  if (!isProjectBoundary) {
    return {
      packages,
      projects,
      hasProjectBoundary: hasNestedProjectBoundaries,
    };
  }

  if (isProject) {
    projects.push({
      root: directory,
      ...(hasNestedProjectBoundaries && { packages }),
    });
  }

  // Everything below a project belongs to it
  return { packages: [], projects, hasProjectBoundary: true };
};

/**
 * Finds the directories of the root Go module that match one of the glob patterns
 * and contain Go files. Nested modules and directories ignored by the Go tool are skipped.
 *
 * @param workspaceRoot - The root directory of the workspace
 * @param patterns - The glob patterns, relative to the workspace root
 * @return GlobProject[] - The projects, nested ones first and the module itself last
 */
export const findGlobProjects = async (
  workspaceRoot: string,
  patterns: string[],
): Promise<GlobProject[]> => {
  const files = await globWithWorkspaceContext(
    workspaceRoot,
    ['**/*.go', `**/${GO_MOD_FILE}`, '**/project.json'],
    IGNORED_DIRECTORIES,
  );
  const tree = buildDirectoryTree(files);

  const projectDirectories = new Set(
    filterUsingGlobPatterns(
      '.',
      [...tree.children.keys()].map((file) => ({ file, hash: '' })),
      patterns,
    ).map(({ file }) => file),
  );
  const explicitProjectDirectories = new Set(
    files
      .filter((file) => posix.basename(file) === 'project.json')
      .map((file) => posix.dirname(file))
      .filter((directory) => tree.children.has(directory)),
  );

  return collectProjects(
    '.',
    tree,
    projectDirectories,
    explicitProjectDirectories,
  ).projects;
};
