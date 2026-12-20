import {
  cleanup,
  readJson,
  runCommandAsync,
  runNxCommandAsync,
  tmpProjPath,
  uniq,
  updateFile,
} from '@nx/plugin/testing';
import { setupNxGoWorkspace } from './setup-nx-go-workspace';

describe('nx-go release', () => {
  const libName = uniq('lib');

  const git = (args: string) =>
    runCommandAsync(
      `git -c commit.gpgSign=false -c tag.gpgSign=false ${args}`,
      { cwd: tmpProjPath() },
    );

  beforeAll(async () => {
    setupNxGoWorkspace();
    await runNxCommandAsync('generate @nx-go/nx-go:init');
    await runNxCommandAsync(`generate @nx-go/nx-go:library ${libName}`);

    const nxJson = readJson('nx.json');
    nxJson.release = {
      ...(nxJson.release ?? {}),
      projects: [libName],
      projectsRelationship: 'independent',
      releaseTag: { pattern: '{projectName}/v{version}' },
    };
    updateFile('nx.json', JSON.stringify(nxJson, null, 2));
  });
  afterAll(() => cleanup());

  it('should verify an inferred Go module release in dry-run mode', async () => {
    const baselineTag = `${libName}/v0.1.0`;
    await git(`tag ${baselineTag}`);

    try {
      const result = await runNxCommandAsync(
        `release patch --dry-run --yes --projects=${libName}`,
      );

      expect(result.stdout).toContain('[DRY RUN] Would verify');
      expect(result.stdout).toContain(`${libName}@v0.1.1`);
      expect(result.stdout).toContain('proxy.golang.org');
    } finally {
      await git(`tag -d ${baselineTag}`);
    }
  });
});
