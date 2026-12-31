# Development

[← Back to the README](../README.md)

```sh
git clone https://github.com/tplnet/homebridge-shelly-plus-1.git
cd homebridge-shelly-plus-1
npm ci --ignore-scripts
npm run check      # npm audit, lint, tests, start with Homebridge
npm run smoke      # only the start with Homebridge
npm run coverage
npm run malware    # needs osv-scanner and clamscan
```

Other Homebridge versions: `npm install --no-save --ignore-scripts homebridge@1` (or `@beta`), then `node scripts/homebridge-smoke.mjs`.

## Structure

| File | Task |
| --- | --- |
| `src/platform.ts` | Accessories in Homebridge |
| `src/device.ts` | One device: connection, state, commands, reconnecting |
| `src/rpc.ts` | One WebSocket connection: requests, answers, sign-in |
| `src/discovery.ts` | Search with mDNS |
| `src/config.ts`, `src/settings.ts` | Configuration, fixed names |
| `homebridge-ui/server.js`, `check.js` | Settings page: search, check of a device. Uses the compiled code of the plugin |
| `homebridge-ui/public/` | Settings page in the browser: `devices.js` rules, `page.js` elements, `texts.js` English and German |
| `test/mock-plus1.mjs` | Simulated Shelly Plus 1 |

Protocol: [Shelly Gen2+ API](https://shelly-api-docs.shelly.cloud/gen2/)

## Rules

- `PLATFORM_NAME` and `accessorySeed()` never change: rooms and automations in Apple Home depend on them.
- Accessories are only removed if the user excludes the device.
- Only the Shelly Plus 1. No features for other models.
- No real device IDs, addresses or names in code, tests and documentation.
- Nothing is imported from `homebridge` at runtime, only types. Values such as `HAPStatus` come from `api.hap`.
- The settings page never switches a device, and it saves options it does not know unchanged.
- Texts for users say "Apple Home", not "HomeKit".

Publishing a version: see [releasing.md](releasing.md).
