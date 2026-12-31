import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { isValidHost, readConfig } from '../dist/config.js';
import { nothingFound, parseResponse, resolveInterface, shellyNames } from '../dist/discovery.js';
import { createAuth } from '../dist/rpc.js';
import { accessorySeed, cleanName, isPlus1, PLATFORM_NAME, PLUGIN_NAME } from '../dist/settings.js';

const ID = 'shellyplus1-aabbccddee01';
const SERVICE = '_shelly._tcp.local';

test('names that must never change', () => {
    assert.equal(PLATFORM_NAME, 'ShellyNG');
    assert.equal(accessorySeed(ID), `${ID}-switch`);
    assert.equal(PLUGIN_NAME, JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).name);
    assert.equal(JSON.parse(readFileSync(new URL('../config.schema.json', import.meta.url), 'utf8')).pluginAlias, PLATFORM_NAME);
});

test('only the Plus 1', () => {
    assert.ok(isPlus1(ID));
    for (const id of ['shellyplus1pm-aabbccddee01', 'shellyplus1mini-aabbccddee01', 'shelly1g3-aabbccddee01', `${ID}0`, `x${ID}`, undefined, 1]) {
        assert.ok(!isPlus1(id), String(id));
    }
});

test('names are made valid for Apple Home', () => {
    const cases = { 'Küche Süd': 'Küche Süd', ' -Küche/Süd- ': 'Küche Süd', 'Licht 💡 (1)!': 'Licht 1', "Kid's 2. Lamp": "Kid's 2. Lamp", '💡': undefined, '': undefined };
    for (const [name, expected] of Object.entries(cases)) {
        assert.equal(cleanName(name), expected, name);
    }
    assert.equal(cleanName(null), undefined);
    assert.equal(cleanName('x'.repeat(100)).length, 64);
});

test('configuration of homebridge-shelly-ng without a device list', () => {
    const config = readConfig({ platform: 'ShellyNG', name: 'Shelly NG', mdns: { enable: true }, _bridge: { username: '0E:00:00:00:00:02', port: 51234 } });
    assert.equal(config.discovery, true);
    assert.equal(config.devices.size, 0);
    assert.deepEqual(config.warnings, []);
});

test('device list', () => {
    const config = readConfig({
        platform: 'ShellyNG',
        mdns: { enable: false },
        devices: [
            {}, null, { exclude: false },
            { id: ` ${ID.toUpperCase()} `, name: 'Hall', hostname: '192.0.2.5', password: ' p ', 'switch:0': { type: 'outlet' } },
            { id: 'shellyplus1-aabbccddee02', hostname: 'user@192.0.2.6/x', 'switch:0': { exclude: true } },
            { id: 'shellyplus2pm-aabbccddee03' },
        ],
    });
    assert.equal(config.discovery, false);
    assert.deepEqual(config.devices.get(ID), { id: ID, name: 'Hall', exclude: false, host: '192.0.2.5', password: ' p ', type: 'outlet' });
    const second = config.devices.get('shellyplus1-aabbccddee02');
    assert.equal(second.exclude, true);
    assert.equal(second.host, undefined);
    assert.equal(config.devices.size, 2);
    assert.equal(config.warnings.length, 2);
});

test('addresses cannot smuggle anything into the URL', () => {
    ['192.0.2.1', 'shelly.example', '192.0.2.1:8080'].forEach((host) => assert.ok(isValidHost(host), host));
    ['', 'a b', 'a/b', 'a@b', 'a?b', 'a#b', '-a', 'a:123456', '[::1]', undefined, {}].forEach((host) => assert.ok(!isValidHost(host), String(host)));
});

test('discovery: finds the Plus 1, ignores other devices', () => {
    const device = (id, address) => [
        { type: 'PTR', name: SERVICE, data: `${id}.${SERVICE}` },
        { type: 'SRV', name: `${id}.${SERVICE}`, data: { target: `${id}.local`, port: 80 } },
        { type: 'A', name: `${id}.local`, data: address },
    ];
    const other = device('shelly1g4-aabbccddee09', '192.0.2.9');
    assert.deepEqual(parseResponse({ answers: device(ID, '192.0.2.1'), additionals: [] }), [{ id: ID, host: '192.0.2.1' }]);
    assert.deepEqual(parseResponse({ answers: device('ShellyPlus1-AABBCCDDEE01', '192.0.2.1'), additionals: [] }), [{ id: ID, host: '192.0.2.1' }]);
    assert.deepEqual(parseResponse({ answers: other, additionals: [] }), []);
    // several devices in one answer (mDNS reflector): each one with its own address
    const [ptr, ...rest] = device(ID, '192.0.2.1');
    assert.deepEqual(parseResponse({ answers: [other[0], ptr], additionals: [...other.slice(1), ...rest] }), [{ id: ID, host: '192.0.2.1' }]);
    // no address, or one that cannot be assigned
    assert.deepEqual(parseResponse({ answers: [ptr], additionals: [] }), []);
    assert.deepEqual(parseResponse({ answers: [ptr, other[0], other[2]], additionals: [] }, '192.0.2.8'), []);
    // no address, but only one device: the sender
    assert.deepEqual(parseResponse({ answers: [ptr], additionals: [] }, '192.0.2.8'), [{ id: ID, host: '192.0.2.8' }]);
    // short answer with a single address
    assert.deepEqual(parseResponse({ answers: [ptr, { type: 'A', name: 'x.local', data: '192.0.2.7' }] }), [{ id: ID, host: '192.0.2.7' }]);
    // other services
    assert.deepEqual(parseResponse({ answers: [{ type: 'PTR', name: '_http._tcp.local', data: `${ID}._http._tcp.local` }], additionals: [] }), []);
});

test('the log tells whether the search reaches the network at all', () => {
    const answer = { answers: [{ type: 'PTR', name: SERVICE, data: `Shelly1G4-AABBCCDDEE09.${SERVICE}` }, { type: 'PTR', name: '_http._tcp.local', data: 'x' }] };
    assert.deepEqual(shellyNames(answer), ['shelly1g4-aabbccddee09']);
    assert.match(nothingFound(3), /search itself works: 3 other/);
    assert.match(nothingFound(0), /network mode "host"/);
});

test('network interface by name or address', () => {
    const interfaces = { eth0: [{ family: 'IPv6', address: '2001:db8::1' }, { family: 'IPv4', address: '192.0.2.10' }] };
    assert.equal(resolveInterface('eth0', interfaces), '192.0.2.10');
    assert.equal(resolveInterface('192.0.2.10', interfaces), '192.0.2.10');
    assert.equal(resolveInterface('eth1', interfaces), undefined);
});

test('unknown kinds of authentication are refused', () => {
    assert.throws(() => createAuth({ auth_type: 'basic', algorithm: 'SHA-256', nonce: 1, realm: 'x' }, 'p'));
    assert.throws(() => createAuth({ auth_type: 'digest', algorithm: 'MD5', nonce: 1, realm: 'x' }, 'p'));
});
