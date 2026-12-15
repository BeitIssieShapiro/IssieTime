import { createMMKV } from 'react-native-mmkv';
import { LANGUAGE_SETTINGS } from './lang';
import { TimerDef, newTimerId } from './models';
import { translate } from './lang';

const storage = createMMKV({ id: 'issietime' });

const KEY_TIMERS = 'timers';
const KEY_LANGUAGE = 'language';

export function getLanguageSetting(): number {
    return storage.getNumber(KEY_LANGUAGE) ?? LANGUAGE_SETTINGS.default;
}

export function setLanguageSetting(value: number) {
    storage.set(KEY_LANGUAGE, value);
}

function defaultTimers(): TimerDef[] {
    // created once, in the language active on first launch
    return [
        { id: newTimerId(), name: translate('SampleTimer1'), durationSec: 30, category: 'adventure', music: true, ticking: false, showTimeLeft: true, endSound: 'fanfare' },
        { id: newTimerId(), name: translate('SampleTimer2'), durationSec: 60, category: 'relax', music: true, ticking: false, showTimeLeft: false, endSound: 'chime' },
        { id: newTimerId(), name: translate('SampleTimer3'), durationSec: 10, category: 'adventure', music: false, ticking: true, showTimeLeft: true, endSound: 'powerup' },
    ];
}

export function loadTimers(): TimerDef[] {
    const raw = storage.getString(KEY_TIMERS);
    if (raw === undefined) {
        const timers = defaultTimers();
        saveTimers(timers);
        return timers;
    }
    try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
        console.warn('corrupt timers data, ignoring', e);
        return [];
    }
}

export function saveTimers(timers: TimerDef[]) {
    storage.set(KEY_TIMERS, JSON.stringify(timers));
}
