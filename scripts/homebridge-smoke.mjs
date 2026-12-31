#!/usr/bin/env node
/**
 * Starts the Homebridge version installed in node_modules with this plugin as a child bridge, two simulated devices and
 * the accessory cache of homebridge-shelly-ng 1.6.0 (test/fixtures). Checks that the plugin loads, takes over the
 * accessories with unchanged IDs, switches, follows the wall switch and shows a device that is offline as such.
 *
 * Usage: npm run smoke
 */
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { MockPlus1, until } from '../test/mock-plus1.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
const pkg = read('package.json');
// Below the range from which the system takes random ports (Linux: from 32768, macOS: from 49152), so that they are not in use by chance
const PORT = 21998;
const PIN = '846-15-327';
const FIXTURE = 'test/fixtures/cached-accessories-shelly-ng-1.6.0.json';

const lamp = await new MockPlus1({ id: 'shellyplus1-aabbccddee01', name: 'Lamp' }).start();
const other = await new MockPlus1({ id: 'shellyplus1-aabbccddee02' }).start();
lamp.output = true;

const storage = mkdtempSync(join(tmpdir(), 'hb-smoke-'));
const plugins = join(storage, 'plugins');
const [scope, name] = pkg.name.split('/');
mkdirSync(join(plugins, scope), { recursive: true });
symlinkSync(root, join(plugins, scope, name), 'dir');
mkdirSync(join(storage, 'accessories'));
copyFileSync(join(root, FIXTURE), join(storage, 'accessories/cachedAccessories.0E0000000002'));
writeFileSync(join(storage, '.shelly-ng.json'), JSON.stringify({
    devices: [lamp, other].map(({ id, model, host }) => ({ id, model, protocol: 'websocket', hostname: host })),
}));
writeFileSync(join(storage, 'config.json'), JSON.stringify({
    bridge: { name: 'Smoke Test', username: '0E:00:00:00:00:01', port: PORT + 1, pin: PIN },
    platforms: [{ name: 'Shelly NG', mdns: { enable: false }, _bridge: { username: '0E:00:00:00:00:02', port: PORT }, platform: 'ShellyNG' }],
}));

console.log(`Homebridge ${read('node_modules/homebridge/package.json').version} / Node.js ${process.version} / ${pkg.name} ${pkg.version}`);

const child = spawn(process.execPath,
    [join(root, 'node_modules/homebridge', read('node_modules/homebridge/package.json').bin.homebridge),
        '-I', '-Q', '-U', storage, '-P', plugins, '--strict-plugin-resolution'],
    { cwd: root, env: { ...process.env, FORCE_COLOR: '0' } });
let output = '';
child.stdout.on('data', (data) => output += data);
child.stderr.on('data', (data) => output += data);
// eslint-disable-next-line no-control-regex
const log = () => output.replace(/\x1b\[[0-9;]*m/g, '');

const headers = { 'Authorization': PIN, 'Content-Type': 'application/json' };
async function switches() {
    const response = await fetch(`http://127.0.0.1:${PORT}/accessories`, { headers });
    const { accessories } = await response.json();
    const result = {};
    for (const { aid, services } of accessories) {
        const characteristics = services.flatMap((service) => service.characteristics);
        const serial = characteristics.find(({ type }) => type === '30')?.value;
        const on = characteristics.find(({ type }) => type === '25');
        if (on) {
            result[serial] = { aid, iid: on.iid };
        }
    }
    return result;
}
async function readOn({ aid, iid }) {
    const response = await fetch(`http://127.0.0.1:${PORT}/characteristics?id=${aid}.${iid}`, { headers });
    const { characteristics: [{ value, status }] } = await response.json();
    return status ? `error ${status}` : Boolean(value);
}
async function write({ aid, iid }, value) {
    const response = await fetch(`http://127.0.0.1:${PORT}/characteristics`,
        { method: 'PUT', headers, body: JSON.stringify({ characteristics: [{ aid, iid, value }] }) });
    return response.status;
}

const checks = [];
async function check(label, action) {
    let ok = false;
    try {
        ok = await action() !== false;
    } catch (error) {
        label += ` (${error.message})`;
    }
    checks.push([label, ok]);
}

const LAMP = 'AABBCCDDEE01';
await check('plugin loaded', () => until(() => log().includes(`Loaded plugin: ${pkg.name}@${pkg.version}`), 'loaded', 20_000));
await check('both devices connected', () => until(() => log().match(/Connected \(/g)?.length === 2, 'connected', 20_000));
await check('accessories of homebridge-shelly-ng taken over, no new ones', async () => {
    await until(() => switches().then(() => true, () => false), 'child bridge answers', 10_000);
    return (await fetch(`http://127.0.0.1:${PORT}/accessories`, { headers }).then((response) => response.json())).accessories.length === 3
        && Object.keys(await switches()).sort().join() === `${LAMP},AABBCCDDEE02`
        && !log().includes('orphaned');
});
await check('accessory IDs unchanged', async () => {
    const files = JSON.parse(readFileSync(join(storage, 'accessories/cachedAccessories.0E0000000002'), 'utf8'));
    return files.map(({ UUID }) => UUID).sort().join() === read(FIXTURE).map(({ UUID }) => UUID).sort().join();
});
await check('state is read', async () => await readOn((await switches())[LAMP]) === true);
await check('switches the right device', async () =>
    await write((await switches())[LAMP], false) === 204 && lamp.output === false && other.commands.length === 0);
await check('follows the wall switch', async () => {
    lamp.press(true);
    const target = (await switches())[LAMP];
    await until(async () => await readOn(target) === true, 'state');
});
await check('a device that is offline shows "No Response"', async () => {
    const target = (await switches())[LAMP];
    await lamp.stop();
    await until(async () => String(await readOn(target)).startsWith('error'), 'no response');
});

child.kill('SIGTERM');
await new Promise((resolve) => child.exitCode === null ? child.on('exit', resolve) : resolve());
await other.stop();
rmSync(storage, { recursive: true, force: true });

console.log(log());
checks.push(
    ['Homebridge version accepted (engines.homebridge)', !log().includes('requires a Homebridge version')],
    ['Node.js version accepted (engines.node)', !log().includes('requires a Node.js version')],
    ['no plugin load error', !/Error loading plugin|Failed to load plugin|does not export an initializer/i.test(log())],
    ['no uncaught exception or warning about the plugin', !/Uncaught exception|Unhandled rejection|TypeError|ReferenceError|plugin warning/i.test(log())],
);
checks.forEach(([label, ok]) => console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`));
process.exit(checks.every(([, ok]) => ok) ? 0 : 1);
