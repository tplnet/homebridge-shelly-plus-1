import { createSocket } from 'node:dgram';
import { networkInterfaces } from 'node:os';

import multicastDns, { type MulticastDNS, type ResponsePacket } from 'multicast-dns';

import { isPlus1 } from './settings.js';

const SERVICE = '_shelly._tcp.local';

export interface FoundDevice {
    id: string;
    host: string;
}

/** Names of all Shelly devices in an mDNS answer, whatever model. */
export function shellyNames(response: Pick<ResponsePacket, 'answers' | 'additionals'>): string[] {
    return [...response.answers, ...(response.additionals ?? [])]
        .flatMap((record) => record.type === 'PTR' && record.name.toLowerCase() === SERVICE
            ? [String(record.data).toLowerCase().split('.', 1)[0]]
            : []);
}

/** Message for the log if the search has not found a Shelly Plus 1. */
export function nothingFound(otherDevices: number): string {
    return 'No Shelly Plus 1 found in the network. ' + (otherDevices > 0
        ? `The search itself works: ${otherDevices} other Shelly device(s) answered. Is the Plus 1 switched on and in the same network?`
        : 'No other Shelly device answered either, so the search (mDNS) is probably blocked: a Docker container needs the network mode '
            + '"host"; a firewall, a guest network or a VLAN can be the reason as well. You can also enter the device ID and IP address '
            + 'in the plugin settings.');
}

/**
 * Shelly Plus 1 devices in an mDNS answer; all other devices are ignored.
 * `sender` is used if the answer is about one device and has no address. The ID is checked when the plugin connects.
 */
export function parseResponse(response: Pick<ResponsePacket, 'answers' | 'additionals'>, sender?: string): FoundDevice[] {
    const records = [...response.answers, ...(response.additionals ?? [])];
    const addresses = new Map<string, string>();
    const targets = new Map<string, string>();
    const names = new Set<string>();
    for (const record of records) {
        if (record.type === 'A') {
            addresses.set(record.name.toLowerCase(), record.data);
        } else if (record.type === 'SRV' && record.name.toLowerCase().endsWith(`.${SERVICE}`)) {
            names.add(record.name.toLowerCase());
            targets.set(record.name.toLowerCase(), record.data.target.toLowerCase());
        } else if (record.type === 'PTR' && record.name.toLowerCase() === SERVICE) {
            names.add(String(record.data).toLowerCase());
        }
    }
    const found: FoundDevice[] = [];
    for (const name of names) {
        const id = name.split('.', 1)[0];
        // Without a matching SRV record: only if the answer contains a single address, so it can't be the one of another device
        const host = addresses.get(targets.get(name) ?? `${id}.local`)
            ?? (names.size === 1 && addresses.size === 1 ? [...addresses.values()][0] : undefined)
            ?? (names.size === 1 && addresses.size === 0 ? sender : undefined);
        if (isPlus1(id) && host) {
            found.push({ id, host });
        }
    }
    return found;
}

/** Address of a network interface given by its name or address. */
export function resolveInterface(nameOrAddress: string, interfaces = networkInterfaces()): string | undefined {
    const ipv4 = (list: typeof interfaces[string]) => (list ?? []).filter((entry) => entry.family === 'IPv4');
    return ipv4(interfaces[nameOrAddress])[0]?.address
        ?? Object.values(interfaces).flatMap(ipv4).find((entry) => entry.address === nameOrAddress)?.address;
}

/**
 * Finds devices in the local network with mDNS (Bonjour), in two ways:
 * - on the mDNS port 5353: answers and announcements that go to everybody (multicast)
 * - from a port of its own on each network interface: devices answer such questions directly (RFC 6762, section 6.7),
 *   which also works where multicast answers get lost, e.g. between Wi-Fi and cable
 */
export class Discovery {
    private readonly mdns: MulticastDNS[] = [];
    private timer?: NodeJS.Timeout;
    private stopped = false;
    /** All Shelly devices that have answered. */
    readonly seen = new Set<string>();

    constructor(
        private readonly onFound: (device: FoundDevice) => void,
        private readonly onError: (message: string) => void,
        /** Ask again regularly only while this returns true (e.g. a device is offline). */
        private readonly searchNeeded: () => boolean,
        private readonly debug: (message: string) => void = () => {},
    ) {}

    start(networkInterface?: string) {
        const address = networkInterface ? resolveInterface(networkInterface) : undefined;
        if (networkInterface && !address) {
            this.onError(`the network interface "${networkInterface}" does not exist`);
            return;
        }
        const own = Object.entries(networkInterfaces()).flatMap(([name, list]) => (list ?? [])
            .filter((entry) => entry.family === 'IPv4' && !entry.internal && (!address || entry.address === address))
            .map((entry) => ({ name, address: entry.address })));
        this.debug(`Search: network interfaces: ${own.map((entry) => `${entry.name} ${entry.address}`).join(', ') || 'none'}`);
        // bind: with the address of an interface, Linux would not deliver any multicast messages
        this.listen(multicastDns({ interface: address, bind: '0.0.0.0' }), 'multicast');
        own.forEach((entry) => this.openDirect(entry.address));
        // The first answers can get lost: ask a second time after a few seconds, then once per minute if needed
        this.timer = setTimeout(() => {
            this.query();
            this.timer = setInterval(() => this.searchNeeded() && this.query(), 60_000);
        }, 5_000);
    }

    stop() {
        this.stopped = true;
        clearTimeout(this.timer);
        this.mdns.splice(0).forEach((mdns) => mdns.destroy());
    }

    /** Questions from a port of its own on one interface. */
    private openDirect(address: string) {
        const socket = createSocket({ type: 'udp4' });
        const failed = (error: Error) => this.debug(`Search: not possible on ${address}: ${error.message}`);
        socket.once('error', failed);
        socket.bind({ address, port: 0 }, () => {
            socket.off('error', failed);
            if (this.stopped) {
                socket.close();
                return;
            }
            try {
                socket.setMulticastInterface(address);
            } catch (error) {
                failed(error as Error);
                socket.close();
                return;
            }
            this.listen(multicastDns({ socket, bind: false }), `direct, ${address}`);
        });
    }

    private listen(mdns: MulticastDNS, way: string) {
        this.mdns.push(mdns);
        mdns.on('response', (response, { address: sender }) => {
            const found = parseResponse(response, sender);
            for (const name of shellyNames(response)) {
                if (!this.seen.has(name)) {
                    this.seen.add(name);
                    const host = found.find(({ id }) => id === name)?.host;
                    const detail = host ? `address ${host}` : isPlus1(name) ? 'without a usable address' : 'not a Plus 1, ignored';
                    this.debug(`Search: ${name} answered (${way}), ${detail}`);
                }
            }
            found.forEach(this.onFound);
        });
        mdns.on('error', (error) => this.onError(error.message));
        mdns.on('warning', (error) => this.debug(`Search (${way}): ${error.message}`));
        mdns.on('ready', () => mdns.query(SERVICE, 'PTR'));
    }

    private query() {
        this.debug('Search: asking the network for Shelly devices again');
        this.mdns.forEach((mdns) => mdns.query(SERVICE, 'PTR'));
    }
}
