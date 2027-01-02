# Changelog

## 0.1.0 (2027-01-02)

First regular version: keeps the Shelly Plus 1 (`SNSW-001X16EU`) working in Apple Home with current Homebridge versions. A small replacement for [homebridge-shelly-ng](https://github.com/alexryd/homebridge-shelly-ng) 1.6.0, for this device only. Coming from homebridge-shelly-ng, please read [Migrating](https://github.com/tplnet/homebridge-shelly-plus-1/blob/main/docs/migrating.md) first.

Unchanged since 0.1.0-beta.10. The changes below are compared with homebridge-shelly-ng 1.6.0.

### Added

- Settings page in the Homebridge UI, in English and German: shows each device with its status (connected, not reachable, password wrong …) and whether it has an entry in the settings or is used automatically.
- **Add device** only needs the IP address: *Check* reads the device ID, and shows whether the device is a Shelly Plus 1 and whether the password is correct.
- **Debug log** can be turned on in the plugin settings, without the debug mode of Homebridge.

### Changed

- Rooms, names and automations of the Shelly Plus 1 in Apple Home are kept, the configuration stays as it is.
- A device that cannot be reached shows "No Response" in Apple Home instead of its last known state.
- The search also asks the devices directly, so that it finds them more reliably in networks that lose multicast messages.
- The name from the plugin settings is shown in the device view of the Homebridge UI.
- Other Shelly models are not supported. Their accessories are kept, but cannot be controlled.

### Fixed

- A command from Apple Home is always sent, also if the plugin believes that the relay is in that state already.
- After a connection was lost, the plugin connects again after at most one minute and reads the state of the relay. The state is also checked every 30 seconds.
- A device whose IP address has changed is found again without a restart of Homebridge, if it answers the search and has no fixed address in the settings.

### Security

- Before a device is switched, its ID is checked: another device at the same address is never switched.
- Three maintained runtime dependencies instead of the library `shellies-ng`, and a size limit for messages of a device.

## 0.1.0-beta.10 (2026-12-31)

### Changed

- Plugin settings: each device shows whether it has an entry in the settings (*Manual*) or is used automatically (*Automatic*).
- Plugin settings: for a device the plugin also finds by itself, *Remove entry* is now called *Use automatically*. Before, it looked as if nothing had happened, because the device stayed in the list.
- Help for devices the search does not find: a restart of the device can help.

## 0.1.0-beta.9 (2026-12-31)

### Changed

- Plugin settings: devices and general settings are on two tabs.
- Plugin settings: the network interface is no longer shown, because hardly anybody needs it. A saved value is kept and still used, see `mdns.interface` in the [configuration](https://github.com/tplnet/homebridge-shelly-plus-1/blob/main/docs/configuration.md).

## 0.1.0-beta.8 (2026-12-31)

The control of the devices is unchanged. Existing settings are kept.

### Added

- New page for the plugin settings, in English and German: it searches the network and shows each device with its status (connected, not reachable, password wrong, another device at this address …).
- **Add device** only needs the IP address: *Check* reads the device ID, and shows whether the device is a Shelly Plus 1 and whether the password is correct.
- If a device has got a new IP address, it can be taken over with one click.
- Wrong or missing values are shown before saving.

### Changed

- New runtime dependency `@homebridge/plugin-ui-utils` (by the Homebridge project), needed for the settings page.

## 0.1.0-beta.7 (2026-12-31)

First version on npm. The plugin works like 0.1.0-beta.6.

### Changed

- README and plugin settings say clearly that the plugin is only for the Shelly Plus 1 (`SNSW-001X16EU`, UL version `SNSW-001X15UL`) and what it is for.
- New pages: migrating, troubleshooting, security and privacy.

## 0.1.0-beta.6 (2026-12-31)

### Fixed

- A device that hangs without ending the connection no longer leaves open connections behind. Until now, one more could stay open with each new attempt (about one per minute). For this the plugin uses the library `ws` instead of the WebSocket client of Node.js, which cannot cut off a connection.
- Names with characters Apple Home does not accept (e.g. emojis or slashes) are cleaned up instead of causing warnings in the log.

### Security

- Messages of a device are limited to 256 KB.

## 0.1.0-beta.5 (2026-12-31)

### Fixed

- The name of a device from the plugin settings is shown in the device view of the Homebridge UI, also for devices that exist already. Without a name in the settings nothing changes.

## 0.1.0-beta.4 (2026-12-31)

### Changed

- Log: devices without a name of their own are shown with their ID instead of all as "Shelly Plus 1".

## 0.1.0-beta.3 (2026-12-31)

### Fixed

- Search for devices: the plugin now also asks from a port of its own on each network interface, so that devices answer directly. Until now it depended on answers to everybody (multicast), which can get lost, e.g. between Wi-Fi and cable.
- Search for devices: an answer without an address is used as well, with the address of the sender.
- With the option *Network interface*, the search did not receive any multicast answers on Linux.

## 0.1.0-beta.2 (2026-12-31)

### Added

- Switch **Debug log** in the plugin settings: shows the search for devices, connections and all messages of the devices, without the debug mode of Homebridge.
- The log shows that the plugin searches for devices, and after 20 seconds that no Shelly Plus 1 was found. It also tells whether other Shelly devices answered, so whether the search reaches the network at all (e.g. from a Docker container).

## 0.1.0-beta.1 (2026-12-31)

First version: a small replacement for [homebridge-shelly-ng](https://github.com/alexryd/homebridge-shelly-ng) 1.6.0, for the Shelly Plus 1 only.

### Changed

- Rooms, names and automations in Apple Home are kept, the configuration stays as it is (same platform name and accessory IDs, checked against the accessory cache of homebridge-shelly-ng 1.6.0).
- A device that cannot be reached shows "No Response" in Apple Home instead of its last known state.
- Other Shelly models are not supported. Their accessories are kept, but cannot be controlled.

### Fixed

- A command from Apple Home is always sent, also if the plugin believes that the relay is in that state already.
- After a connection was lost, the state of the relay is read again. It is also checked every 30 seconds.
- The plugin connects again after an orderly restart of the device, and after at most one minute.
- A device whose IP address has changed is found again without a restart of Homebridge.

### Security

- One runtime dependency (`multicast-dns`) instead of the library `shellies-ng` and its dependencies.
- Before a device is switched, its ID is checked: another device at the same address is never switched.
