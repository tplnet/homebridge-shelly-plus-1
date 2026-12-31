# Migrating from homebridge-shelly-ng

[← Back to the README](../README.md)

Only for the **Shelly Plus 1** (`SNSW-001X16EU`, `SNSW-001X15UL`). If you use other Shelly models with homebridge-shelly-ng, don't switch: this plugin keeps their accessories, but cannot control them.

> **Important:** three things delete the rooms and automations of the accessories in Apple Home: both plugins installed at the same time, a restart of Homebridge while neither of them is installed, and removing the `ShellyNG` platform (or its child bridge) from the configuration.

1. Back up Homebridge (Homebridge UI → *Settings* → *Backup*).
2. Open the terminal of the Homebridge UI. The command line is recommended, because the Homebridge UI may offer to remove the configuration and the child bridge when a plugin is uninstalled – both must stay. In the Homebridge storage directory (e.g. `/var/lib/homebridge`, on a Synology NAS `/volume1/homebridge`):

   ```sh
   npm uninstall homebridge-shelly-ng && npm install @tplnet/homebridge-shelly-plus-1 && npm ls @tplnet/homebridge-shelly-plus-1
   ```

   While there is no regular version yet, use `@tplnet/homebridge-shelly-plus-1@beta`.
3. **Only if the last line shows the new plugin and its version**, restart Homebridge. Leave the configuration unchanged, also `_bridge`.
4. The log shows once per device *"it seems like the plugin name changed from 'homebridge-shelly-ng' to '@tplnet/homebridge-shelly-plus-1'"*, then *Connected*.

The plugin takes the last known IP addresses from the file `.shelly-ng.json` of homebridge-shelly-ng. The file is only read.

## Going back

```sh
npm uninstall @tplnet/homebridge-shelly-plus-1 && npm install homebridge-shelly-ng@1.6.0
```

Then restart. Rooms and automations are kept as well.
