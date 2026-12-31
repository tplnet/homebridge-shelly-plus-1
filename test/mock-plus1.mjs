// Simulated Shelly Plus 1: the part of the RPC interface the plugin uses, with invented IDs.
import { createHash } from 'node:crypto';
import { WebSocketServer } from 'ws';

const sha256 = (...parts) => createHash('sha256').update(parts.join(':')).digest('hex');

export class MockPlus1 {
    constructor({ id = 'shellyplus1-aabbccddee01', model = 'SNSW-001X16EU', name = null, password } = {}) {
        Object.assign(this, { id, model, name, password });
        this.output = false;
        this.silent = false;
        this.failSet = false;
        this.commands = [];
        this.frames = [];
        this.nonce = 1000;
    }

    async start(port = 0, address = '127.0.0.1') {
        this.server = new WebSocketServer({ port, host: address, path: '/rpc' });
        this.server.on('connection', (socket) => {
            socket.on('message', (data) => this.answer(socket, JSON.parse(data)));
        });
        await new Promise((resolve) => this.server.once('listening', resolve));
        this.port = this.server.address().port;
        this.host = `${address}:${this.port}`;
        return this;
    }

    /** `code` 1001: orderly restart; otherwise the connections break off. */
    async stop(code) {
        for (const socket of this.server.clients) {
            if (code) {
                socket.close(code);
            } else {
                socket.terminate();
            }
        }
        await new Promise((resolve) => this.server.close(resolve));
    }

    /** Somebody uses the wall switch: the device reports it by itself. */
    press(on = !this.output, notify = true) {
        this.output = on;
        if (notify) {
            this.notify({ 'switch:0': { id: 0, output: on, source: 'SW_in' } });
        }
    }

    notify(params) {
        for (const socket of this.server.clients) {
            // like the real device: only to clients that have named themselves in a request
            if (socket.src) {
                socket.send(JSON.stringify({ src: this.id, dst: socket.src, method: 'NotifyStatus', params: { ts: 1, ...params } }));
            }
        }
    }

    authorized({ auth }) {
        return auth?.nonce === this.nonce && auth.username === 'admin' && auth.response === sha256(
            sha256('admin', this.id, this.password), this.nonce, 1, auth.cnonce, 'auth', sha256('dummy_method', 'dummy_uri'));
    }

    answer(socket, request) {
        this.frames.push(request);
        socket.src = request.src;
        if (this.silent) {
            return;
        }
        const reply = (content) => socket.send(JSON.stringify({ id: request.id, src: this.id, dst: request.src, ...content }));
        if (request.method === 'Shelly.GetDeviceInfo') {
            const mac = this.id.split('-')[1].toUpperCase();
            reply({ result: { name: this.name, id: this.id, mac, model: this.model, gen: 2, ver: '1.7.1', app: 'Plus1', auth_en: !!this.password } });
        } else if (this.password && !this.authorized(request)) {
            const challenge = { auth_type: 'digest', nonce: this.nonce, nc: 1, realm: this.id, algorithm: 'SHA-256' };
            reply({ error: { code: 401, message: JSON.stringify(challenge) } });
        } else if (request.method === 'Switch.GetStatus') {
            reply({ result: { id: 0, source: 'init', output: this.output, temperature: { tC: 40, tF: 104 } } });
        } else if (request.method === 'Switch.Set') {
            this.commands.push(request.params.on);
            if (this.failSet) {
                reply({ error: { code: -103, message: 'refused' } });
                return;
            }
            const before = this.output;
            reply({ result: { was_on: before } });
            this.press(request.params.on);
        } else {
            reply({ error: { code: 404, message: `No handler for ${request.method}` } });
        }
    }
}

export async function until(condition, what, timeoutMs = 5000) {
    const end = Date.now() + timeoutMs;
    while (!await condition()) {
        if (Date.now() > end) {
            throw new Error(`Timeout: ${what}`);
        }
        await new Promise((resolve) => setTimeout(resolve, 10));
    }
}
