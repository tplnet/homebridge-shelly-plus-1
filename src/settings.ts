/**
 * Same platform name as homebridge-shelly-ng: Homebridge hands the cached accessories of that plugin over to this one,
 * so rooms and automations in Apple Home are kept. Never change it.
 */
export const PLATFORM_NAME = 'ShellyNG';

/** Must match the name in package.json. */
export const PLUGIN_NAME = '@tplnet/homebridge-shelly-plus-1';

/** Shelly Plus 1: international (EU) and UL version. */
export const SUPPORTED_MODELS: readonly string[] = ['SNSW-001X16EU', 'SNSW-001X15UL'];

/** Device ID of a Shelly Plus 1, e.g. "shellyplus1-aabbccddeeff" (not Plus 1PM or Plus 1 Mini). */
const DEVICE_ID = /^shellyplus1-[0-9a-f]{12}$/;

export function isPlus1(deviceId: unknown): deviceId is string {
    return typeof deviceId === 'string' && DEVICE_ID.test(deviceId);
}

/** Name without characters Apple Home does not accept: letters, digits, spaces and a few signs, at most 64 characters. */
export function cleanName(name: unknown): string | undefined {
    const allowed = String(name ?? '').normalize('NFC').replace(/[^\p{L}\p{N} '’.,-]+/gu, ' ').replace(/ {2,}/g, ' ');
    const trimEnds = (text: string) => text.replace(/^[^\p{L}\p{N}]+/u, '').replace(/[^\p{L}\p{N}]+$/u, '');
    return trimEnds([...trimEnds(allowed)].slice(0, 64).join('')) || undefined;
}

/** Text from which homebridge-shelly-ng derives the accessory ID in Apple Home. Never change it. */
export function accessorySeed(deviceId: string): string {
    return `${deviceId}-switch`;
}
