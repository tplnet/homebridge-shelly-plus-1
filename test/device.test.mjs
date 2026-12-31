import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:net';
import { afterEach, test } from 'node:test';

import { Plus1Device } from '../dist/device.js';
import { MockPlus1, until } from './mock-plus1.mjs';

const TIMING = { requestTimeoutMs: 300, pollMs: 100, commandWaitMs: 400, reconnectMs: [30, 60] };
const cleanup = [];
afterEach(async () => {
    for (const step of cleanup.splice(0).reverse()) {
        await step();
    }
});

async function setup({ mock: options, password, timing } = {}) {
    const mock = await new MockPlus1(options).start();
    const device = new Plus1Device(options?.expectedId ?? mock.id, mock.host, password, { ...TIMING, ...timing });
    const offline = [];
    device.on('offline', (reason) => offline.push(reason));
    cleanup.push(() => mock.stop(), () => device.stop());
    device.start();
    return { mock, device, offline };
}
const online = (device) => until(() => device.isOnline, 'device online');

test('reads the state and switches', async () => {
    const { mock, device } = await setup();
    await online(device);
    assert.equal(device.output, false);
    await device.setOutput(true);
    assert.equal(mock.output, true);
    assert.equal(device.output, true);
});

test('sends a command even if the known state matches already', async () => {
    const { mock, device } = await setup({ timing: { pollMs: 60_000 } });
    await online(device);
    mock.press(true, false); // the message about the change got lost
    assert.equal(device.output, false);
    await device.setOutput(false);
    assert.deepEqual(mock.commands, [false]);
    assert.equal(mock.output, false);
});

test('follows the wall switch', async () => {
    const { mock, device } = await setup({ timing: { pollMs: 60_000 } });
    await online(device);
    mock.press(true);
    await until(() => device.output === true, 'state follows');
});

test('ignores status messages without a relay state', async () => {
    const { mock, device } = await setup({ timing: { pollMs: 60_000 } });
    await online(device);
    mock.notify({ 'switch:0': { id: 0, temperature: { tC: 41 } } });
    mock.notify({ wifi: { rssi: -60 } });
    mock.press(true);
    await until(() => device.output === true, 'later message is read');
});

test('finds a lost change with the regular check', async () => {
    const { mock, device } = await setup();
    await online(device);
    mock.press(true, false);
    await until(() => device.output === true, 'state read again');
});

for (const [name, code] of [['connection breaks off', undefined], ['orderly restart of the device', 1000]]) {
    test(`connects again and reads the state: ${name}`, async () => {
        const { mock, device, offline } = await setup();
        await online(device);
        const { port } = mock;
        await mock.stop(code);
        await until(() => !device.isOnline, 'offline');
        assert.equal(device.output, undefined);
        await new Promise((resolve) => setTimeout(resolve, 200));
        assert.equal(offline.length, 1, 'reported once per outage');
        mock.output = true; // switched while the connection was down
        await mock.start(port);
        await online(device);
        assert.equal(device.output, true);
    });
}

test('notices a device that no longer answers', async () => {
    const { mock, device, offline } = await setup();
    await online(device);
    mock.silent = true;
    await until(() => !device.isOnline, 'offline');
    assert.deepEqual(offline, ['no answer']);
});

for (const [name, handshake] of [['after the connection was set up', true], ['before', false]]) {
    test(`a device that hangs ${name}: no connections are left behind`, async () => {
        const sockets = new Set();
        let attempts = 0;
        const server = createServer((socket) => {
            attempts++;
            sockets.add(socket);
            socket.on('close', () => sockets.delete(socket)).on('error', () => {});
            socket.once('data', (data) => {
                const key = /sec-websocket-key: (.*)\r/i.exec(data)[1];
                const accept = createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
                if (handshake) {
                    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
                }
                socket.resume();
            });
        });
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
        cleanup.push(() => new Promise((resolve) => server.close(resolve)), () => sockets.forEach((socket) => socket.destroy()));
        const device = new Plus1Device('shellyplus1-aabbccddee01', `127.0.0.1:${server.address().port}`, undefined, { ...TIMING, requestTimeoutMs: 100 });
        cleanup.push(() => device.stop());
        device.start();
        await until(() => attempts >= 4, 'several attempts');
        device.stop();
        await until(() => sockets.size === 0, 'all connections closed', 2000);
    });
}

test('ignores messages it does not understand', async () => {
    const { mock, device } = await setup({ timing: { pollMs: 60_000 } });
    await online(device);
    for (const text of ['', 'null', '[]', '1', '{', '{"id":999,"result":1}', '{"method":"NotifyStatus"}', '{"method":"NotifyStatus","params":{"switch:0":null}}',
        '{"method":"NotifyStatus","params":{"switch:0":{"output":"yes"}}}']) {
        mock.server.clients.forEach((socket) => socket.send(text));
    }
    mock.press(true);
    await until(() => device.output === true, 'still works');
});

test('quick sequence of commands: all are sent, the last one counts', async () => {
    const { mock, device } = await setup({ timing: { requestTimeoutMs: 2000 } });
    await online(device);
    await Promise.all(Array.from({ length: 21 }, (_, index) => device.setOutput(index % 2 === 0)));
    assert.equal(mock.commands.length, 21);
    assert.deepEqual([mock.output, device.output], [true, true]);
});

test('a command while the device is offline fails in time', async () => {
    const { mock, device } = await setup();
    await online(device);
    await mock.stop();
    await until(() => !device.isOnline, 'offline');
    const started = Date.now();
    await assert.rejects(device.setOutput(true), /cannot be reached/);
    assert.ok(Date.now() - started < 1000);
    await mock.start(mock.port);
    await online(device);
    assert.deepEqual(mock.commands, [], 'not carried out later');
});

test('a command waits for a connection that is just being set up', async () => {
    const { mock, device } = await setup();
    await device.setOutput(true);
    assert.equal(mock.output, true);
});

test('a refused command is an error', async () => {
    const { mock, device } = await setup();
    await online(device);
    mock.failSet = true;
    await assert.rejects(device.setOutput(true), /refused/);
    assert.equal(device.output, false);
});

test('never switches another device at the same address', async () => {
    const { mock, device, offline } = await setup({ mock: { expectedId: 'shellyplus1-aabbccddee99' } });
    await until(() => offline.length > 0, 'refused');
    assert.match(offline[0], /another device/);
    await assert.rejects(device.setOutput(true));
    assert.deepEqual(mock.commands, []);
});

test('refuses another model', async () => {
    const { offline } = await setup({ mock: { model: 'SNSW-001P16EU' } });
    await until(() => offline.length > 0, 'refused');
    assert.match(offline[0], /not supported/);
});

test('password: signs in, never sends the password, answers a new challenge', async () => {
    const { mock, device } = await setup({ mock: { password: 'test-password' }, password: 'test-password', timing: { pollMs: 60_000 } });
    await online(device);
    mock.nonce++; // challenge expired
    await device.setOutput(true);
    assert.equal(mock.output, true);
    assert.ok(!JSON.stringify(mock.frames).includes('test-password'));
});

test('password: wrong or missing', async () => {
    const wrong = await setup({ mock: { password: 'test-password' }, password: 'other' });
    await until(() => wrong.offline.length > 0, 'refused');
    assert.match(wrong.offline[0], /password .* is wrong/);
    assert.ok(!wrong.offline[0].includes('other'));
    const missing = await setup({ mock: { password: 'test-password' } });
    await until(() => missing.offline.length > 0, 'refused');
    assert.match(missing.offline[0], /none is set/);
});

test('new address: only used while the device is offline', async () => {
    const { mock, device } = await setup();
    const second = await new MockPlus1().start();
    cleanup.push(() => second.stop());
    await online(device);
    device.updateHost(second.host);
    assert.equal(device.host, mock.host);
    await mock.stop();
    await until(() => !device.isOnline, 'offline');
    device.updateHost(second.host);
    await online(device);
    assert.equal(device.host, second.host);
    await mock.start();
});
