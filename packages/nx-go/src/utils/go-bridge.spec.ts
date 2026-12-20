import { addProjectConfiguration, type Tree } from '@nx/devkit';
import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import * as child_process from 'child_process';
import { join } from 'path';
import { GO_WORK_FILE } from '../constants';
import {
  addGoWorkDependency,
  createGoMod,
  createGoWork,
  detectModulePrefix,
  getGoModules,
  getGoModulePath,
  getGoShortVersion,
  getGoVersion,
  getGoVersionForNewMod,
  isGoWorkspace,
  parseGoList,
  supportsGoWorkspace,
} from './go-bridge';

jest.mock('child_process', () => ({
  ...jest.requireActual('child_process'),
  execSync: jest
    .fn()
    .mockReturnValue(
      Buffer.from('go version go1.21.1 windows/amd64\n', 'utf-8'),
    ),
}));

describe('Go bridge', () => {
  let tree: Tree;

  beforeEach(() => (tree = createTreeWithEmptyWorkspace()));

  describe('Method: getGoVersion', () => {
    it('should return go version', () => {
      expect(getGoVersion()).toEqual('1.21.1');
    });

    it('should throw error if go version not found', () => {
      jest
        .spyOn(child_process, 'execSync')
        .mockImplementationOnce(() => null as unknown as string);
      expect(() => getGoVersion()).toThrow(
        'Cannot retrieve current Go version',
      );
    });
  });

  describe('Method: getGoShortVersion', () => {
    it('should return go version without patch number', () => {
      expect(getGoShortVersion()).toEqual('1.21');
    });

    it('should throw error if go version not found', () => {
      jest
        .spyOn(child_process, 'execSync')
        .mockImplementationOnce(() => null as unknown as string);
      expect(() => getGoShortVersion()).toThrow(
        'Cannot retrieve current Go version',
      );
    });
  });

  describe('Method: getGoModules', () => {
    it('should return output of go list -m -json command', () => {
      const mockOutput = '{"Path":"example.com/module","Version":"v1.0.0"}';
      jest.spyOn(child_process, 'execSync').mockReturnValueOnce(mockOutput);
      const result = getGoModules('/path/to/project', false);
      expect(result).toEqual(mockOutput);
    });

    it('should return empty string if command fails and failSilently is true', () => {
      jest.spyOn(child_process, 'execSync').mockImplementationOnce(() => {
        throw new Error('Command failed');
      });
      const result = getGoModules('/path/to/project', true);
      expect(result).toEqual('');
    });

    it('should throw error if command fails and failSilently is false', () => {
      jest.spyOn(child_process, 'execSync').mockImplementationOnce(() => {
        throw new Error('Command failed');
      });
      expect(() => getGoModules('/path/to/project', false)).toThrow(
        'Command failed',
      );
    });
  });

  describe('Method: supportsGoWorkspace', () => {
    it.each`
      version     | expected
      ${'0.1'}    | ${false}
      ${'1.17'}   | ${false}
      ${'1.18'}   | ${true}
      ${'1.18.5'} | ${true}
      ${'1.20'}   | ${true}
      ${'2.10'}   | ${true}
    `(
      'should return $expected if version is $version',
      ({ version, expected }) => {
        jest
          .spyOn(child_process, 'execSync')
          .mockReturnValueOnce(
            Buffer.from(`go version go${version} windows/amd64`, 'utf-8'),
          );
        expect(supportsGoWorkspace()).toBe(expected);
      },
    );
  });

  describe('Method: isGoWorkspace', () => {
    it('should return true if go.work exists', () => {
      jest.spyOn(tree, 'exists').mockReturnValue(true);
      expect(isGoWorkspace(tree)).toBeTruthy();
    });

    it('should return false if go.work not exists', () => {
      jest.spyOn(tree, 'exists').mockReturnValue(false);
      expect(isGoWorkspace(tree)).toBeFalsy();
    });
  });

  describe('Method: getGoModulePath', () => {
    it('should return the module path from go.mod content', () => {
      expect(
        getGoModulePath('module github.com/example/my-lib\n\ngo 1.23\n'),
      ).toBe('github.com/example/my-lib');
    });

    it('should return null when content has no module directive', () => {
      expect(getGoModulePath('go 1.23\n')).toBeNull();
    });
  });

  describe('Method: getGoVersionForNewMod', () => {
    it('should return version from go.work if it exists', () => {
      jest.spyOn(tree, 'exists').mockReturnValue(true);
      jest
        .spyOn(tree, 'read')
        .mockReturnValue(
          Buffer.from('go 1.23\n', 'utf-8') as unknown as string,
        );
      expect(getGoVersionForNewMod(tree)).toBe('1.23');
    });

    it('should return installed Go version if go.work does not exist', () => {
      jest.spyOn(tree, 'exists').mockReturnValue(false);
      expect(getGoVersionForNewMod(tree)).toBe('1.21');
    });

    it('should fallback to installed version if go.work has no version', () => {
      jest.spyOn(tree, 'exists').mockReturnValue(true);
      jest
        .spyOn(tree, 'read')
        .mockReturnValue(
          Buffer.from('invalid\n', 'utf-8') as unknown as string,
        );
      expect(getGoVersionForNewMod(tree)).toBe('1.21');
    });
  });

  describe('Method: parseGoList', () => {
    it('should parse Go list with multiple items', () => {
      const result = parseGoList('use', 'use (./a\n  ./b\n./c  )');
      expect(result).toEqual(['./a', './b', './c']);
    });

    it('should parse Go list with only one item', () => {
      const result = parseGoList('import', 'import "fmt"');
      expect(result).toEqual(['fmt']);
    });

    it('should parse Go list with no item', () => {
      const result = parseGoList('use', 'package pkg');
      expect(result).toEqual([]);
    });

    it('should parse multiple import blocks (single and block)', () => {
      const content = `import "github.com/spf13/cobra"\n\nimport (\n\t"fmt"\n\t"nx-go-playground/geometry"\n\t"nx-go-playground/logger"\n)`;
      const result = parseGoList('import', content);
      expect(result).toEqual([
        'github.com/spf13/cobra',
        'fmt',
        'nx-go-playground/geometry',
        'nx-go-playground/logger',
      ]);
    });

    it('should parse multiple use blocks', () => {
      const content = 'use ./first\n\nuse (\n  ./second\n  ./third\n)';
      const result = parseGoList('use', content);
      expect(result).toEqual(['./first', './second', './third']);
    });
  });

  describe('Method: detectModulePrefix', () => {
    it('should return undefined if no other project has a go.mod', () => {
      addProjectConfiguration(tree, 'lib1', { root: 'libs/lib1' });
      expect(detectModulePrefix(tree, 'libs/lib2')).toBeUndefined();
    });

    it('should return undefined if the only sibling has no prefix', () => {
      addProjectConfiguration(tree, 'lib1', { root: 'libs/lib1' });
      tree.write('libs/lib1/go.mod', 'module libs/lib1\n\ngo 1.21\n');
      expect(detectModulePrefix(tree, 'libs/lib2')).toBeUndefined();
    });

    it('should return the detected prefix if a sibling shares one', () => {
      addProjectConfiguration(tree, 'lib1', { root: 'libs/lib1' });
      tree.write(
        'libs/lib1/go.mod',
        'module github.com/org/repo/libs/lib1\n\ngo 1.21\n',
      );
      expect(detectModulePrefix(tree, 'libs/lib2')).toBe('github.com/org/repo');
    });

    it('should return the common prefix when multiple siblings agree', () => {
      addProjectConfiguration(tree, 'lib1', { root: 'libs/lib1' });
      addProjectConfiguration(tree, 'app1', { root: 'apps/app1' });
      tree.write(
        'libs/lib1/go.mod',
        'module github.com/org/repo/libs/lib1\n\ngo 1.21\n',
      );
      tree.write(
        'apps/app1/go.mod',
        'module github.com/org/repo/apps/app1\n\ngo 1.21\n',
      );
      expect(detectModulePrefix(tree, 'libs/lib2')).toBe('github.com/org/repo');
    });

    it('should return undefined if siblings disagree on the prefix', () => {
      addProjectConfiguration(tree, 'lib1', { root: 'libs/lib1' });
      addProjectConfiguration(tree, 'app1', { root: 'apps/app1' });
      tree.write(
        'libs/lib1/go.mod',
        'module github.com/org/repo/libs/lib1\n\ngo 1.21\n',
      );
      tree.write(
        'apps/app1/go.mod',
        'module github.com/other/repo/apps/app1\n\ngo 1.21\n',
      );
      expect(detectModulePrefix(tree, 'libs/lib2')).toBeUndefined();
    });

    it('should ignore a sibling whose module path is unrelated to its own root', () => {
      addProjectConfiguration(tree, 'lib1', { root: 'libs/lib1' });
      addProjectConfiguration(tree, 'app1', { root: 'apps/app1' });
      tree.write('libs/lib1/go.mod', 'module some/unrelated/name\n\ngo 1.21\n');
      tree.write(
        'apps/app1/go.mod',
        'module github.com/org/repo/apps/app1\n\ngo 1.21\n',
      );
      expect(detectModulePrefix(tree, 'libs/lib2')).toBe('github.com/org/repo');
    });

    it('should skip the project being created, even if already registered', () => {
      addProjectConfiguration(tree, 'lib2', { root: 'libs/lib2' });
      const spyExists = jest.spyOn(tree, 'exists');
      expect(detectModulePrefix(tree, 'libs/lib2')).toBeUndefined();
      expect(spyExists).not.toHaveBeenCalledWith(join('libs/lib2', 'go.mod'));
    });
  });

  describe('Method: createGoMod', () => {
    it('should write go.mod with installed Go version if go.work does not exist', () => {
      const spyWrite = jest.spyOn(tree, 'write');
      jest.spyOn(tree, 'exists').mockReturnValue(false);
      createGoMod(tree, 'moduleName', 'libs/data-access');
      expect(spyWrite).toHaveBeenCalledWith(
        join('libs/data-access', 'go.mod'),
        'module moduleName\n\ngo 1.21\n',
      );
    });

    it('should write go.mod with version from go.work if it exists', () => {
      const spyWrite = jest.spyOn(tree, 'write');
      const spyRead = jest.spyOn(tree, 'read');
      const existsSpy = jest.spyOn(tree, 'exists');

      // Mock go.work exists and contains version 1.23
      existsSpy.mockImplementation((path: string) => {
        if (path === GO_WORK_FILE) return true;
        if (path === join('libs/data-access', 'go.mod')) return false;
        return false;
      });
      spyRead.mockReturnValue(
        Buffer.from('go 1.23\n', 'utf-8') as unknown as string,
      );

      createGoMod(tree, 'moduleName', 'libs/data-access');
      expect(spyWrite).toHaveBeenCalledWith(
        join('libs/data-access', 'go.mod'),
        'module moduleName\n\ngo 1.23\n',
      );
    });

    it('should not write go.mod if exists', async () => {
      const spyWrite = jest.spyOn(tree, 'write');
      jest.spyOn(tree, 'exists').mockReturnValue(true);
      createGoMod(tree, 'pkg');
      expect(spyWrite).not.toHaveBeenCalled();
    });
  });

  describe('Method: createGoWork', () => {
    it('should write go.work if not exists', () => {
      const spyWrite = jest.spyOn(tree, 'write');
      jest.spyOn(tree, 'exists').mockReturnValue(false);
      createGoWork(tree);
      expect(spyWrite).toHaveBeenCalledWith(GO_WORK_FILE, 'go 1.21\n');
    });

    it('should not write go.work if exists', async () => {
      const spyWrite = jest.spyOn(tree, 'write');
      jest.spyOn(tree, 'exists').mockReturnValue(true);
      createGoWork(tree);
      expect(spyWrite).not.toHaveBeenCalled();
    });
  });

  describe('Method: addGoWorkDependency', () => {
    const setNextGoWorkContent = (content: string) =>
      jest
        .spyOn(tree, 'read')
        .mockReturnValueOnce(
          Buffer.from(content, 'utf-8') as unknown as string,
        );

    it('should add first dependency to empty go.work', () => {
      setNextGoWorkContent('go 1.21\n');
      const spyWrite = jest.spyOn(tree, 'write');
      addGoWorkDependency(tree, 'new-app');
      expect(spyWrite).toHaveBeenCalledWith(
        GO_WORK_FILE,
        'go 1.21\n\nuse ./new-app\n',
      );
    });

    it('should convert single use to block when adding second dependency', () => {
      setNextGoWorkContent('go 1.21\n\nuse ./app1\n');
      const spyWrite = jest.spyOn(tree, 'write');
      addGoWorkDependency(tree, 'new-app');
      expect(spyWrite).toHaveBeenCalledWith(
        GO_WORK_FILE,
        'go 1.21\n\nuse (\n\t./app1\n\t./new-app\n)\n',
      );
    });

    it('should add dependency to existing use block', () => {
      setNextGoWorkContent('go 1.21\n\nuse (\n\t./app1\n\t./app2\n)\n');
      const spyWrite = jest.spyOn(tree, 'write');
      addGoWorkDependency(tree, 'new-app');
      expect(spyWrite).toHaveBeenCalledWith(
        GO_WORK_FILE,
        'go 1.21\n\nuse (\n\t./app1\n\t./app2\n\t./new-app\n)\n',
      );
    });

    it('should consolidate multiple use blocks into one sorted block', () => {
      setNextGoWorkContent(
        'go 1.21\n\nuse ./apps/api\n\nuse (\n\t./apps/cli\n\t./libs/geometry\n\t./libs/logger\n\t./libs/math\n)\n',
      );
      const spyWrite = jest.spyOn(tree, 'write');
      addGoWorkDependency(tree, 'new-app');
      expect(spyWrite).toHaveBeenCalledWith(
        GO_WORK_FILE,
        'go 1.21\n\nuse (\n\t./apps/api\n\t./apps/cli\n\t./libs/geometry\n\t./libs/logger\n\t./libs/math\n\t./new-app\n)\n',
      );
    });

    it('should not add new dependency to go.work if already exists', () => {
      setNextGoWorkContent('go 1.21\n\nuse ./app1\n');
      const spyWrite = jest.spyOn(tree, 'write');
      addGoWorkDependency(tree, 'app1');
      expect(spyWrite).not.toHaveBeenCalled();
    });
  });
});
