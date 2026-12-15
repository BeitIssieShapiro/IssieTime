import React from 'react';
import { SharedValue } from 'react-native-reanimated';
import { Category } from '../models';

export interface SceneProps {
    /** 0..1 - how much of the time has passed. The *only* thing that decides "how far along" the scene is. */
    progress: SharedValue<number>;
    /** running time in ms (frozen while paused) - use for ambient motion (flapping, twinkling...) */
    elapsedMs: SharedValue<number>;
    width: number;
    height: number;
    /** the timer's length - lets a scene scale its content (e.g. more orbs for longer timers) */
    durationSec: number;
}

export interface ThemeDef {
    id: string;
    category: Category;
    /** translation key */
    nameKey: string;
    /** accent color for chips/cards */
    accent: string;
    Scene: React.ComponentType<SceneProps>;
}
