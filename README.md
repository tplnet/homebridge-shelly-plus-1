<p align="center">
  <img src="https://raw.githubusercontent.com/tplnet/homebridge-shelly-plus-1/main/docs/images/icon.png" width="128" alt="Homebridge Shelly Plus 1 (tplnet) icon">
</p>

# Homebridge Shelly Plus 1 (tplnet)

[![npm](https://img.shields.io/npm/v/@tplnet/homebridge-shelly-plus-1)](https://www.npmjs.com/package/@tplnet/homebridge-shelly-plus-1)
[![CI](https://github.com/tplnet/homebridge-shelly-plus-1/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/tplnet/homebridge-shelly-plus-1/actions/workflows/ci.yml)
[![Compatibility & CVE check](https://github.com/tplnet/homebridge-shelly-plus-1/actions/workflows/compat.yml/badge.svg)](https://github.com/tplnet/homebridge-shelly-plus-1/actions/workflows/compat.yml)
[![Malware scan](https://github.com/tplnet/homebridge-shelly-plus-1/actions/workflows/malware.yml/badge.svg)](https://github.com/tplnet/homebridge-shelly-plus-1/actions/workflows/malware.yml)
[![CodeQL](https://github.com/tplnet/homebridge-shelly-plus-1/actions/workflows/codeql.yml/badge.svg)](https://github.com/tplnet/homebridge-shelly-plus-1/actions/workflows/codeql.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/tplnet/homebridge-shelly-plus-1/badge)](https://scorecard.dev/viewer/?uri=github.com/tplnet/homebridge-shelly-plus-1)
[![npm beta](https://img.shields.io/npm/v/@tplnet/homebridge-shelly-plus-1/beta?label=beta)](https://www.npmjs.com/package/@tplnet/homebridge-shelly-plus-1?activeTab=versions)
[![License](https://img.shields.io/npm/l/@tplnet/homebridge-shelly-plus-1)](LICENSE)

Package: [`@tplnet/homebridge-shelly-plus-1`](https://www.npmjs.com/package/@tplnet/homebridge-shelly-plus-1)

Keeps the **Shelly Plus 1** (model **`SNSW-001X16EU`**) working in **Apple Home** and with Siri, through [Homebridge](https://homebridge.io).

> **Only for the Shelly Plus 1.** This plugin has one purpose: to keep this older device usable with a maintained plugin, without having to replace it. It does **not** support any other Shelly device, and support for other models is not planned. See [Which devices work?](#which-devices-work)

- **Switch and see the state:** also follows the wall switch, usually within a second
- **Local:** talks to the device directly, no cloud, no data collection
- **Clear settings page:** shows each device with its connection, checks address and password, in English and German
- **Small:** one device, three runtime dependencies
- **Drop-in replacement** for `homebridge-shelly-ng`: configuration, rooms and automations of the Shelly Plus 1 are kept

> **Note:** Private hobby project, developed in spare time with the help of AI tools. Use at your own risk; support is best effort. See the [disclaimer](#disclaimer).

> This plugin is based on [homebridge-shelly-ng](https://github.com/alexryd/homebridge-shelly-ng) by Alexander Rydén – thank you! What has changed since then is in the [changelog](https://github.com/tplnet/homebridge-shelly-plus-1/blob/main/CHANGELOG.md).

## Contents

- [Which devices work?](#which-devices-work)
- [Why this plugin?](#why-this-plugin)
- [Requirements](#requirements)
- [Installation](#installation)
- [Migrating from homebridge-shelly-ng](#migrating-from-homebridge-shelly-ng)
- [Configuration](#configuration)
- [Troubleshooting](#troubleshooting)
- [Compatibility and security](#compatibility-and-security)
- [Privacy](#privacy)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [Releasing (maintainers)](#releasing-maintainers)
- [Disclaimer](#disclaimer)
- [License and credits](#license-and-credits)

## Which devices work?

| Device | Model number | Device ID | Status |
|---|---|---|---|
| **Shelly Plus 1** | `SNSW-001X16EU` | `shellyplus1-…` | Supported, tested with real devices (firmware 1.7.6) |
| **Shelly Plus 1 UL** | `SNSW-001X15UL` | `shellyplus1-…` | Expected to work (same interface), not tested |

**All other Shelly devices are not supported**, even if the name is similar:

- Shelly Plus 1PM, Plus 1 Mini, Plus 2PM, Plus i4, Plus Plug and all Pro devices
- the first Shelly 1 (Gen1)
- Shelly 1 Gen3 and Gen4. Many Gen3 and Gen4 devices support Matter and can be added to Apple Home directly, without Homebridge.

**Not sure which one you have?** Open `http://<IP address of the device>/rpc/Shelly.GetDeviceInfo` in a browser. The answer has to contain `"model":"SNSW-001X16EU"` (or `SNSW-001X15UL`).

The plugin shows the relay as a switch or an outlet. The input of the device and the Shelly Plus Add-on (e.g. temperature sensors) are not supported.

## Why this plugin?

The Shelly Plus 1 is a device of the second generation. It still works well, but needs a plugin for Apple Home. When this plugin was created (December 2026), the device had no Matter support, and the latest version of `homebridge-shelly-ng` (1.6.0) was from August 2022.

This plugin is for everybody who wants to **keep these devices** instead of replacing them: compatible with current Homebridge versions, with security updates and automatic checks. New features or further devices are not its goal.

## Requirements

- Homebridge 1.8 or 2.x (tested with Homebridge 2.6)
- Node.js 22.12+, 24 or 26
- Homebridge can reach the device in the network (port 80)
- Recommended: a fixed IP address for each device (DHCP reservation in the router)

## Installation

**Homebridge UI (recommended):** open *Plugins*, search for `@tplnet/homebridge-shelly-plus-1`, install it and restart Homebridge. Running it on a [child bridge](https://github.com/homebridge/homebridge/wiki/Child-Bridges) is recommended.

**If you use homebridge-shelly-ng:** don't install this plugin yet, read [Migrating](#migrating-from-homebridge-shelly-ng) first.

**Command line**, in the Homebridge storage directory (e.g. `/var/lib/homebridge`, on a Synology NAS `/volume1/homebridge`):

```sh
npm install @tplnet/homebridge-shelly-plus-1
```

## Migrating from homebridge-shelly-ng

Your configuration, the child bridge and the Shelly Plus 1 accessories in Apple Home are kept. Back up Homebridge, uninstall `homebridge-shelly-ng`, install `@tplnet/homebridge-shelly-plus-1` and **only then** restart.

> **Important:** never have both plugins installed at the same time, never restart Homebridge without either of them, and do not remove the `ShellyNG` platform or its child bridge. Otherwise Apple Home loses the rooms and automations of these accessories. Step by step: [docs/migrating.md](https://github.com/tplnet/homebridge-shelly-plus-1/blob/main/docs/migrating.md).

**Do you use other Shelly models with homebridge-shelly-ng?** Then don't switch: this plugin cannot control them.

## Configuration

The **plugin settings** in the Homebridge UI show all devices found, whether the plugin can reach them, and what is wrong if not. The same in `config.json` – devices are searched for automatically:

```json
{
    "platform": "ShellyNG",
    "name": "Shelly NG",
    "mdns": { "enable": true }
}
```

Some devices do not answer the search. Entering them with a fixed IP address always works: click **Add device** in the plugin settings, enter the IP address and click **Check**, which also reads the device ID. In `config.json`:

```json
{
    "platform": "ShellyNG",
    "name": "Shelly NG",
    "devices": [
        {
            "id": "shellyplus1-aabbccddeeff",
            "name": "Hall",
            "hostname": "192.0.2.100"
        }
    ]
}
```

All options: **[docs/configuration.md](https://github.com/tplnet/homebridge-shelly-plus-1/blob/main/docs/configuration.md)**.

## Troubleshooting

Device not found, *No Response*, password: see **[docs/troubleshooting.md](https://github.com/tplnet/homebridge-shelly-plus-1/blob/main/docs/troubleshooting.md)**. For a detailed log, turn on **Debug log** in the plugin settings and restart.

## Compatibility and security

- **Newest Homebridge:** tested weekly and before every release with the latest Homebridge version and its beta, on Node.js 22, 24 and 26 ([workflow](https://github.com/tplnet/homebridge-shelly-plus-1/actions/workflows/compat.yml)).
- **No known vulnerabilities:** a release with a known vulnerability (CVE) in its runtime dependencies is not published.
- **Malware scan:** all dependencies and the package itself, weekly and before every release ([workflow](https://github.com/tplnet/homebridge-shelly-plus-1/actions/workflows/malware.yml)).
- **Up-to-date dependencies:** weekly updates by Dependabot, each with all checks.
- **Code analysis:** [CodeQL](https://github.com/tplnet/homebridge-shelly-plus-1/actions/workflows/codeql.yml) on every change, security practices rated by [OpenSSF Scorecard](https://scorecard.dev/viewer/?uri=github.com/tplnet/homebridge-shelly-plus-1).
- **Protected releases:** signed, published with provenance, and only after the maintainer approves them.
- **Only your device:** the plugin checks the device ID before it switches, e.g. after a change of IP addresses.

The connection to the device is not encrypted, because the plugin uses its local interface over HTTP. Details: [docs/security-and-privacy.md](https://github.com/tplnet/homebridge-shelly-plus-1/blob/main/docs/security-and-privacy.md). Found a security issue? Please report it privately via GitHub (*Security* → *Report a vulnerability*) instead of a public issue.

## Privacy

This plugin collects **no data about you** and contains **no telemetry, analytics or tracking**. It only talks to your Shelly Plus 1 devices and searches for them in the local network. **Nothing leaves your home network.** Details: [docs/security-and-privacy.md](https://github.com/tplnet/homebridge-shelly-plus-1/blob/main/docs/security-and-privacy.md#privacy).

## Documentation

- [Configuration](https://github.com/tplnet/homebridge-shelly-plus-1/blob/main/docs/configuration.md) – all options, names, beta versions
- [Migrating](https://github.com/tplnet/homebridge-shelly-plus-1/blob/main/docs/migrating.md) – from `homebridge-shelly-ng` and back, step by step
- [Troubleshooting](https://github.com/tplnet/homebridge-shelly-plus-1/blob/main/docs/troubleshooting.md) – common problems, debug log, reporting a problem
- [Security and privacy](https://github.com/tplnet/homebridge-shelly-plus-1/blob/main/docs/security-and-privacy.md) – checks, release chain, connections of the plugin
- [Development](https://github.com/tplnet/homebridge-shelly-plus-1/blob/main/docs/development.md) – building, tests, rules for changes
- [Releasing](https://github.com/tplnet/homebridge-shelly-plus-1/blob/main/docs/releasing.md) – for maintainers
- [Changelog](CHANGELOG.md)

## Contributing

- **Report a problem** with a Shelly Plus 1, with a debug log: [Reporting a problem](https://github.com/tplnet/homebridge-shelly-plus-1/blob/main/docs/troubleshooting.md#reporting-a-problem).
- **Tell us whether the UL version works** (`SNSW-001X15UL`) with a [device report](https://github.com/tplnet/homebridge-shelly-plus-1/issues/new/choose), the maintainer does not have one.
- **Test a beta**, see [Beta versions](https://github.com/tplnet/homebridge-shelly-plus-1/blob/main/docs/configuration.md#beta-versions).
- **Contribute code:** see [Development](https://github.com/tplnet/homebridge-shelly-plus-1/blob/main/docs/development.md). Please open an issue before a larger change.

Requests for other Shelly models are closed: the plugin is meant to stay small. All reports: <https://github.com/tplnet/homebridge-shelly-plus-1/issues>.

## Releasing (maintainers)

See [docs/releasing.md](https://github.com/tplnet/homebridge-shelly-plus-1/blob/main/docs/releasing.md).

## Disclaimer

This is a private development project. It exists to keep the Shelly Plus 1 usable with current Homebridge releases, to apply security updates and to fix bugs.

- It is developed in spare time and with the help of AI tools. Every change goes through the automated checks described under [Compatibility and security](#compatibility-and-security) and is tested with real devices where possible, but mistakes can still happen.
- **Use at your own risk.** The plugin is provided as is, without any warranty (see the [GPL-3.0 license](LICENSE)).
- Questions and bug reports are welcome and are handled on a best-effort basis. There is no guaranteed response time and no guarantee that a request will be implemented.
- This project is not affiliated with or endorsed by Shelly, Apple or the Homebridge project. All product names are trademarks of their respective owners.

## License and credits

[GNU General Public License v3.0](LICENSE), like the original project. Based on [homebridge-shelly-ng](https://github.com/alexryd/homebridge-shelly-ng) and [node-shellies-ng](https://github.com/alexryd/node-shellies-ng) by [Alexander Rydén](https://github.com/alexryd) – thank you! The code was rewritten for this one device; platform name, accessory IDs and configuration follow the original. Maintained by [tplnet](https://github.com/tplnet).
