# Troubleshooting

[← Back to the README](../README.md)

| Message in the log | What to do |
|---|---|
| `No Shelly Plus 1 found … other Shelly device(s) answered` | The search works, but the Plus 1 does not answer it. This happens with some devices although they work otherwise. Enter the device ID and IP address, see [Entering a device](#entering-a-device) |
| `No Shelly Plus 1 found … No other Shelly device answered either` | The search does not reach the devices. Docker needs the network mode `host`; VLANs, guest networks and firewalls block it as well. Or enter the device by hand |
| `The address is not known yet, searching for the device` | The device is known from before, but not its address. If it is not found within a minute, enter it by hand |
| `Not reachable at … (…), trying again in the background` | Logged once per outage. The plugin tries again at least once per minute and logs `Connected` when the device is back. Often: weak Wi-Fi, no power, or a new IP address |
| `another device answers at …` | The IP address now belongs to another device. Correct it in the plugin settings, and give the device a fixed address in the router |
| `the model … is not supported` | Not a Shelly Plus 1, see [Which devices work?](../README.md#which-devices-work) |
| `the device is protected by a password` / `the password … is wrong` | Enter the password of the device's web interface in the plugin settings |
| `"…" is not a Shelly Plus 1. It is kept in Apple Home …` | An accessory of another model from homebridge-shelly-ng. This plugin cannot control it |

**"No Response" in the Home app.** The plugin shows this on purpose while a device cannot be reached, instead of an old state.

**The name in the device view of the Homebridge UI is wrong.** A name given in the Homebridge UI itself comes first: open the settings of the tile and change it there. Never remove a device from the cache for this – Apple Home would lose its room and automations.

## Entering a device

1. Find the IP address, e.g. in the router or the Shelly app.
2. Open `http://<IP address>/rpc/Shelly.GetDeviceInfo` in a browser. The answer has to contain `"model":"SNSW-001X16EU"` or `SNSW-001X15UL`. The value of `id` is the device ID, e.g. `shellyplus1-aabbccddeeff`.
3. Enter both in the plugin settings under *Devices* and restart.
4. Give the device a fixed address (DHCP reservation in the router).

## Reporting a problem

Turn on **Debug log** in the plugin settings, restart, wait about 30 seconds and repeat the problem. Then open an issue at <https://github.com/tplnet/homebridge-shelly-plus-1/issues> with the log. It contains device IDs and IP addresses, but no passwords: remove what you don't want to share. Turn the debug log off again afterwards.

Only problems with the Shelly Plus 1 can be handled.
