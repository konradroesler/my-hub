{
  description = "Small dev shell with Node.js / npx";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    flake-utils.url = "github:numtide/flake-utils";
  };

  outputs = {
    nixpkgs,
    flake-utils,
    ...
  }:
    flake-utils.lib.eachDefaultSystem (system: let
      pkgs = import nixpkgs {inherit system;};
    in {
      devShells.default = pkgs.mkShell {
        packages = [
          pkgs.nodejs_22 # provides node, npm and npx
          pkgs.chromium # browser for the Playwright MCP (its bundled ones do not run on NixOS)
        ];

        shellHook = ''
          echo "node $(node --version), npx $(npx --version)"
        '';
      };
    });
}
