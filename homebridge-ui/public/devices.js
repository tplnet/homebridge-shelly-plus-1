/** Rules of the plugin settings page: no access to the page itself, also used by the tests. */

export const PLATFORM = 'ShellyNG';
export const DEFAULT_NAME = 'Shelly NG';

const text = (value) => String(value ?? '').trim();

export const normalizeId = (id) => text(id).toLowerCase();

// The next two are the same as in src/settings.ts and src/config.ts (compared by the tests)
export const isPlus1 = (id) => /^shellyplus1-[0-9a-f]{12}$/.test(id);
export const isValidHost = (host) => host.length <= 260 && /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/i.test(host);

/** An entry of another model, e.g. from homebridge-shelly-ng: the plugin ignores it, the page keeps it as it is. */
export const isForeign = (entry) => normalizeId(entry.id) !== '' && !isPlus1(normalizeId(entry.id));

export const searchEnabled = (config) => config.mdns?.enable !== false;
export const isExcluded = (entry) => entry.exclude === true || entry['switch:0']?.exclude === true;
export const relayType = (entry) => String(entry['switch:0']?.type).toLowerCase() === 'outlet' ? 'outlet' : 'switch';

export function withExcluded(entry, exclude) {
    const relay = entry['switch:0'];
    return { ...entry, exclude, ...(relay?.exclude === undefined ? {} : { 'switch:0': { ...relay, exclude } }) };
}

export const withRelayType = (entry, type) => ({ ...entry, 'switch:0': { ...entry['switch:0'], type } });

/** The device entries to edit: without empty ones, which older settings forms saved. */
export function editableDevices(config) {
    return (Array.isArray(config.devices) ? config.devices : [])
        .filter((entry) => entry && ['id', 'name', 'hostname', 'password'].some((key) => text(entry[key]) !== ''))
        .map((entry) => ({ ...entry }));
}

/** The device entries to save. Options the page does not know are kept. */
export function devicesToSave(entries) {
    return entries.map((entry) => isForeign(entry) ? entry
        : { ...entry, id: normalizeId(entry.id), name: text(entry.name), hostname: text(entry.hostname) });
}

/**
 * What is missing or wrong in an entry: text keys by field, empty if it can be saved.
 * `addressKnown`: the plugin finds the device without an address in the entry.
 */
export function entryErrors(entries, index, addressKnown) {
    const entry = entries[index];
    const id = normalizeId(entry.id);
    const host = text(entry.hostname);
    const errors = {};
    if (host ? !isValidHost(host) : !addressKnown) {
        errors.hostname = host ? 'errorHost' : 'errorHostMissing';
    }
    if (!isPlus1(id)) {
        errors.id = id ? 'errorId' : 'errorIdMissing';
    } else if (entries.some((other, i) => i !== index && normalizeId(other.id) === id)) {
        errors.id = 'errorIdTwice';
    }
    return errors;
}

/** Status shown for a device; `report` is the answer of the check of its address (see homebridge-ui/check.js). */
export function deviceStatus({ id, exclude }, report, scanFinished) {
    if (exclude) {
        return 'excluded';
    }
    if (id && !isPlus1(id)) {
        return 'unsupported';
    }
    if (!report) {
        return scanFinished ? 'notFound' : 'searching';
    }
    return isPlus1(report.id) && id && report.id !== id ? 'otherDevice' : report.status;
}

/**
 * Devices without an entry in the settings: the ones Homebridge knows from before (they work without an entry)
 * and the ones found by the search. The address found is newer than the one known.
 */
export function automaticDevices(entries, known, found) {
    const configured = new Set(entries.map((entry) => normalizeId(entry.id)));
    const devices = new Map();
    for (const device of known) {
        devices.set(device.id, { ...device, known: true });
    }
    for (const { id, host } of found) {
        devices.set(id, { ...devices.get(id), id, host, found: true });
    }
    return [...devices.values()].filter(({ id }) => !configured.has(id));
}

/** Shelly Plus 1 devices in the accessory cache of Homebridge. */
export function knownDevices(accessories) {
    return (Array.isArray(accessories) ? accessories : []).flatMap(({ displayName, context }) => {
        const { id, host } = context?.device ?? {};
        return isPlus1(id) ? [{ id, name: text(displayName), host: isValidHost(text(host)) ? host : undefined }] : [];
    });
}
