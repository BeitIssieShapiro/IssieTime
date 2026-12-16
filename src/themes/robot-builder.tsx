import React, { useMemo } from 'react';
import { BlurMask, Circle, DashPathEffect, Group, LinearGradient, Path, Rect, RoundedRect, Skia, vec } from '@shopify/react-native-skia';
import { SceneCanvas } from './scene-canvas';
import { useDerivedValue } from 'react-native-reanimated';
import { SceneProps } from './types';
import { lerp, mulberry32, smoothstep } from './util';

// "Robot Builder" (adventure): parts fly in one by one and snap into a glowing blueprint outline
// that is visible from the start. Longer timers get extra parts (knees, bolts, lights...). When the
// last piece clicks in, the robot powers up.

const STEEL = '#8E9AC8';
const DARK = '#3A4270';
const ORANGE = '#FF8A3D';
const CYAN = '#22E1FF';

interface PartDef {
    kind: 'rect' | 'circle';
    x: number; y: number; w: number; h: number; // units; for circles x,y = center, w = radius
    color: string;
    glow?: boolean;
    extra?: number; // optional part priority (lower = added first for longer timers)
}

// robot in units: feet at y = 0, antenna tip at y ≈ -1.17, centered on x = 0
const PARTS: PartDef[] = [
    { kind: 'rect', x: -0.27, y: -0.06, w: 0.2, h: 0.06, color: DARK },
    { kind: 'rect', x: 0.07, y: -0.06, w: 0.2, h: 0.06, color: DARK },
    { kind: 'rect', x: -0.22, y: -0.28, w: 0.11, h: 0.22, color: STEEL },
    { kind: 'rect', x: 0.11, y: -0.28, w: 0.11, h: 0.22, color: STEEL },
    { kind: 'rect', x: -0.205, y: -0.31, w: 0.08, h: 0.06, color: ORANGE, extra: 3 },
    { kind: 'rect', x: 0.125, y: -0.31, w: 0.08, h: 0.06, color: ORANGE, extra: 3 },
    { kind: 'rect', x: -0.23, y: -0.48, w: 0.13, h: 0.2, color: STEEL },
    { kind: 'rect', x: 0.1, y: -0.48, w: 0.13, h: 0.2, color: STEEL },
    { kind: 'rect', x: -0.2, y: -0.56, w: 0.4, h: 0.1, color: DARK },
    { kind: 'rect', x: -0.22, y: -0.585, w: 0.44, h: 0.035, color: ORANGE, extra: 2 },
    { kind: 'rect', x: -0.26, y: -0.86, w: 0.52, h: 0.3, color: STEEL },
    { kind: 'circle', x: 0, y: -0.71, w: 0.055, h: 0, color: CYAN, glow: true },
    { kind: 'circle', x: -0.2, y: -0.82, w: 0.012, h: 0, color: DARK, extra: 5 },
    { kind: 'circle', x: 0.2, y: -0.82, w: 0.012, h: 0, color: DARK, extra: 5 },
    { kind: 'circle', x: -0.2, y: -0.6, w: 0.012, h: 0, color: DARK, extra: 6 },
    { kind: 'circle', x: 0.2, y: -0.6, w: 0.012, h: 0, color: DARK, extra: 6 },
    { kind: 'circle', x: 0.15, y: -0.65, w: 0.016, h: 0, color: '#B6FF3B', glow: true, extra: 1 },
    { kind: 'circle', x: 0.19, y: -0.65, w: 0.016, h: 0, color: '#FFD45E', glow: true, extra: 1 },
    { kind: 'circle', x: -0.17, y: -0.65, w: 0.016, h: 0, color: '#FF4F6D', glow: true, extra: 4 },
    { kind: 'rect', x: -0.38, y: -0.88, w: 0.14, h: 0.11, color: ORANGE },
    { kind: 'rect', x: 0.24, y: -0.88, w: 0.14, h: 0.11, color: ORANGE },
    { kind: 'rect', x: -0.36, y: -0.78, w: 0.09, h: 0.21, color: STEEL },
    { kind: 'rect', x: 0.27, y: -0.78, w: 0.09, h: 0.21, color: STEEL },
    { kind: 'rect', x: -0.375, y: -0.58, w: 0.12, h: 0.09, color: DARK },
    { kind: 'rect', x: 0.255, y: -0.58, w: 0.12, h: 0.09, color: DARK },
    { kind: 'rect', x: -0.05, y: -0.91, w: 0.1, h: 0.06, color: DARK },
    { kind: 'rect', x: -0.15, y: -1.08, w: 0.3, h: 0.18, color: STEEL },
    { kind: 'rect', x: -0.19, y: -1.04, w: 0.045, h: 0.09, color: ORANGE, extra: 2 },
    { kind: 'rect', x: 0.145, y: -1.04, w: 0.045, h: 0.09, color: ORANGE, extra: 2 },
    { kind: 'rect', x: -0.008, y: -1.16, w: 0.016, h: 0.08, color: DARK, extra: 1 },
    { kind: 'circle', x: 0, y: -1.17, w: 0.022, h: 0, color: '#FF4FD8', glow: true, extra: 1 },
    // the visor (eyes) always comes last: it "switches the robot on"
    { kind: 'rect', x: -0.11, y: -1.03, w: 0.22, h: 0.06, color: CYAN, glow: true },
];

const CORE_COUNT = PARTS.filter(p => p.extra === undefined).length;

interface Placed extends PartDef { landAt: number; flyFrom: { x: number; y: number }; spin: number; cx: number; cy: number }

export function RobotBuilderScene({ progress, elapsedMs, width: w, height: h, durationSec }: SceneProps) {
    const U = Math.min(h * 0.62, w * 1.05); // px per unit
    const ox = w / 2;
    const oy = h * 0.88;
    const durationMs = durationSec * 1000;

    const { parts, outline } = useMemo(() => {
        const rnd = mulberry32(Math.floor(Math.random() * 1e9));
        // more parts for longer timers (one part per ~2 seconds), extras by priority
        const want = Math.max(CORE_COUNT, Math.min(PARTS.length, Math.round(durationSec / 2)));
        const extras = PARTS.filter(p => p.extra !== undefined).sort((a, b) => (a.extra ?? 0) - (b.extra ?? 0)).slice(0, want - CORE_COUNT);
        const chosen = PARTS.filter(p => p.extra === undefined || extras.includes(p));
        const n = chosen.length;
        const list: Placed[] = chosen.map((p, i) => {
            const cx = p.kind === 'circle' ? p.x : p.x + p.w / 2;
            const cy = p.kind === 'circle' ? p.y : p.y + p.h / 2;
            const ang = rnd() * Math.PI * 2;
            const dist = Math.max(w, h) * 0.9;
            return {
                ...p, cx, cy,
                landAt: 0.03 + ((i + 1) / n) * 0.9, // last part lands at 0.93, then power-up
                flyFrom: { x: ox + Math.cos(ang) * dist, y: oy - U * 0.5 + Math.sin(ang) * dist },
                spin: (rnd() - 0.5) * 8,
            };
        });
        const ol = Skia.PathBuilder.Make();
        for (const p of chosen) {
            if (p.kind === 'circle') ol.addCircle(ox + p.x * U, oy + p.y * U, p.w * U);
            else ol.addRRect(Skia.RRectXY(Skia.XYWHRect(ox + p.x * U, oy + p.y * U, p.w * U, p.h * U), U * 0.015, U * 0.015));
        }
        return { parts: list, outline: ol.build() };
    }, [w, h, U, ox, oy, durationSec]);

    const slotMs = (0.9 / parts.length) * durationMs;
    const flyMs = Math.min(1100, slotMs * 0.85);

    const grid = useMemo(() => {
        const b = Skia.PathBuilder.Make();
        const cell = Math.max(24, Math.min(w, h) / 16);
        for (let x = 0; x <= w; x += cell) { b.moveTo(x, 0); b.lineTo(x, h); }
        for (let y = 0; y <= h; y += cell) { b.moveTo(0, y); b.lineTo(w, y); }
        return b.build();
    }, [w, h]);

    // power-up after the last part
    const power = useDerivedValue(() => smoothstep(0.93, 0.99, progress.value));
    const robotTransform = useDerivedValue(() => {
        const pw = power.value;
        const hop = pw > 0 ? Math.abs(Math.sin(elapsedMs.value / 160)) * U * 0.03 * pw : 0;
        return [{ translateY: -hop }];
    });
    const outlineOpacity = useDerivedValue(() => 0.45 * (1 - power.value));
    const floorGlow = useDerivedValue(() => 0.25 + 0.5 * power.value);

    return (
        <SceneCanvas style={{ width: w, height: h }}>
            <Rect x={0} y={0} width={w} height={h}>
                <LinearGradient start={vec(0, 0)} end={vec(0, h)} colors={['#0A1838', '#0F2350', '#0A1430']} />
            </Rect>
            <Path path={grid} style="stroke" strokeWidth={1} color={CYAN} opacity={0.08} />
            {/* assembly platform */}
            <Circle cx={ox} cy={oy + U * 0.02} r={U * 0.42} color={CYAN} opacity={floorGlow} transform={[{ scaleY: 0.12 }]} origin={vec(ox, oy + U * 0.02)}>
                <BlurMask blur={18} style="normal" />
            </Circle>
            <Rect x={ox - U * 0.45} y={oy} width={U * 0.9} height={U * 0.035} color="#22305E" />

            {/* blueprint of the finished robot */}
            <Path path={outline} style="stroke" strokeWidth={2} color={CYAN} opacity={outlineOpacity}>
                <DashPathEffect intervals={[6, 5]} />
            </Path>

            <Group transform={robotTransform}>
                {parts.map((p, i) => (
                    <RobotPart key={i} part={p} progress={progress} elapsedMs={elapsedMs} power={power} U={U} ox={ox} oy={oy} flyMs={flyMs} durationMs={durationMs} />
                ))}
            </Group>
        </SceneCanvas>
    );
}

function RobotPart({ part, progress, elapsedMs, power, U, ox, oy, flyMs, durationMs }: {
    part: Placed; progress: SceneProps['progress']; elapsedMs: SceneProps['elapsedMs']; power: { value: number };
    U: number; ox: number; oy: number; flyMs: number; durationMs: number;
}) {
    const tx = ox + part.cx * U;
    const ty = oy + part.cy * U;
    const startAt = part.landAt - flyMs / durationMs;

    const transform = useDerivedValue(() => {
        const p = progress.value;
        if (p < startAt) return [{ translateX: -9999 }, { translateY: -9999 }];
        if (p >= part.landAt) return [{ translateX: tx }, { translateY: ty }];
        const k = (p - startAt) / (part.landAt - startAt);
        const e = 1 - Math.pow(1 - k, 3); // ease-out: zoom in, settle
        // arc: quadratic bezier with a control point above the midpoint
        const mx = (part.flyFrom.x + tx) / 2;
        const my = Math.min(part.flyFrom.y, ty) - U * 0.4;
        const x = (1 - e) * (1 - e) * part.flyFrom.x + 2 * (1 - e) * e * mx + e * e * tx;
        const y = (1 - e) * (1 - e) * part.flyFrom.y + 2 * (1 - e) * e * my + e * e * ty;
        return [{ translateX: x }, { translateY: y }, { rotate: part.spin * (1 - e) }, { scale: lerp(1.6, 1, e) }];
    });
    // snap flash right after landing
    const flash = useDerivedValue(() => {
        const since = (progress.value - part.landAt) * durationMs;
        return since >= 0 && since < 350 ? 1 - since / 350 : 0;
    });
    const flashR = useDerivedValue(() => U * (0.05 + (1 - flash.value) * 0.12) + (part.kind === 'circle' ? part.w * U : Math.max(part.w, part.h) * U * 0.5));
    const glowOpacity = useDerivedValue(() => (part.glow ? 0.3 + 0.6 * power.value * (0.75 + 0.25 * Math.sin(elapsedMs.value / 200)) : 0));

    const pw = part.w * U, ph = part.h * U;
    return (
        <>
            <Group transform={transform}>
                {part.glow && (
                    <Circle cx={0} cy={0} r={part.kind === 'circle' ? pw * 2.2 : Math.min(pw, ph) * 0.9} color={part.color} opacity={glowOpacity}>
                        <BlurMask blur={8} style="normal" />
                    </Circle>
                )}
                {part.glow && part.kind === 'rect' && (
                    <RoundedRect x={-pw / 2 - 4} y={-ph / 2 - 4} width={pw + 8} height={ph + 8} r={Math.min(pw, ph) * 0.4} color={part.color} opacity={glowOpacity}>
                        <BlurMask blur={8} style="normal" />
                    </RoundedRect>
                )}
                {part.kind === 'circle' ? (
                    <Circle cx={0} cy={0} r={pw} color={part.color} />
                ) : (
                    <RoundedRect x={-pw / 2} y={-ph / 2} width={pw} height={ph} r={Math.min(pw, ph) * 0.2}>
                        <LinearGradient start={vec(0, -ph / 2)} end={vec(0, ph / 2)} colors={[part.color, shade(part.color)]} />
                    </RoundedRect>
                )}
            </Group>
            <Circle cx={tx} cy={ty} r={flashR} style="stroke" strokeWidth={3} color="#FFFFFF" opacity={flash} />
        </>
    );
}

/** darker variant of a #RRGGBB color for a simple bevel gradient */
function shade(hex: string) {
    const n = parseInt(hex.slice(1), 16);
    const f = (v: number) => Math.round(v * 0.68).toString(16).padStart(2, '0');
    return '#' + f((n >> 16) & 255) + f((n >> 8) & 255) + f(n & 255);
}
