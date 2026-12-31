# Security policy

Only the latest version receives fixes.

## How dependencies are checked

- Weekly and on every dependency change: `npm audit` (any known vulnerability in a runtime dependency fails the check), registry signatures, and a start with the newest Homebridge release on Node.js 22, 24 and 26.
- Weekly and on every dependency change: OSV-Scanner (known malicious packages) and ClamAV over the package and the installed dependencies.
- Dependencies are installed without running their install scripts (`npm ci --ignore-scripts`). GitHub Actions are pinned to fixed commits.
- Dependabot opens update pull requests weekly.

How the plugin connects to the devices, and its limits: [docs/security-and-privacy.md](docs/security-and-privacy.md#the-connection-to-the-device).

## Reporting a vulnerability

Please do **not** open a public issue. Use the private [Report a vulnerability](https://github.com/tplnet/homebridge-shelly-plus-1/security/advisories/new) form of this GitHub repository (*Security* → *Report a vulnerability*).

Please include the affected version, a description and, if possible, steps to reproduce. Reports are handled on a best-effort basis (this is a private hobby project, see the disclaimer in the README). There is no guaranteed response time. Once a fix is released, the issue is published as a GitHub security advisory.

Issues in Homebridge itself belong to [homebridge/homebridge](https://github.com/homebridge/homebridge/security), issues in the firmware of the device to Shelly.
