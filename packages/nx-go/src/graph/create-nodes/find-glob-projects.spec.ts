import { globWithWorkspaceContext } from '@nx/devkit/internal';
import { findGlobProjects } from './find-glob-projects';

jest.mock('@nx/devkit/internal', () => ({
  ...jest.requireActual('@nx/devkit/internal'),
  globWithWorkspaceContext: jest.fn(),
}));

const mockedGlobWithWorkspaceContext = jest.mocked(globWithWorkspaceContext);

describe('findGlobProjects', () => {
  const mockFiles = (...files: string[]) =>
    mockedGlobWithWorkspaceContext.mockResolvedValue(files);

  afterEach(() => jest.clearAllMocks());

  it('should find directories matching a pattern', async () => {
    mockFiles(
      'go.mod',
      'apps/api/main.go',
      'apps/api/internal/internal.go',
      'libs/a/a.go',
      'libs/a/a_test.go',
      'libs/b/b.go',
    );

    await expect(
      findGlobProjects('/workspace', ['apps/*', 'libs/*']),
    ).resolves.toEqual([
      { root: 'apps/api' },
      { root: 'libs/a' },
      { root: 'libs/b' },
      { root: '.', packages: [] },
    ]);
    expect(mockedGlobWithWorkspaceContext).toHaveBeenCalledWith(
      '/workspace',
      ['**/*.go', '**/go.mod', '**/project.json'],
      [
        '**/vendor/**',
        '**/testdata/**',
        '**/node_modules/**',
        '**/.*/**',
        '**/_*/**',
      ],
    );
  });

  it('should find a directory with Go files in sub directories only', async () => {
    mockFiles('apps/api/cmd/api/main.go');

    await expect(findGlobProjects('/workspace', ['apps/*'])).resolves.toEqual([
      { root: 'apps/api' },
      { root: '.', packages: [] },
    ]);
  });

  it('should ignore directories without Go files', async () => {
    mockFiles('libs/a/a.go');

    await expect(findGlobProjects('/workspace', ['libs/*'])).resolves.toEqual([
      { root: 'libs/a' },
      { root: '.', packages: [] },
    ]);
  });

  it('should only return the module without matching directory', async () => {
    mockFiles('root.go', 'libs/a/a.go');

    await expect(findGlobProjects('/workspace', ['apps/*'])).resolves.toEqual([
      { root: '.' },
    ]);
  });

  it('should keep packages of nested projects out of their parent', async () => {
    mockFiles(
      'libs/a/a.go',
      'libs/a/internal/internal.go',
      'libs/a/internal/db/db.go',
      'libs/a/sub/sub.go',
    );

    await expect(
      findGlobProjects('/workspace', ['libs/*', 'libs/*/sub']),
    ).resolves.toEqual([
      { root: 'libs/a/sub' },
      { root: 'libs/a', packages: ['.', './internal/...'] },
      { root: '.', packages: [] },
    ]);
  });

  it('should keep packages of explicit nested projects out of their parent', async () => {
    mockFiles(
      'libs/a/a.go',
      'libs/a/internal/internal.go',
      'libs/a/sub/project.json',
      'libs/a/sub/sub.go',
    );

    await expect(findGlobProjects('/workspace', ['libs/*'])).resolves.toEqual([
      { root: 'libs/a', packages: ['.', './internal/...'] },
      { root: '.', packages: [] },
    ]);
  });

  it('should ignore Go files whose names start with an underscore or dot', async () => {
    mockFiles('libs/a/_ignored.go', 'libs/a/.ignored.go', 'libs/a/sub/sub.go');

    await expect(
      findGlobProjects('/workspace', ['libs/*', 'libs/*/sub']),
    ).resolves.toEqual([{ root: 'libs/a/sub' }, { root: '.', packages: [] }]);
  });

  it('should leave packages outside of the patterns to the module', async () => {
    mockFiles(
      'root.go',
      'libs/a/a.go',
      'libs/a/internal/internal.go',
      'libs/a/sub/sub.go',
      'tools/gen/main.go',
    );

    await expect(
      findGlobProjects('/workspace', ['libs/*/sub']),
    ).resolves.toEqual([
      { root: 'libs/a/sub' },
      {
        root: '.',
        packages: ['.', './libs/a', './libs/a/internal/...', './tools/...'],
      },
    ]);
  });

  it('should find one project per package', async () => {
    mockFiles('libs/a/a.go', 'libs/a/b/c/c.go', 'libs/a/b/c/d/d.go');

    await expect(findGlobProjects('/workspace', ['**'])).resolves.toEqual([
      { root: 'libs/a/b/c/d' },
      { root: 'libs/a/b/c', packages: ['.'] },
      { root: 'libs/a', packages: ['.'] },
      { root: '.', packages: [] },
    ]);
  });

  it('should not go into nested modules', async () => {
    mockFiles(
      'libs/libs.go',
      'nested/go.mod',
      'nested/nested.go',
      'nested/sub/sub.go',
    );

    await expect(findGlobProjects('/workspace', ['**'])).resolves.toEqual([
      { root: 'libs' },
      { root: '.', packages: [] },
    ]);
  });
});
