import type { PlatformConfig } from 'homebridge';

import { isPlus1 } from './settings.js';

export interface DeviceConfig {
    id: string;
    name?: string;
    exclude: boolean;
    /** IP address or host name set by hand; wins over discovered addresses. */
    host?: string;
    password?: string;
    type: 'switch' | 'outlet';
}

export interface PluginConfig {
    /** Show the debug messages in the normal log. */
    debug: boolean;
    discovery: boolean;
    networkInterface?: string;
    devices: Map<string, DeviceConfig>;
    /** Problems to show in the log. */
    warnings: string[];
}

const HOST = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/i;

/** Only a plain IPv4 address or host name (with an optional port) may become part of the URL. */
export function isValidHost(host: unknown): host is string {
    return typeof host === 'string' && host.length <= 260 && HOST.test(host);
}

function text(value: unknown): string | undefined {
    return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

/** Reads the configuration, in the format of homebridge-shelly-ng. */
export function readConfig(config: PlatformConfig): PluginConfig {
    const result: PluginConfig = {
        debug: config.debug === true,
        discovery: config.mdns?.enable !== false,
        networkInterface: text(config.mdns?.interface),
        devices: new Map(),
        warnings: [],
    };

    for (const entry of Array.isArray(config.devices) ? config.devices : []) {
        const id = text(entry?.id)?.toLowerCase();
        if (!id) {
            continue; // the Homebridge UI may save an empty entry
        }
        if (!isPlus1(id)) {
            result.warnings.push(`Device "${id}" in the configuration is ignored: this plugin only supports the Shelly Plus 1 `
                + '(ID "shellyplus1-" and 12 characters).');
            continue;
        }
        const host = text(entry.hostname);
        if (host && !isValidHost(host)) {
            result.warnings.push(`[${id}] The address in the configuration is not a valid IP address or host name and is ignored.`);
        }
        const component = entry['switch:0'] ?? {};
        result.devices.set(id, {
            id,
            name: text(entry.name),
            exclude: entry.exclude === true || component.exclude === true,
            host: isValidHost(host) ? host : undefined,
            password: typeof entry.password === 'string' && entry.password !== '' ? entry.password : undefined,
            type: String(component.type).toLowerCase() === 'outlet' ? 'outlet' : 'switch',
        });
    }
    return result;
}
