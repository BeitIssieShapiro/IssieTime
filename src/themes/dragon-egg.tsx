import React, { useMemo } from 'react';
import { BlurMask, Circle, Group, LinearGradient, Oval, Path, RadialGradient, Rect, Skia, SkPath, vec } from '@shopify/react-native-skia';
import { SceneCanvas } from './scene-canvas';
import { SharedValue, useDerivedValue } from 'react-native-reanimated';
import { SceneProps } from './types';
import { lerp, mulberry32, smoothstep } from './util';

// "Dragon Egg" (adventure): a glowing egg sits in a nest inside a lava cave. Its heartbeat speeds up,
// it wobbles, and a single crack works its way across the egg from one side to the other, a piece at a
// time. An arc of rune stones over the egg is visible from the start: each piece of the crack lights
// one stone, evenly over the time. When the crack reaches the far side (= the last stone) the shell
// splits along it and a baby dragon peeks out - so "stones left" = "crack left" = "time left".
// Longer timers get more stones (more, shorter crack pieces).

const SHELL = ['#5EEAD4', '#2563EB', '#3B1E6E'];
const GLOW = '#FF8A3D';
const CRACK = '#FFE08A';
const DRAGON = '#3DDC84';
const DRAGON_DARK = '#1F9D5A';
const BELLY = '#FFE7A0';

const HATCH_A = 0.955; // the crack is complete; the shell opens until the end

export function DragonEggScene({ progress, elapsedMs, width: w, height: h, durationSec }: SceneProps) {
    const H = Math.min(h * 0.42, w * 0.55);
    const W = H * 0.76;
    const cx = w / 2;
    const cy = h * 0.56;
    const splitY = -H * 0.06; // relative to egg center
    const durationMs = durationSec * 1000;

    const geo = useMemo(() => {
        const rnd = mulberry32(Math.floor(Math.random() * 1e9));
        const egg = Skia.PathBuilder.Make();
        egg.moveTo(0, -H / 2);
        egg.cubicTo(0.32 * W, -H / 2, 0.5 * W, -0.15 * H, 0.5 * W, 0.1 * H);
        egg.cubicTo(0.5 * W, 0.32 * H, 0.28 * W, 0.5 * H, 0, 0.5 * H);
        egg.cubicTo(-0.28 * W, 0.5 * H, -0.5 * W, 0.32 * H, -0.5 * W, 0.1 * H);
        egg.cubicTo(-0.5 * W, -0.15 * H, -0.32 * W, -H / 2, 0, -H / 2);
        egg.close();

        // half width of the egg at the split height (right-side cubic, sampled)
        let half = W * 0.5;
        for (let i = 0; i <= 200; i++) {
            const t = i / 200, u = 1 - t;
            const y = u * u * u * 0.1 * H + 3 * u * u * t * -0.15 * H + 3 * u * t * t * -0.5 * H + t * t * t * -0.5 * H;
            if (y <= splitY) { half = u * u * u * 0.5 * W + 3 * u * u * t * 0.5 * W + 3 * u * t * t * 0.32 * W; break; }
        }

        // the crack: one zig-zag line from edge to edge, at the height where the shell will split
        const runesN = Math.max(5, Math.min(14, Math.round(durationSec / 6)));
        const teeth = Math.max(10, runesN + 2);
        const zx: number[] = [], zy: number[] = [];
        for (let i = 0; i <= teeth; i++) {
            zx.push(-half + (i * half * 2) / teeth + (i > 0 && i < teeth ? (rnd() - 0.5) * (half / teeth) : 0));
            zy.push(splitY + (i % 2 ? -1 : 1) * H * (0.03 + rnd() * 0.03));
        }
        const zl = [0];
        for (let i = 1; i <= teeth; i++) zl.push(zl[i - 1] + Math.hypot(zx[i] - zx[i - 1], zy[i] - zy[i - 1]));
        const crack = { xs: zx, ys: zy, ls: zl, total: zl[teeth] };

        // shell halves (extended sideways past the egg, so each half is complete)
        const top = Skia.PathBuilder.Make();
        top.moveTo(-W, -H);
        top.lineTo(-W, zy[0]);
        for (let i = 0; i <= teeth; i++) top.lineTo(zx[i], zy[i]);
        top.lineTo(W, zy[teeth]);
        top.lineTo(W, -H);
        top.close();
        const bottom = Skia.PathBuilder.Make();
        bottom.moveTo(-W, H);
        bottom.lineTo(-W, zy[0]);
        for (let i = 0; i <= teeth; i++) bottom.lineTo(zx[i], zy[i]);
        bottom.lineTo(W, zy[teeth]);
        bottom.lineTo(W, H);
        bottom.close();

        const spots = Array.from({ length: 9 }, () => ({ x: (rnd() - 0.5) * W * 0.8, y: (rnd() - 0.5) * H * 0.85, r: W * (0.04 + rnd() * 0.06) }));
        const embers = Array.from({ length: 26 }, () => ({ x: rnd() * w, speed: 0.02 + rnd() * 0.04, off: rnd() * h, r: 1 + rnd() * 2.2, sway: rnd() * 10 }));
        const rocks = Skia.PathBuilder.Make();
        rocks.moveTo(0, h);
        for (let x = 0; x <= w + 20; x += 20) rocks.lineTo(x, h * 0.86 - rnd() * h * 0.05 - (Math.abs(x - cx) < W ? 0 : rnd() * h * 0.06));
        rocks.lineTo(w + 20, h);
        rocks.close();
        // runes: stone k lights when crack piece k lands; the last one completes the crack
        const runes = Array.from({ length: runesN }, (_, k) => {
            const ang = Math.PI + 0.3 + (k / (runesN - 1)) * (Math.PI - 0.6);
            return { x: cx + Math.cos(ang) * W * 1.0, y: cy - H * 0.05 + Math.sin(ang) * H * 0.72, at: ((k + 1) / runesN) * HATCH_A };
        });
        return { egg: egg.build(), top: top.build(), bottom: bottom.build(), crack, spots, embers, runes, rocks: rocks.build() };
    }, [w, h, W, H, cx, cy, splitY, durationSec]);

    const { crack, embers, runes } = geo;
    const runeR = Math.max(5, Math.min(W * 0.07, (Math.PI * W) / (runes.length * 2.6)));
    const runePaths = useDerivedValue(() => {
        const p = progress.value, t = elapsedMs.value;
        const off = Skia.PathBuilder.Make(), on = Skia.PathBuilder.Make(), pops = Skia.PathBuilder.Make();
        for (let i = 0; i < runes.length; i++) {
            const r = runes[i];
            const lit = p >= r.at - 1e-6;
            const s = runeR * (lit ? 1 + 0.08 * Math.sin(t / 300 + i) : 1);
            const b = lit ? on : off;
            b.moveTo(r.x, r.y - s * 1.3); b.lineTo(r.x + s, r.y); b.lineTo(r.x, r.y + s * 1.3); b.lineTo(r.x - s, r.y); b.close();
            const since = (p - r.at) * durationMs;
            if (since >= 0 && since < 500) pops.addCircle(r.x, r.y, runeR * (1.2 + (since / 500) * 2.5));
        }
        return { off: off.build(), on: on.build(), pops: pops.build() };
    });
    const runesOff = useDerivedValue(() => runePaths.value.off);
    const runesOn = useDerivedValue(() => runePaths.value.on);
    const runePops = useDerivedValue(() => runePaths.value.pops);

    // crack length: grows piece by piece - each piece snaps forward just before its stone lights
    const step = HATCH_A / runes.length;
    const snap = Math.min(step * 0.5, 600 / durationMs);
    const crackLen = useDerivedValue(() => {
        const p = progress.value;
        let pieces = 0;
        for (let k = 0; k < runes.length; k++) pieces += smoothstep(runes[k].at - snap, runes[k].at, p);
        return (pieces / runes.length) * crack.total;
    });
    const crackPath = useDerivedValue(() => {
        const d = crackLen.value;
        const b = Skia.PathBuilder.Make();
        if (d <= 0) return b.build();
        b.moveTo(crack.xs[0], crack.ys[0]);
        for (let k = 1; k < crack.xs.length; k++) {
            if (crack.ls[k] <= d) { b.lineTo(crack.xs[k], crack.ys[k]); continue; }
            const f = (d - crack.ls[k - 1]) / (crack.ls[k] - crack.ls[k - 1] || 1);
            b.lineTo(crack.xs[k - 1] + (crack.xs[k] - crack.xs[k - 1]) * f, crack.ys[k - 1] + (crack.ys[k] - crack.ys[k - 1]) * f);
            break;
        }
        return b.build();
    });
    // a spark at the tip while a piece is cracking, and a pop when it lands
    const sparks = useDerivedValue(() => {
        const p = progress.value;
        const b = Skia.PathBuilder.Make();
        for (let k = 0; k < runes.length; k++) {
            const since = (p - (runes[k].at - snap)) * durationMs;
            const total = snap * durationMs + 450;
            if (since <= 0 || since >= total) continue;
            const d = Math.min(crackLen.value, ((k + 1) / runes.length) * crack.total);
            let x = crack.xs[0], y = crack.ys[0];
            for (let i = 1; i < crack.xs.length; i++) {
                if (crack.ls[i] < d) continue;
                const f = (d - crack.ls[i - 1]) / (crack.ls[i] - crack.ls[i - 1] || 1);
                x = crack.xs[i - 1] + (crack.xs[i] - crack.xs[i - 1]) * f;
                y = crack.ys[i - 1] + (crack.ys[i] - crack.ys[i - 1]) * f;
                break;
            }
            b.addCircle(x, y, H * 0.02 + (since / total) * H * 0.07);
        }
        return b.build();
    });

    // heartbeat (faster near the end) + wobble episodes (stronger near the end)
    const beat = useDerivedValue(() => {
        const period = lerp(1500, 520, progress.value);
        const ph = (elapsedMs.value / period) % 1;
        return Math.max(Math.exp(-ph * 14), 0.7 * Math.exp(-Math.abs(ph - 0.22) * 14));
    });
    const glowOpacity = useDerivedValue(() => 0.25 + 0.35 * progress.value + 0.3 * beat.value);
    const glowR = useDerivedValue(() => H * (0.62 + 0.06 * beat.value + 0.1 * progress.value));

    const eggT = useDerivedValue(() => {
        const t = elapsedMs.value, p = progress.value;
        const env = Math.pow(Math.max(0, Math.sin(t / (1900 - 900 * p))), 8);
        const hatching = smoothstep(HATCH_A, 1, p);
        const rot = Math.sin(t / 70) * (0.02 + 0.1 * p) * env * (1 - hatching);
        return [{ translateX: cx }, { translateY: cy + H / 2 }, { rotate: rot }, { translateY: -H / 2 }];
    });

    const topT = useDerivedValue(() => {
        const k = smoothstep(HATCH_A, 1, progress.value);
        return [{ translateX: k * W * 0.55 }, { translateY: -k * H * 0.55 }, { rotate: k * 0.9 }];
    });
    const dragonT = useDerivedValue(() => {
        const k = smoothstep(HATCH_A + 0.012, 1, progress.value);
        const bob = k >= 1 ? Math.sin(elapsedMs.value / 400) * H * 0.01 : 0;
        return [{ translateY: lerp(H * 0.15, -H * 0.12, k) + bob }];
    });
    const blink = useDerivedValue(() => ((elapsedMs.value % 3200) < 140 ? 0.1 : 1));
    const eyeT = useDerivedValue(() => [{ scaleY: blink.value }]);
    // the crack's glow fades as the shell opens along it
    const crackOpacity = useDerivedValue(() => 1 - smoothstep(HATCH_A, HATCH_A + 0.015, progress.value));
    const fire = useDerivedValue(() => {
        const t = elapsedMs.value;
        return progress.value >= 1 ? 0.6 + 0.4 * Math.sin(t / 60) : 0;
    });

    const emberPath = useDerivedValue(() => {
        const b = Skia.PathBuilder.Make();
        const t = elapsedMs.value;
        const rise = h * 0.8;
        for (let i = 0; i < embers.length; i++) {
            const e = embers[i];
            const y = h - ((t * e.speed + e.off) % rise);
            b.addCircle(e.x + Math.sin(t / 600 + e.sway) * 8, y, e.r);
        }
        return b.build();
    });

    const hr = W * 0.3; // dragon head radius

    return (
        <SceneCanvas style={{ width: w, height: h }}>
            <Rect x={0} y={0} width={w} height={h}>
                <LinearGradient start={vec(0, 0)} end={vec(0, h)} colors={['#12081F', '#2A0C22', '#4A1410']} />
            </Rect>
            <Circle cx={cx} cy={h} r={Math.max(w, h) * 0.6}>
                <RadialGradient c={vec(cx, h)} r={Math.max(w, h) * 0.6} colors={['#FF6A1A88', '#FF3D0000']} />
            </Circle>
            <Path path={emberPath} color="#FFB547" opacity={0.7}>
                <BlurMask blur={2} style="solid" />
            </Path>
            <Path path={geo.rocks} color="#1A0A12" />

            {/* rune stones: unlit = time still to go */}
            <Path path={runesOff} color="#2A1838" />
            <Path path={runesOff} style="stroke" strokeWidth={1.5} color="#B98BFF" opacity={0.55} />
            <Path path={runesOn} color={CRACK}>
                <BlurMask blur={6} style="solid" />
            </Path>
            <Path path={runePops} style="stroke" strokeWidth={2} color={CRACK} opacity={0.8} />

            {/* egg glow */}
            <Circle cx={cx} cy={cy} r={glowR} color={GLOW} opacity={glowOpacity}>
                <BlurMask blur={40} style="normal" />
            </Circle>

            {/* nest (back) */}
            <Oval x={cx - W * 0.85} y={cy + H * 0.28} width={W * 1.7} height={H * 0.32} color="#3B2414" />

            <Group transform={eggT}>
                {/* baby dragon (behind the top shell, in front of the bottom shell's inside) */}
                <Group clip={geo.top}>
                    <Group transform={dragonT}>
                        <Dragon hr={hr} eyeT={eyeT} fire={fire} />
                    </Group>
                </Group>

                {/* bottom shell */}
                <Group clip={geo.bottom}>
                    <Shell egg={geo.egg} spots={geo.spots} W={W} H={H} />
                </Group>
                {/* top shell */}
                <Group transform={topT}>
                    <Group clip={geo.top}>
                        <Shell egg={geo.egg} spots={geo.spots} W={W} H={H} />
                    </Group>
                </Group>

                <Group clip={geo.egg}>
                    <Path path={crackPath} style="stroke" strokeWidth={Math.max(3, W * 0.03)} color={CRACK} opacity={crackOpacity} strokeJoin="round" strokeCap="round">
                        <BlurMask blur={4} style="solid" />
                    </Path>
                </Group>
                <Path path={sparks} style="stroke" strokeWidth={2} color={CRACK} opacity={0.8} />
            </Group>

            {/* nest (front sticks) */}
            <Path path={`M ${cx - W * 0.8} ${cy + H * 0.46} Q ${cx} ${cy + H * 0.62} ${cx + W * 0.8} ${cy + H * 0.46}`} style="stroke" strokeWidth={H * 0.07} color="#5A3A20" strokeCap="round" />
            <Path path={`M ${cx - W * 0.7} ${cy + H * 0.52} Q ${cx - W * 0.1} ${cy + H * 0.6} ${cx + W * 0.75} ${cy + H * 0.4}`} style="stroke" strokeWidth={H * 0.03} color="#7A5230" strokeCap="round" />
            <Path path={`M ${cx - W * 0.75} ${cy + H * 0.42} Q ${cx + W * 0.1} ${cy + H * 0.58} ${cx + W * 0.7} ${cy + H * 0.52}`} style="stroke" strokeWidth={H * 0.03} color="#7A5230" strokeCap="round" />
        </SceneCanvas>
    );
}

function Shell({ egg, spots, W, H }: { egg: SkPath; spots: { x: number; y: number; r: number }[]; W: number; H: number }) {
    return (
        <Group>
            <Path path={egg}>
                <RadialGradient c={vec(-W * 0.18, -H * 0.2)} r={H * 0.75} colors={SHELL} />
            </Path>
            <Group clip={egg}>
                {spots.map((s, i) => <Circle key={i} cx={s.x} cy={s.y} r={s.r} color="#A78BFA" opacity={0.45} />)}
            </Group>
            <Oval x={-W * 0.28} y={-H * 0.36} width={W * 0.16} height={H * 0.22} color="#FFFFFF" opacity={0.25} />
        </Group>
    );
}

function Dragon({ hr, eyeT, fire }: { hr: number; eyeT: SharedValue<{ scaleY: number }[]>; fire: SharedValue<number> }) {
    return (
        <Group>
            {/* horns */}
            <Path path={`M ${-hr * 0.55} ${-hr * 0.7} L ${-hr * 0.75} ${-hr * 1.35} L ${-hr * 0.2} ${-hr * 0.9} Z`} color={BELLY} />
            <Path path={`M ${hr * 0.55} ${-hr * 0.7} L ${hr * 0.75} ${-hr * 1.35} L ${hr * 0.2} ${-hr * 0.9} Z`} color={BELLY} />
            {/* head */}
            <Circle cx={0} cy={0} r={hr} color={DRAGON} />
            <Oval x={-hr * 0.55} y={hr * 0.15} width={hr * 1.1} height={hr * 0.7} color={DRAGON_DARK} />
            <Circle cx={-hr * 0.2} cy={hr * 0.42} r={hr * 0.06} color="#0F3D25" />
            <Circle cx={hr * 0.2} cy={hr * 0.42} r={hr * 0.06} color="#0F3D25" />
            {/* eyes */}
            <Group transform={eyeT} origin={vec(0, -hr * 0.2)}>
                <Circle cx={-hr * 0.4} cy={-hr * 0.2} r={hr * 0.26} color="#FFFFFF" />
                <Circle cx={hr * 0.4} cy={-hr * 0.2} r={hr * 0.26} color="#FFFFFF" />
                <Circle cx={-hr * 0.34} cy={-hr * 0.16} r={hr * 0.13} color="#14142A" />
                <Circle cx={hr * 0.46} cy={-hr * 0.16} r={hr * 0.13} color="#14142A" />
                <Circle cx={-hr * 0.3} cy={-hr * 0.22} r={hr * 0.045} color="#FFFFFF" />
                <Circle cx={hr * 0.5} cy={-hr * 0.22} r={hr * 0.045} color="#FFFFFF" />
            </Group>
            {/* a tiny puff of fire once hatched */}
            <Circle cx={hr * 0.95} cy={hr * 0.55} r={hr * 0.22} color="#FFB547" opacity={fire}>
                <BlurMask blur={8} style="normal" />
            </Circle>
            <Circle cx={hr * 0.85} cy={hr * 0.52} r={hr * 0.1} color="#FFF1B8" opacity={fire} />
        </Group>
    );
}
