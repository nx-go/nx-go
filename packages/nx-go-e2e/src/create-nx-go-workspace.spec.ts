import { checkFilesExist, cleanup, runNxCommand } from '@nx/plugin/testing';
import { setupNxGoWorkspace } from './setup-nx-go-workspace';

describe('nx-go: create workspace', () => {
  beforeAll(() => {
    setupNxGoWorkspace();
    runNxCommand('generate @nx-go/nx-go:init');
  });
  afterAll(() => cleanup());

  it('should be able to convert the workspace to one Go module', () => {
    runNxCommand('generate @nx-go/nx-go:convert-to-one-mod');
    expect(() => checkFilesExist(`go.mod`)).not.toThrow();
    expect(() => checkFilesExist(`go.work`)).toThrow();
  });
});
