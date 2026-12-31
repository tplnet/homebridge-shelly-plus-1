/** The plugin settings page. The rules are in devices.js. */
import * as rules from './devices.js';
import { format, texts } from './texts.js';

/** An error appears a moment after leaving a field, so that the button being clicked does not move away. */
const SHOW_ERRORS_DELAY_MS = 250;
const PROGRESS_STEP_MS = 200;

const t = texts(await homebridge.i18nCurrentLang());
const byId = (id) => document.getElementById(`shelly-${id}`);
const count = (key, number) => format(t[key + (number === 1 ? 'One' : 'Many')], { count: number });
const joined = (...parts) => parts.filter(Boolean).join(' · ');

/* ---------- configuration ---------- */

const pluginConfig = await homebridge.getPluginConfig();
let config = pluginConfig[0] ?? { platform: rules.PLATFORM, name: rules.DEFAULT_NAME, mdns: { enable: true } };
/** Devices with an entry in the settings and how they are shown. */
let devices = rules.editableDevices(config).map((data) => deviceState(data));
/** Devices Homebridge knows from before: the plugin uses them without an entry as well. */
const known = rules.knownDevices(await homebridge.getCachedAccessories().catch(() => []));

function deviceState(data, isNew = false) {
    return { data, isNew, foreign: !isNew && rules.isForeign(data), open: false, touched: new Set(), allTouched: !isNew };
}

const entries = () => devices.map((device) => device.data);
const idOf = (device) => rules.normalizeId(device.data.id);
const nameOf = (device) => device.data.name?.trim() || reportOf(device)?.name || idOf(device) || t.newDevice;

function errorsOf(device) {
    const addressKnown = rules.searchEnabled(config) || rules.isExcluded(device.data) || known.some(({ id, host }) => host && id === idOf(device));
    return device.foreign ? {} : rules.entryErrors(entries(), devices.indexOf(device), addressKnown);
}

/**
 * Hands the settings to the Homebridge UI, which saves them with its button "Save". Options are never removed:
 * the Homebridge UI copies the new settings over the old ones, a missing option would stay saved.
 */
function configChanged(changes = {}) {
    config = { ...config, ...changes, devices: rules.devicesToSave(entries()) };
    homebridge.updatePluginConfig([config, ...pluginConfig.slice(1)])
        .catch((error) => homebridge.toast.error(String(error?.message ?? error)));
    updateSaveButton();
}

function updateSaveButton() {
    const names = devices.filter((device) => Object.keys(errorsOf(device)).length > 0).map(nameOf);
    byId('invalid').hidden = names.length === 0;
    byId('invalid').textContent = names.length === 0 ? '' : format(t.invalid, { names: names.join(', ') });
    if (names.length > 0) {
        homebridge.disableSaveButton?.();
    } else {
        homebridge.enableSaveButton?.();
    }
}

/* ---------- elements ---------- */

/** The Homebridge UI has no CSS variable for its theme colour, only the class "primary-text". Adjusted for readable text. */
function applyAccent() {
    const style = byId('page').style;
    const dark = document.body.classList.contains('dark-mode');
    const color = getComputedStyle(byId('theme')).color;
    style.setProperty('--shelly-accent', `color-mix(in srgb, ${color} ${dark ? '45%, white' : '80%, black'})`);
    style.setProperty('--shelly-switch', dark ? `color-mix(in srgb, ${color} 75%, white)` : color);
}

function element(tag, className, content) {
    const result = document.createElement(tag);
    result.className = className;
    result.append(...[content ?? ''].flat());
    return result;
}

function icon(name, size) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const attributes = {
        'width': size, 'height': size, 'fill': 'none', 'stroke': 'currentColor', 'stroke-width': 1.7,
        'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true',
    };
    Object.entries(attributes).forEach(([key, value]) => svg.setAttribute(key, value));
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', `#shelly-icon-${name}`);
    svg.append(use);
    return svg;
}

function button(className, content, onClick, { label, key } = {}) {
    const result = element('button', className, content);
    result.type = 'button';
    if (label) {
        result.setAttribute('aria-label', label);
        result.title = label;
    }
    if (key) {
        result.dataset.key = key;
    }
    result.addEventListener('click', onClick);
    return result;
}

function textInput(key, value, onInput) {
    const input = document.createElement('input');
    input.type = 'text';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.dataset.key = key;
    input.value = value ?? '';
    input.addEventListener('input', () => onInput(input.value));
    return input;
}

const panel = (rows, className = 'panel') => element('div', className, rows);
const labelled = (label, help) => element('div', '', [element('div', 'label', label), element('div', 'help', help)]);
const sectionTitle = (title, help) => element('div', '', [element('h2', '', title), element('div', 'help', help)]);

function switchRow(className, key, checked, onChange) {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('role', 'switch');
    input.setAttribute('aria-label', t[key]);
    input.dataset.key = key;
    input.checked = checked;
    input.addEventListener('change', () => onChange(input.checked));
    return element('label', className, [labelled(t[key], t[`${key}Help`]), input]);
}

const focusOn = (key) => byId('page').querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus();

/* ---------- search and check ---------- */

let found = [];
let others = 0;
let scanId = 0;
let scanFinished = true;
let progressTimer;
/** Results of the checks, by address and password. */
let reports = new Map();

const reportKey = (host, password) => `${host} ${password ?? ''}`;

/** Address the plugin uses for an entry: its own, the one found, or the one known from before. */
function addressOf(device) {
    const id = idOf(device);
    return device.data.hostname?.trim() || [...found, ...known].find((entry) => entry.id === id && entry.host)?.host;
}

const reportOf = (device) => reports.get(reportKey(addressOf(device), device.data.password));

/** Checks an address once and shows the result as soon as it is there. */
async function check(host, password) {
    const key = reportKey(host, password);
    if (reports.has(key)) {
        return;
    }
    const current = reports;
    current.set(key, { status: 'checking' });
    const report = await homebridge.request('/check', { host, password }).catch(() => ({ status: 'unreachable' }));
    current.set(key, report);
    if (current === reports) {
        renderDevices({ keepOpen: true });
    }
}

/** Fills the progress line; it stops shortly before the end until the search is over. */
function showProgress(durationMs) {
    const line = byId('progress').firstElementChild;
    clearInterval(progressTimer);
    line.style.width = '0';
    byId('progress').hidden = !durationMs;
    if (durationMs) {
        const start = Date.now();
        progressTimer = setInterval(() => {
            line.style.width = `${Math.min(95, ((Date.now() - start) / durationMs) * 95)}%`;
        }, PROGRESS_STEP_MS);
    }
}

async function scan() {
    const id = scanId = Date.now();
    found = [];
    others = 0;
    reports = new Map();
    scanFinished = false;
    byId('rescan').disabled = true;
    byId('error').hidden = true;
    renderDevices({ keepOpen: true });
    try {
        const { durationMs } = await homebridge.request('/scan', { scanId: id, networkInterface: config.mdns?.interface });
        if (!scanFinished) {
            showProgress(durationMs);
        }
    } catch (error) {
        scanDone({ scanId: id, error: error?.message ?? String(error) });
    }
}

function scanDone({ scanId: id, error, others: number = 0 }) {
    if (id !== scanId) {
        return;
    }
    scanFinished = true;
    others = number;
    byId('rescan').disabled = false;
    showProgress();
    if (error) {
        byId('error').textContent = format(t.searchFailed, { error });
        byId('error').hidden = false;
    }
    renderDevices({ keepOpen: true });
}

/* ---------- devices ---------- */

/** Updates of the open card without building it again, so that the text cursor stays where it is. */
let refreshers = [];
const refresh = () => refreshers.forEach((update) => update());
function live(update) {
    refreshers.push(update);
    update();
}

const statusOf = (device) => rules.deviceStatus({ id: idOf(device), exclude: rules.isExcluded(device.data) }, reportOf(device), scanFinished);
const statusBadge = (status) => element('span', `status ${status}`, t[`status_${status}`]);
/** Whether a device has an entry in the settings or is used automatically. */
const originBadge = (origin) => element('span', 'origin', t[`origin_${origin}`]);
const tile = (kind) => element('div', 'tile', [icon(kind, 26)]);

/** Shows all devices. With `keepOpen` the open card stays untouched, because somebody may be typing there. */
function renderDevices({ keepOpen = false, focusKey } = {}) {
    for (const device of devices.filter((entry) => !entry.open && !entry.foreign && !rules.isExcluded(entry.data))) {
        const host = addressOf(device);
        if (host && rules.isValidHost(host)) {
            void check(host, device.data.password);
        }
    }
    const automatic = rules.automaticDevices(entries(), known, found);
    automatic.filter(({ host }) => host).forEach(({ host }) => void check(host));

    const list = byId('devices');
    const openCard = keepOpen ? list.querySelector('.open') : undefined;
    if (!openCard) {
        refreshers = [];
    }
    const cards = [...devices.map((device) => device.open && openCard ? openCard : deviceCard(device)), ...automatic.map(automaticCard)];
    if (!scanFinished) {
        cards.push(placeholderCard());
    } else if (cards.length === 0) {
        cards.push(panel([element('div', 'item help', t.nothingFound)]));
    }
    [...list.children].forEach((card) => card !== openCard && card.remove());
    if (openCard) {
        const position = cards.indexOf(openCard);
        openCard.before(...cards.slice(0, position));
        openCard.after(...cards.slice(position + 1));
    } else {
        list.append(...cards);
    }
    refresh();
    renderSummary(automatic);
    updateSaveButton();
    if (focusKey) {
        focusOn(focusKey);
    }
}

const automaticStatus = (device) => !device.known && !rules.searchEnabled(config) ? 'notAdded'
    : rules.deviceStatus(device, device.host && reports.get(reportKey(device.host)), scanFinished);

function renderSummary(automatic) {
    const statuses = [...devices.filter((device) => !device.isNew).map(statusOf), ...automatic.map(automaticStatus)];
    const number = (...wanted) => statuses.filter((status) => wanted.includes(status)).length;
    const counts = {
        countConnected: number('connected'),
        countProblem: number('unreachable', 'notFound', 'otherDevice', 'passwordMissing', 'passwordWrong', 'unsupported', 'notAdded'),
        countHidden: number('excluded'),
    };
    const summary = Object.entries(counts).filter(([, value]) => value > 0).map(([key, value]) => format(t[key], { count: value }));
    const text = scanFinished ? joined(statuses.length > 0 ? count('devices', statuses.length) : t.noDevices, ...summary) : t.searching;
    if (byId('details').textContent !== text) { // otherwise a screen reader would read it out again
        byId('details').textContent = text;
    }

    const hints = [
        automatic.length > 0 && (rules.searchEnabled(config) ? t.hintAutomatic : t.hintSearchOff),
        scanFinished && others > 0 && count('others', others),
    ].filter(Boolean);
    byId('hint').hidden = hints.length === 0;
    byId('hint').replaceChildren(...hints.map((text) => element('p', '', text)));
}

function placeholderCard() {
    const bars = [130, 210, 180].map((width) => {
        const bar = element('div', 'bar');
        bar.style.width = `${width}px`;
        return bar;
    });
    const card = panel([element('div', 'item', [element('div', 'tile'), element('div', 'info', bars)])], 'panel placeholder-card');
    card.setAttribute('aria-hidden', 'true');
    return card;
}

function openDevice(device) {
    devices.forEach((other) => (other.open = other === device));
}

/** A device without an entry in the settings. */
function automaticCard(device) {
    const report = device.host && reports.get(reportKey(device.host));
    const name = report?.name || device.name || device.id;
    const status = automaticStatus(device);
    const info = element('div', 'info', [
        element('div', 'name', [element('h3', '', name), statusBadge(status), ...(status === 'notAdded' ? [] : [originBadge('automatic')])]),
        element('div', 'sub', joined(device.found ? t.sourceFound : t.sourceKnown, report?.firmware && format(t.firmware, { version: report.firmware }))),
        element('div', 'sub address', joined(device.host, device.id)),
    ]);
    const text = status === 'notAdded' ? t.setup : t.edit;
    const edit = button('action main', text, () => {
        // the address only if the search does not find the device: an address in the settings is no longer updated by the search
        const hostname = device.found && rules.searchEnabled(config) ? '' : device.host ?? '';
        const added = deviceState({ id: device.id, name: report?.name ?? '', hostname });
        devices.push(added);
        openDevice(added);
        configChanged();
        renderDevices({ focusKey: `${device.id}.toggle` });
    }, { label: `${text}: ${name}`, key: `${device.id}.toggle` });
    return panel([element('div', 'item card-head', [tile('switch'), info, element('div', 'actions', [edit])])]);
}

/** A device with an entry in the settings. */
function deviceCard(device) {
    const key = idOf(device) || 'new';
    const name = element('h3', '');
    const badge = element('span', 'status');
    const details = element('div', 'sub');
    const address = element('div', 'sub address');
    const update = () => {
        const errors = Object.keys(errorsOf(device)).length;
        const report = reportOf(device);
        const status = statusOf(device);
        name.textContent = nameOf(device);
        badge.className = `status ${status}`;
        badge.textContent = t[`status_${status}`];
        badge.hidden = errors > 0 || (device.open && !report && status !== 'excluded');
        details.classList.toggle('error', errors > 0 && device.allTouched);
        if (device.foreign) {
            details.textContent = t.foreignHelp;
        } else if (errors > 0) {
            details.textContent = device.allTouched ? count('missing', errors) : t.incomplete;
        } else {
            details.textContent = joined(t[`type_${rules.relayType(device.data)}`], report?.firmware && format(t.firmware, { version: report.firmware }));
        }
        address.textContent = joined(addressOf(device), idOf(device));
    };
    const info = element('div', 'info', [element('div', 'name', [name, badge, ...(device.isNew ? [] : [originBadge('manual')])]), details, address]);
    const actions = [];
    if (device.open) {
        live(update);
        actions.push(button('plain', [icon('close', 20)], () => finishDevice(device), { label: t.collapse, key: `${key}.toggle` }));
    } else {
        update();
        const newHost = found.find(({ id }) => id === idOf(device))?.host;
        if (['unreachable', 'otherDevice', 'unsupported'].includes(statusOf(device)) && newHost && newHost !== addressOf(device)) {
            info.append(element('div', 'sub', format(t.newAddress, { host: newHost })));
            actions.push(button('action', t.useAddress, () => {
                device.data.hostname = newHost;
                configChanged();
                renderDevices();
                homebridge.toast.success(format(t.toastUseAddress, { name: nameOf(device), host: newHost }));
            }, { label: `${t.useAddress}: ${nameOf(device)}` }));
        }
        actions.push(device.foreign
            ? button('action danger', t.removeEntry, () => removeDevice(device), { label: `${t.removeEntry}: ${nameOf(device)}` })
            : button('action main', t.edit, () => {
                openDevice(device);
                renderDevices({ focusKey: `${key}.toggle` });
            }, { label: `${t.edit}: ${nameOf(device)}`, key: `${key}.toggle` }));
    }
    const head = element('div', 'item card-head', [tile(rules.relayType(device.data)), info, element('div', 'actions', actions)]);
    return device.open ? panel([head, ...deviceEditor(device)], 'panel open') : panel([head]);
}

/** Closes the editor; with missing or wrong entries it stays open and shows them. */
function finishDevice(device) {
    const [first] = Object.keys(errorsOf(device));
    if (first) {
        device.allTouched = true;
        refresh();
        focusOn(first);
        return;
    }
    Object.assign(device, { isNew: false, allTouched: true, open: false });
    renderDevices({ focusKey: `${idOf(device)}.toggle` });
}

/** Without its entry the plugin still uses the device, because it finds it or knows it from before. */
const staysAutomatic = (device) => known.some(({ id }) => id === idOf(device))
    || (rules.searchEnabled(config) && found.some(({ id }) => id === idOf(device)));

function removeDevice(device) {
    const name = nameOf(device);
    const text = staysAutomatic(device) ? t.toastAutomatic : t.toastRemove;
    devices = devices.filter((other) => other !== device);
    configChanged();
    renderDevices({ focusKey: 'addDevice' });
    if (!device.isNew) {
        homebridge.toast.info(format(text, { name }));
    }
}

function deviceEditor(device) {
    const change = (data) => {
        device.data = data;
        configChanged();
        refresh();
    };

    /** A text field with help or error below it. */
    const field = (key, label, help, { wide, placeholder, type } = {}) => {
        const input = textInput(key, device.data[key], (value) => change({ ...device.data, [key]: value }));
        input.placeholder = placeholder ?? '';
        if (type) {
            input.type = type;
            input.autocomplete = 'new-password'; // the browser must not fill in the password of the Homebridge UI
        }
        const error = element('span', 'error');
        const helpElement = element('span', 'help', help);
        error.id = `shelly-error-${key}`;
        input.setAttribute('aria-describedby', error.id);
        input.addEventListener('blur', () => {
            if (input.value !== '' && !device.touched.has(key)) {
                device.touched.add(key);
                setTimeout(refresh, SHOW_ERRORS_DELAY_MS);
            }
        });
        live(() => {
            const code = device.allTouched || device.touched.has(key) ? errorsOf(device)[key] : undefined;
            error.textContent = code ? t[code] : '';
            helpElement.hidden = Boolean(code) || !help;
            input.setAttribute('aria-invalid', String(Boolean(code)));
            if (input.value !== (device.data[key] ?? '')) {
                input.value = device.data[key]; // filled in by "Check"
            }
        });
        return element('label', wide ? 'field wide' : 'field', [label, input, error, helpElement]);
    };

    const checkNow = async () => {
        const host = addressOf(device);
        if (!host || !rules.isValidHost(host)) {
            device.touched.add('hostname');
            refresh();
            focusOn('hostname');
            return;
        }
        reports.delete(reportKey(host, device.data.password));
        const running = check(host, device.data.password);
        refresh();
        await running;
        const report = reportOf(device);
        if (report && rules.isPlus1(report.id) && report.status !== 'unsupported' && host === addressOf(device)) {
            const { id, name } = device.data;
            change({ ...device.data, id: id?.trim() || report.id, name: name?.trim() || !device.isNew ? name : report.name });
        }
    };
    const checkButton = button('action main', t.check, checkNow, { key: 'check' });
    const result = element('div', 'result');
    result.setAttribute('role', 'status');
    live(() => {
        const report = reportOf(device);
        const status = report && rules.deviceStatus({ id: idOf(device) }, report, true);
        // "unsupported" is about the device that answered, not about an unfinished ID in the field
        const shown = report?.status === 'connected' && status === 'unsupported' ? 'connected' : status;
        checkButton.disabled = shown === 'checking';
        result.hidden = !shown;
        result.className = `result ${shown ?? ''}`;
        const text = shown === 'unsupported' && !report.id ? t.result_unreachable : t[`result_${shown}`];
        result.textContent = shown ? format(text, { ...report, version: report.firmware }) : '';
    });

    const hostHelp = joined(t.hostHelp, rules.searchEnabled(config) && !device.isNew && t.hostHelpSearch).replaceAll(' · ', ' ');
    const connection = element('div', 'group', [
        element('h4', '', t.device),
        element('div', 'with-button', [field('hostname', t.host, hostHelp, { placeholder: found.find(({ id }) => id === idOf(device))?.host ?? '192.0.2.10' }), checkButton]),
        result,
        element('div', 'fields', [
            field('id', t.id, device.isNew ? t.checkHelp : t.idHelp, { placeholder: 'shellyplus1-aabbccddeeff' }),
            field('password', t.password, t.passwordHelp, { type: 'password' }),
            field('name', t.name, t.nameHelp, { wide: true }),
        ]),
    ]);

    const types = element('div', 'segments');
    types.setAttribute('role', 'radiogroup');
    types.setAttribute('aria-label', t.showAs);
    for (const type of ['switch', 'outlet']) {
        const input = document.createElement('input');
        input.type = 'radio';
        input.name = 'relayType';
        input.checked = rules.relayType(device.data) === type;
        input.addEventListener('change', () => change(rules.withRelayType(device.data, type)));
        types.append(element('label', '', [input, t[`type_${type}`]]));
    }
    const warning = element('div', 'warning', t.excludeWarning);
    live(() => (warning.hidden = !rules.isExcluded(device.data)));
    const appleHome = element('div', 'group', [
        element('h4', '', t.appleHome),
        element('div', 'line', [labelled(t.showAs, t.showAsHelp), types]),
        switchRow('line', 'exclude', rules.isExcluded(device.data), (on) => change(rules.withExcluded(device.data, on))),
        warning,
    ]);

    const remove = button('action', '', () => removeDevice(device));
    const removeHelp = element('div', 'help');
    live(() => {
        const automatic = !device.isNew && staysAutomatic(device);
        remove.textContent = device.isNew ? t.discard : automatic ? t.useAutomatically : t.removeEntry;
        remove.classList.toggle('danger', !device.isNew && !automatic);
        removeHelp.textContent = automatic ? t.useAutomaticallyHelp : '';
    });
    const done = button('action main', t.done, () => finishDevice(device));
    return [connection, appleHome, element('div', 'group', [element('div', 'buttons', [remove, done]), removeHelp])];
}

/* ---------- general settings ---------- */

function renderSettings() {
    const name = textInput('pluginName', config.name, (value) => configChanged({ name: value }));
    name.placeholder = rules.DEFAULT_NAME;
    name.addEventListener('change', () => {
        if (!name.value.trim()) {
            name.value = rules.DEFAULT_NAME; // without a name the plugin log of the Homebridge UI stays empty
            configChanged({ name: rules.DEFAULT_NAME });
        }
    });
    const general = [
        element('label', 'item stacks', [labelled(t.pluginName, t.pluginNameHelp), name]),
        switchRow('item', 'search', rules.searchEnabled(config), (enable) => {
            configChanged({ mdns: { ...config.mdns, enable } });
            renderDevices({ keepOpen: true });
        }),
    ];
    const debug = switchRow('item', 'debug', config.debug === true, (on) => configChanged({ debug: on }));
    const section = (title, rows) => element('section', '', [element('div', 'section-head', [sectionTitle(title, '')]), panel(rows)]);
    byId('panel-settings').replaceChildren(section(t.general, general), section(t.troubleshooting, [debug]));
}

/* ---------- page ---------- */

const rescan = byId('rescan');

function showTab(selected) {
    for (const name of ['devices', 'settings']) {
        byId(`tab-${name}`).setAttribute('aria-selected', String(name === selected));
        byId(`panel-${name}`).hidden = name !== selected;
    }
    rescan.hidden = selected !== 'devices';
}

for (const name of ['devices', 'settings']) {
    byId(`tab-${name}`).textContent = t[name];
    byId(`tab-${name}`).addEventListener('click', () => showTab(name));
}
showTab('devices');

rescan.firstElementChild.textContent = t.rescan;
rescan.prepend(icon('search', 18));
rescan.setAttribute('aria-label', t.rescan);
rescan.addEventListener('click', scan);

byId('devices-head').append(sectionTitle(t.devices, t.devicesHelp), button('action main', [icon('add', 18), element('span', '', t.addDevice)], () => {
    let device = devices.find((entry) => entry.isNew);
    if (!device) {
        device = deviceState({ id: '', name: '', hostname: '' }, true);
        devices.push(device);
    }
    openDevice(device);
    configChanged();
    renderDevices({ focusKey: 'hostname' });
}, { label: t.addDevice, key: 'addDevice' }));

homebridge.addEventListener('device', ({ data }) => {
    if (data.scanId === scanId && !found.some(({ id }) => id === data.id)) {
        found.push(data);
        renderDevices({ keepOpen: true });
    }
});
homebridge.addEventListener('scan-done', ({ data }) => scanDone(data));
// the styles of the Homebridge UI may arrive after this script
homebridge.addEventListener('ready', applyAccent);
applyAccent();

if (pluginConfig.length === 0) {
    configChanged(); // not configured yet: the defaults, so that they can be saved right away
}
renderSettings();
if (rules.searchEnabled(config)) {
    void scan();
} else {
    renderDevices();
}
