import { useCallback, useEffect, useRef, useState } from 'react';
import { SharedValue, useFrameCallback, useSharedValue } from 'react-native-reanimated';

export type TimerState = 'idle' | 'running' | 'paused' | 'done';

export interface TimerEngine {
    /** 0..1 - drives the scene on the UI thread */
    progress: SharedValue<number>;
    /** ms of *running* time (frozen while paused) - for ambient motion in scenes */
    elapsedMs: SharedValue<number>;
    state: TimerState;
    secondsLeft: number;
    start: () => void;
    pause: () => void;
    resume: () => void;
    reset: () => void;
}

/**
 * Wall-clock based: elapsed = accumulated + (now - startedAt). So pausing, app backgrounding and
 * dropped frames never make the timer drift - the scene simply jumps to where it should be.
 */
export function useTimerEngine(durationSec: number, onSecond?: (secondsLeft: number) => void, onDone?: () => void): TimerEngine {
    const durationMs = durationSec * 1000;
    const progress = useSharedValue(0);
    const elapsedMs = useSharedValue(0);
    const running = useSharedValue(false);
    const startedAt = useSharedValue(0);
    const accumulated = useSharedValue(0);

    const [state, setState] = useState<TimerState>('idle');
    const [secondsLeft, setSecondsLeft] = useState(durationSec);
    const onSecondRef = useRef(onSecond);
    const onDoneRef = useRef(onDone);
    onSecondRef.current = onSecond;
    onDoneRef.current = onDone;

    useFrameCallback(() => {
        'worklet';
        if (!running.value) return;
        const e = Math.min(durationMs, accumulated.value + (Date.now() - startedAt.value));
        elapsedMs.value = e;
        progress.value = e / durationMs;
    });

    // JS side: seconds display, tick callback and done detection
    useEffect(() => {
        if (state !== 'running') return;
        let lastSecond = -1;
        const id = setInterval(() => {
            const e = accumulated.value + (Date.now() - startedAt.value);
            const left = Math.max(0, (durationMs - e) / 1000);
            const leftCeil = Math.ceil(left);
            if (leftCeil !== lastSecond) {
                lastSecond = leftCeil;
                setSecondsLeft(leftCeil);
                if (leftCeil > 0) onSecondRef.current?.(leftCeil);
            }
            if (e >= durationMs) {
                running.value = false;
                accumulated.value = durationMs;
                progress.value = 1;
                elapsedMs.value = durationMs;
                setState('done');
                onDoneRef.current?.();
            }
        }, 100);
        return () => clearInterval(id);
    }, [state, durationMs, accumulated, startedAt, running, progress, elapsedMs]);

    const start = useCallback(() => {
        accumulated.value = 0;
        progress.value = 0;
        elapsedMs.value = 0;
        startedAt.value = Date.now();
        running.value = true;
        setSecondsLeft(durationSec);
        setState('running');
    }, [accumulated, progress, elapsedMs, startedAt, running, durationSec]);

    const pause = useCallback(() => {
        if (!running.value) return;
        accumulated.value += Date.now() - startedAt.value;
        running.value = false;
        setState('paused');
    }, [accumulated, startedAt, running]);

    const resume = useCallback(() => {
        startedAt.value = Date.now();
        running.value = true;
        setState('running');
    }, [startedAt, running]);

    const reset = useCallback(() => {
        running.value = false;
        accumulated.value = 0;
        progress.value = 0;
        elapsedMs.value = 0;
        setSecondsLeft(durationSec);
        setState('idle');
    }, [running, accumulated, progress, elapsedMs, durationSec]);

    return { progress, elapsedMs, state, secondsLeft, start, pause, resume, reset };
}

/** Loops progress 0→1 over `loopMs` - for theme previews on the pick screen. */
export function useDemoDriver(loopMs = 6000) {
    const progress = useSharedValue(0);
    const elapsedMs = useSharedValue(0);
    useFrameCallback(info => {
        'worklet';
        elapsedMs.value = info.timeSinceFirstFrame;
        // hold briefly on the finished frame before looping
        const cycle = info.timeSinceFirstFrame % (loopMs + 800);
        progress.value = Math.min(1, cycle / loopMs);
    });
    return { progress, elapsedMs };
}
