import type { TargetConfiguration } from '@nx/devkit';
import {
  GO_DEPENDENCIES_INPUTS,
  GO_MOD_FILE,
  GO_PROJECT_INPUTS,
  NX_PLUGIN_NAME,
} from '../../constants';
import type { NxGoPluginNodeOptions } from '../../type';
import { REVIVE_INPUTS } from '../../utils/tool-detection/revive-bridge';

/**
 * Detected external tools that influence target generation.
 */
export interface DetectedTools {
  /** Whether Air is available and configured (application-only). */
  air?: boolean;
  /** Whether Revive is available and configured. */
  revive?: boolean;
}

/**
 * Generates a set of default targets for a Go project based on whether it's an application or a library.
 * Applications get build and serve targets, while both applications and libraries get test, lint, and tidy targets.
 *
 * @param options - The plugin options containing target names
 * @param isApplication - A boolean indicating if the project is an application (has package main) or a library
 * @param detectedTools - Optional detected external tools that influence target generation
 * @param packages - Optional Go packages to test and lint instead of all packages of the project
 * @param hasGoMod - A boolean indicating if the project has its own go.mod file
 * @returns An object containing the generated targets for the project
 * @see https://nx.dev/docs/extending-nx/project-graph-plugins#identifying-projects
 */
export const generateTargets = (
  options: NxGoPluginNodeOptions,
  isApplication: boolean,
  detectedTools: DetectedTools = {},
  packages?: string[],
  hasGoMod = true,
): Record<string, TargetConfiguration> => {
  const targets: Record<string, TargetConfiguration> = {};

  // Build and Serve targets - only for applications
  if (isApplication) {
    targets[options.buildTargetName] = {
      executor: `${NX_PLUGIN_NAME}:build`,
      cache: true,
      inputs: [...GO_PROJECT_INPUTS, ...GO_DEPENDENCIES_INPUTS],
      outputs: ['{workspaceRoot}/dist/{projectRoot}*'],
      metadata: {
        technologies: ['go'],
        description: 'Builds the Go application',
        help: {
          command: 'go help build',
          example: { options: { main: 'main.go' } },
        },
      },
    };
    targets[options.serveTargetName] = {
      executor: `${NX_PLUGIN_NAME}:serve`,
      continuous: true,
      metadata: {
        technologies: ['go'],
        description: 'Runs the Go application',
        help: {
          command: 'go help run',
          example: { options: { main: 'main.go' } },
        },
      },
    };

    // Air serve target - only if config exists and executable is available
    if (detectedTools.air) {
      targets[options.serveAirTargetName] = {
        executor: `${NX_PLUGIN_NAME}:serve-air`,
        continuous: true,
        metadata: {
          technologies: ['go'],
          description: 'Runs the Go application with Air live reload',
          help: {
            command: 'air -h',
            example: { options: { config: '.air.toml' } },
          },
        },
      };
    }
  }

  // Test and Lint targets - for all Go projects with packages left to them
  if (packages == null || packages.length > 0) {
    const lintOptions = {
      ...(detectedTools.revive ? { linter: 'revive' } : {}),
      ...(packages ? { packages } : {}),
    };

    targets[options.testTargetName] = {
      executor: `${NX_PLUGIN_NAME}:test`,
      cache: true,
      inputs: [...GO_PROJECT_INPUTS, ...GO_DEPENDENCIES_INPUTS],
      ...(packages ? { options: { packages } } : {}),
      // Note: test target intentionally has no outputs as test execution doesn't produce cacheable artifacts
      metadata: {
        technologies: ['go'],
        description: 'Tests the Go project',
        help: {
          command: 'go help test',
          example: { options: { cover: true } },
        },
      },
    };

    targets[options.lintTargetName] = {
      executor: `${NX_PLUGIN_NAME}:lint`,
      cache: true,
      inputs: detectedTools.revive
        ? [...GO_PROJECT_INPUTS, ...REVIVE_INPUTS]
        : GO_PROJECT_INPUTS,
      ...(Object.keys(lintOptions).length > 0 ? { options: lintOptions } : {}),
      metadata: {
        technologies: ['go'],
        description: 'Lints the Go project',
        help: {
          command: 'go help fmt',
          example: {},
        },
      },
    };
  }

  // Tidy target - only for projects with their own go.mod file
  if (hasGoMod) {
    targets[options.tidyTargetName] = {
      executor: `${NX_PLUGIN_NAME}:tidy`,
      cache: true,
      inputs: GO_PROJECT_INPUTS,
      outputs: [`{projectRoot}/${GO_MOD_FILE}`, '{projectRoot}/go.sum'],
      metadata: {
        technologies: ['go'],
        description: 'Tidies the Go project dependencies',
        help: {
          command: 'go help mod',
          example: {},
        },
      },
    };
  }

  targets[options.generateTargetName] = {
    executor: `${NX_PLUGIN_NAME}:generate`,
    cache: true,
    inputs: GO_PROJECT_INPUTS,
    metadata: {
      technologies: ['go'],
      description: 'Generates Go source code files',
      help: {
        command: 'go help generate',
        example: { options: { args: ['./...'] } },
      },
    },
  };

  return targets;
};
