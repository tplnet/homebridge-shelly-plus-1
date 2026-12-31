# Releasing (maintainers)

[← Back to the README](../README.md)

Pushing a version tag starts the [Publish workflow](../.github/workflows/publish.yml), which **stages** the package on npm and creates the GitHub release. The version only becomes public after approval on npm with 2FA / passkey.

## Publishing a version

1. Add a section at the top of `CHANGELOG.md`, e.g. `## 0.1.0 (2027-01-15)`, and commit it. It becomes the text of the GitHub release. Start each entry with what changes for the user; group several under `### Added`, `### Changed`, `### Fixed`, `### Security`.
2. Run `npm version 0.1.0` (or `patch`, `minor`, …). It runs all checks, stops without a changelog section, then commits, tags and pushes.
3. The workflow runs all checks again, stages the package and creates the GitHub release with the signed package.
4. **Approve** it: npmjs.com → package → *Staged Packages*, or `npm stage approve <stage-id>` (the ID is in the summary of the workflow run).

**Beta first:** every change is published as a beta (`0.2.0-beta.1`, npm dist-tag `beta`) and tested with real devices. For the regular release, write a section that combines the changes of all its betas.

## One-time setup

npm only allows Trusted Publishing for a package that exists, so the name needs one manual publish of a placeholder.

1. Make the repository public. Settings: secret scanning with push protection, private vulnerability reporting, tag ruleset `v*` (restrict creation, update and deletion; bypass: repository admin), `main` protected against deletion and force pushes.
2. Publish the placeholder, in an empty folder:

   ```sh
   mkdir /tmp/placeholder && cd /tmp/placeholder
   npm init -y --scope=@tplnet >/dev/null
   npm pkg set name=@tplnet/homebridge-shelly-plus-1 version=0.0.1-placeholder.0 description="Placeholder for the Trusted Publishing setup"
   npm publish --access public --tag placeholder
   npm deprecate @tplnet/homebridge-shelly-plus-1@0.0.1-placeholder.0 "Placeholder, not a usable version"
   ```
3. npmjs.com → package → *Settings* → *Trusted Publisher* → *GitHub Actions*: user `tplnet`, repository `homebridge-shelly-plus-1`, workflow `publish.yml`, environment **empty**, permission **stage only**.
4. *Publishing access*: *Require two-factor authentication and disallow tokens*.
5. After the first real version is approved, point `latest` to it while there is no regular version, so that nobody gets the placeholder: `npm dist-tag add @tplnet/homebridge-shelly-plus-1@<version> latest`
