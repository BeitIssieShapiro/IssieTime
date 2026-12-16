import React, { useMemo } from 'react';
import { BlurMask, Circle, Group, LinearGradient, Path, Rect, RoundedRect, Skia, SweepGradient, vec } from '@shopify/react-native-skia';
import { SceneCanvas } from './scene-canvas';
import { useDerivedValue, useSharedValue } from 'react-native-reanimated';
import { SceneProps } from './types';
import { mulberry32 } from './util';

// "Neon Chomper": an (original) cube-bot hunts energy orbs scattered around the arena and dives
// into the portal exactly when time is up. The layout and the route are random on every run, and
// the route is never drawn ahead of the bot - only a short comet tail behind it - so the child
// can't predict where it goes next. Longer timers get more orbs.

const CYAN = '#22E1FF';
const VIOLET = '#7C5CFF';
const PINK = '#FF4FD8';
const LIME = '#B6FF3B';
const BG_TOP = '#070B1F';
const BG_BOTTOM = '#1B0B3A';

interface Orb { d: number; x: number; y: number; power: boolean }
interface Route {
    /** the route sampled into a polyline: xs/ys + cumulative length ls */
    xs: number[];
    ys: number[];
    ls: number[];
    total: number;
    orbs: Orb[];
    end: { x: number; y: number };
    path: ReturnType<typeof buildPath>;
}

function buildPath(xs: number[], ys: number[]) {
    const b = Skia.PathBuilder.Make();
    b.moveTo(xs[0], ys[0]);
    for (let i = 1; i < xs.length; i++) b.lineTo(xs[i], ys[i]);
    return b.build();
}

function makeRoute(w: number, h: number, durationSec: number, botSize: number, seed: number): Route {
    const rnd = mulberry32(seed);
    const pad = botSize * 0.9;
    const top = Math.max(96, h * 0.1); // keep clear of the top bar (exit / time / pause)
    const minX = pad, maxX = w - pad, minY = top, maxY = h - pad;
    const minDist = botSize * 1.25;

    // scatter: dart throwing with a minimum distance, so orbs don't clump
    const area = (maxX - minX) * (maxY - minY);
    const maxBySpace = Math.floor(area / (minDist * minDist * 2.2));
    const wanted = Math.max(8, Math.min(Math.round(durationSec * 1.3), 80, maxBySpace)) + 2; // + start & portal
    const pts: { x: number; y: number }[] = [];
    for (let tries = 0; pts.length < wanted && tries < wanted * 80; tries++) {
        const p = { x: minX + rnd() * (maxX - minX), y: minY + rnd() * (maxY - minY) };
        if (pts.every(q => (q.x - p.x) ** 2 + (q.y - p.y) ** 2 >= minDist * minDist)) pts.push(p);
    }
    const start = pts.shift()!;
    // portal: far-ish from the start, so the ending isn't obvious from the beginning
    pts.sort((a, b) => ((b.x - start.x) ** 2 + (b.y - start.y) ** 2) - ((a.x - start.x) ** 2 + (a.y - start.y) ** 2));
    const portal = pts.splice(Math.floor(rnd() * Math.min(4, pts.length)), 1)[0] ?? { x: maxX, y: maxY };

    // order: mostly-nearest-neighbour, but sometimes the 2nd/3rd nearest -> unexpected turns
    const order: { x: number; y: number }[] = [];
    let cur = start;
    const left = [...pts];
    while (left.length) {
        left.sort((a, b) => ((a.x - cur.x) ** 2 + (a.y - cur.y) ** 2) - ((b.x - cur.x) ** 2 + (b.y - cur.y) ** 2));
        const r = rnd();
        const pick = r < 0.6 ? 0 : r < 0.88 ? 1 : 2;
        cur = left.splice(Math.min(pick, left.length - 1), 1)[0];
        order.push(cur);
    }

    // waypoints, with random swerves between some orbs
    const clampX = (x: number) => Math.max(minX, Math.min(maxX, x));
    const clampY = (y: number) => Math.max(minY, Math.min(maxY, y));
    const way: { x: number; y: number; orb: boolean }[] = [{ ...start, orb: false }];
    for (const p of [...order, portal]) {
        const prev = way[way.length - 1];
        const dx = p.x - prev.x, dy = p.y - prev.y;
        const len = Math.hypot(dx, dy);
        if (rnd() < 0.4 && len > minDist * 1.5) {
            const side = rnd() < 0.5 ? -1 : 1;
            const off = len * (0.3 + rnd() * 0.45) * side;
            const t = 0.35 + rnd() * 0.3;
            way.push({ x: clampX(prev.x + dx * t - (dy / len) * off), y: clampY(prev.y + dy * t + (dx / len) * off), orb: false });
        }
        way.push({ x: p.x, y: p.y, orb: p !== portal });
    }

    // smooth curve through all waypoints (Catmull-Rom), sampled every ~4px
    const xs: number[] = [], ys: number[] = [], ls: number[] = [];
    const orbs: Orb[] = [];
    let total = 0;
    const push = (x: number, y: number) => {
        x = Math.max(8, Math.min(w - 8, x));
        y = Math.max(8, Math.min(h - 8, y));
        if (xs.length) total += Math.hypot(x - xs[xs.length - 1], y - ys[ys.length - 1]);
        xs.push(x); ys.push(y); ls.push(total);
    };
    push(way[0].x, way[0].y);
    let orbIndex = 0;
    for (let i = 0; i < way.length - 1; i++) {
        const p0 = way[Math.max(0, i - 1)], p1 = way[i], p2 = way[i + 1], p3 = way[Math.min(way.length - 1, i + 2)];
        const n = Math.max(4, Math.ceil(Math.hypot(p2.x - p1.x, p2.y - p1.y) / 4));
        for (let s = 1; s <= n; s++) {
            const t = s / n, t2 = t * t, t3 = t2 * t;
            push(
                0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
                0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
            );
        }
        if (p2.orb) {
            orbs.push({ d: total, x: p2.x, y: p2.y, power: (orbIndex + 1) % 7 === 0 });
            orbIndex++;
        }
    }
    return { xs, ys, ls, total, orbs, end: portal, path: buildPath(xs, ys) };
}

/** point on the route at distance d (binary search over the sampled polyline) */
function routePoint(xs: number[], ys: number[], ls: number[], d: number) {
    'worklet';
    const n = ls.length;
    if (d <= 0) return { x: xs[0], y: ys[0] };
    if (d >= ls[n - 1]) return { x: xs[n - 1], y: ys[n - 1] };
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (ls[mid] <= d) lo = mid; else hi = mid;
    }
    const seg = ls[hi] - ls[lo] || 1;
    const t = (d - ls[lo]) / seg;
    return { x: xs[lo] + (xs[hi] - xs[lo]) * t, y: ys[lo] + (ys[hi] - ys[lo]) * t };
}

export function NeonChomperScene({ progress, elapsedMs, width, height, durationSec }: SceneProps) {
    const botSize = Math.max(36, Math.min(Math.min(width, height) * 0.075, 64));
    const orbR = Math.max(3, Math.min(botSize * 0.16, 9));
    // a fresh layout every time the scene mounts
    const seed = useMemo(() => Math.floor(Math.random() * 1e9), []);
    const route = useMemo(() => makeRoute(width, height, durationSec, botSize, seed), [width, height, durationSec, botSize, seed]);
    const { xs, ys, ls, total, orbs, end } = route;

    const gridPath = useMemo(() => {
        const grid = Skia.PathBuilder.Make();
        const cell = Math.max(28, Math.min(width, height) / 12);
        for (let x = -cell; x <= width + cell; x += cell) {
            grid.moveTo(x, -cell);
            grid.lineTo(x, height + cell);
        }
        for (let y = -cell; y <= height + cell; y += cell) {
            grid.moveTo(-cell, y);
            grid.lineTo(width + cell, y);
        }
        return grid.build();
    }, [width, height]);

    const durationMs = durationSec * 1000;
    const eatAhead = botSize * 0.35;

    // remaining orbs (normal / power) + pop rings for ones just eaten
    const orbPaths = useDerivedValue(() => {
        const dist = progress.value * total;
        const normal = Skia.PathBuilder.Make();
        const power = Skia.PathBuilder.Make();
        const pops = Skia.PathBuilder.Make();
        for (let i = 0; i < orbs.length; i++) {
            const o = orbs[i];
            if (o.d > dist + eatAhead) {
                const twinkle = 1 + 0.12 * Math.sin(elapsedMs.value / 260 + i * 1.7);
                const pulse = o.power ? 1.6 + 0.25 * Math.sin(elapsedMs.value / 180 + i) : twinkle;
                (o.power ? power : normal).addCircle(o.x, o.y, orbR * pulse);
            } else {
                const sinceMs = ((dist + eatAhead - o.d) / total) * durationMs;
                if (sinceMs < 380) {
                    const k = sinceMs / 380;
                    pops.addCircle(o.x, o.y, orbR * (1.2 + k * (o.power ? 5 : 3)));
                }
            }
        }
        return { normal: normal.build(), power: power.build(), pops: pops.build() };
    });
    const normalOrbs = useDerivedValue(() => orbPaths.value.normal);
    const powerOrbs = useDerivedValue(() => orbPaths.value.power);
    const pops = useDerivedValue(() => orbPaths.value.pops);

    // comet tail: only the last stretch of the route behind the bot
    const tailFrac = Math.min(0.5, (botSize * 5) / total);
    const tailStart = useDerivedValue(() => Math.max(0, progress.value - tailFrac));

    // facing: heading from points just behind/ahead (smooth), flipped upright with hysteresis
    const flip = useSharedValue(1);
    const botTransform = useDerivedValue(() => {
        const d = progress.value * total;
        const p = routePoint(xs, ys, ls, d);
        const a = routePoint(xs, ys, ls, d - botSize * 0.6);
        const b = routePoint(xs, ys, ls, d + botSize * 0.6);
        const heading = Math.atan2(b.y - a.y, b.x - a.x);
        const c = Math.cos(heading);
        if (c < -0.35) flip.value = -1;
        else if (c > 0.35) flip.value = 1;
        const bob = progress.value < 1 ? Math.sin(elapsedMs.value / 90) * botSize * 0.04 : 0;
        return [{ translateX: p.x }, { translateY: p.y + bob }, { rotate: heading }, { scaleY: flip.value }];
    });

    // chomping jaw: a wedge cut into the bot's front
    const mouth = useDerivedValue(() => {
        const s = botSize;
        const chomping = progress.value < 1;
        const open = chomping ? 0.12 + 0.88 * Math.abs(Math.sin(elapsedMs.value / 110)) : 0.05;
        const m = Skia.PathBuilder.Make();
        m.moveTo(-s * 0.05, s * 0.06);
        m.lineTo(s * 0.62, s * 0.06 - open * s * 0.42);
        m.lineTo(s * 0.62, s * 0.06 + open * s * 0.42);
        m.close();
        return m.build();
    });

    const gridTransform = useDerivedValue(() => {
        const cell = Math.max(28, Math.min(width, height) / 12);
        const off = (elapsedMs.value / 60) % cell;
        return [{ translateX: -off }, { translateY: off * 0.5 }];
    });

    const portalSpin = useDerivedValue(() => [
        { translateX: end.x }, { translateY: end.y }, { rotate: elapsedMs.value / 400 },
    ]);
    const portalGlow = useDerivedValue(() => 0.35 + 0.65 * progress.value);
    const portalR = botSize * 0.85;
    const bodyClip = useMemo(
        () => Skia.RRectXY(Skia.XYWHRect(-botSize / 2, -botSize / 2, botSize, botSize), botSize * 0.28, botSize * 0.28),
        [botSize],
    );

    return (
        <SceneCanvas style={{ width, height }}>
            <Rect x={0} y={0} width={width} height={height}>
                <LinearGradient start={vec(0, 0)} end={vec(0, height)} colors={[BG_TOP, BG_BOTTOM]} />
            </Rect>
            <Group transform={gridTransform}>
                <Path path={gridPath} style="stroke" strokeWidth={1} color={CYAN} opacity={0.07} />
            </Group>

            {/* portal */}
            <Circle cx={end.x} cy={end.y} r={portalR * 1.3} color={PINK} opacity={portalGlow}>
                <BlurMask blur={18} style="normal" />
            </Circle>
            <Group transform={portalSpin}>
                <Circle cx={0} cy={0} r={portalR} style="stroke" strokeWidth={5}>
                    <SweepGradient c={vec(0, 0)} colors={[PINK, VIOLET, CYAN, PINK]} />
                </Circle>
                <Circle cx={0} cy={0} r={portalR * 0.62} style="stroke" strokeWidth={2} color={CYAN} opacity={0.7} />
            </Group>

            {/* comet tail */}
            <Path path={route.path} start={tailStart} end={progress} style="stroke" strokeWidth={orbR * 2.2} color={CYAN} opacity={0.35} strokeCap="round" strokeJoin="round">
                <BlurMask blur={6} style="normal" />
            </Path>
            <Path path={route.path} start={tailStart} end={progress} style="stroke" strokeWidth={2} color={CYAN} opacity={0.8} strokeCap="round" />

            {/* orbs */}
            <Path path={normalOrbs} color={LIME}>
                <BlurMask blur={6} style="solid" />
            </Path>
            <Path path={powerOrbs} color={PINK}>
                <BlurMask blur={10} style="solid" />
            </Path>
            <Path path={pops} style="stroke" strokeWidth={2} color={LIME} opacity={0.8} />

            {/* the bot */}
            <Group transform={botTransform}>
                <Circle cx={0} cy={0} r={botSize * 0.8} color={CYAN} opacity={0.3}>
                    <BlurMask blur={16} style="normal" />
                </Circle>
                {/* antenna */}
                <Path path={`M ${-botSize * 0.15} ${-botSize * 0.5} L ${-botSize * 0.28} ${-botSize * 0.78}`} style="stroke" strokeWidth={3} color={VIOLET} strokeCap="round" />
                <Circle cx={-botSize * 0.28} cy={-botSize * 0.8} r={botSize * 0.08} color={PINK}>
                    <BlurMask blur={4} style="solid" />
                </Circle>
                <RoundedRect x={-botSize / 2} y={-botSize / 2} width={botSize} height={botSize} r={botSize * 0.28}>
                    <LinearGradient start={vec(-botSize / 2, -botSize / 2)} end={vec(botSize / 2, botSize / 2)} colors={[CYAN, VIOLET]} />
                </RoundedRect>
                {/* visor + eye */}
                <RoundedRect x={-botSize * 0.3} y={-botSize * 0.36} width={botSize * 0.66} height={botSize * 0.22} r={botSize * 0.1} color="#0A0F2C" />
                <Circle cx={botSize * 0.2} cy={-botSize * 0.25} r={botSize * 0.07} color={LIME}>
                    <BlurMask blur={3} style="solid" />
                </Circle>
                <Group clip={bodyClip}>
                    <Path path={mouth} color="#0A0F2C" />
                </Group>
            </Group>
        </SceneCanvas>
    );
}
