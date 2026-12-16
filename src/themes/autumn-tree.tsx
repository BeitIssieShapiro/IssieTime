import React, { useMemo } from 'react';
import { BlurMask, Circle, LinearGradient, Path, Rect, Skia, vec } from '@shopify/react-native-skia';
import { SceneCanvas } from './scene-canvas';
import { useDerivedValue } from 'react-native-reanimated';
import { SceneProps } from './types';
import { mulberry32 } from './util';

// "Autumn Tree" (relax): leaves let go one at a time, drift down and settle on the ground. When the
// tree is bare, time is up. Every leaf's fall moment is fixed in *progress* terms, so the tree is
// always exactly as bare as the time says.

const LEAF_COLORS = ['#F08A3C', '#D9483B', '#F2C14E'];
const BARK = '#3B2418';

interface Leaf { x: number; y: number; angle: number; size: number; color: number; fallAt: number; drift: number; groundY: number; groundAngle: number; phase: number }

export function AutumnTreeScene({ progress, elapsedMs, width: w, height: h, durationSec }: SceneProps) {
    const groundY = h * 0.84;
    const cx = w / 2;

    const geo = useMemo(() => {
        const rnd = mulberry32(23);
        const trunkLen = Math.min(h * 0.22, w * 0.3);
        const depthMax = 6;
        const byDepth: ReturnType<typeof Skia.PathBuilder.Make>[] = Array.from({ length: depthMax + 1 }, () => Skia.PathBuilder.Make());
        const tips: { x: number; y: number; len: number }[] = [];

        const branch = (x: number, y: number, ang: number, len: number, depth: number) => {
            const ex = x + Math.cos(ang) * len;
            const ey = y + Math.sin(ang) * len;
            // slight curve for a natural look
            const bend = (rnd() - 0.5) * len * 0.25;
            byDepth[depth].moveTo(x, y);
            byDepth[depth].quadTo((x + ex) / 2 + bend, (y + ey) / 2, ex, ey);
            if (depth >= 3) tips.push({ x: ex, y: ey, len });
            if (depth === depthMax) return;
            const n = depth < 2 ? 2 : rnd() < 0.35 ? 3 : 2;
            for (let i = 0; i < n; i++) {
                const spread = (0.35 + rnd() * 0.35) * (i === 0 ? -1 : i === 1 ? 1 : rnd() - 0.5);
                branch(ex, ey, ang + spread, len * (0.7 + rnd() * 0.12), depth + 1);
            }
        };
        branch(cx, groundY, -Math.PI / 2, trunkLen, 0);

        // leaves around the outer branches; more leaves for longer timers
        const count = Math.max(45, Math.min(160, Math.round(durationSec * 2)));
        const leafSize = Math.max(9, Math.min(w, h) * 0.022);
        const fallSpanMs = Math.min(4500, durationSec * 1000 * 0.25);
        const fallSpan = fallSpanMs / (durationSec * 1000);
        const times = Array.from({ length: count }, () => rnd()).sort((a, b) => a - b);
        const tLast = times[times.length - 1] || 1;
        const leaves: Leaf[] = [];
        for (let i = 0; i < count; i++) {
            const tip = tips[Math.floor(rnd() * tips.length)];
            const r = tip.len * (0.2 + rnd() * 0.9);
            const a = rnd() * Math.PI * 2;
            leaves.push({
                x: tip.x + Math.cos(a) * r,
                y: tip.y + Math.sin(a) * r * 0.8,
                angle: rnd() * Math.PI * 2,
                size: leafSize * (0.8 + rnd() * 0.5),
                color: Math.floor(rnd() * LEAF_COLORS.length),
                // scale so the last leaf lands just before the end
                fallAt: 0.01 + (times[i] / tLast) * (0.99 - fallSpan - 0.01),
                drift: (rnd() - 0.4) * w * 0.18,
                groundY: groundY + rnd() * h * 0.06 - h * 0.005,
                groundAngle: (rnd() - 0.5) * 1.2,
                phase: rnd() * 10,
            });
        }
        // shuffle so leaves don't fall in branch order
        for (let i = leaves.length - 1; i > 0; i--) {
            const j = Math.floor(rnd() * (i + 1));
            const tmp = leaves[i].fallAt; leaves[i].fallAt = leaves[j].fallAt; leaves[j].fallAt = tmp;
        }
        const hill = Skia.PathBuilder.Make();
        hill.moveTo(0, groundY + h * 0.02);
        hill.quadTo(w / 2, groundY - h * 0.05, w, groundY + h * 0.02);
        hill.lineTo(w, h);
        hill.lineTo(0, h);
        hill.close();
        return {
            branches: byDepth.map(b => b.build()),
            widths: byDepth.map((_, d) => Math.max(1.2, trunkLen * 0.13 * Math.pow(0.62, d))),
            leaves, fallSpanMs, hill: hill.build(),
        };
    }, [w, h, cx, groundY, durationSec]);

    const durationMs = durationSec * 1000;
    const { leaves, fallSpanMs } = geo;

    const leafPaths = useDerivedValue(() => {
        const paths = [Skia.PathBuilder.Make(), Skia.PathBuilder.Make(), Skia.PathBuilder.Make()];
        const p = progress.value;
        const t = elapsedMs.value;
        for (let i = 0; i < leaves.length; i++) {
            const L = leaves[i];
            const dt = (p - L.fallAt) * durationMs;
            let x = L.x, y = L.y, a = L.angle;
            if (dt < 0) {
                a += Math.sin(t / 700 + L.phase) * 0.15; // flutter on the branch
            } else if (dt < fallSpanMs) {
                const k = dt / fallSpanMs;
                y = L.y + (L.groundY - L.y) * k;
                x = L.x + L.drift * k + Math.sin(dt / 420 + L.phase) * 22 * (1 - k * 0.5);
                a = L.angle + dt / 260;
            } else {
                x = L.x + L.drift;
                y = L.groundY;
                a = L.groundAngle;
            }
            // leaf: pointed oval along angle a
            const s = L.size;
            const ca = Math.cos(a), sa = Math.sin(a);
            const tipX = x + ca * s, tipY = y + sa * s;
            const baseX = x - ca * s, baseY = y - sa * s;
            const px = -sa * s * 0.75, py = ca * s * 0.75;
            const b = paths[L.color];
            b.moveTo(baseX, baseY);
            b.quadTo(x + px, y + py, tipX, tipY);
            b.quadTo(x - px, y - py, baseX, baseY);
            b.close();
        }
        return paths.map(pb => pb.build());
    });
    const leaf0 = useDerivedValue(() => leafPaths.value[0]);
    const leaf1 = useDerivedValue(() => leafPaths.value[1]);
    const leaf2 = useDerivedValue(() => leafPaths.value[2]);

    return (
        <SceneCanvas style={{ width: w, height: h }}>
            <Rect x={0} y={0} width={w} height={h}>
                <LinearGradient start={vec(0, 0)} end={vec(0, h)} colors={['#1E2A4A', '#5B4B7A', '#E79A6B']} />
            </Rect>
            <Circle cx={w * 0.78} cy={groundY - h * 0.1} r={Math.min(w, h) * 0.12} color="#FFD59A" opacity={0.55}>
                <BlurMask blur={30} style="normal" />
            </Circle>
            <Circle cx={w * 0.78} cy={groundY - h * 0.1} r={Math.min(w, h) * 0.07} color="#FFE7B8" opacity={0.9} />
            <Path path={geo.hill}>
                <LinearGradient start={vec(0, groundY - h * 0.05)} end={vec(0, h)} colors={['#3E4A35', '#1F271C']} />
            </Path>
            {geo.branches.map((b, d) => (
                <Path key={d} path={b} style="stroke" strokeWidth={geo.widths[d]} color={BARK} strokeCap="round" />
            ))}
            <Path path={leaf0} color={LEAF_COLORS[0]} />
            <Path path={leaf1} color={LEAF_COLORS[1]} />
            <Path path={leaf2} color={LEAF_COLORS[2]} />
        </SceneCanvas>
    );
}
