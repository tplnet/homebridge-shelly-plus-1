import { createHash, randomInt } from 'node:crypto';

import { WebSocket, type RawData } from 'ws';

/** Far more than a Shelly Plus 1 ever sends. */
const MAX_MESSAGE_BYTES = 256 * 1024;
/** Time for an orderly end of the connection, then it is cut off. */
const CLOSE_TIMEOUT_MS = 1_000;

export interface RpcOptions {
    password?: string;
    /** Time to wait for the connection and for each answer. */
    timeoutMs: number;
    /** Receives requests and answers for the debug log, never sign-in data. */
    debug?: (message: string) => void;
    /** Called for each status message the device sends by itself. */
    onStatus: (status: Record<string, unknown>) => void;
    /** Called once when an open connection ends, whatever the reason. */
    onClose: (reason: string) => void;
}

export class RpcError extends Error {
    constructor(readonly code: number, message: string) {
        super(message);
    }
}

interface Challenge {
    auth_type: string;
    nonce: number;
    nc?: number;
    realm: string;
    algorithm: string;
}

interface Pending {
    resolve: (result: unknown) => void;
    reject: (error: Error) => void;
    timer: NodeJS.Timeout;
}

const sha256 = (...parts: (string | number)[]) => createHash('sha256').update(parts.join(':')).digest('hex');

/** Answer to the challenge of a password-protected device (digest, SHA-256); the password itself is never sent. */
export function createAuth(challenge: Challenge, password: string, cnonce = randomInt(1, 2 ** 31)) {
    if (challenge.auth_type !== 'digest' || challenge.algorithm !== 'SHA-256') {
        throw new Error('The device asks for an unknown kind of authentication');
    }
    return {
        realm: challenge.realm,
        username: 'admin',
        nonce: challenge.nonce,
        cnonce,
        response: sha256(
            sha256('admin', challenge.realm, password), challenge.nonce, challenge.nc ?? 1, cnonce, 'auth',
            sha256('dummy_method', 'dummy_uri'),
        ),
        algorithm: 'SHA-256',
    };
}

/** One WebSocket connection to a Shelly device (JSON-RPC, https://shelly-api-docs.shelly.cloud/gen2/). Never reused after it closed. */
export class RpcConnection {
    private readonly clientId = `homebridge-${randomInt(1, 2 ** 31)}`;
    private readonly pending = new Map<number, Pending>();
    private socket?: WebSocket;
    private lastId = 0;
    private auth?: ReturnType<typeof createAuth>;
    private closed = false;

    constructor(private readonly host: string, private readonly options: RpcOptions) {}

    open(): Promise<void> {
        return new Promise((resolve, reject) => {
            const socket = this.socket = new WebSocket(`ws://${this.host}/rpc`, {
                handshakeTimeout: this.options.timeoutMs,
                maxPayload: MAX_MESSAGE_BYTES,
                perMessageDeflate: false,
            });
            let opened = false;
            const fail = (reason: string) => {
                this.end(reason, opened);
                reject(new Error(reason)); // without effect if the connection was open
            };
            socket.on('open', () => {
                opened = true;
                resolve();
            });
            socket.on('message', (data) => this.receive(data));
            socket.on('error', (error) => fail(`${opened ? 'connection error' : 'connection failed'}: ${error.message}`));
            socket.on('close', () => fail(opened ? 'connection closed' : 'connection failed'));
        });
    }

    async request<T>(method: string, params?: Record<string, unknown>): Promise<T> {
        try {
            return await this.send(method, params) as T;
        } catch (error) {
            if (!(error instanceof RpcError) || error.code !== 401) {
                throw error;
            }
            if (!this.options.password) {
                throw new Error('the device is protected by a password, none is set in the plugin settings', { cause: error });
            }
            // First request, or the challenge has expired: answer the new one, once
            this.auth = createAuth(JSON.parse(error.message), this.options.password);
        }
        try {
            return await this.send(method, params) as T;
        } catch (error) {
            if (error instanceof RpcError && error.code === 401) {
                throw new Error('the password in the plugin settings is wrong', { cause: error });
            }
            throw error;
        }
    }

    /** Ends the connection without calling `onClose`. */
    close() {
        this.end('closed', false);
    }

    private send(method: string, params?: Record<string, unknown>): Promise<unknown> {
        return new Promise((resolve, reject) => {
            if (this.closed || this.socket?.readyState !== WebSocket.OPEN) {
                reject(new Error('not connected'));
                return;
            }
            const id = ++this.lastId;
            const timer = setTimeout(() => {
                this.pending.delete(id);
                reject(new Error('no answer'));
            }, this.options.timeoutMs);
            this.pending.set(id, { resolve, reject, timer });
            this.options.debug?.(`→ ${method} ${JSON.stringify(params ?? {})}`);
            this.socket.send(JSON.stringify({ id, src: this.clientId, method, params, auth: this.auth }));
        });
    }

    private receive(data: RawData) {
        let message;
        try {
            message = JSON.parse(data.toString());
        } catch {
            return;
        }
        if (this.closed || typeof message !== 'object' || message === null) {
            return;
        }
        if (message.method === 'NotifyStatus' || message.method === 'NotifyFullStatus') {
            if (typeof message.params === 'object' && message.params !== null) {
                this.options.debug?.(`← ${message.method} ${JSON.stringify(message.params)}`);
                this.options.onStatus(message.params);
            }
            return;
        }
        const pending = this.pending.get(message.id);
        if (!pending) {
            return;
        }
        this.pending.delete(message.id);
        clearTimeout(pending.timer);
        if (message.error) {
            const code = Number(message.error.code);
            this.options.debug?.(`← error ${code}${code === 401 ? ' (sign-in needed)' : ` ${message.error.message}`}`);
            pending.reject(new RpcError(code, String(message.error.message)));
        } else {
            this.options.debug?.(`← ${JSON.stringify(message.result)}`);
            pending.resolve(message.result);
        }
    }

    private end(reason: string, notify: boolean) {
        if (this.closed) {
            return;
        }
        this.closed = true;
        for (const { reject, timer } of this.pending.values()) {
            clearTimeout(timer);
            reject(new Error(reason));
        }
        this.pending.clear();
        const socket = this.socket;
        if (socket?.readyState === WebSocket.OPEN) {
            socket.close();
            // A device that hangs never answers: without this, each attempt would leave a connection behind
            setTimeout(() => socket.terminate(), CLOSE_TIMEOUT_MS).unref();
        } else {
            socket?.terminate();
        }
        if (notify) {
            this.options.onClose(reason);
        }
    }
}
