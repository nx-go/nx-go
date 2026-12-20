# @nx-go/nx-go:release-publish (experimental)

Verifies a released Go project after an Nx Release publish run.

For general release configuration and workflows, see the
[official Nx Release guide](https://nx.dev/docs/guides/nx-release).

> [!WARNING]
> Run this executor through `nx release`. It requires version data from the
> release version step, so standalone `nx release publish` is not supported for now.
> Do not call this executor directly with `nx run`.

## Process

nx-go publishes Go projects through their project-specific release mechanism:

1. Nx determines the new project version.
2. Nx creates the project release tag.
3. nx-go reads `go.mod` and verifies `module-path@vX.Y.Z` through
   `proxy.golang.org`.

> [!IMPORTANT]
> The release tag must be pushed to the remote for verification to succeed.
> Enable `release.git.push` in your Nx Release configuration.

## Semantic import versioning

Go v2+ releases require a matching major-version suffix in the module path:

```go
// v1
module github.com/org/lib

// v2
module github.com/org/lib/v2
```

Use `/vN` in every corresponding import and `require` directive. `gopkg.in`
uses `.vN` instead.

## Tag configuration

For a workspace-root module:

```json
{
  "release": {
    "releaseTag": {
      "pattern": "v{version}"
    }
  }
}
```

For a nested module such as `libs/utils`, use:

```json
{
  "release": {
    "releaseTag": {
      "pattern": "{projectName}/v{version}"
    }
  }
}
```

This produces tags such as `libs/utils/v1.2.3` when the Nx project name is configured as `libs/utils`. Inferred projects use the final directory name by default, so configure the project name or release tag pattern to match the repository-relative module path.
