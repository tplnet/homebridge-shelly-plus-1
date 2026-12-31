import { isValidHost } from '../dist/config.js';
import { RpcConnection, RpcError } from '../dist/rpc.js';
import { isPlus1, SUPPORTED_MODELS } from '../dist/settings.js';

/**
 * Asks the device at an address who it is and whether the password fits. Only reads, never switches.
 * Status: connected, unreachable, unsupported (another model), passwordMissing or passwordWrong.
 */
export async function checkDevice(host, password, timeoutMs = 5_000) {
    if (!isValidHost(host)) {
        return { status: 'unreachable' };
    }
    const connection = new RpcConnection(host, {
        password: typeof password === 'string' && password !== '' ? password : undefined,
        timeoutMs,
        onStatus: () => {},
        onClose: () => {},
    });
    let device;
    try {
        await connection.open();
        const info = await connection.request('Shelly.GetDeviceInfo');
        const text = (value) => String(value ?? '').slice(0, 100);
        device = { id: text(info.id).toLowerCase(), model: text(info.model), name: text(info.name), firmware: text(info.ver) };
        if (!isPlus1(device.id) || !SUPPORTED_MODELS.includes(device.model)) {
            return { status: 'unsupported', ...device };
        }
        if (info.auth_en === true && !password) {
            return { status: 'passwordMissing', ...device };
        }
        await connection.request('Switch.GetStatus', { id: 0 });
        return { status: 'connected', ...device };
    } catch (error) {
        const refused = error.cause instanceof RpcError && error.cause.code === 401;
        return { status: refused ? 'passwordWrong' : 'unreachable', ...device };
    } finally {
        connection.close();
    }
}
