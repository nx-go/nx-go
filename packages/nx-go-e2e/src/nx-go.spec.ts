import {
  checkFilesExist,
  cleanup,
  readFile,
  readJson,
  renameFile,
  runNxCommandAsync,
  tmpProjPath,
  uniq,
  updateFile,
} from '@nx/plugin/testing';
import { setupNxGoWorkspace } from './setup-nx-go-workspace';

describe('nx-go', () => {
  const appName = uniq('app');
  const libName = uniq('lib');

  beforeAll(() => setupNxGoWorkspace());
  afterAll(() => cleanup());

  it('should initialize the workspace', async () => {
    await runNxCommandAsync(`generate @nx-go/nx-go:init`);
    expect(() => checkFilesExist(`go.work`)).not.toThrow();
  });

  it('should create an application', async () => {
    await runNxCommandAsync(`generate @nx-go/nx-go:application ${appName}`);

    expect(() => checkFilesExist(`${appName}/main.go`)).not.toThrow();
    expect(() => checkFilesExist(`${appName}/go.mod`)).not.toThrow();
    expect(readFile(`${appName}/go.mod`)).toContain(`module ${appName}`);
    expect(readFile(`go.work`)).toContain(`use ./${appName}`);

    const projectConfig = readJson(`${appName}/project.json`);
    expect(projectConfig.name).toEqual(appName);
    expect(projectConfig.projectType).toEqual('application');
    // Targets should not be explicitly defined since they are inferred
    expect(projectConfig.targets).toBeUndefined();
  });

  it('should create a library', async () => {
    await runNxCommandAsync(`generate @nx-go/nx-go:library ${libName}`);

    expect(() => checkFilesExist(`${libName}/${libName}.go`)).not.toThrow();
    expect(() => checkFilesExist(`${libName}/go.mod`)).not.toThrow();
    expect(readFile(`${libName}/go.mod`)).toContain(`module ${libName}`);
    expect(readFile(`go.work`)).toContain(
      `use (\n\t./${appName}\n\t./${libName}\n)`,
    );

    const projectConfig = readJson(`${libName}/project.json`);
    expect(projectConfig.name).toEqual(libName);
    expect(projectConfig.projectType).toEqual('library');
    // Targets should not be explicitly defined since they are inferred
    expect(projectConfig.targets).toBeUndefined();
  });

  describe('Module prefix', () => {
    const modulePrefix = 'github.com/org/repo';

    const setModulePrefixOption = (prefix?: string) => {
      const nxJson = readJson('nx.json');
      nxJson.plugins = (nxJson.plugins || []).map(
        (plugin: string | { plugin: string; options?: object }) => {
          const pluginName =
            typeof plugin === 'string' ? plugin : plugin.plugin;
          if (pluginName !== '@nx-go/nx-go') {
            return plugin;
          }
          return prefix
            ? { plugin: pluginName, options: { modulePrefix: prefix } }
            : pluginName;
        },
      );
      updateFile('nx.json', JSON.stringify(nxJson, null, 2));
    };

    afterAll(() => setModulePrefixOption(undefined));

    it('should prefix the go.mod module path with the configured modulePrefix option', async () => {
      const prefixedLibName = uniq('lib');
      setModulePrefixOption(modulePrefix);

      await runNxCommandAsync(
        `generate @nx-go/nx-go:library ${prefixedLibName}`,
      );

      expect(readFile(`${prefixedLibName}/go.mod`)).toContain(
        `module ${modulePrefix}/${prefixedLibName}`,
      );
    });
  });

  describe('Inference', () => {
    it('should infer targets for application', async () => {
      // Verify that inferred targets are available by running show project command
      const result = await runNxCommandAsync(`show project ${appName} --json`);
      const projectDetails = JSON.parse(result.stdout);

      // Applications should have build, serve, test, lint, tidy, and generate targets inferred
      expect(projectDetails.targets).toEqual({
        build: expect.objectContaining({ executor: '@nx-go/nx-go:build' }),
        serve: expect.objectContaining({ executor: '@nx-go/nx-go:serve' }),
        test: expect.objectContaining({ executor: '@nx-go/nx-go:test' }),
        lint: expect.objectContaining({ executor: '@nx-go/nx-go:lint' }),
        tidy: expect.objectContaining({ executor: '@nx-go/nx-go:tidy' }),
        generate: expect.objectContaining({
          executor: '@nx-go/nx-go:generate',
        }),
      });
    });

    it('should infer targets for library', async () => {
      // Verify that inferred targets are available by running show project command
      const result = await runNxCommandAsync(`show project ${libName} --json`);
      const projectDetails = JSON.parse(result.stdout);

      // Libraries should only have test, lint, tidy, and generate targets inferred (no build/serve)
      expect(projectDetails.targets).toEqual({
        test: expect.objectContaining({ executor: '@nx-go/nx-go:test' }),
        lint: expect.objectContaining({ executor: '@nx-go/nx-go:lint' }),
        tidy: expect.objectContaining({ executor: '@nx-go/nx-go:tidy' }),
        generate: expect.objectContaining({
          executor: '@nx-go/nx-go:generate',
        }),
      });
    });

    it('should infer targets without project.json', async () => {
      const noConfigApp = uniq('app');

      // Create a new application
      await runNxCommandAsync(
        `generate @nx-go/nx-go:application ${noConfigApp}`,
      );

      // Rename the project.json file to test pure inference capability
      renameFile(
        `${noConfigApp}/project.json`,
        `${noConfigApp}/project.jsonbak`,
      );

      // Verify that nx show project still works without project.json
      const showResult = await runNxCommandAsync(
        `show project ${noConfigApp} --json`,
      );
      const projectDetails = JSON.parse(showResult.stdout);

      // Verify project is recognized and has inferred targets
      expect(projectDetails.name).toEqual(noConfigApp);
      expect(projectDetails.targets).toEqual({
        build: expect.objectContaining({ executor: '@nx-go/nx-go:build' }),
        serve: expect.objectContaining({ executor: '@nx-go/nx-go:serve' }),
        test: expect.objectContaining({ executor: '@nx-go/nx-go:test' }),
        lint: expect.objectContaining({ executor: '@nx-go/nx-go:lint' }),
        tidy: expect.objectContaining({ executor: '@nx-go/nx-go:tidy' }),
        generate: expect.objectContaining({
          executor: '@nx-go/nx-go:generate',
        }),
      });
    });

    it('should infer workspace root from go.mod', async () => {
      updateFile('go.mod', '');
      updateFile('project.json', JSON.stringify({ name: '@proj/source' }));

      // Verify that it creates a Nx project from the go.mod file at the workspace root
      const result = await runNxCommandAsync(
        `show project @proj/source --json`,
      );
      expect(result.stdout).toBeDefined();

      renameFile('go.mod', 'go.modbak');
      renameFile('project.json', 'project.jsonbak');
    });
  });

  it('should create an application in a sub directory', async () => {
    const name = uniq('app');
    await runNxCommandAsync(`g @nx-go/nx-go:application apps/${name}`);

    expect(() => checkFilesExist(`apps/${name}/main.go`)).not.toThrow();
    expect(() => checkFilesExist(`apps/${name}/go.mod`)).not.toThrow();
  });

  describe('Building', () => {
    const ext = process.platform === 'win32' ? '.exe' : '';

    it('should build the application', async () => {
      const result = await runNxCommandAsync(`build ${appName}`);
      expect(result.stdout).toContain(
        `Executing command: go build -o ../dist/${appName}${ext} .`,
      );
      expect(() => checkFilesExist(`dist/${appName}${ext}`)).not.toThrow();
    });

    it('should build the application from a different folder', async () => {
      const result = await runNxCommandAsync(`build ${appName}`, {
        cwd: tmpProjPath(appName),
      });
      expect(result.stdout).toContain(
        `Executing command: go build -o ../dist/${appName}${ext} .`,
      );
      expect(() => checkFilesExist(`dist/${appName}${ext}`)).not.toThrow();
    });

    it('should build the application with specifying main file', async () => {
      // Update project.json to add custom build target options
      // This tests that custom target configuration in project.json overrides inferred configuration
      updateFile(`${appName}/project.json`, (content) => {
        const json = JSON.parse(content);
        json.targets = {
          build: {
            executor: '@nx-go/nx-go:build',
            options: { main: 'main.go' },
          },
        };
        return JSON.stringify(json);
      });

      const result = await runNxCommandAsync(`build ${appName}`);
      expect(result.stdout).toContain(
        `Executing command: go build -o ../dist/${appName}${ext} main.go`,
      );
      expect(() => checkFilesExist(`dist/${appName}${ext}`)).not.toThrow();
    });
  });

  describe('Linting', () => {
    it('should execute the default linter', async () => {
      const result = await runNxCommandAsync(`lint ${appName}`);
      expect(result.stdout).toContain(`Executing command: go fmt ./...`);
    });

    it('should execute the linter from a different folder', async () => {
      const result = await runNxCommandAsync(`lint ${appName}`, {
        cwd: tmpProjPath(appName),
      });
      expect(result.stdout).toContain(`Executing command: go fmt ./...`);
    });

    it('should use a custom linter', async () => {
      const result = await runNxCommandAsync(
        `lint ${appName} --linter="go vet"`,
      );
      expect(result.stdout).toContain(`Executing command: go vet ./...`);
    });
  });

  describe('Tidy', () => {
    it('should execute go mod tidy', async () => {
      const result = await runNxCommandAsync(`tidy ${appName}`);
      expect(result.stdout).toContain(`Executing command: go mod tidy`);
    });
  });

  describe('Generate', () => {
    beforeAll(() => {
      // Test that custom targets can be added to project.json
      // Generate is not inferred by default, so we add it as a custom target
      updateFile(`${appName}/project.json`, (content) => {
        const json = JSON.parse(content);
        json.targets = json.targets || {};
        json.targets.generate = { executor: '@nx-go/nx-go:generate' };
        return JSON.stringify(json);
      });
    });

    it('should execute go generate', async () => {
      const result = await runNxCommandAsync(`run ${appName}:generate`);
      expect(result.stdout).toContain(`Executing command: go generate`);
    });
  });

  describe('Serve', () => {
    beforeAll(() => {
      // Set continuous = false for the serve target in nx.json to avoid hanging tests
      const nxJson = readJson('nx.json');
      nxJson.targetDefaults = nxJson.targetDefaults || {};
      nxJson.targetDefaults.serve = { continuous: false };
      updateFile('nx.json', JSON.stringify(nxJson, null, 2));
    });

    it('should serve the application', async () => {
      const result = await runNxCommandAsync(`serve ${appName}`);
      expect(result.stdout).toContain(`Executing command: go run .`);
    });

    it('should serve the application with specifying main file', async () => {
      // Test that custom target configuration overrides inferred configuration
      // Update project.json to add custom serve options
      updateFile(`${appName}/project.json`, (content) => {
        const json = JSON.parse(content);
        json.targets = json.targets || {};
        json.targets.serve = {
          executor: '@nx-go/nx-go:serve',
          options: { main: 'main.go' },
        };
        return JSON.stringify(json);
      });

      const result = await runNxCommandAsync(`serve ${appName}`);
      expect(result.stdout).toContain(`Executing command: go run main.go`);
    });
  });

  it('should test the application', async () => {
    const result = await runNxCommandAsync(`test ${appName} --cover --verbose`);
    expect(result.stdout).toContain(
      `Executing command: go test -v -cover ./...`,
    );
  });

  describe('Project graph', () => {
    it('should create graph with dependencies', async () => {
      const captilizedLibName = libName[0].toUpperCase() + libName.substring(1);
      updateFile(
        `${appName}/main.go`,
        `package main

        import (
          "fmt"
          "${libName}"
        )

        func main() {
          fmt.Println(${libName}.${captilizedLibName}("${appName}"))
        }`,
      );

      await runNxCommandAsync('dep-graph --file=graph.json');
      const { graph } = readJson('graph.json');

      expect(graph).toBeDefined();
      expect(graph.dependencies).toBeDefined();
      expect(graph.dependencies[appName]).toBeDefined();

      const appDependencies = graph.dependencies[appName];
      expect(appDependencies.length).toBe(1);
      expect(appDependencies[0].target).toBe(libName);
    });

    it('should rebuild the application when a dependency changes', async () => {
      const cacheMessage = 'Nx read the output from the cache';
      await runNxCommandAsync(`build ${appName}`);
      const cached = await runNxCommandAsync(`build ${appName}`);
      expect(cached.stdout).toContain(cacheMessage);

      updateFile(
        `${libName}/${libName}.go`,
        (content) => `${content}\n// changed`,
      );

      const result = await runNxCommandAsync(`build ${appName}`);
      expect(result.stdout).not.toContain(cacheMessage);
    });

    it('should work with packages with import in the name', async () => {
      const dataimportLib = 'dataimport';
      await runNxCommandAsync(`generate @nx-go/nx-go:library ${dataimportLib}`);

      expect(() =>
        checkFilesExist(`${dataimportLib}/${dataimportLib}.go`),
      ).not.toThrow();

      const captilizedDataImportName =
        dataimportLib[0].toUpperCase() + dataimportLib.substring(1);
      const captilizedLibName = libName[0].toUpperCase() + libName.substring(1);
      updateFile(
        `${dataimportLib}/${dataimportLib}.go`,
        `package ${dataimportLib}

        import (
          "${libName}"
        )

        func ${captilizedDataImportName}() string {
          return ${libName}.${captilizedLibName}("${appName}")
        }`,
      );

      updateFile(
        `${appName}/main.go`,
        `package main

        import (
          "fmt"
          "${dataimportLib}"
        )

        func main() {
          fmt.Println(${dataimportLib}.${captilizedDataImportName}("${appName}"))
        }`,
      );

      await runNxCommandAsync('dep-graph --file=graph.json');
      const { graph } = readJson('graph.json');

      expect(graph).toBeDefined();
      expect(graph.dependencies).toBeDefined();
      expect(graph.dependencies[dataimportLib]).toBeDefined();

      const dataimportDependencies = graph.dependencies[dataimportLib];
      expect(dataimportDependencies.length).toBe(1);
      expect(dataimportDependencies[0].target).toBe(libName);
    });
  });

  describe('Test dependencies as inputs', () => {
    const testedLib = uniq('lib');

    const setTestDependenciesAsInputsOption = (enabled: boolean) => {
      const nxJson = readJson('nx.json');
      nxJson.plugins = (nxJson.plugins || []).map(
        (plugin: string | { plugin: string; options?: object }) => {
          const pluginName =
            typeof plugin === 'string' ? plugin : plugin.plugin;
          if (pluginName !== '@nx-go/nx-go') {
            return plugin;
          }
          return enabled
            ? {
                plugin: pluginName,
                options: { testDependenciesAsInputs: true },
              }
            : pluginName;
        }
      );
      updateFile('nx.json', JSON.stringify(nxJson, null, 2));
    };

    beforeAll(async () => {
      await runNxCommandAsync(`generate @nx-go/nx-go:library ${testedLib}`);
      updateFile(
        `${testedLib}/import_test.go`,
        `package ${testedLib}_test

        import (
          _ "${libName}"
        )`
      );
    });
    afterAll(() => setTestDependenciesAsInputsOption(false));

    it('should create dependencies from test files by default', async () => {
      await runNxCommandAsync('dep-graph --file=graph.json');
      const { graph } = readJson('graph.json');

      expect(graph.dependencies[testedLib]).toEqual([
        expect.objectContaining({ target: libName }),
      ]);
    });

    it('should move dependencies from test files to test inputs', async () => {
      setTestDependenciesAsInputsOption(true);

      await runNxCommandAsync('dep-graph --file=graph.json');
      const { graph } = readJson('graph.json');
      expect(graph.dependencies[testedLib]).toEqual([]);

      const result = await runNxCommandAsync(
        `show project ${testedLib} --json`
      );
      expect(JSON.parse(result.stdout).targets.test.inputs).toContainEqual({
        input: 'default',
        projects: [`directory:${libName}`],
      });
    });
  });

  describe('convert-to-inferred', () => {
    it('should convert explicit targets to inferred targets', async () => {
      const explicitApp = uniq('app');

      // Create a new application
      await runNxCommandAsync(
        `generate @nx-go/nx-go:application ${explicitApp}`,
      );

      // Manually add explicit targets to project.json (simulating old-style configuration)
      updateFile(`${explicitApp}/project.json`, (content) => {
        const json = JSON.parse(content);
        json.targets = {
          build: { executor: '@nx-go/nx-go:build', options: {} },
          serve: { executor: '@nx-go/nx-go:serve', options: {} },
          test: { executor: '@nx-go/nx-go:test', options: {} },
          lint: { executor: '@nx-go/nx-go:lint', options: {} },
          tidy: { executor: '@nx-go/nx-go:tidy', options: {} },
        };
        return JSON.stringify(json, null, 2);
      });

      // Run convert-to-inferred generator
      await runNxCommandAsync(
        `generate @nx-go/nx-go:convert-to-inferred --project=${explicitApp}`,
      );

      // Verify explicit targets are removed from project.json
      const projectConfig = readJson(`${explicitApp}/project.json`);
      expect(projectConfig.targets).toEqual({});

      // Verify targets are still available through inference
      const result = await runNxCommandAsync(
        `show project ${explicitApp} --json`,
      );
      const projectDetails = JSON.parse(result.stdout);

      expect(projectDetails.targets).toEqual({
        build: expect.objectContaining({ executor: '@nx-go/nx-go:build' }),
        serve: expect.objectContaining({ executor: '@nx-go/nx-go:serve' }),
        test: expect.objectContaining({ executor: '@nx-go/nx-go:test' }),
        lint: expect.objectContaining({ executor: '@nx-go/nx-go:lint' }),
        tidy: expect.objectContaining({ executor: '@nx-go/nx-go:tidy' }),
        generate: expect.objectContaining({
          executor: '@nx-go/nx-go:generate',
        }),
      });
    });
  });
});
