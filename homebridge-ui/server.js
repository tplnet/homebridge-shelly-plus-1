/**
 * Server part of the plugin settings page. Runs only while the settings of the plugin are open in the Homebridge UI.
 * Searches for devices and checks them with the same code as the plugin.
 */
import { HomebridgePluginUiServer } from '@homebridge/plugin-ui-utils';

import { Discovery } from '../dist/discovery.js';
import { isPlus1 } from '../dist/settings.js';
import { checkDevice } from './check.js';

/** The search asks at the start and again after 5 seconds. */
const SCAN_DURATION_MS = 10_000;

class UiServer extends HomebridgePluginUiServer {
    constructor() {
        super();
        this.onRequest('/scan', (payload) => this.scan(payload));
        this.onRequest('/check', ({ host, password }) => checkDevice(host, password));
        this.ready();
    }

    /** Starts a search and ends a running one. The results are reported as events with the ID given by the page. */
    scan({ scanId, networkInterface }) {
        this.stopScan?.();
        const discovery = new Discovery(
            ({ id, host }) => this.pushEvent('device', { scanId, id, host }),
            (message) => finish(message),
            () => false,
        );
        const finish = (error) => {
            clearTimeout(timer);
            discovery.stop();
            if (this.stopScan === finish) {
                this.stopScan = undefined;
                this.pushEvent('scan-done', { scanId, error, others: [...discovery.seen].filter((id) => !isPlus1(id)).length });
            }
        };
        const timer = setTimeout(finish, SCAN_DURATION_MS);
        this.stopScan = finish;
        discovery.start(networkInterface || undefined);
        return { durationMs: SCAN_DURATION_MS };
    }
}

new UiServer();
