import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';

import * as config from '../dist/config.js';
import * as settings from '../dist/settings.js';
import { checkDevice } from '../homebridge-ui/check.js';
import {
    automaticDevices, devicesToSave, deviceStatus, editableDevices, entryErrors, isExcluded, isForeign, isPlus1, isValidHost, knownDevices,
    PLATFORM, relayType, withExcluded, withRelayType,
} from '../homebridge-ui/public/devices.js';
import { format, TEXTS, texts } from '../homebridge-ui/public/texts.js';
import { MockPlus1 } from './mock-plus1.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const A = 'shellyplus1-aabbccddee01';
const B = 'shellyplus1-aabbccddee02';
const OTHER = 'shellyplus2pm-aabbccddee03';

describe('settings page: entries', () => {
    it('uses the same rules as the plugin', () => {
        assert.equal(PLATFORM, settings.PLATFORM_NAME);
        for (const id of [A, OTHER, 'shellyplus1-', `${A}0`, A.toUpperCase(), '']) {
            assert.equal(isPlus1(id), settings.isPlus1(id), id);
        }
        for (const host of ['192.0.2.1', '192.0.2.1:8080', 'shelly.local', 'a b', 'a/b', '-a', 'user@host', '']) {
            assert.equal(isValidHost(host), config.isValidHost(host), host);
        }
    });

    it('saves what the plugin reads, and keeps unknown options and other models', () => {
        const saved = { devices: [
            { id: ` ${A.toUpperCase()} `, name: ' Hall ', hostname: ' 192.0.2.1 ', password: ' p ', future: 1 },
            { id: OTHER, name: ' Blind ', 'cover:0': { exclude: true } },
            {}, { id: '', name: '' }, null,
        ] };
        const entries = editableDevices(saved);
        assert.equal(entries.length, 2);
        assert.deepEqual(entries.map(isForeign), [false, true]);
        const result = devicesToSave(entries);
        assert.deepEqual(result, [{ id: A, name: 'Hall', hostname: '192.0.2.1', password: ' p ', future: 1 }, saved.devices[1]]);
        const device = config.readConfig({ devices: result }).devices.get(A);
        assert.deepEqual(device, { id: A, name: 'Hall', exclude: false, host: '192.0.2.1', password: ' p ', type: 'switch' });
        assert.deepEqual(editableDevices({}), []);
    });

    it('changes the relay options like the plugin reads them', () => {
        const plugin = (entry) => config.readConfig({ devices: [entry] }).devices.get(A);
        const old = { id: A, 'switch:0': { type: 'Outlet', exclude: true } };
        assert.equal(relayType(old), plugin(old).type);
        assert.equal(isExcluded(old), plugin(old).exclude);
        const shown = withExcluded(withRelayType(old, 'switch'), false);
        assert.deepEqual([plugin(shown).type, plugin(shown).exclude], ['switch', false]);
        assert.deepEqual([plugin(withExcluded({ id: A }, true)).type, plugin(withExcluded({ id: A }, true)).exclude], ['switch', true]);
    });

    it('reports missing and wrong values', () => {
        const errors = (entry, addressKnown = true, others = []) => entryErrors([entry, ...others], 0, addressKnown);
        assert.deepEqual(errors({ id: A }), {});
        assert.deepEqual(errors({ id: A }, false), { hostname: 'errorHostMissing' });
        assert.deepEqual(errors({ id: A, hostname: 'http://192.0.2.1' }), { hostname: 'errorHost' });
        assert.deepEqual(errors({ hostname: '192.0.2.1' }), { id: 'errorIdMissing' });
        assert.deepEqual(errors({ id: OTHER }), { id: 'errorId' });
        assert.deepEqual(errors({ id: A }, true, [{ id: ` ${A.toUpperCase()}` }]), { id: 'errorIdTwice' });
    });
});

describe('settings page: devices', () => {
    it('shows the status', () => {
        assert.equal(deviceStatus({ id: A, exclude: true }, { status: 'connected', id: A }, true), 'excluded');
        assert.equal(deviceStatus({ id: OTHER }, undefined, true), 'unsupported');
        assert.equal(deviceStatus({ id: A }, undefined, false), 'searching');
        assert.equal(deviceStatus({ id: A }, undefined, true), 'notFound');
        assert.equal(deviceStatus({ id: A }, { status: 'checking' }, true), 'checking');
        assert.equal(deviceStatus({ id: A }, { status: 'connected', id: A }, true), 'connected');
        assert.equal(deviceStatus({ id: A }, { status: 'passwordWrong', id: B }, true), 'otherDevice');
        assert.equal(deviceStatus({ id: A }, { status: 'unsupported', id: OTHER }, true), 'unsupported');
    });

    it('lists devices without an entry once, with the newest address', () => {
        const known = knownDevices([
            { displayName: 'Hall', context: { device: { id: A, host: '192.0.2.1' } } },
            { displayName: 'Lamp', context: { device: { id: B, host: 'a b' } } },
            { displayName: 'Blind', context: { device: { id: OTHER } } },
            { displayName: 'Broken' },
        ]);
        assert.deepEqual(known, [{ id: A, name: 'Hall', host: '192.0.2.1' }, { id: B, name: 'Lamp', host: undefined }]);
        const found = [{ id: A, host: '192.0.2.9' }];
        assert.deepEqual(automaticDevices([{ id: B.toUpperCase() }], known, found), [{ id: A, name: 'Hall', host: '192.0.2.9', known: true, found: true }]);
        assert.deepEqual(knownDevices(undefined), []);
    });
});

describe('settings page: check of a device', () => {
    let open, locked, wrongModel;
    before(async () => {
        open = await new MockPlus1({ id: A, name: 'Hall' }).start();
        locked = await new MockPlus1({ id: B, password: 'secret' }).start();
        wrongModel = await new MockPlus1({ id: OTHER, model: 'SNSW-102P16EU' }).start();
    });
    after(() => Promise.all([open, locked, wrongModel].map((device) => device.stop())));

    it('reads the device and never switches', async () => {
        const device = { id: A, model: 'SNSW-001X16EU', name: 'Hall', firmware: '1.7.1' };
        assert.deepEqual(await checkDevice(open.host), { status: 'connected', ...device });
        assert.equal((await checkDevice(wrongModel.host)).status, 'unsupported');
        assert.deepEqual([...open.commands, ...wrongModel.commands], []);
    });

    it('checks the password', async () => {
        assert.equal((await checkDevice(locked.host)).status, 'passwordMissing');
        assert.equal((await checkDevice(locked.host, 'wrong')).status, 'passwordWrong');
        const report = await checkDevice(locked.host, 'secret');
        assert.equal(report.status, 'connected');
        assert.ok(!JSON.stringify(report).includes('secret'));
    });

    it('reports an address without an answer, and does not try an invalid one', async () => {
        open.silent = true;
        assert.deepEqual(await checkDevice(open.host, undefined, 100), { status: 'unreachable' });
        open.silent = false;
        assert.deepEqual(await checkDevice(`${open.host}/path`), { status: 'unreachable' });
        assert.deepEqual(await checkDevice(undefined), { status: 'unreachable' });
    });
});

describe('settings page: files', () => {
    const page = read('homebridge-ui/public/page.js');

    it('has all texts in both languages', () => {
        assert.deepEqual(Object.keys(TEXTS.de), Object.keys(TEXTS.en));
        for (const [key, text] of Object.entries(TEXTS.en)) {
            const placeholders = (value) => (value.match(/\{\w+\}/g) ?? []).sort();
            assert.deepEqual(placeholders(TEXTS.de[key]), placeholders(text), key);
        }
        const used = [...page.matchAll(/\bt\.(\w+)/g)].map(([, key]) => key).filter((key) => !key.endsWith('_'));
        const errors = [...read('homebridge-ui/public/devices.js').matchAll(/'(error\w+)'/g)].map(([, key]) => key);
        for (const key of [...used, ...errors]) {
            assert.ok(TEXTS.en[key], key);
        }
        assert.ok(TEXTS.en.origin_manual && TEXTS.en.origin_automatic);
        for (const status of ['checking', 'connected', 'unreachable', 'otherDevice', 'passwordMissing', 'passwordWrong', 'unsupported']) {
            assert.ok(TEXTS.en[`status_${status}`] && TEXTS.en[`result_${status}`], status);
        }
        assert.equal(texts('de-DE'), TEXTS.de);
        assert.equal(texts('fr'), TEXTS.en);
        assert.equal(format('{a} {b}', { a: 1 }), '1 ');
    });

    it('is complete and part of the package', () => {
        const html = read('homebridge-ui/public/index.html');
        for (const [, id] of [...page.matchAll(/byId\('([\w-]+)'\)/g), ...['devices', 'settings'].flatMap((tab) => [['', `tab-${tab}`], ['', `panel-${tab}`]])]) {
            assert.ok(html.includes(`id="shelly-${id}"`), id);
        }
        for (const [, name] of page.matchAll(/icon\('(\w+)'/g)) {
            assert.ok(html.includes(`id="shelly-icon-${name}"`), name);
        }
        assert.ok(existsSync(new URL('../homebridge-ui/public/icon.png', import.meta.url)));
        assert.ok(JSON.parse(read('package.json')).files.includes('homebridge-ui/**/*'));
        assert.equal(JSON.parse(read('config.schema.json')).customUi, true);
    });
});
