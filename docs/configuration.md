# Configuration

[← Back to the README](../README.md)

The format is the one of homebridge-shelly-ng. All options are optional.

## Settings page

The plugin settings in the Homebridge UI are available in English and German. The tab *Settings* has the name of the plugin, the automatic search and the debug log. The tab *Devices* searches the network and shows each device with its status:

| Status | Meaning |
| --- | --- |
| Connected | The address, the ID and the password are right |
| Not reachable | No answer from the address |
| Not found | No address known, and the device does not answer the search |
| Another device at this address | The IP address now belongs to another Shelly Plus 1 |
| Password missing, password wrong | Enter the password of the device's web interface |
| Not supported | Not a Shelly Plus 1 |
| Not set up | Found, but the search of the plugin is off and there is no entry |

- **Add device:** enter the IP address and click *Check*. The device ID and the name are filled in.
- **Manual** marks devices with an entry in the settings, **Automatic** the ones the plugin uses by itself.
- **Edit** takes a device found automatically into the settings. It stays in Apple Home.
- **Use automatically** deletes the entry again. The device stays in Apple Home, because the plugin still finds it. To remove it from Apple Home, use *Hide in Apple Home*.
- The page only reads from the devices, it never switches them. Changes apply after *Save* and a restart.

## Options in `config.json`

```json
{
    "platform": "ShellyNG",
    "name": "Shelly NG",
    "mdns": { "enable": true },
    "devices": [
        {
            "id": "shellyplus1-aabbccddeeff",
            "name": "Hall",
            "hostname": "192.0.2.100",
            "password": "…",
            "exclude": false,
            "switch:0": { "type": "switch" }
        }
    ]
}
```

| Option | Default | Description |
| --- | --- | --- |
| `platform` | | Must be `ShellyNG` |
| `name` | | Name in the Homebridge log |
| `mdns.enable` | `true` | Find devices automatically, also after their IP address has changed |
| `mdns.interface` | | Name or address of the network interface for the search, for a host with several networks. Only in `config.json`, not on the settings page |
| `debug` | `false` | Debug log: search, connections and all messages of the devices. Contains device IDs and IP addresses, never passwords. |
| `devices[].id` | | Device ID, `shellyplus1-` and 12 characters. Required for each entry. |
| `devices[].name` | name of the device | Name in the log and in the device view of the Homebridge UI. A name chosen in the Home app is changed there. |
| `devices[].hostname` | | IP address or host name, if the device is not found automatically. The search then does not change it. |
| `devices[].password` | | If the web interface of the device is protected. Saved in `config.json` as plain text. |
| `devices[].exclude` | `false` | Hides the device. **Removes it from Apple Home, including its room and automations.** |
| `devices[].switch:0.type` | `switch` | `switch` or `outlet` |

The options `websocket.*` of homebridge-shelly-ng and entries for other models are ignored.

## Names

- **Apple Home:** change the name in the Home app. It stays there, whatever is set elsewhere.
- **Homebridge log and device view:** option `name`. If a switch was never renamed in the Home app, its name may change there as well.
- Characters Apple Home does not accept (e.g. emojis or slashes) are removed.

## Fixed IP addresses

Recommended for each device (DHCP reservation in the router). The search finds a device again after its address has changed, but a Shelly Plus 1 may stop answering it after a long time without a restart.

## Beta versions

Changes are published as a **beta** first (e.g. `0.1.0-beta.7`). To try one: Homebridge UI → *Plugins* → ⋮ on this plugin → *Manage Version* → choose the beta, or run `npm install @tplnet/homebridge-shelly-plus-1@beta` in the Homebridge storage directory. While you run a beta, the Homebridge UI offers newer betas and later the regular version as updates.
