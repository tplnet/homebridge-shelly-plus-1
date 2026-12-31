import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test } from 'node:test';
import { pathToFileURL } from 'node:url';

import { ShellyPlatform } from '../dist/platform.js';
import { MockPlus1, until } from './mock-plus1.mjs';

const require = createRequire(import.meta.url);
const homebridge = require.resolve('homebridge');
const hap = await import(pathToFileURL(createRequire(homebridge).resolve('@homebridge/hap-nodejs')).href);
const { PlatformAccessory } = await import(pathToFileURL(join(homebridge, '../platformAccessory.js')).href);

const ID = 'shellyplus1-aabbccddee01';
const uuid = (id, suffix = 'switch') => hap.uuid.generate(`${id}-${suffix}`);
const cleanup = [];
afterEach(async () => {
    for (const step of cleanup.splice(0).reverse()) {
        await step();
    }
});

/** Homebridge as far as the platform uses it. */
function launch(config, cached = []) {
    const storage = mkdtempSync(join(tmpdir(), 'hb-test-'));
    const lines = [];
    const registered = [];
    const unregistered = [];
    const write = (...parts) => lines.push(parts.join(' '));
    const api = Object.assign(new EventEmitter(), {
        hap,
        platformAccessory: PlatformAccessory,
        user: { storagePath: () => storage },
        registerPlatformAccessories: (plugin, platform, accessories) => registered.push(...accessories),
        unregisterPlatformAccessories: (plugin, platform, accessories) => unregistered.push(...accessories),
        updatePlatformAccessories: () => {},
    });
    const platform = new ShellyPlatform({ info: write, warn: write, error: write, debug: write },
        { platform: 'ShellyNG', mdns: { enable: false }, ...config }, api);
    cached.forEach((accessory) => platform.configureAccessory(accessory));
    api.emit('didFinishLaunching');
    cleanup.push(() => rmSync(storage, { recursive: true }), () => api.emit('shutdown'));
    return { lines, registered, unregistered, logged: (text) => until(() => lines.some((line) => line.includes(text)), text) };
}

function cachedAccessory(id, suffix) {
    const accessory = new PlatformAccessory('Cached', uuid(id, suffix));
    accessory.context.device = { id };
    accessory.addService(hap.Service.Switch, 'Switch 1', 'switch-0');
    return accessory;
}
async function mock(options) {
    const device = await new MockPlus1(options).start();
    cleanup.push(() => device.stop());
    return device;
}
const on = (accessory, type = 'Switch') => accessory.getService(hap.Service[type]).getCharacteristic(hap.Characteristic.On);

test('new device: created after the first contact, with the ID of homebridge-shelly-ng', async () => {
    const device = await mock({ name: 'Lamp' });
    const { registered } = launch({ devices: [{ id: ID, hostname: device.host }] });
    await until(() => registered.length === 1, 'registered');
    assert.equal(registered[0].UUID, uuid(ID));
    assert.equal(registered[0].displayName, 'Lamp');
    assert.deepEqual(registered[0].context.device, { id: ID, host: device.host });
});

test('log: devices without a name of their own can be told apart', async () => {
    const devices = [await mock(), await mock({ id: 'shellyplus1-aabbccddee02' })];
    const { lines, registered } = launch({ devices: devices.map(({ id, host }) => ({ id, hostname: host })) });
    await until(() => registered.length === 2, 'registered');
    assert.deepEqual(registered.map(({ displayName }) => displayName), ['Shelly Plus 1', 'Shelly Plus 1']);
    devices.forEach(({ id }) => assert.ok(lines.some((line) => line.startsWith(`[${id}] Connected`)), id));
});

test('name from the settings: shown for a known accessory, everything else stays', async () => {
    const device = await mock();
    const named = cachedAccessory(ID);
    const other = cachedAccessory('shellyplus1-aabbccddee02');
    const { registered, unregistered, logged } = launch({ devices: [{ id: ID, name: 'Küche Süd', hostname: device.host }] }, [named, other]);
    await logged('Connected');
    const nameOf = (accessory) => accessory.getService(hap.Service.Switch).getCharacteristic(hap.Characteristic.Name).value;
    assert.equal(nameOf(named), 'Küche Süd');
    assert.equal(named.getService(hap.Service.AccessoryInformation).getCharacteristic(hap.Characteristic.Name).value, 'Küche Süd');
    assert.equal(nameOf(other), 'Switch 1', 'unchanged without a name in the settings');
    assert.equal(named.getService('Switch 1')?.subtype, 'switch-0', 'homebridge-shelly-ng still finds the service');
    assert.equal(named.UUID, uuid(ID));
    assert.deepEqual([registered, unregistered], [[], []]);
});

test('outlet instead of switch: the accessory stays, only its service changes', async () => {
    const device = await mock();
    const accessory = cachedAccessory(ID);
    const { registered, unregistered, logged } = launch({ devices: [{ id: ID, hostname: device.host, 'switch:0': { type: 'outlet' } }] }, [accessory]);
    await logged('Connected');
    assert.equal(accessory.getService(hap.Service.Switch), undefined);
    await on(accessory, 'Outlet').handleSetRequest(true);
    assert.equal(device.output, true);
    assert.deepEqual([registered, unregistered], [[], []]);
});

test('hidden device: removed from Apple Home, never contacted', async () => {
    const device = await mock();
    const accessory = cachedAccessory(ID);
    const { unregistered, logged } = launch({ devices: [{ id: ID, hostname: device.host, exclude: true }] }, [accessory]);
    await logged('Excluded');
    assert.deepEqual(unregistered, [accessory]);
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(device.frames.length, 0);
});

test('other Shelly models are kept but not controlled', async () => {
    const accessories = [cachedAccessory('shellyplus1pm-aabbccddee05'), cachedAccessory('shellyplus2pm-aabbccddee06', 'switch-0')];
    const { unregistered, logged } = launch({}, accessories);
    await logged('is not a Shelly Plus 1');
    assert.deepEqual(unregistered, []);
    for (const accessory of accessories) {
        await assert.rejects(on(accessory).handleSetRequest(true));
        await assert.rejects(on(accessory).handleGetRequest());
    }
});

test('device that was never found: kept, "No Response"', async () => {
    const accessory = cachedAccessory(ID);
    const { unregistered, logged } = launch({}, [accessory]);
    await logged('not known yet');
    assert.deepEqual(unregistered, []);
    await assert.rejects(on(accessory).handleGetRequest());
    await assert.rejects(on(accessory).handleSetRequest(true));
});

test('debug log: only with the option, shows the messages of the device', async () => {
    const device = await mock();
    const devices = [{ id: ID, hostname: device.host }];
    const quiet = launch({ devices });
    await quiet.logged('Connected');
    assert.ok(!quiet.lines.some((line) => line.includes('[Debug]')));
    const { lines, logged } = launch({ debug: true, devices });
    await logged('Connected');
    device.press(true);
    await logged('NotifyStatus');
    for (const text of ['The debug log is on', '[Debug] [', 'Connecting to', '→ Switch.GetStatus', '"output":false', 'The relay is on']) {
        assert.ok(lines.some((line) => line.includes(text)), text);
    }
});

test('no password and no sign-in data in the log', async () => {
    const good = await mock({ password: 'right-value' });
    const signedIn = launch({ debug: true, devices: [{ id: ID, hostname: good.host, password: 'right-value' }] });
    await signedIn.logged('Connected');
    assert.ok(!/right-value|cnonce|"response"/.test(signedIn.lines.join('\n')));
    const device = await mock({ password: 'right' });
    const { lines, logged } = launch({ debug: true, devices: [{ id: ID, hostname: device.host, password: 'secret-value' }] });
    await logged('Not reachable');
    assert.ok(!lines.join('\n').includes('secret-value'));
});
