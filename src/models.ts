export type Category = 'adventure' | 'relax';

export type EndSound = 'chime' | 'fanfare' | 'powerup' | 'none';

export interface TimerDef {
    id: string;
    name: string;
    durationSec: number;
    category: Category;
    music: boolean;
    ticking: boolean;
    showTimeLeft: boolean;
    endSound: EndSound;
    /** the theme the child picked last time (within the category) */
    themeId?: string;
}

export const MIN_DURATION_SEC = 5;
export const MAX_DURATION_SEC = 60 * 60;

export function newTimerId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

export function formatDuration(totalSec: number) {
    const sec = Math.max(0, Math.ceil(totalSec));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
}
