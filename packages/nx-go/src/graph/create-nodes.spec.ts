import { CreateNodesContext } from '@nx/devkit';
import { existsSync } from 'node:fs';
import { shouldCreateAirTarget, shouldUseReviveLinter } from '../utils';
import { createNodes } from './create-nodes';
import { findGlobProjects } from './create-nodes/find-glob-projects';
import { hasMainPackage } from './create-nodes/has-main-package';

jest.mock('./create-nodes/find-glob-projects');
jest.mock('./create-nodes/has-main-package');
jest.mock('../utils');
jest.mock('node:fs');

const mockedFindGlobProjects = jest.mocked(findGlobProjects);
const mockedHasMainPackage = jest.mocked(hasMainPackage);
const mockedShouldCreateAirTarget = jest.mocked(shouldCreateAirTarget);
const mockedShouldUseReviveLinter = jest.mocked(shouldUseReviveLinter);
const mockedExistsSync = jest.mocked(existsSync);

describe('Create nodes', () => {
  let context: CreateNodesContext;

  beforeEach(() => {
    context = {
      workspaceRoot: '/workspace',
      nxJsonConfiguration: {},
    };
    jest.clearAllMocks();
    // Default: no air setup
    mockedShouldCreateAirTarget.mockReturnValue(false);
    // Default: no revive setup
    mockedShouldUseReviveLinter.mockReturnValue(false);
    // Default: project.json exists
    mockedExistsSync.mockReturnValue(true);
  });

  it('should compute all go.mod files', () => {
    expect(createNodes[0]).toEqual('**/go.mod');
  });

  describe('with inferred tasks', () => {
    it('should create inferred tasks for an application with package main', async () => {
      mockedHasMainPackage.mockReturnValue(true);

      const result = await createNodes[1](['apps/api/go.mod'], {}, context);

      expect(result).toMatchObject([
        [
          'apps/api/go.mod',
          {
            projects: {
              'apps/api': {
                name: 'api',
                root: 'apps/api',
                projectType: 'application',
                targets: {
                  build: {
                    executor: '@nx-go/nx-go:build',
                    cache: true,
                  },
                  serve: {
                    executor: '@nx-go/nx-go:serve',
                  },
                  test: {
                    executor: '@nx-go/nx-go:test',
                    cache: true,
                  },
                  lint: {
                    executor: '@nx-go/nx-go:lint',
                    cache: true,
                  },
                  tidy: {
                    executor: '@nx-go/nx-go:tidy',
                    cache: true,
                  },
                  generate: {
                    executor: '@nx-go/nx-go:generate',
                    cache: true,
                  },
                },
              },
            },
          },
        ],
      ]);
    });

    it('should create inferred tasks for a library without package main', async () => {
      mockedHasMainPackage.mockReturnValue(false);

      const result = await createNodes[1](['libs/utils/go.mod'], {}, context);

      expect(result).toMatchObject([
        [
          'libs/utils/go.mod',
          {
            projects: {
              'libs/utils': {
                name: 'utils',
                root: 'libs/utils',
                projectType: 'library',
                targets: {
                  test: {
                    executor: '@nx-go/nx-go:test',
                    cache: true,
                  },
                  lint: {
                    executor: '@nx-go/nx-go:lint',
                    cache: true,
                  },
                  tidy: {
                    executor: '@nx-go/nx-go:tidy',
                    cache: true,
                  },
                  generate: {
                    executor: '@nx-go/nx-go:generate',
                    cache: true,
                  },
                },
              },
            },
          },
        ],
      ]);

      const targets = result[0][1].projects?.['libs/utils'].targets;
      expect(targets).toBeDefined();
      expect(targets!.build).toBeUndefined();
      expect(targets!.serve).toBeUndefined();
    });

    it('should use custom target names from options', async () => {
      mockedHasMainPackage.mockReturnValue(true);

      const options = {
        buildTargetName: 'custom-build',
        testTargetName: 'custom-test',
        lintTargetName: 'custom-lint',
        tidyTargetName: 'custom-tidy',
        serveTargetName: 'custom-serve',
        generateTargetName: 'custom-generate',
      };
      const result = await createNodes[1](
        ['apps/myapp/go.mod'],
        options,
        context,
      );

      const targets = result[0][1].projects?.['apps/myapp'].targets;
      expect(targets).toBeDefined();
      expect(targets!['custom-build']).toBeDefined();
      expect(targets!['custom-serve']).toBeDefined();
      expect(targets!['custom-test']).toBeDefined();
      expect(targets!['custom-lint']).toBeDefined();
      expect(targets!['custom-tidy']).toBeDefined();
      expect(targets!['custom-generate']).toBeDefined();
    });

    it('should create project for go.mod at workspace root with project.json', async () => {
      const result = await createNodes[1](['./go.mod'], {}, context);
      const rootProject = result[0][1].projects?.['.'];
      expect(rootProject).toBeDefined();
      expect(rootProject!.root).toBe('.');
      expect(rootProject!.name).toBeUndefined();
    });

    it('should not create project for workspace root go.mod without project.json', async () => {
      mockedExistsSync.mockReturnValue(false);

      const result = await createNodes[1](['./go.mod'], {}, context);

      expect(result).toMatchObject([['./go.mod', { projects: {} }]]);
    });

    it('should use project name from last path segment', async () => {
      mockedHasMainPackage.mockReturnValue(false);

      const result = await createNodes[1](['apps/api/go.mod'], {}, context);

      expect(result[0][1].projects?.['apps/api'].name).toBe('api');
    });

    describe('Project globs', () => {
      const options = { projectGlobs: ['apps/*', 'libs/*'] };

      it('should not look for projects without glob patterns', async () => {
        await createNodes[1](['go.mod'], { projectGlobs: [] }, context);

        expect(mockedFindGlobProjects).not.toHaveBeenCalled();
      });

      it('should create a project per directory named after its path', async () => {
        mockedExistsSync.mockReturnValue(false);
        mockedHasMainPackage.mockImplementation(
          (_, projectRoot) => projectRoot === 'apps/api',
        );
        mockedFindGlobProjects.mockResolvedValue([
          { root: '.', packages: [] },
          { root: 'apps/api' },
          { root: 'libs/a' },
        ]);

        const result = await createNodes[1](['go.mod'], options, context);

        expect(mockedFindGlobProjects).toHaveBeenCalledWith(
          '/workspace',
          options.projectGlobs,
        );
        expect(mockedHasMainPackage).toHaveBeenCalledWith(
          '/workspace',
          'apps/api',
          'api',
        );
        expect(result).toMatchObject([
          [
            'go.mod',
            {
              projects: {
                'apps/api': {
                  name: 'apps/api',
                  root: 'apps/api',
                  projectType: 'application',
                },
                'libs/a': {
                  name: 'libs/a',
                  root: 'libs/a',
                  projectType: 'library',
                },
              },
            },
          ],
        ]);
        expect(result[0][1].projects?.['.']).toBeUndefined();
        expect(
          result[0][1].projects?.['libs/a'].targets?.['tidy'],
        ).toBeUndefined();
      });

      it('should not look for projects in a nested go.mod file', async () => {
        const result = await createNodes[1](
          ['libs/a/go.mod'],
          options,
          context,
        );

        expect(mockedFindGlobProjects).not.toHaveBeenCalled();
        expect(result[0][1].projects?.['libs/a'].name).toBe('a');
      });

      it('should only test and lint the packages of the project', async () => {
        mockedFindGlobProjects.mockResolvedValue([
          { root: 'libs/a/sub' },
          { root: 'libs/a', packages: ['.', './internal/...'] },
          { root: '.', packages: [] },
        ]);

        const result = await createNodes[1](['go.mod'], options, context);

        const projects = result[0][1].projects;
        expect(
          projects?.['libs/a/sub'].targets?.['test']?.options,
        ).toBeUndefined();
        expect(projects?.['libs/a'].targets?.['test']?.options).toEqual({
          packages: ['.', './internal/...'],
        });
        expect(projects?.['libs/a'].targets?.['lint']?.options).toEqual({
          packages: ['.', './internal/...'],
        });
        expect(projects?.['.'].targets?.['test']).toBeUndefined();
        expect(projects?.['.'].targets?.['lint']).toBeUndefined();
      });
    });

    describe('Air target', () => {
      it('should create air target with default name when config exists and air is available', async () => {
        mockedHasMainPackage.mockReturnValue(true);
        mockedShouldCreateAirTarget.mockReturnValue(true);

        const result = await createNodes[1](['apps/myapp/go.mod'], {}, context);

        const targets = result[0][1].projects?.['apps/myapp'].targets;
        expect(targets).toBeDefined();
        expect(targets!['serve:air']).toBeDefined();
        expect(targets!['serve:air']?.executor).toBe('@nx-go/nx-go:serve-air');
      });

      it('should use custom target name when specified', async () => {
        mockedHasMainPackage.mockReturnValue(true);
        mockedShouldCreateAirTarget.mockReturnValue(true);

        const options = {
          serveAirTargetName: 'air',
        };
        const result = await createNodes[1](
          ['apps/myapp/go.mod'],
          options,
          context,
        );

        const targets = result[0][1].projects?.['apps/myapp'].targets;
        expect(targets).toBeDefined();
        expect(targets!['air']).toBeDefined();
        expect(targets!['air']?.executor).toBe('@nx-go/nx-go:serve-air');
        expect(targets!['serve:air']).toBeUndefined();
      });

      it('should not create air target when air setup is not available', async () => {
        mockedHasMainPackage.mockReturnValue(true);
        mockedShouldCreateAirTarget.mockReturnValue(false);

        const result = await createNodes[1](['apps/myapp/go.mod'], {}, context);

        const targets = result[0][1].projects?.['apps/myapp'].targets;
        expect(targets).toBeDefined();
        expect(targets!['serve:air']).toBeUndefined();
      });

      it('should not create air target for libraries', async () => {
        mockedHasMainPackage.mockReturnValue(false);
        mockedShouldCreateAirTarget.mockReturnValue(true);

        const result = await createNodes[1](['libs/utils/go.mod'], {}, context);

        const targets = result[0][1].projects?.['libs/utils'].targets;
        expect(targets).toBeDefined();
        expect(targets!['serve:air']).toBeUndefined();
      });
    });

    describe('Revive linter', () => {
      it('should set revive linter option on lint target for an application', async () => {
        mockedHasMainPackage.mockReturnValue(true);
        mockedShouldUseReviveLinter.mockReturnValue(true);

        const result = await createNodes[1](['apps/myapp/go.mod'], {}, context);

        const targets = result[0][1].projects?.['apps/myapp'].targets;
        expect(targets).toBeDefined();
        expect(targets!['lint']?.inputs).toContain('{projectRoot}/revive.toml');
        expect(targets!['lint']?.options).toEqual({ linter: 'revive' });
      });

      it('should set revive linter option on lint target for a library', async () => {
        mockedHasMainPackage.mockReturnValue(false);
        mockedShouldUseReviveLinter.mockReturnValue(true);

        const result = await createNodes[1](['libs/utils/go.mod'], {}, context);

        const targets = result[0][1].projects?.['libs/utils'].targets;
        expect(targets).toBeDefined();
        expect(targets!['lint']?.inputs).toContain('{projectRoot}/revive.toml');
        expect(targets!['lint']?.options).toEqual({ linter: 'revive' });
      });

      it('should not set linter option when revive setup is not detected', async () => {
        mockedHasMainPackage.mockReturnValue(true);
        mockedShouldUseReviveLinter.mockReturnValue(false);

        const result = await createNodes[1](['apps/myapp/go.mod'], {}, context);

        const targets = result[0][1].projects?.['apps/myapp'].targets;
        expect(targets).toBeDefined();
        expect(targets!['lint']?.options).toBeUndefined();
      });
    });
  });
});
