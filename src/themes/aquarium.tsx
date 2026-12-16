import React, { useMemo } from 'react';
import { BlurMask, Circle, Group, LinearGradient, Oval, Path, Rect, Skia, vec } from '@shopify/react-native-skia';
import { SceneCanvas } from './scene-canvas';
import { SharedValue, useDerivedValue } from 'react-native-reanimated';
import { SceneProps } from './types';
import { mulberry32, smoothstep } from './util';

// "Aquarium" (relax): a calm fish tank. From the start every fish is already swimming as a pale
// see-through shadow; one by one, evenly over the time, each fish fills with color. When the last
// one is colored, time is up - so "pale fish left" = "time left". Longer timers get more fish.

const FISH_COLORS = [
    ['#FF8A3D', '#FFD23F'], ['#22E1FF', '#7C5CFF'], ['#FF6FA8', '#FFD2E6'], ['#5CFFB0', '#1F9D5A'],
    ['#FFD23F', '#FF5470'], ['#A78BFA', '#22E1FF'], ['#FF5470', '#FFB547'],
];

interface Fish { cx: number; cy: number; ax: number; ay: number; px: number; py: number; ph: number; size: number; at: number; color: number }

export function AquariumScene({ progress, elapsedMs, width: w, height: h, durationSec }: SceneProps) {
    const minSide = Math.min(w, h);
    const sandY = h * 0.86;
    const top = Math.max(90, h * 0.12);

    const geo = useMemo(() => {
        const rnd = mulberry32(Math.floor(Math.random() * 1e9));
        const n = Math.max(5, Math.min(14, Math.round(durationSec / 8)));
        const lane = (sandY - minSide * 0.08 - top) / n;
        const lanes = Array.from({ length: n }, (_, i) => i).sort(() => rnd() - 0.5);
        const fish: Fish[] = lanes.map((ln, k) => {
            const size = minSide * (0.055 + rnd() * 0.035);
            const ax = w * (0.2 + rnd() * 0.22);
            return {
                cx: w * 0.5 + (rnd() - 0.5) * (w - 2 * ax - size * 2) * 0.8,
                cy: top + (ln + 0.5) * lane,
                ax, ay: lane * (0.25 + rnd() * 0.25),
                px: 5000 + rnd() * 5000, py: 2500 + rnd() * 2500, ph: rnd() * 10,
                size,
                at: (k + 1) / n, // evenly in time; the last at the very end
                color: k % FISH_COLORS.length,
            };
        });
        const weeds = Array.from({ length: Math.max(5, Math.round(w / 70)) }, () => ({
            x: rnd() * w, len: h * (0.12 + rnd() * 0.2), ph: rnd() * 10, c: rnd() < 0.5 ? '#2F9E5B' : '#4CC46F',
        }));
        const pebbles = Array.from({ length: 26 }, () => ({ x: rnd() * w, y: sandY + rnd() * (h - sandY), r: minSide * (0.006 + rnd() * 0.012) }));
        const bubbles = Array.from({ length: 14 }, () => ({ off: rnd() * 6000, speed: 0.05 + rnd() * 0.04, r: 2 + rnd() * 4, wob: rnd() * 10 }));
        const rays = Skia.PathBuilder.Make();
        for (let i = 0; i < 4; i++) {
            const x = w * (0.1 + i * 0.27 + rnd() * 0.05);
            rays.moveTo(x, 0);
            rays.lineTo(x + w * 0.09, 0);
            rays.lineTo(x + w * 0.2, sandY);
            rays.lineTo(x + w * 0.05, sandY);
            rays.close();
        }
        return { fish, weeds, pebbles, bubbles, rays: rays.build() };
    }, [w, h, sandY, top, minSide, durationSec]);

    const { weeds, bubbles } = geo;
    const bubbleX = w * 0.86;

    const weedPaths = useDerivedValue(() => {
        const a = Skia.PathBuilder.Make(), b = Skia.PathBuilder.Make();
        const t = elapsedMs.value;
        for (let i = 0; i < weeds.length; i++) {
            const wd = weeds[i];
            const pb = wd.c === '#2F9E5B' ? a : b;
            pb.moveTo(wd.x, sandY + 4);
            const steps = 8;
            for (let k = 1; k <= steps; k++) {
                const f = k / steps;
                pb.lineTo(wd.x + Math.sin(t / 1400 + wd.ph + f * 2) * 12 * f, sandY + 4 - wd.len * f);
            }
        }
        return { a: a.build(), b: b.build() };
    });
    const weedA = useDerivedValue(() => weedPaths.value.a);
    const weedB = useDerivedValue(() => weedPaths.value.b);

    const bubblePath = useDerivedValue(() => {
        const pb = Skia.PathBuilder.Make();
        const t = elapsedMs.value;
        const rise = sandY - top * 0.3;
        for (let i = 0; i < bubbles.length; i++) {
            const bb = bubbles[i];
            const y = sandY - ((t * bb.speed + bb.off) % rise);
            pb.addCircle(bubbleX + Math.sin(t / 400 + bb.wob) * 6, y, bb.r);
        }
        return pb.build();
    });

    return (
        <SceneCanvas style={{ width: w, height: h }}>
            <Rect x={0} y={0} width={w} height={h}>
                <LinearGradient start={vec(0, 0)} end={vec(0, h)} colors={['#0E5C8C', '#0A3A66', '#06213F']} />
            </Rect>
            <Path path={geo.rays} color="#BFEFFF" opacity={0.06} />
            <Rect x={0} y={sandY} width={w} height={h - sandY}>
                <LinearGradient start={vec(0, sandY)} end={vec(0, h)} colors={['#E3C98F', '#B9975E']} />
            </Rect>
            {geo.pebbles.map((p, i) => <Circle key={i} cx={p.x} cy={p.y} r={p.r} color={i % 3 ? '#8C7350' : '#A9B4C2'} />)}
            <Path path={weedA} style="stroke" strokeWidth={minSide * 0.018} color="#2F9E5B" strokeCap="round" strokeJoin="round" />

            {/* bubbler */}
            <Rect x={bubbleX - minSide * 0.03} y={sandY - minSide * 0.02} width={minSide * 0.06} height={minSide * 0.03} color="#46536A" />
            <Path path={bubblePath} style="stroke" strokeWidth={1.5} color="#DFF6FF" opacity={0.6} />

            {geo.fish.map((f, i) => <FishView key={i} f={f} progress={progress} elapsedMs={elapsedMs} />)}

            <Path path={weedB} style="stroke" strokeWidth={minSide * 0.022} color="#4CC46F" strokeCap="round" strokeJoin="round" />
            {/* glass edge highlight */}
            <Rect x={0} y={0} width={w} height={h} style="stroke" strokeWidth={6} color="#BFEFFF" opacity={0.15} />
        </SceneCanvas>
    );
}

function FishView({ f, progress, elapsedMs }: { f: Fish; progress: SharedValue<number>; elapsedMs: SharedValue<number> }) {
    const s = f.size;
    const [c1, c2] = FISH_COLORS[f.color];
    const transform = useDerivedValue(() => {
        const t = elapsedMs.value;
        const a = t / f.px + f.ph;
        const x = f.cx + Math.sin(a) * f.ax;
        const y = f.cy + Math.sin(t / f.py + f.ph * 2) * f.ay;
        // face the way it swims; squish through the turn instead of flipping instantly
        const dir = Math.max(-1, Math.min(1, Math.cos(a) * 5));
        return [{ translateX: x }, { translateY: y }, { scaleX: Math.abs(dir) < 0.15 ? (dir < 0 ? -0.15 : 0.15) : dir }];
    });
    const color = useDerivedValue(() => smoothstep(f.at - 0.02, f.at, progress.value));
    const ghost = useDerivedValue(() => 0.3 * (1 - color.value));
    const pop = useDerivedValue(() => {
        const k = (progress.value - f.at) / 0.015;
        return k > 0 && k < 1 ? 1 - k : 0;
    });
    const popR = useDerivedValue(() => s * (1 + (1 - pop.value) * 1.5));
    const tailPath = useDerivedValue(() => {
        const wag = Math.sin(elapsedMs.value / 180 + f.ph) * s * 0.18;
        const b = Skia.PathBuilder.Make();
        b.moveTo(-s * 0.75, 0);
        b.lineTo(-s * 1.25, -s * 0.45 + wag);
        b.lineTo(-s * 1.15, wag);
        b.lineTo(-s * 1.25, s * 0.45 + wag);
        b.close();
        return b.build();
    });
    return (
        <Group transform={transform}>
            {/* pale shadow (waiting) */}
            <Group opacity={ghost}>
                <Path path={tailPath} color="#DDEBFF" />
                <Oval x={-s * 0.85} y={-s * 0.5} width={s * 1.7} height={s} color="#DDEBFF" />
            </Group>
            {/* colored fish */}
            <Group opacity={color}>
                <Path path={tailPath} color={c2} />
                <Oval x={-s * 0.85} y={-s * 0.5} width={s * 1.7} height={s}>
                    <LinearGradient start={vec(0, -s * 0.5)} end={vec(0, s * 0.5)} colors={[c1, c2]} />
                </Oval>
                <Path path={`M ${-s * 0.1} ${-s * 0.48} Q ${s * 0.05} ${-s * 0.1} ${-s * 0.1} ${s * 0.48}`} style="stroke" strokeWidth={s * 0.1} color="#FFFFFF" opacity={0.5} />
                <Circle cx={s * 0.45} cy={-s * 0.1} r={s * 0.13} color="#FFFFFF" />
                <Circle cx={s * 0.49} cy={-s * 0.1} r={s * 0.07} color="#14142A" />
            </Group>
            <Circle cx={0} cy={0} r={popR} style="stroke" strokeWidth={2} color="#FFFFFF" opacity={pop}>
                <BlurMask blur={2} style="solid" />
            </Circle>
        </Group>
    );
}
