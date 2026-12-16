import React, { useMemo } from 'react';
import { BlurMask, Circle, DashPathEffect, Group, LinearGradient, Path, Rect, Skia, vec } from '@shopify/react-native-skia';
import { SceneCanvas } from './scene-canvas';
import { useDerivedValue, useSharedValue } from 'react-native-reanimated';
import { SceneProps } from './types';
import { mulberry32, polylinePoint, sampleCurve, smoothstep } from './util';

// "Mountain Climb" (adventure): a climber walks a zig-zag trail up a big mountain to the summit flag.
// The whole dotted trail and the summit are visible from the start; checkpoint flags stand along it,
// evenly spaced, and each one is raised as the climber passes. The climber walks at a steady pace and
// plants the summit flag exactly when time is up. Longer timers get more switchbacks and checkpoints.

const FLAG = '#FF5470';
const TRAIL = '#FFD23F';

export function MountainClimbScene({ progress, elapsedMs, width: w, height: h, durationSec }: SceneProps) {
    const minSide = Math.min(w, h);
    const top = Math.max(90, h * 0.1);
    const sx = w / 2, sy = top + minSide * 0.12; // summit
    const baseY = h * 0.95;
    const baseHalf = w * 0.62;
    const cs = Math.max(18, minSide * 0.05); // climber size
    const durationMs = durationSec * 1000;

    const geo = useMemo(() => {
        const rnd = mulberry32(11);
        const halfAt = (y: number) => baseHalf * (y - sy) / (baseY - sy);
        const n = Math.max(4, Math.min(10, Math.round(durationSec / 10) + 3));
        const startY = baseY - h * 0.05;
        const pts: { x: number; y: number }[] = [{ x: sx - halfAt(startY) * 0.55, y: startY }];
        for (let i = 1; i < n; i++) {
            const y = startY + (sy + minSide * 0.05 - startY) * (i / n);
            const side = i % 2 ? 1 : -1;
            pts.push({ x: sx + side * Math.min(w * 0.42, halfAt(y) * 0.62), y });
        }
        pts.push({ x: sx, y: sy - 2 });
        const line = sampleCurve(pts, 3);
        const tb = Skia.PathBuilder.Make();
        tb.moveTo(line.xs[0], line.ys[0]);
        for (let i = 1; i < line.xs.length; i++) tb.lineTo(line.xs[i], line.ys[i]);

        // checkpoints evenly along the trail (the last one is the summit)
        const K = Math.max(4, Math.min(10, Math.round(durationSec / 12)));
        const flags = Array.from({ length: K }, (_, k) => {
            const at = (k + 1) / K;
            const q = polylinePoint(line.xs, line.ys, line.ls, at * line.total);
            return { x: q.x, y: q.y, at, summit: k === K - 1 };
        });

        const mountain = Skia.PathBuilder.Make();
        mountain.moveTo(sx - baseHalf, baseY);
        mountain.lineTo(sx - baseHalf * 0.45, baseY - (baseY - sy) * 0.5);
        mountain.lineTo(sx - baseHalf * 0.3, baseY - (baseY - sy) * 0.58);
        mountain.lineTo(sx, sy);
        mountain.lineTo(sx + baseHalf * 0.35, baseY - (baseY - sy) * 0.55);
        mountain.lineTo(sx + baseHalf * 0.5, baseY - (baseY - sy) * 0.45);
        mountain.lineTo(sx + baseHalf, baseY);
        mountain.lineTo(sx + baseHalf, h);
        mountain.lineTo(sx - baseHalf, h);
        mountain.close();
        const snowY = sy + (baseY - sy) * 0.2;
        const snow = Skia.PathBuilder.Make();
        snow.moveTo(sx, sy);
        const sh = halfAt(snowY) * 0.98;
        snow.lineTo(sx + sh, snowY);
        for (let k = 1; k <= 6; k++) snow.lineTo(sx + sh - (k * sh * 2) / 6, snowY + (k % 2 ? 1 : -0.3) * minSide * 0.03);
        snow.close();
        const far = Skia.PathBuilder.Make();
        far.moveTo(0, h);
        far.lineTo(0, h * 0.45);
        far.lineTo(w * 0.18, h * 0.32);
        far.lineTo(w * 0.35, h * 0.5);
        far.lineTo(w * 0.7, h * 0.36);
        far.lineTo(w * 0.88, h * 0.28);
        far.lineTo(w, h * 0.4);
        far.lineTo(w, h);
        far.close();
        const pines = Skia.PathBuilder.Make();
        for (let i = 0; i < 9; i++) {
            const x = rnd() * w, ph = minSide * (0.05 + rnd() * 0.05), by = baseY + rnd() * (h - baseY);
            pines.moveTo(x, by - ph); pines.lineTo(x + ph * 0.3, by); pines.lineTo(x - ph * 0.3, by); pines.close();
        }
        const clouds = Array.from({ length: 4 }, () => ({ x: rnd() * w, y: top * 0.6 + rnd() * h * 0.3, r: minSide * (0.04 + rnd() * 0.03), speed: 0.004 + rnd() * 0.006 }));
        return { line, trail: tb.build(), flags, mountain: mountain.build(), snow: snow.build(), far: far.build(), pines: pines.build(), clouds };
    }, [w, h, sx, sy, baseY, baseHalf, minSide, top, durationSec]);

    const { line, flags, clouds } = geo;
    const { xs, ys, ls, total } = line;
    const raise = Math.min(0.5 / flags.length, 700 / durationMs); // flag-raising time, in progress

    const face = useSharedValue(1);
    const climberT = useDerivedValue(() => {
        const d = progress.value * total;
        const p = polylinePoint(xs, ys, ls, d);
        const a = polylinePoint(xs, ys, ls, d - 6), b = polylinePoint(xs, ys, ls, d + 6);
        if (b.x - a.x > 1) face.value = 1;
        else if (b.x - a.x < -1) face.value = -1;
        return [{ translateX: p.x }, { translateY: p.y }, { scaleX: face.value }];
    });
    // legs/arms swing with the distance walked (so they stop when paused or at the top)
    const limbs = useDerivedValue(() => {
        const walking = progress.value < 1;
        const sw = walking ? Math.sin((progress.value * total) / (cs * 0.22)) * 0.55 : 0;
        const b = Skia.PathBuilder.Make();
        const hipY = -cs * 0.45;
        b.moveTo(0, hipY); b.lineTo(Math.sin(sw) * cs * 0.45, hipY + Math.cos(sw) * cs * 0.45);
        b.moveTo(0, hipY); b.lineTo(Math.sin(-sw) * cs * 0.45, hipY + Math.cos(sw) * cs * 0.45);
        const shY = -cs * 0.9;
        b.moveTo(0, shY); b.lineTo(Math.sin(-sw) * cs * 0.35 + cs * 0.05, shY + cs * 0.35);
        return b.build();
    });
    const pole = useDerivedValue(() => {
        const sw = progress.value < 1 ? Math.sin((progress.value * total) / (cs * 0.22)) * 0.55 : 0;
        const b = Skia.PathBuilder.Make();
        const hx = Math.sin(sw) * cs * 0.35 + cs * 0.1, hy = -cs * 0.55;
        b.moveTo(hx, hy - cs * 0.1);
        b.lineTo(hx + cs * 0.2, 0);
        return b.build();
    });

    const flagPaths = useDerivedValue(() => {
        const p = progress.value, t = elapsedMs.value;
        const poles = Skia.PathBuilder.Make(), down = Skia.PathBuilder.Make(), up = Skia.PathBuilder.Make(), pops = Skia.PathBuilder.Make();
        for (let i = 0; i < flags.length; i++) {
            const f = flags[i];
            const size = f.summit ? cs * 1.6 : cs * 0.9;
            const k = smoothstep(f.at - raise, f.at, p); // 0 = folded at the bottom, 1 = up and waving
            poles.moveTo(f.x, f.y);
            poles.lineTo(f.x, f.y - size * 1.5);
            const fy = f.y - size * 0.45 - k * size * 1.0;
            const wave = k * Math.sin(t / 220 + i) * size * 0.08;
            const b = k > 0.5 ? up : down;
            b.moveTo(f.x, fy);
            b.lineTo(f.x + size * (0.4 + 0.5 * k), fy + size * 0.22 + wave);
            b.lineTo(f.x, fy + size * 0.45);
            b.close();
            const since = (p - f.at) * durationMs;
            if (since >= 0 && since < 500) pops.addCircle(f.x, f.y - size * 1.3, size * (0.3 + (since / 500) * 1.2));
        }
        return { poles: poles.build(), down: down.build(), up: up.build(), pops: pops.build() };
    });
    const flagPoles = useDerivedValue(() => flagPaths.value.poles);
    const flagsDown = useDerivedValue(() => flagPaths.value.down);
    const flagsUp = useDerivedValue(() => flagPaths.value.up);
    const flagPops = useDerivedValue(() => flagPaths.value.pops);

    const cloudPath = useDerivedValue(() => {
        const b = Skia.PathBuilder.Make();
        const t = elapsedMs.value;
        for (let i = 0; i < clouds.length; i++) {
            const c = clouds[i];
            const x = ((c.x + t * c.speed) % (w + 200)) - 100;
            b.addCircle(x, c.y, c.r);
            b.addCircle(x + c.r, c.y + c.r * 0.2, c.r * 0.8);
            b.addCircle(x - c.r, c.y + c.r * 0.25, c.r * 0.7);
        }
        return b.build();
    });
    const summitGlow = useDerivedValue(() => 0.25 + 0.5 * smoothstep(0.9, 1, progress.value) + 0.1 * Math.sin(elapsedMs.value / 400));

    return (
        <SceneCanvas style={{ width: w, height: h }}>
            <Rect x={0} y={0} width={w} height={h}>
                <LinearGradient start={vec(0, 0)} end={vec(0, h)} colors={['#1E3A8A', '#4F86D9', '#F6C9A0']} />
            </Rect>
            <Path path={geo.far} color="#6B84B8" opacity={0.7} />
            <Path path={cloudPath} color="#FFFFFF" opacity={0.7} />
            <Path path={geo.mountain}>
                <LinearGradient start={vec(0, sy)} end={vec(0, h)} colors={['#7D8BAA', '#4A5675', '#2E3A4F']} />
            </Path>
            <Path path={geo.snow} color="#F3F7FF" />
            <Circle cx={sx} cy={sy - cs} r={cs * 2.2} color="#FFE7A0" opacity={summitGlow}>
                <BlurMask blur={24} style="normal" />
            </Circle>
            <Path path={geo.pines} color="#1E3B2C" />

            {/* trail: dotted all the way to the summit, solid where walked */}
            <Path path={geo.trail} style="stroke" strokeWidth={3} color="#FFFFFF" opacity={0.6} strokeCap="round">
                <DashPathEffect intervals={[2, 9]} />
            </Path>
            <Path path={geo.trail} start={0} end={progress} style="stroke" strokeWidth={4} color={TRAIL} strokeCap="round" strokeJoin="round" />

            {/* checkpoint flags */}
            <Path path={flagPoles} style="stroke" strokeWidth={2.5} color="#E9ECF5" strokeCap="round" />
            <Path path={flagsDown} color="#9AA3C0" />
            <Path path={flagsUp} color={FLAG} />
            <Path path={flagPops} style="stroke" strokeWidth={2} color={TRAIL} opacity={0.8} />

            {/* climber */}
            <Group transform={climberT}>
                <Path path={limbs} style="stroke" strokeWidth={cs * 0.14} color="#2B2F6B" strokeCap="round" />
                <Rect x={-cs * 0.42} y={-cs * 0.95} width={cs * 0.3} height={cs * 0.45} color="#C2410C" />
                <Rect x={-cs * 0.16} y={-cs * 1.0} width={cs * 0.34} height={cs * 0.58} color="#22E1FF" />
                <Circle cx={0} cy={-cs * 1.2} r={cs * 0.2} color="#F2B48C" />
                <Rect x={-cs * 0.22} y={-cs * 1.42} width={cs * 0.44} height={cs * 0.12} color={FLAG} />
                <Path path={pole} style="stroke" strokeWidth={cs * 0.06} color="#E9ECF5" strokeCap="round" />
            </Group>
        </SceneCanvas>
    );
}
