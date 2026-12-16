import React, { useMemo } from 'react';
import { BlurMask, Circle, Group, LinearGradient, Path, Rect, Skia, SkPath, vec } from '@shopify/react-native-skia';
import { SceneCanvas } from './scene-canvas';
import { interpolateColor, SharedValue, useDerivedValue } from 'react-native-reanimated';
import { SceneProps } from './types';
import { clamp01, lerp, mulberry32, smoothstep } from './util';

// "Seed to Tree" (relax): a seed in the soil sprouts, roots spread below, a stem pushes up and grows
// into a full tree - branches, leaves, then blossoms - and when time is up the tree carries fruit.
// Every branch has a fixed growth window in *progress*, so the tree is always as grown as the time says.
// A faint "ghost" of the full-grown tree (with its fruit) is there from the start: the child sees the
// goal and watches the real tree fill it in.

const BARK = '#5A3A26';
const ROOT = '#C9A27A';
const LEAVES = ['#5DBB63', '#3E9B4F'];
const BLOSSOM = '#FFC2D9';
const FRUIT = '#FF5A4E';
const DEPTH_MAX = 6;

interface Seg { x0: number; y0: number; cx: number; cy: number; x1: number; y1: number; depth: number; a: number; b: number }
interface Leaf { x: number; y: number; angle: number; size: number; at: number; color: number; ph: number }
interface Bud { x: number; y: number; bloomAt: number; fruit: boolean; fruitAt: number }

/** draws the part 0..g of a quadratic curve (de Casteljau split) */
function partialQuad(b: ReturnType<typeof Skia.PathBuilder.Make>, s: Seg, g: number) {
    'worklet';
    const c1x = s.x0 + (s.cx - s.x0) * g, c1y = s.y0 + (s.cy - s.y0) * g;
    const c2x = s.cx + (s.x1 - s.cx) * g, c2y = s.cy + (s.y1 - s.cy) * g;
    b.moveTo(s.x0, s.y0);
    b.quadTo(c1x, c1y, c1x + (c2x - c1x) * g, c1y + (c2y - c1y) * g);
}

export function SeedTreeScene({ progress, elapsedMs, width: w, height: h, durationSec }: SceneProps) {
    const gy = h * 0.72; // ground line
    const cx = w / 2;
    const seedY = gy + (h - gy) * 0.3;
    const minSide = Math.min(w, h);

    const geo = useMemo(() => {
        const rnd = mulberry32(41);
        const trunkLen = Math.min(h * 0.15, w * 0.24);
        const segs: Seg[] = [];
        const tips: { x: number; y: number; a: number; len: number; depth: number; end: number }[] = [];

        // sprout from the seed up to the surface
        segs.push({ x0: cx, y0: seedY, cx: cx + 4, cy: (seedY + gy) / 2, x1: cx, y1: gy, depth: 0, a: 0.015, b: 0.06 });

        const branch = (x: number, y: number, ang: number, len: number, depth: number, a0: number) => {
            const ex = x + Math.cos(ang) * len, ey = y + Math.sin(ang) * len;
            const bend = (rnd() - 0.5) * len * 0.25;
            const span = 0.14 - depth * 0.008;
            const a = a0 + rnd() * 0.02;
            const b = Math.min(0.86, a + span);
            segs.push({ x0: x, y0: y, cx: (x + ex) / 2 + bend, cy: (y + ey) / 2, x1: ex, y1: ey, depth, a, b });
            if (depth >= 3) tips.push({ x: ex, y: ey, a: ang, len, depth, end: b });
            if (depth === DEPTH_MAX) return;
            const n = depth < 2 ? 2 : rnd() < 0.3 ? 3 : 2;
            for (let i = 0; i < n; i++) {
                const spread = (0.32 + rnd() * 0.35) * (i === 0 ? -1 : i === 1 ? 1 : rnd() - 0.5);
                // a child starts growing when its parent is ~70% grown
                branch(ex, ey, ang + spread, len * (0.7 + rnd() * 0.1), depth + 1, a + (b - a) * 0.7);
            }
        };
        branch(cx, gy, -Math.PI / 2 + 0.03, trunkLen, 0, 0.055);

        // roots: a small downward tree, growing during the first half
        const roots: Seg[] = [];
        const root = (x: number, y: number, ang: number, len: number, depth: number, a0: number) => {
            const ex = x + Math.cos(ang) * len, ey = Math.min(h - 6, y + Math.sin(ang) * len);
            const a = a0, b = a0 + 0.12;
            roots.push({ x0: x, y0: y, cx: (x + ex) / 2 + (rnd() - 0.5) * len * 0.4, cy: (y + ey) / 2, x1: ex, y1: ey, depth, a, b });
            if (depth === 3) return;
            for (let i = 0; i < 2; i++) root(ex, ey, ang + (i ? 1 : -1) * (0.35 + rnd() * 0.4), len * 0.7, depth + 1, a + 0.08);
        };
        const rootLen = (h - seedY) * 0.38;
        root(cx, seedY, Math.PI / 2 - 0.5, rootLen, 0, 0.03);
        root(cx, seedY, Math.PI / 2 + 0.5, rootLen, 0, 0.04);

        // leaves: clusters at tips, each pops out right after its twig is grown; more for longer timers
        const leafSize = Math.max(7, minSide * 0.02);
        const perTip = durationSec > 40 ? 4 : 3;
        const leaves: Leaf[] = [];
        for (const t of tips) {
            for (let k = 0; k < perTip; k++) {
                const r = t.len * (0.1 + rnd() * 0.8);
                const a = rnd() * Math.PI * 2;
                leaves.push({
                    x: t.x + Math.cos(a) * r, y: t.y + Math.sin(a) * r * 0.8,
                    angle: rnd() * Math.PI * 2, size: leafSize * (0.8 + rnd() * 0.5),
                    at: Math.min(0.9, t.end + rnd() * 0.05), color: rnd() < 0.5 ? 0 : 1, ph: rnd() * 10,
                });
            }
        }
        // blossoms on the outermost twigs, some of which become fruit at the very end
        const buds: Bud[] = tips.filter(t => t.depth === DEPTH_MAX && rnd() < 0.55).map(t => ({
            x: t.x, y: t.y,
            bloomAt: 0.8 + rnd() * 0.1,
            fruit: rnd() < 0.6,
            fruitAt: 0.92 + rnd() * 0.05,
        }));

        const byDepth = (list: Seg[]) => Array.from({ length: DEPTH_MAX + 1 }, (_, d) => list.filter(s => s.depth === d));
        return {
            segsByDepth: byDepth(segs),
            widths: Array.from({ length: DEPTH_MAX + 1 }, (_, d) => Math.max(1.4, trunkLen * 0.14 * Math.pow(0.63, d))),
            // the trunk thickens as the tree grows (each depth from when it starts until the end)
            widthStart: Array.from({ length: DEPTH_MAX + 1 }, (_, d) => 0.06 + d * 0.1),
            roots, leaves, buds,
            ghost: (() => {
                const br = Skia.PathBuilder.Make();
                segs.forEach(sg => { br.moveTo(sg.x0, sg.y0); br.quadTo(sg.cx, sg.cy, sg.x1, sg.y1); });
                const lv = Skia.PathBuilder.Make();
                leaves.forEach(l => lv.addCircle(l.x, l.y, l.size * 0.9));
                const fr = Skia.PathBuilder.Make();
                const fr0 = Math.max(4, minSide * 0.013) * 1.3;
                buds.filter(bd => bd.fruit).forEach(bd => fr.addCircle(bd.x, bd.y + fr0 * 0.46, fr0));
                return { branches: br.build(), leaves: lv.build(), fruit: fr.build() };
            })(),
        };
    }, [w, h, cx, gy, seedY, minSide, durationSec]);

    const { segsByDepth, roots, leaves, buds } = geo;

    const branchPaths = useDerivedValue(() => {
        const p = progress.value;
        return segsByDepth.map(list => {
            const b = Skia.PathBuilder.Make();
            for (let i = 0; i < list.length; i++) {
                const s = list[i];
                const g = clamp01((p - s.a) / (s.b - s.a));
                if (g > 0) partialQuad(b, s, g);
            }
            return b.build();
        });
    });
    const rootPath = useDerivedValue(() => {
        const p = progress.value;
        const b = Skia.PathBuilder.Make();
        for (let i = 0; i < roots.length; i++) {
            const s = roots[i];
            const g = clamp01((p - s.a) / (s.b - s.a));
            if (g > 0) partialQuad(b, s, g);
        }
        return b.build();
    });

    const leafPaths = useDerivedValue(() => {
        const out = [Skia.PathBuilder.Make(), Skia.PathBuilder.Make()];
        const p = progress.value, t = elapsedMs.value;
        for (let i = 0; i < leaves.length; i++) {
            const L = leaves[i];
            const k = smoothstep(L.at, L.at + 0.035, p);
            if (k <= 0) continue;
            const a = L.angle + Math.sin(t / 900 + L.ph) * 0.18;
            const s = L.size * k;
            const ca = Math.cos(a), sa = Math.sin(a);
            const px = -sa * s * 0.6, py = ca * s * 0.6;
            const b = out[L.color];
            b.moveTo(L.x - ca * s, L.y - sa * s);
            b.quadTo(L.x + px, L.y + py, L.x + ca * s, L.y + sa * s);
            b.quadTo(L.x - px, L.y - py, L.x - ca * s, L.y - sa * s);
            b.close();
        }
        return out.map(b => b.build());
    });

    const budPaths = useDerivedValue(() => {
        const bloom = Skia.PathBuilder.Make();
        const centers = Skia.PathBuilder.Make();
        const fruit = Skia.PathBuilder.Make();
        const p = progress.value;
        const r = Math.max(4, minSide * 0.013);
        for (let i = 0; i < buds.length; i++) {
            const B = buds[i];
            const open = smoothstep(B.bloomAt, B.bloomAt + 0.04, p);
            if (open <= 0) continue;
            const ripe = B.fruit ? smoothstep(B.fruitAt, B.fruitAt + 0.03, p) : 0;
            const petals = open * (1 - ripe);
            if (petals > 0.02) {
                for (let k = 0; k < 5; k++) {
                    const a = (k * Math.PI * 2) / 5 + i;
                    bloom.addCircle(B.x + Math.cos(a) * r * petals, B.y + Math.sin(a) * r * petals, r * 0.75 * petals);
                }
                centers.addCircle(B.x, B.y, r * 0.45 * petals);
            }
            if (ripe > 0) fruit.addCircle(B.x, B.y + r * 0.6 * ripe, r * 1.3 * ripe);
        }
        return { bloom: bloom.build(), centers: centers.build(), fruit: fruit.build() };
    });
    const bloomPath = useDerivedValue(() => budPaths.value.bloom);
    const centerPath = useDerivedValue(() => budPaths.value.centers);
    const fruitPath = useDerivedValue(() => budPaths.value.fruit);

    const skyColors = useDerivedValue(() => {
        const p = progress.value;
        return [
            interpolateColor(p, [0, 1], ['#1C2D5A', '#3A7BD5']),
            interpolateColor(p, [0, 1], ['#E58A6B', '#A8DBFF']),
        ];
    });
    const sunY = useDerivedValue(() => lerp(gy + minSide * 0.02, h * 0.16, smoothstep(0, 0.85, progress.value)));
    const seedOpacity = useDerivedValue(() => 1 - 0.6 * smoothstep(0.02, 0.2, progress.value));

    // a butterfly that visits once there are leaves
    const flyT = useDerivedValue(() => {
        const t = elapsedMs.value;
        const x = cx + Math.sin(t / 2300) * w * 0.32;
        const y = gy - h * 0.28 + Math.sin(t / 1300) * h * 0.1;
        return [{ translateX: x }, { translateY: y }, { scaleX: Math.cos(t / 2300) >= 0 ? 1 : -1 }];
    });
    const wing = useDerivedValue(() => 0.35 + 0.65 * Math.abs(Math.sin(elapsedMs.value / 120)));
    const wingT = useDerivedValue(() => [{ scaleY: wing.value }]);
    const flyOpacity = useDerivedValue(() => smoothstep(0.45, 0.55, progress.value));
    const bf = Math.max(8, minSide * 0.022);

    return (
        <SceneCanvas style={{ width: w, height: h }}>
            <Rect x={0} y={0} width={w} height={gy}>
                <LinearGradient start={vec(0, 0)} end={vec(0, gy)} colors={skyColors} />
            </Rect>
            <Circle cx={w * 0.8} cy={sunY} r={minSide * 0.12} color="#FFE7A0" opacity={0.5}>
                <BlurMask blur={30} style="normal" />
            </Circle>
            <Circle cx={w * 0.8} cy={sunY} r={minSide * 0.06} color="#FFF4C8" />

            {/* soil cut-away */}
            <Rect x={0} y={gy} width={w} height={h - gy}>
                <LinearGradient start={vec(0, gy)} end={vec(0, h)} colors={['#6B4A32', '#3B2616']} />
            </Rect>
            <Rect x={0} y={gy - 3} width={w} height={8} color="#4FA85A" />
            <Path path={rootPath} style="stroke" strokeWidth={2} color={ROOT} strokeCap="round" opacity={0.85} />
            <Group opacity={seedOpacity}>
                <Circle cx={cx} cy={seedY} r={minSide * 0.028} color="#C68A4E" />
                <Circle cx={cx - minSide * 0.008} cy={seedY - minSide * 0.008} r={minSide * 0.01} color="#E4B07A" />
            </Group>

            {/* ghost of the grown tree = the goal */}
            <Path path={geo.ghost.leaves} color="#FFFFFF" opacity={0.07} />
            <Path path={geo.ghost.branches} style="stroke" strokeWidth={2} color="#FFFFFF" opacity={0.16} strokeCap="round" />
            <Path path={geo.ghost.fruit} style="stroke" strokeWidth={1.5} color="#FFFFFF" opacity={0.3} />

            {segsByDepth.map((_, d) => (
                <Branch key={d} d={d} paths={branchPaths} progress={progress} width={geo.widths[d]} from={geo.widthStart[d]} />
            ))}

            <LeafLayer paths={leafPaths} index={1} />
            <LeafLayer paths={leafPaths} index={0} />
            <Path path={bloomPath} color={BLOSSOM} />
            <Path path={centerPath} color="#FFD23F" />
            <Path path={fruitPath} color={FRUIT}>
                <BlurMask blur={2} style="solid" />
            </Path>

            <Group transform={flyT} opacity={flyOpacity}>
                <Group transform={wingT}>
                    <Circle cx={-bf * 0.55} cy={-bf * 0.4} r={bf * 0.6} color="#FFB547" />
                    <Circle cx={bf * 0.55} cy={-bf * 0.4} r={bf * 0.6} color="#FFB547" />
                    <Circle cx={-bf * 0.4} cy={bf * 0.35} r={bf * 0.4} color="#FF6FA8" />
                    <Circle cx={bf * 0.4} cy={bf * 0.35} r={bf * 0.4} color="#FF6FA8" />
                </Group>
                <Rect x={-bf * 0.08} y={-bf * 0.7} width={bf * 0.16} height={bf * 1.3} color="#2A1E2E" />
            </Group>
        </SceneCanvas>
    );
}

function Branch({ d, paths, progress, width, from }: { d: number; paths: SharedValue<SkPath[]>; progress: SharedValue<number>; width: number; from: number }) {
    const path = useDerivedValue(() => paths.value[d]);
    const strokeWidth = useDerivedValue(() => width * lerp(0.35, 1, smoothstep(from, 1, progress.value)));
    return <Path path={path} style="stroke" strokeWidth={strokeWidth} color={BARK} strokeCap="round" />;
}

function LeafLayer({ paths, index }: { paths: SharedValue<SkPath[]>; index: number }) {
    const path = useDerivedValue(() => paths.value[index]);
    return <Path path={path} color={LEAVES[index]} />;
}
