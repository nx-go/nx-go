import { ExecutorContext } from '@nx/devkit';
import { readFileSync } from 'node:fs';
import runExecutor, { normalizeGoModuleVersion } from './executor';

jest.mock('node:child_process');
jest.mock('node:fs');
jest.mock('../../utils', () => ({
  ...jest.requireActual('../../utils'),
  executeCommand: jest.fn(),
  extractProjectRoot: jest.fn().mockReturnValue('apps/my-app'),
}));

describe('release-publish executor', () => {
  let context: ExecutorContext;

  beforeEach(() => {
    jest.clearAllMocks();
    context = {
      cwd: '/workspace',
      root: '/workspace',
      isVerbose: false,
      projectName: 'my-lib',
      projectsConfigurations: {
        projects: {
          'my-lib': {
            root: 'libs/my-lib',
            projectType: 'library',
          },
          'my-app': {
            root: 'apps/my-app',
            projectType: 'application',
          },
        },
      },
    } as any;
  });

  describe('Go module verification', () => {
    beforeEach(() => {
      context.projectName = 'my-lib';
      (readFileSync as jest.Mock).mockReturnValue(
        'module github.com/example/my-lib\n',
      );
    });

    it('should verify the release through proxy.golang.org', async () => {
      const { executeCommand } = require('../../utils');
      executeCommand.mockResolvedValue({ success: true });

      const result = await runExecutor(
        {
          dryRun: false,
          nxReleaseVersionData: {
            'my-lib': { currentVersion: '1.0.0', newVersion: '1.1.0' },
          },
        },
        context,
      );

      expect(result.success).toBe(true);
      expect(executeCommand).toHaveBeenCalledWith(
        ['list', '-m', '-json', 'github.com/example/my-lib@v1.1.0'],
        expect.objectContaining({
          executable: 'go',
          env: { GOPROXY: 'https://proxy.golang.org' },
        }),
      );
    });

    it('should verify a first release with no current version', async () => {
      const { executeCommand } = require('../../utils');
      executeCommand.mockResolvedValue({ success: true });

      const result = await runExecutor(
        {
          nxReleaseVersionData: {
            'my-lib': { currentVersion: null, newVersion: '1.0.0' },
          },
        },
        context,
      );

      expect(result.success).toBe(true);
      expect(executeCommand).toHaveBeenCalledWith(
        ['list', '-m', '-json', 'github.com/example/my-lib@v1.0.0'],
        expect.any(Object),
      );
    });

    it('should skip projects with no version resolved by Nx', async () => {
      const { executeCommand } = require('../../utils');

      const result = await runExecutor(
        {
          nxReleaseVersionData: {
            'my-lib': { currentVersion: '1.0.0', newVersion: null },
          },
        },
        context,
      );

      expect(result.success).toBe(true);
      expect(executeCommand).not.toHaveBeenCalled();
    });

    it('should fail when the Go proxy cannot resolve the version', async () => {
      const { executeCommand } = require('../../utils');
      executeCommand.mockResolvedValue({ success: false });

      const result = await runExecutor(
        {
          nxReleaseVersionData: {
            'my-lib': { currentVersion: '1.0.0', newVersion: '1.1.0' },
          },
        },
        context,
      );

      expect(result.success).toBe(false);
    });

    it('should handle dry run mode', async () => {
      const { executeCommand } = require('../../utils');
      executeCommand.mockResolvedValue({ success: true });

      const result = await runExecutor(
        {
          dryRun: true,
          nxReleaseVersionData: {
            'my-lib': { currentVersion: '1.0.0', newVersion: '1.1.0' },
          },
        },
        context,
      );

      expect(result.success).toBe(true);
      expect(executeCommand).not.toHaveBeenCalled();
    });

    it('should return false when module path cannot be determined', async () => {
      (readFileSync as jest.Mock).mockReturnValue('invalid go.mod');

      const result = await runExecutor(
        {
          nxReleaseVersionData: {
            'my-lib': { currentVersion: '1.0.0', newVersion: '1.1.0' },
          },
        },
        context,
      );

      expect(result.success).toBe(false);
    });

    it('should return false when newVersion is missing', async () => {
      const result = await runExecutor(
        {
          nxReleaseVersionData: {
            'my-lib': { currentVersion: '1.0.0' },
          },
        },
        context,
      );

      expect(result.success).toBe(false);
    });
  });

  it('normalizes Go module versions to use the required v prefix', () => {
    expect(normalizeGoModuleVersion('1.1.0')).toBe('v1.1.0');
    expect(normalizeGoModuleVersion('v1.1.0')).toBe('v1.1.0');
  });

  it('should reject application projects', async () => {
    context.projectName = 'my-app';
    const result = await runExecutor({}, context);

    expect(result.success).toBe(false);
  });

  it('should reject unknown project types', async () => {
    context.projectName = 'unknown';
    context.projectsConfigurations!.projects!['unknown'] = {
      root: 'apps/unknown',
      projectType: 'something-else' as any,
    };

    const result = await runExecutor({}, context);

    expect(result.success).toBe(false);
  });

  it('should handle executor errors', async () => {
    const { executeCommand } = require('../../utils');
    executeCommand.mockRejectedValue(new Error('Test error'));
    (readFileSync as jest.Mock).mockReturnValue(
      'module github.com/example/my-lib\n',
    );

    const result = await runExecutor(
      {
        nxReleaseVersionData: {
          'my-lib': { currentVersion: '1.0.0', newVersion: '1.1.0' },
        },
      },
      context,
    );

    expect(result.success).toBe(false);
  });
});
