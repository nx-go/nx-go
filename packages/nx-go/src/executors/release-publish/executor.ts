import { ExecutorContext, logger } from '@nx/devkit';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GO_MOD_FILE } from '../../constants';
import {
  executeCommand,
  extractProjectRoot,
  getGoModulePath,
} from '../../utils';

interface ReleasePublishOptions {
  dryRun?: boolean;
  nxReleaseVersionData?: Record<
    string,
    { currentVersion?: string | null; newVersion?: string | null }
  >;
}

export const normalizeGoModuleVersion = (version: string): string =>
  version.startsWith('v') ? version : `v${version}`;

/**
 * Nx Release Publish executor for Go projects.
 * Runs the project-specific release implementation selected by Nx Release.
 *
 * @param options executor options
 * @param context executor context
 */
export default async function runExecutor(
  options: ReleasePublishOptions,
  context: ExecutorContext,
) {
  try {
    const projectRoot = extractProjectRoot(context);
    const projectName = context.projectName!;
    const projectType =
      context.projectsConfigurations?.projects[projectName]?.projectType;
    const isDryRun = options.dryRun || process.env.NX_DRY_RUN === 'true';

    if (projectType === 'library') {
      return await verifyGoModuleRelease(
        projectRoot,
        projectName,
        context.root,
        options,
        isDryRun,
      );
    }

    logger.warn(
      `Release publish does not support project type "${projectType}" for this Go project.`,
    );
    return { success: false };
  } catch (error) {
    logger.error(`Release publish failed: ${error}`);
    return { success: false };
  }
}

/**
 * Go modules are released through version-control tags. Querying the public
 * proxy verifies that the tagged module version is available.
 */
async function verifyGoModuleRelease(
  projectRoot: string,
  projectName: string,
  workspaceRoot: string,
  options: ReleasePublishOptions,
  isDryRun: boolean,
): Promise<{ success: boolean }> {
  try {
    const versionData = options.nxReleaseVersionData?.[projectName];
    const newVersion = versionData?.newVersion;

    if (newVersion === null) {
      logger.info(`Skipping ${projectName}; Nx resolved no new version.`);
      return { success: true };
    }

    if (!newVersion) {
      logger.error(`No newVersion found for project ${projectName}`);
      return { success: false };
    }

    const moduleVersion = normalizeGoModuleVersion(newVersion);

    // Extract module path from go.mod
    const modPath = join(projectRoot, GO_MOD_FILE);
    const modContent = readFileSync(join(workspaceRoot, modPath), 'utf-8');
    const modulePath = getGoModulePath(modContent);

    if (!modulePath) {
      logger.error(`Could not determine module path from ${modPath}`);
      return { success: false };
    }

    if (isDryRun) {
      logger.info(
        `[DRY RUN] Would verify ${modulePath}@${moduleVersion} through proxy.golang.org`,
      );
      return { success: true };
    }

    logger.info(
      `Verifying ${modulePath}@${moduleVersion} via proxy.golang.org...`,
    );

    try {
      const result = await executeCommand(
        ['list', '-m', '-json', `${modulePath}@${moduleVersion}`],
        {
          executable: 'go',
          cwd: join(workspaceRoot, projectRoot),
          env: {
            GOPROXY: 'https://proxy.golang.org',
          },
        },
      );

      if (!result.success) {
        logger.error(
          `Failed to verify ${modulePath}@${moduleVersion} via proxy.golang.org.`,
        );
        return { success: false };
      }

      logger.info(
        `Verified ${modulePath}@${moduleVersion} via proxy.golang.org.`,
      );
      return { success: true };
    } catch (error) {
      logger.error(`Failed to notify proxy.golang.org: ${error}`);
      return { success: false };
    }
  } catch (error) {
    logger.error(`Go project release verification failed: ${error}`);
    return { success: false };
  }
}
