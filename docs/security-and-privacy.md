# Security and privacy

[← Back to the README](../README.md)

## Checks

- **Weekly and on every dependency change** the [Compatibility & CVE check](https://github.com/tplnet/homebridge-shelly-plus-1/actions/workflows/compat.yml) runs `npm audit` (any known vulnerability in a runtime dependency fails it), verifies the registry signatures of all dependencies, and starts the plugin with simulated devices on **homebridge@latest** and **homebridge@beta** with Node.js 22, 24 and 26, and on Homebridge 1.x.
- **Malware scan** ([workflow](https://github.com/tplnet/homebridge-shelly-plus-1/actions/workflows/malware.yml), weekly, on every dependency change and before every release): [OSV-Scanner](https://google.github.io/osv-scanner/) checks all dependencies against the list of known malicious npm packages, [ClamAV](https://www.clamav.net/) scans the package and all installed dependencies. Install scripts of dependencies never run in the build.
- **Code analysis:** [CodeQL](https://github.com/tplnet/homebridge-shelly-plus-1/actions/workflows/codeql.yml) on every change and weekly, [OpenSSF Scorecard](https://scorecard.dev/viewer/?uri=github.com/tplnet/homebridge-shelly-plus-1) for the security practices of the project.
- **Dependabot** opens weekly pull requests for updates, each with all checks.
- **Build and release chain:** GitHub Actions are pinned to fixed commits and get read-only access unless they need more. Every release runs all checks again, is published with npm Trusted Publishing and provenance, and only goes live after the maintainer approves it.
- **Signed releases:** the package and its signed build provenance are attached to each [GitHub release](https://github.com/tplnet/homebridge-shelly-plus-1/releases). To check it with the [GitHub CLI](https://cli.github.com): `gh attestation verify <file>.tgz --repo tplnet/homebridge-shelly-plus-1`

## The connection to the device

- The plugin uses the local interface of the device over HTTP, **without encryption**: commands and states can be read in the local network. A separate network for smart home devices helps.
- Without a password, everybody in the network can switch the device. You can set one in its web interface. The plugin then signs in with a hash value (digest, SHA-256) and never sends the password itself. In `config.json` it is saved as plain text.
- Before a device is used, the plugin compares its ID and model. This prevents switching the wrong device, e.g. after a change of IP addresses, but it is no protection against a forged device.
- Messages of a device are limited in size, and connections to a device that hangs are cut off.

## Privacy

The plugin collects no data and never connects to the internet. It uses these connections, all in the local network:

| Connection | Purpose |
|---|---|
| WebSocket to port 80 of each Shelly Plus 1 | Commands and states |
| mDNS (UDP port 5353, multicast), can be turned off | Search for devices. Other Shelly devices answer as well, their answers are ignored |

The settings page uses the same connections while it is open, and only reads from the devices.

What is stored: device ID and last IP address in the accessory cache of Homebridge. With the debug log turned on, device IDs, IP addresses and messages of the devices are in the log, but never passwords.
