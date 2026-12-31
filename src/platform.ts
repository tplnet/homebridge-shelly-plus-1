import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { API, DynamicPlatformPlugin, Logging, PlatformAccessory, PlatformConfig } from 'homebridge';

import { isValidHost, readConfig, type PluginConfig } from './config.js';
import { Plus1Device, type DeviceInfo } from './device.js';
import { Discovery, nothingFound } from './discovery.js';
import { accessorySeed, cleanName, isPlus1, PLATFORM_NAME, PLUGIN_NAME } from './settings.js';

/** File in which homebridge-shelly-ng keeps the last addresses; only read, so that going back to it stays possible. */
const LEGACY_CACHE = '.shelly-ng.json';

/** Name of a new accessory if the device has none, as in homebridge-shelly-ng. */
const DEFAULT_NAME = 'Shelly Plus 1';

/** When the log reports that the search has found nothing. */
const SEARCH_REPORT_MS = 20_000;

export class ShellyPlatform implements DynamicPlatformPlugin {
    private readonly settings: PluginConfig;
    private readonly accessories = new Map<string, PlatformAccessory>();
    private readonly devices = new Map<string, Plus1Device>();
    private discovery?: Discovery;
    private searchTimer?: NodeJS.Timeout;

    constructor(private readonly log: Logging, config: PlatformConfig, private readonly api: API) {
        this.settings = readConfig(config);
        this.settings.warnings.forEach((warning) => log.warn(warning));
        api.on('didFinishLaunching', () => {
            this.launch().catch((error: Error) => log.error('The plugin could not start:', error.message));
        });
        api.on('shutdown', () => {
            clearTimeout(this.searchTimer);
            this.discovery?.stop();
            this.devices.forEach((device) => device.stop());
        });
    }

    configureAccessory(accessory: PlatformAccessory) {
        this.accessories.set(accessory.UUID, accessory);
    }

    private async launch() {
        if (this.settings.debug) {
            this.log.warn('The debug log is on. Turn it off in the plugin settings when it is no longer needed.');
        }
        const legacyHosts = await this.readLegacyHosts();
        const ids = new Set<string>([...this.settings.devices.keys(), ...legacyHosts.keys()]);
        for (const accessory of [...this.accessories.values()]) {
            const id = accessory.context.device?.id;
            if (isPlus1(id) && accessory.UUID === this.uuid(id)) {
                ids.add(id);
                this.setUp(accessory, id);
                this.applyName(accessory, id, cleanName(this.settings.devices.get(id)?.name));
            } else {
                this.disable(accessory);
            }
        }
        for (const id of ids) {
            const config = this.settings.devices.get(id);
            const accessory = this.accessories.get(this.uuid(id));
            if (config?.exclude) {
                this.exclude(id, accessory);
                continue;
            }
            const host = [config?.host, accessory?.context.device?.host, legacyHosts.get(id)].find(isValidHost);
            if (host) {
                this.addDevice(id, host);
            } else {
                this.log.info(`[${this.label(id)}] The address is not known yet, searching for the device.`);
            }
        }
        if (this.settings.discovery) {
            this.discovery = new Discovery(
                ({ id, host }) => this.found(id, host),
                (message) => this.log.warn(`Search for devices: ${message}`),
                () => [...ids, ...this.devices.keys()]
                    .some((id) => !this.settings.devices.get(id)?.exclude && !this.devices.get(id)?.isOnline),
                (message) => this.debug(message),
            );
            this.log.info('Searching for Shelly Plus 1 devices in the network.');
            this.discovery.start(this.settings.networkInterface);
            this.searchTimer = setTimeout(() => {
                if (this.devices.size === 0) {
                    this.log.warn(nothingFound(this.discovery!.seen.size));
                }
            }, SEARCH_REPORT_MS);
        }
    }

    private found(id: string, host: string) {
        const config = this.settings.devices.get(id);
        if (config?.exclude || config?.host || !isValidHost(host)) {
            return;
        }
        const device = this.devices.get(id);
        if (device) {
            device.updateHost(host);
        } else {
            this.log.info(`[${this.label(id)}] Found at ${host}.`);
            this.addDevice(id, host);
        }
    }

    private addDevice(id: string, host: string) {
        const device = new Plus1Device(id, host, this.settings.devices.get(id)?.password, undefined,
            (message) => this.debug(`[${this.label(id)}] ${message}`));
        this.devices.set(id, device);
        device.on('online', (info) => this.online(device, info));
        device.on('offline', (reason) => {
            this.log.warn(`[${this.label(id)}] Not reachable at ${device.host} (${reason}), trying again in the background.`);
        });
        device.on('output', (on) => {
            this.debug(`[${this.label(id)}] The relay is ${on ? 'on' : 'off'}.`);
            const accessory = this.accessories.get(this.uuid(id));
            if (accessory) {
                this.service(accessory, id).updateCharacteristic(this.api.hap.Characteristic.On, on);
            }
        });
        device.start();
    }

    private online(device: Plus1Device, info: DeviceInfo) {
        const { Characteristic, Service } = this.api.hap;
        const uuid = this.uuid(device.id);
        let accessory = this.accessories.get(uuid);
        const isNew = !accessory;
        if (!accessory) {
            const name = cleanName(this.settings.devices.get(device.id)?.name) ?? cleanName(info.name) ?? DEFAULT_NAME;
            accessory = new this.api.platformAccessory(name, uuid);
            this.setUp(accessory, device.id);
            this.applyName(accessory, device.id, name);
            this.accessories.set(uuid, accessory);
        }
        accessory.context.device = { id: device.id, host: device.host };
        accessory.getService(Service.AccessoryInformation)!
            .setCharacteristic(Characteristic.Manufacturer, 'Shelly')
            .setCharacteristic(Characteristic.Model, 'Shelly Plus 1')
            .setCharacteristic(Characteristic.SerialNumber, device.id.split('-')[1].toUpperCase()) // the MAC address
            .setCharacteristic(Characteristic.FirmwareRevision, String(info.ver || '0'));
        this.service(accessory, device.id).updateCharacteristic(Characteristic.On, device.output ?? false);
        if (isNew) {
            this.api.registerPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, [accessory]);
        } else {
            this.api.updatePlatformAccessories([accessory]);
        }
        this.log.info(`[${this.label(device.id)}] Connected (${device.host}, firmware ${info.ver}).`);
    }

    /**
     * Name shown in the device view of the Homebridge UI, and in Apple Home as long as the user has not chosen one there.
     * Only the characteristics change: homebridge-shelly-ng finds the service by its display name, so going back stays possible.
     */
    private applyName(accessory: PlatformAccessory, id: string, name?: string) {
        if (name) {
            const { Characteristic, Service } = this.api.hap;
            accessory.getService(Service.AccessoryInformation)!.updateCharacteristic(Characteristic.Name, name);
            this.service(accessory, id).updateCharacteristic(Characteristic.Name, name);
        }
    }

    /** Connects an accessory with the commands from Apple Home. */
    private setUp(accessory: PlatformAccessory, id: string) {
        const { Characteristic, HapStatusError, HAPStatus } = this.api.hap;
        this.service(accessory, id).getCharacteristic(Characteristic.On)
            .onGet(() => {
                const output = this.devices.get(id)?.output;
                if (output === undefined) {
                    throw new HapStatusError(HAPStatus.SERVICE_COMMUNICATION_FAILURE); // "No Response" instead of an old state
                }
                return output;
            })
            .onSet(async (value) => {
                try {
                    const device = this.devices.get(id);
                    if (!device) {
                        throw new Error('the device has not been found yet');
                    }
                    await device.setOutput(value === true || value === 1);
                } catch (error) {
                    this.log.error(`[${this.label(id)}] Switching ${value ? 'on' : 'off'} failed: ${(error as Error).message}.`);
                    throw new HapStatusError(HAPStatus.SERVICE_COMMUNICATION_FAILURE);
                }
            });
    }

    /** The switch or outlet service, with the same names and subtypes as in homebridge-shelly-ng. */
    private service(accessory: PlatformAccessory, id: string) {
        const { Service } = this.api.hap;
        const isOutlet = this.settings.devices.get(id)?.type === 'outlet';
        const other = isOutlet
            ? accessory.getServiceById(Service.Switch, 'switch-0')
            : accessory.getServiceById(Service.Outlet, 'outlet-0');
        if (other) {
            accessory.removeService(other);
        }
        return isOutlet
            ? accessory.getServiceById(Service.Outlet, 'outlet-0') ?? accessory.addService(Service.Outlet, 'Outlet 1', 'outlet-0')
            : accessory.getServiceById(Service.Switch, 'switch-0') ?? accessory.addService(Service.Switch, 'Switch 1', 'switch-0');
    }

    /** Accessory of another Shelly model: kept, because removing it would delete its room and automations. */
    private disable(accessory: PlatformAccessory) {
        const { Characteristic, HapStatusError, HAPStatus } = this.api.hap;
        this.log.warn(`"${accessory.displayName}" is not a Shelly Plus 1. It is kept in Apple Home, but this plugin cannot control it.`);
        const fail = () => {
            throw new HapStatusError(HAPStatus.SERVICE_COMMUNICATION_FAILURE);
        };
        for (const service of accessory.services.filter((entry) => entry.testCharacteristic(Characteristic.On))) {
            service.getCharacteristic(Characteristic.On).onGet(fail).onSet(fail);
        }
    }

    private exclude(id: string, accessory?: PlatformAccessory) {
        this.log.info(`[${this.label(id)}] Excluded in the plugin settings.`);
        if (accessory) {
            this.api.unregisterPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, [accessory]);
            this.accessories.delete(accessory.UUID);
        }
    }

    private async readLegacyHosts(): Promise<Map<string, string>> {
        const hosts = new Map<string, string>();
        try {
            const { devices } = JSON.parse(await readFile(join(this.api.user.storagePath(), LEGACY_CACHE), 'utf8'));
            for (const { id, hostname } of devices) {
                if (isPlus1(id) && isValidHost(hostname)) {
                    hosts.set(id, hostname);
                }
            }
        } catch {
            // no file from homebridge-shelly-ng, or not readable: the discovery finds the devices
        }
        return hosts;
    }

    /** Debug message: with the option "debug" in the normal log, otherwise only in the debug mode of Homebridge. */
    private debug(message: string) {
        if (this.settings.debug) {
            this.log.info(`[Debug] ${message}`);
        } else {
            this.log.debug(message);
        }
    }

    private uuid(id: string) {
        return this.api.hap.uuid.generate(accessorySeed(id));
    }

    /** Name of a device in the log; the ID if the name says nothing, because several devices may have the same one. */
    private label(id: string) {
        const name = this.settings.devices.get(id)?.name ?? this.accessories.get(this.uuid(id))?.displayName;
        return name && name !== DEFAULT_NAME ? name : id;
    }
}
