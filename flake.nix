{
  nixConfig = {
    extra-substituters = [ "https://valeratrades.cachix.org" ];
    extra-trusted-public-keys = [ "valeratrades.cachix.org-1:gXVwhzO5YB+BaiEJYT48qZgzdaErGQew6xtZcz4Fo1Q=" ];
  };

  inputs = {
    v_flakes.url = "github:valeratrades/v_flakes?ref=v1.6";
    # sites_tools at the tag of the @evinvest/sites-tools version in
    # package-lock.json — mkLanding refuses a mismatch.
    sites_tools.url = "github:EV-Service-Arb/sites_tools?ref=@evinvest/sites-tools-v0.34.1";
    sites_tools.inputs.v_flakes.follows = "v_flakes";
  };

  # The landing machinery (hermetic build, image, bundle budget, container
  # smoke, the checks as particles, apps) is sites_tools' `mkLanding`; what stays here is
  # Aquafix's config, the print materials, the generated repo files and the
  # release tag.
  outputs = { self, v_flakes, sites_tools }:
    let
      # aquafix's port in sites' ten of SA_PORT_RANGE: site_conductor's docs/port_range.md
      SA_PORT = 52821;
      inherit (v_flakes) flake-utils pre-commit-hooks;
      manifest = builtins.fromJSON (builtins.readFile ./package.json);
      pname = manifest.name;
      brand = builtins.fromTOML (builtins.readFile ./assets/brand.toml);
      cardCopy = builtins.fromTOML (builtins.readFile ./assets/card.toml);
      # RFC 6350. TEL stays the printed text form: the E.164 one is not on the card,
      # and deriving it would be guessing a country code.
      vcard =
        lang:
        let
          v = builtins.replaceStrings [ "\\" ";" "," ] [ "\\\\" "\\;" "\\," ];
        in
        ''
          BEGIN:VCARD
          VERSION:4.0
          FN:${v cardCopy.name}
          ORG:${v (builtins.concatStringsSep "" brand.wordmark)}
          TITLE:${v cardCopy.langs.${lang}.role}
          TEL;VALUE=text;TYPE=work:${v cardCopy.phone}
          EMAIL;TYPE=work:${v cardCopy.email}
          URL:https://${v cardCopy.site}
          LANG:${lang}
          END:VCARD
        '';
    in
    flake-utils.lib.eachDefaultSystem (
      system:
      let
        pkgs = import v_flakes.default_nixpkgs { inherit system; };
        lib = pkgs.lib;

        # Single source for the container's exposed port and the prod env. The Rust
        # server listened here too; the cluster's Service did not have to change.
        sitePort = "59081";
        # v_flakes' own hook scripts run on cargo, which `combine` puts on PATH
        rust = v_flakes.rs.default_nightly system;
        # Secret-free prod env, authored in nix and baked into the image.
        # Without it the server would take its dev defaults — see deploy/config.nix.
        prodEnv = import ./deploy/config.nix { port = sitePort; };

        landing = sites_tools.lib.mkLanding {
          inherit pkgs v_flakes pname sitePort prodEnv;
          root = ./.;
          # the e2e build under test, so a `nix run .#dev` is never mistaken for it
          e2ePort = toString (SA_PORT + 5);
          # reads sites_panel and posts leads to the conductor; devops wires both addresses
          connected = true;
          # every key of its k8s Secret the server reads (deploy/config.nix); devops sets LEAD_WEBHOOK_URL, which refuses to start without the other two
          secretEnv = {
            LEAD_WEBHOOK_KEY_ID = "required";
            LEAD_WEBHOOK_SECRET = "required";
            SMTP_URL = "optional";
            SMS_TOKEN = "optional";
            LEAD_NOTIFY_TO = "optional";
            LEAD_NOTIFY_FROM = "optional";
          };
          # `nix run .#figma` renders into it (the figma-render skill)
          figmaFile = "pJsZ5LBU3VuhRHqI8IVADy";
          buildFiles = [
            "package.json"
            "package-lock.json"
            "app"
            "src"
            "assets"
            "next.config.ts"
            "tsconfig.json"
            "postcss.config.mjs"
            "proxy.ts"
            "instrumentation.ts"
          ];
          # The OG card sets type in these; tracing cannot infer a path read at run time.
          requiredFiles = [ "assets/fonts/Archivo-Bold.ttf" "assets/fonts/Inter-Medium.ttf" ];
          # A point on its own host, its OG card, and a person's quote landing in /data.
          smoke = {
            page = "/fr";
            host = "clermont-ferrand.aquafix.top";
            og = "/og?l=clermont-ferrand";
            quote = { location = "clermont-ferrand"; job = "blocked_drain"; zip = "63000"; mobile = "0612345678"; };
          };
        };

        # Print-ready: the card with bleed on and trim guide off, the A4 sheet as it
        # leaves an office printer. One set per language, the card's next to the
        # vCard carrying the same contact facts. The card is one polarity per face,
        # so it has no cut in its name; the sheet picks a surface and says which.
        brandMaterials =
          let
            src = lib.fileset.toSource {
              root = ./.;
              fileset = lib.fileset.unions [
                ./assets
                (lib.fileset.difference ./brand_materials ./brand_materials/tests)
              ];
            };
            cuts = [
              { material = "card"; polarity = "light"; explicit = false; name = "card"; }
              { material = "sheet"; polarity = "light"; explicit = false; name = "sheet.light"; }
              { material = "sheet"; polarity = "dark"; explicit = false; name = "sheet.dark"; }
              { material = "sheet"; polarity = "light"; explicit = true; name = "sheet.light.explicit"; }
              { material = "sheet"; polarity = "dark"; explicit = true; name = "sheet.dark.explicit"; }
            ];
          in
          pkgs.runCommand "aquafix-brand-materials" { nativeBuildInputs = [ pkgs.typst ]; } ''
            mkdir -p $out
            ${lib.concatMapStrings (lang: ''
              ${lib.concatMapStrings (cut: ''
                typst compile --root ${src} --ignore-system-fonts --font-path ${src}/assets/fonts \
                  --input lang=${lang} --input material=${cut.material} --input polarity=${cut.polarity} \
                  --input explicit=${lib.boolToString cut.explicit} \
                  ${src}/brand_materials/__main__.typ $out/${lang}-${cut.name}.pdf
              '') cuts}
              sed 's/$/\r/' ${pkgs.writeText "${lang}.vcf" (vcard lang)} > $out/${lang}.vcf
            '') (builtins.attrNames cardCopy.langs)}
          '';

        # Advisory, not a gate: it catches "the hero drifted two sections down",
        # never sub-pixel type rendering.
        runFigmaParity = pkgs.writeShellApplication {
          name = "figma-parity";
          runtimeInputs = with pkgs; [ git typst imagemagick ];
          text = ''
            repo="$(git rev-parse --show-toplevel)"
            cd "$repo/brand_materials" && ./tests/figma_parity.sh
          '';
        };

        # ── bump the latest remote vX.Y.Z tag and push: `.#publish major|minor|patch [note]` ──
        # Ported from site_conductor. The version lives in the tag, not in a
        # file: package.json carries its own and the two need not agree, so
        # nothing here writes to it — that would be a second source for one number.
        # The tag is the release: `release-container.yml` ships the image on it.
        runPublish = pkgs.writeShellApplication {
          name = "publish";
          runtimeInputs = with pkgs; [ git ];
          text = ''
            part="''${1:-}"
            case "$part" in
              major | minor | patch) ;;
              *) echo "usage: nix run .#publish -- major|minor|patch [release note]" >&2; exit 1 ;;
            esac
            [ -z "$(git status --porcelain)" ] || { echo "uncommitted changes — commit or stash first" >&2; exit 1; }
            # Everything after the bump part is the note, so
            # `.#publish patch "fixed the thing"` needs no quoting gymnastics.
            shift
            note="$*"

            # Not silenced: computing the next version from a stale tag list is
            # how a release number gets reused, so a failed fetch must be loud.
            git fetch --tags --force origin >/dev/null
            last="$(git tag -l 'v*' --sort=-v:refname | head -n1)"
            ver="''${last#v}"; [ -n "$ver" ] || ver="0.0.0"
            ma="''${ver%%.*}"; rest="''${ver#*.}"; mi="''${rest%%.*}"; pa="''${rest##*.}"
            case "$part" in
              major) ma=$((ma + 1)); mi=0; pa=0 ;;
              minor) mi=$((mi + 1)); pa=0 ;;
              patch) pa=$((pa + 1)) ;;
            esac
            next="v$ma.$mi.$pa"
            echo "''${last:-<no tag>} → $next"

            # Annotated (-a), never lightweight. `git describe` prefers annotated
            # tags, and a lightweight one has nowhere to put a release note at
            # all. In lib, `push --follow-tags` silently refused to send
            # lightweight tags and those releases simply never appeared.
            if [ -n "$note" ]; then
              printf '%s\n\n%s\n' "$next" "$note" | git tag -a "$next" -F -
            else
              git tag -a "$next" -m "$next"
            fi
            # Named explicitly rather than --follow-tags, and the push fires the
            # pre-push hook, so `.#test` gates the release.
            git push origin "$next"
          '';
        };

        # mkLanding's dev app on PORT, the dev shell's or the conductor's local
        # stack's, rather than the container's `sitePort`. `PORT` because `next dev`
        # reads it too, so `npm run dev` and this agree.
        # The checkout is the caller's working tree (`git rev-parse`), so a
        # script elsewhere must `cd` into it first — refused loudly otherwise,
        # rather than running some other repo's `npm run dev`.
        runDev = pkgs.writeShellApplication {
          name = "${pname}-dev";
          runtimeInputs = with pkgs; [ nodejs_22 git coreutils ];
          text = ''
            cd "$(git rev-parse --show-toplevel)"
            if ! grep -q '"name": "${pname}"' package.json 2>/dev/null; then
              echo "${pname}-dev: run from inside the ${pname} checkout (cwd: $PWD)" >&2
              exit 1
            fi
            stamp="node_modules/.${pname}-lock"
            want="$(sha256sum package-lock.json | cut -d' ' -f1)"
            if [ "$(cat "$stamp" 2>/dev/null)" != "$want" ]; then
              npm ci
              echo "$want" > "$stamp"
            fi
            exec npm run dev -- --port "''${PORT:?the dev shell sets it, or the caller}"
          '';
        };

        runHelp = pkgs.writeShellApplication {
          name = "help";
          text = ''
            cat <<'EOF'
              nix run .#dev              next dev on $PORT, the dev shell's (clermont-ferrand.localhost:$PORT/fr for a point)
              nix run .#test             the checks: tsc, eslint, vitest, playwright, the hermetic build + budget, the image's smoke, npm audit, figma-parity; `-- --help` lists them   [pre-push hook]
              nix run .#accept-test      accept screenshot baselines (Linux only); `-- <name>` for a subset
              nix run .#figma            build, then the pages FIGMA_CAPTURES asks for into Figma; `-- frames` lists them
              nix run .#size             build, then the first-load JS budget          [the one hard gate]
              nix run .#container-smoke  boot the image and hold it to its contract    (Linux + docker)
              nix run .#figma-parity     blur-diff against the Figma export            [advisory]
              nix run .#publish          bump the latest remote tag: major|minor|patch [note] — the tag ships
              nix build                  the standalone server (.next/standalone)
              nix build .#container      OCI image (Linux)
              nix build .#brand-materials  print -> result/<lang>-{card,sheet.{light,dark}[.explicit]}.pdf + <lang>.vcf
            EOF
          '';
        };

        # ── generated repo files and the checks ─────────────────────────────
        # `.github/workflows/*`, `.gitignore`, `.envrc`, `.treefmt.toml` and README.md
        # are written by the devShell from here; edit this file, not them.
        github = v_flakes.github {
          inherit pkgs pname;
          inherit (landing) js;
          enable = true;
          jobs = {
            errors.default = true;
            errors.augment = with landing.particles; [ e2e-typecheck e2e checks container-smoke ];
            warnings.default = true;
            warnings.exclude = [ "code-duplication" ];
            warnings.augment = [
              landing.particles.npm-audit
              # the copy is one `Text` in two languages, alike line for line
              { name = "code-duplication"; args.excludePatterns = [ "src/entities/content/model/{fr,en}.ts" ]; }
              { name = "figma-parity"; program = runFigmaParity; }
            ];
            other.augment = [ "loc-badge" ];
          };
          containerRelease = { };
          figma = { on = "gha"; };
          publishCachix = "valeratrades";
          # e2e compares every PR's render to these by its tolerance; this holds a refresh to CI's render
          visualBaselines = { dir = "tests/e2e/__screenshots__"; render = "accept-test"; paths = [ "tests/e2e/__screenshots__/**" ]; };
          gitignore.extra = ''
            next-env.d.ts
            /data/
            # A symlink to the flake-pinned @playwright/test, so no trailing slash.
            tests/e2e/node_modules
            # Playwright failure artefacts. The baselines under
            # tests/e2e/__screenshots__/ are tracked; these are not.
            **/test-results/
            **/playwright-report/'';
        };
        treefmt = (pkgs.formats.toml { }).generate "treefmt.toml" {
          global.excludes = [ "docs/refs/**" ];
          formatter = {
            nix = { command = "nixpkgs-fmt"; includes = [ "*.nix" ]; };
            typst = { command = "typstyle"; options = [ "-i" "--line-width" "190" "--indent-width" "2" ]; includes = [ "*.typ" ]; };
          };
        };
        readme = v_flakes.readme-fw {
          inherit pkgs pname;
          defaults = true;
          rootDir = ./.;
          badges = [ "loc" "ci" ];
        };
        combined = v_flakes.utils.combine { inherit rust; modules = [ github readme landing.js ]; };

        # `.#test` on pre-push, not pre-commit: a full run per commit is too slow
        # to survive contact with actual work.
        preCommitBase = v_flakes.files.preCommit { inherit pkgs; };
        pre-commit-check = pre-commit-hooks.lib.${system}.run (preCommitBase // {
          hooks = preCommitBase.hooks // {
            treefmt = preCommitBase.hooks.treefmt // {
              settings = preCommitBase.hooks.treefmt.settings // {
                formatters = [ pkgs.nixpkgs-fmt pkgs.typstyle ];
              };
            };
            test = {
              enable = true;
              name = "nix run .#test";
              entry = lib.getExe github.test;
              pass_filenames = false;
              stages = [ "pre-push" ];
            };
          };
        });
      in
      {
        apps = landing.apps // rec {
          dev = { type = "app"; program = "${runDev}/bin/${pname}-dev"; };
          default = dev;
          help = { type = "app"; program = "${runHelp}/bin/help"; };
          figma-parity = { type = "app"; program = "${runFigmaParity}/bin/figma-parity"; };
          publish = { type = "app"; program = "${runPublish}/bin/publish"; };
        };

        packages = landing.packages // {
          brand-materials = brandMaterials;
        };

        inherit (landing) containers checks;

        devShells.default = landing.devShell.overrideAttrs (old: {
          shellHook = (old.shellHook or "") + pre-commit-check.shellHook + combined.shellHook + ''
            cp -f ${treefmt} ./.treefmt.toml
          '';
          nativeBuildInputs = (old.nativeBuildInputs or [ ]) ++ [
            # brand_materials/
            pkgs.typst
            pkgs.typstyle
            pkgs.imagemagick
            pkgs.nixpkgs-fmt
          ] ++ pre-commit-check.enabledPackages ++ combined.enabledPackages;
          env = old.env // { PORT = toString SA_PORT; };
        });
      }
    );
}
