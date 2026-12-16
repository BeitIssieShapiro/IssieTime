import React, { useMemo } from 'react';
import { BlurMask, Circle, Group, LinearGradient, Path, Rect, Skia, vec } from '@shopify/react-native-skia';
import { SceneCanvas } from './scene-canvas';
import { useDerivedValue } from 'react-native-reanimated';
import { SceneProps } from './types';
import { clamp01, lerp, mulberry32, smoothstep } from './util';

// "Star Blaster" (adventure): a formation of space rocks hangs over a little starfighter. One by one,
// evenly over the time, the ship glides under a rock and blasts it into sparkles. The whole formation
// is visible from the start, and the big golden crystal in the middle goes last - exactly when time is
// up - so "rocks left" = "time left". The order is random, so each next target is a surprise.
// Longer timers get more rocks.

const SHIP = '#22E1FF';
const SHIP2 = '#7C5CFF';
const LASER = '#B6FF3B';
const ROCK = '#8A7FA8';
const GOLD = '#FFD23F';

interface Rock { x: number; y: number; r: number; at: number; verts: number[]; ph: number; gold: boolean }

export function StarBlasterScene({ progress, elapsedMs, width: w, height: h, durationSec }: SceneProps) {
    const minSide = Math.min(w, h);
    const top = Math.max(96, h * 0.12);
    const shipY = h * 0.86;
    const shipS = Math.max(26, minSide * 0.07);
    const durationMs = durationSec * 1000;

    const geo = useMemo(() => {
        const rnd = mulberry32(Math.floor(Math.random() * 1e9));
        const n = Math.max(8, Math.min(40, Math.round(durationSec / 3))); // rocks incl. the golden one
        const areaH = shipY - top - shipS * 3.5;
        // grid that fits n-1 rocks + a 2x2 hole in the middle for the crystal
        let cols = 4;
        while (cols < 12 && (w / cols) > (areaH / Math.ceil((n + 3) / cols)) * 1.1) cols++;
        const rows = Math.ceil((n + 3) / cols);
        const cw = w / cols, ch = areaH / rows;
        const cell = Math.min(cw, ch);
        const midC = cols / 2, midR = rows / 2;
        const slots: { x: number; y: number }[] = [];
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const x = (c + 0.5) * cw, y = top + (r + 0.5) * ch;
                if (Math.abs(c + 0.5 - midC) < 1 && Math.abs(r + 0.5 - midR) < 1) continue; // crystal spot
                slots.push({ x, y });
            }
        }
        // keep n-1 slots, preferring ones near the middle so the formation looks compact
        slots.sort((a, b) => Math.hypot(a.x - w / 2, (a.y - top - areaH / 2) * 1.2) - Math.hypot(b.x - w / 2, (b.y - top - areaH / 2) * 1.2));
        const chosen = slots.slice(0, n - 1).sort(() => rnd() - 0.5); // random blasting order
        const mkVerts = () => Array.from({ length: 9 }, () => 0.75 + rnd() * 0.3);
        const rocks: Rock[] = chosen.map((s, k) => ({
            x: s.x + (rnd() - 0.5) * cell * 0.15, y: s.y + (rnd() - 0.5) * cell * 0.15,
            r: cell * (0.26 + rnd() * 0.1), at: (k + 1) / n, verts: mkVerts(), ph: rnd() * 10, gold: false,
        }));
        rocks.push({ x: w / 2, y: top + midR * ch, r: cell * (cols % 2 === 0 && rows % 2 === 0 ? 0.62 : 0.45), at: 1, verts: mkVerts(), ph: 0, gold: true });
        const stars = Array.from({ length: 90 }, () => ({ x: rnd() * w, y: rnd() * h, r: 0.5 + rnd() * 1.5, speed: 0.01 + rnd() * 0.04 }));
        return { rocks, stars, step: 1 / n };
    }, [w, h, top, shipY, shipS, durationSec]);

    const { rocks, stars, step } = geo;
    const fly = Math.min(step * 0.35, 450 / durationMs); // bolt flight time, in progress

    const rockPos = (i: number, t: number) => {
        'worklet';
        const R = rocks[i];
        return { x: R.x + Math.sin(t / 1500 + R.ph) * R.r * 0.15, y: R.y + Math.sin(t / 1100 + R.ph * 2) * R.r * 0.12 };
    };

    const rockPaths = useDerivedValue(() => {
        const p = progress.value, t = elapsedMs.value;
        const grey = Skia.PathBuilder.Make(), gold = Skia.PathBuilder.Make(), bursts = Skia.PathBuilder.Make(), shards = Skia.PathBuilder.Make();
        for (let i = 0; i < rocks.length; i++) {
            const R = rocks[i];
            const q = rockPos(i, t);
            const since = (p - R.at) * durationMs;
            if (since < 0) {
                const b = R.gold ? gold : grey;
                const rot = t / (R.gold ? 2500 : 4000) + R.ph;
                const nv = R.verts.length;
                for (let k = 0; k < nv; k++) {
                    const a = rot + (k * Math.PI * 2) / nv;
                    const rr = R.gold ? R.r * (k % 2 ? 0.62 : 1) : R.r * R.verts[k];
                    if (k === 0) b.moveTo(q.x + Math.cos(a) * rr, q.y + Math.sin(a) * rr);
                    else b.lineTo(q.x + Math.cos(a) * rr, q.y + Math.sin(a) * rr);
                }
                b.close();
            } else if (since < 700) {
                const k = since / 700;
                bursts.addCircle(q.x, q.y, R.r * (0.6 + k * 1.8));
                for (let s = 0; s < 8; s++) {
                    const a = (s * Math.PI) / 4 + R.ph;
                    const d = R.r * (0.4 + k * 2.2);
                    shards.addCircle(q.x + Math.cos(a) * d, q.y + Math.sin(a) * d, R.r * 0.12 * (1 - k));
                }
            }
        }
        return { grey: grey.build(), gold: gold.build(), bursts: bursts.build(), shards: shards.build() };
    });
    const greyRocks = useDerivedValue(() => rockPaths.value.grey);
    const goldRock = useDerivedValue(() => rockPaths.value.gold);
    const bursts = useDerivedValue(() => rockPaths.value.bursts);
    const shards = useDerivedValue(() => rockPaths.value.shards);

    // current target = the next rock to go; ship glides under it, then fires a bolt that lands at `at`
    const target = useDerivedValue(() => Math.min(rocks.length - 1, Math.floor(progress.value / step + 1e-9)));
    const shipX = useDerivedValue(() => {
        const p = progress.value, t = elapsedMs.value;
        const k = target.value;
        const from = k > 0 ? rockPos(k - 1, t).x : w / 2;
        const to = rockPos(k, t).x;
        const local = clamp01((p - k * step) / (step - fly));
        return lerp(from, to, smoothstep(0, 0.7, local));
    });
    const shipT = useDerivedValue(() => [{ translateX: shipX.value }, { translateY: shipY + Math.sin(elapsedMs.value / 300) * 3 }]);
    const bolt = useDerivedValue(() => {
        const b = Skia.PathBuilder.Make();
        const p = progress.value;
        if (p >= 1) return b.build();
        const k = target.value;
        const R = rocks[k];
        const f = (p - (R.at - fly)) / fly;
        if (f < 0 || f > 1) return b.build();
        const q = rockPos(k, elapsedMs.value);
        const y0 = shipY - shipS * 0.7;
        const y = lerp(y0, q.y, f);
        const x = lerp(shipX.value, q.x, f);
        b.moveTo(x, y + shipS * 0.5);
        b.lineTo(x, y);
        return b.build();
    });
    const flame = useDerivedValue(() => shipS * (0.35 + 0.1 * Math.sin(elapsedMs.value / 40)));

    const starPath = useDerivedValue(() => {
        const b = Skia.PathBuilder.Make();
        const t = elapsedMs.value;
        for (let i = 0; i < stars.length; i++) {
            const s = stars[i];
            b.addCircle(s.x, (s.y + t * s.speed) % h, s.r);
        }
        return b.build();
    });
    const goldGlow = useDerivedValue(() => 0.35 + 0.2 * Math.sin(elapsedMs.value / 350));
    const goldR = rocks[rocks.length - 1].r;
    const goldPos = rocks[rocks.length - 1];
    const goldAlive = useDerivedValue(() => (progress.value < 1 ? goldGlow.value : 0));

    return (
        <SceneCanvas style={{ width: w, height: h }}>
            <Rect x={0} y={0} width={w} height={h}>
                <LinearGradient start={vec(0, 0)} end={vec(0, h)} colors={['#05051A', '#120B33', '#1E0B3A']} />
            </Rect>
            <Path path={starPath} color="#FFFFFF" opacity={0.6} />

            <Circle cx={goldPos.x} cy={goldPos.y} r={goldR * 1.5} color={GOLD} opacity={goldAlive}>
                <BlurMask blur={24} style="normal" />
            </Circle>
            <Path path={greyRocks} color={ROCK} />
            <Path path={greyRocks} style="stroke" strokeWidth={2} color="#C9C0E8" opacity={0.6} strokeJoin="round" />
            <Path path={goldRock} color={GOLD}>
                <BlurMask blur={4} style="solid" />
            </Path>
            <Path path={goldRock} style="stroke" strokeWidth={2} color="#FFF6C8" strokeJoin="round" />

            <Path path={bolt} style="stroke" strokeWidth={5} color={LASER} strokeCap="round">
                <BlurMask blur={4} style="solid" />
            </Path>
            <Path path={bursts} style="stroke" strokeWidth={3} color={LASER} opacity={0.85} />
            <Path path={shards} color={GOLD} />

            {/* starfighter */}
            <Group transform={shipT}>
                <Circle cx={0} cy={shipS * 0.55} r={flame} color="#FF9E2C" opacity={0.8}>
                    <BlurMask blur={8} style="normal" />
                </Circle>
                <Path path={`M 0 ${-shipS * 0.75} L ${shipS * 0.6} ${shipS * 0.45} L ${shipS * 0.2} ${shipS * 0.3} L 0 ${shipS * 0.45} L ${-shipS * 0.2} ${shipS * 0.3} L ${-shipS * 0.6} ${shipS * 0.45} Z`}>
                    <LinearGradient start={vec(0, -shipS * 0.75)} end={vec(0, shipS * 0.45)} colors={[SHIP, SHIP2]} />
                </Path>
                <Circle cx={0} cy={-shipS * 0.1} r={shipS * 0.14} color="#0A0F2C" />
                <Circle cx={0} cy={-shipS * 0.1} r={shipS * 0.08} color={LASER} />
            </Group>
        </SceneCanvas>
    );
}
