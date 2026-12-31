import { EventEmitter, once } from 'node:events';

import { RpcConnection } from './rpc.js';
import { SUPPORTED_MODELS } from './settings.js';

export interface DeviceInfo {
    id: string;
    name?: string | null;
    model: string;
    ver: string;
}

export interface DeviceTiming {
    requestTimeoutMs: number;
    /** How often the switch status is read; also notices a dead connection. */
    pollMs: number;
    /** How long a command waits for a connection that is just being set up. */
    commandWaitMs: number;
    /** Pauses between connection attempts, the last one is repeated. */
    reconnectMs: readonly number[];
}

export const DEFAULT_TIMING: DeviceTiming = {
    requestTimeoutMs: 5_000,
    pollMs: 30_000,
    commandWaitMs: 3_000,
    reconnectMs: [2_000, 5_000, 10_000, 30_000, 60_000],
};

interface DeviceEvents {
    online: [info: DeviceInfo];
    /** Only once per outage. */
    offline: [reason: string];
    output: [on: boolean];
}

/** Keeps the connection to one Shelly Plus 1 and knows the state of its relay. */
export class Plus1Device extends EventEmitter<DeviceEvents> {
    /** State of the relay, `undefined` while the device cannot be reached. */
    output?: boolean;

    private connection?: RpcConnection;
    private online = false;
    private reportedOffline = false;
    private attempts = 0;
    private timer?: NodeJS.Timeout;
    private stopped = false;

    constructor(
        readonly id: string,
        private currentHost: string,
        private readonly password?: string,
        private readonly timing: DeviceTiming = DEFAULT_TIMING,
        private readonly debug: (message: string) => void = () => {},
    ) {
        super();
    }

    get isOnline() {
        return this.online;
    }

    get host() {
        return this.currentHost;
    }

    start() {
        this.connect();
    }

    stop() {
        this.stopped = true;
        this.online = false;
        this.output = undefined;
        clearTimeout(this.timer);
        this.connection?.close();
        this.connection = undefined;
        this.removeAllListeners();
    }

    /** New address from the discovery. A connection that works is kept. */
    updateHost(host: string) {
        if (this.stopped || this.online || host === this.currentHost) {
            return;
        }
        this.currentHost = host;
        this.connection?.close();
        this.connection = undefined;
        this.attempts = 0;
        this.connect();
    }

    /** Always sends the command, also if the relay seems to be in that state already. */
    async setOutput(on: boolean) {
        if (!this.online) {
            const signal = AbortSignal.timeout(this.timing.commandWaitMs);
            const online = once(this, 'online', { signal });
            this.connect();
            await online.catch(() => {
                throw new Error('the device cannot be reached');
            });
        }
        const connection = this.connection;
        if (!connection) {
            throw new Error('the device cannot be reached');
        }
        await connection.request('Switch.Set', { id: 0, on });
        if (connection === this.connection) {
            this.updateOutput(on);
        }
    }

    /** Starts a connection attempt now, unless there is a connection or an attempt already. */
    private connect() {
        if (this.stopped || this.connection) {
            return;
        }
        clearTimeout(this.timer);
        this.debug(`Connecting to ${this.currentHost}`);
        const connection: RpcConnection = this.connection = new RpcConnection(this.currentHost, {
            password: this.password,
            debug: this.debug,
            timeoutMs: this.timing.requestTimeoutMs,
            onStatus: (status) => {
                if (connection === this.connection && this.online) {
                    this.readStatus(status['switch:0']);
                }
            },
            onClose: (reason) => this.lost(connection, reason),
        });
        this.login(connection).catch((error: Error) => this.lost(connection, error.message));
    }

    private async login(connection: RpcConnection) {
        await connection.open();
        const info = await connection.request<DeviceInfo>('Shelly.GetDeviceInfo');
        // The address may belong to another device by now: never switch the wrong one
        if (String(info?.id).toLowerCase() !== this.id) {
            throw new Error(`another device answers at ${this.currentHost}`);
        }
        if (!SUPPORTED_MODELS.includes(info.model)) {
            throw new Error(`the model ${info.model} is not supported`);
        }
        const status = await connection.request('Switch.GetStatus', { id: 0 });
        if (connection !== this.connection) {
            return;
        }
        this.online = true;
        this.reportedOffline = false;
        this.attempts = 0;
        this.readStatus(status);
        this.emit('online', info);
        this.schedulePoll(connection);
    }

    private schedulePoll(connection: RpcConnection) {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => {
            connection.request('Switch.GetStatus', { id: 0 }).then((status) => {
                if (connection === this.connection) {
                    this.readStatus(status);
                    this.schedulePoll(connection);
                }
            }).catch((error: Error) => this.lost(connection, error.message));
        }, this.timing.pollMs);
    }

    private lost(connection: RpcConnection, reason: string) {
        connection.close();
        this.debug(`Connection ended: ${reason}`);
        if (this.stopped || connection !== this.connection) {
            return;
        }
        this.connection = undefined;
        this.online = false;
        this.output = undefined;
        clearTimeout(this.timer);
        const pauses = this.timing.reconnectMs;
        this.timer = setTimeout(() => this.connect(), pauses[Math.min(this.attempts++, pauses.length - 1)]);
        if (!this.reportedOffline) {
            this.reportedOffline = true;
            this.emit('offline', reason);
        }
    }

    private readStatus(status: unknown) {
        const output = (status as { output?: unknown } | undefined)?.output;
        if (typeof output === 'boolean') {
            this.updateOutput(output);
        }
    }

    private updateOutput(on: boolean) {
        if (on !== this.output) {
            this.output = on;
            this.emit('output', on);
        }
    }
}
