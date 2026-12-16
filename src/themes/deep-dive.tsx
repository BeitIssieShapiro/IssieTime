import React, { useMemo } from 'react';
import { BlurMask, Circle, Group, LinearGradient, Path, Rect, RoundedRect, Skia, vec } from '@shopify/react-native-skia';
import { SceneCanvas } from './scene-canvas';
import { interpolateColor, useDerivedValue } from 'react-native-reanimated';
import { SceneProps } from './types';
import { approach, clamp01, lerp, mulberry32, smoothstep } from './util';

// "Deep Dive" (adventure): a submarine descends toward a treasure chest that gleams on the seabed
// from the first second. The water darkens, the searchlight turns on, and sea creatures show up on
// the way down: a school of fish, jellyfish, a whale, an anglerfish. The chest opens at the end.

const DEPTH_STOPS = [0, 0.35, 0.7, 1];
const GOLD = '#FFD45E';

/** how far (0..1) a creature's window [a, b] has played */
function windowK(p: number, a: number, b: number) {
    'worklet';
    return clamp01((p - a) / (b - a));
}

export function DeepDiveScene({ progress, elapsedMs, width: w, height: h }: SceneProps) {
    const minSide = Math.min(w, h);
    const subW = Math.max(110, Math.min(minSide * 0.24, 220));
    const subH = subW * 0.42;
    const subX = w * 0.5;
    const subY = h * 0.36;
    const cw = subW * 0.55; // chest width at full size
    const chH = cw * 0.75;
    const seabedEnd = subY + subH * 0.75 + chH; // where the seabed top ends up

    const geo = useMemo(() => {
        const rnd = mulberry32(31);
        const snow = Array.from({ length: 70 }, () => ({ x: rnd() * w, y: rnd() * h, r: 0.6 + rnd() * 1.4, k: 0.01 + rnd() * 0.03 }));
        const weeds = Array.from({ length: 9 }, () => ({ x: rnd() * w, hgt: 0.4 + rnd() * 0.6, ph: rnd() * 6 }));
        const rocks = Array.from({ length: 7 }, () => ({ x: rnd() * w, r: 0.3 + rnd() * 0.7 }));

        const sub = Skia.PathBuilder.Make();
        sub.addRRect(Skia.RRectXY(Skia.XYWHRect(-subW / 2, -subH / 2, subW, subH), subH / 2, subH / 2));
        const tower = Skia.PathBuilder.Make();
        tower.addRRect(Skia.RRectXY(Skia.XYWHRect(-subW * 0.12, -subH * 0.95, subW * 0.3, subH * 0.55), subH * 0.15, subH * 0.15));
        tower.addRect(Skia.XYWHRect(subW * 0.02, -subH * 1.25, subW * 0.03, subH * 0.35));
        tower.addRect(Skia.XYWHRect(subW * 0.02, -subH * 1.25, subW * 0.1, subH * 0.06));

        const fish = Skia.PathBuilder.Make(); // unit fish facing right, length 1
        fish.addOval(Skia.XYWHRect(-0.5, -0.2, 0.8, 0.4));
        fish.moveTo(-0.4, 0);
        fish.lineTo(-0.7, -0.22);
        fish.lineTo(-0.7, 0.22);
        fish.close();

        const whale = Skia.PathBuilder.Make(); // facing left, length 1
        whale.moveTo(-0.5, 0);
        whale.cubicTo(-0.5, -0.22, -0.1, -0.24, 0.25, -0.1);
        whale.cubicTo(0.35, -0.06, 0.42, -0.02, 0.5, -0.08);
        whale.lineTo(0.62, -0.18);
        whale.lineTo(0.58, 0.0);
        whale.lineTo(0.64, 0.12);
        whale.lineTo(0.5, 0.04);
        whale.cubicTo(0.3, 0.14, -0.2, 0.2, -0.5, 0);
        whale.close();

        const angler = Skia.PathBuilder.Make(); // facing right, size 1
        angler.addCircle(0, 0, 0.42);
        angler.moveTo(-0.38, 0);
        angler.lineTo(-0.72, -0.25);
        angler.lineTo(-0.72, 0.25);
        angler.close();
        const teeth = Skia.PathBuilder.Make();
        for (let i = 0; i < 5; i++) {
            const x = 0.12 + i * 0.055;
            teeth.moveTo(x, 0.08);
            teeth.lineTo(x + 0.025, 0.17);
            teeth.lineTo(x + 0.05, 0.08);
            teeth.close();
        }
        return { snow, weeds, rocks, sub: sub.build(), tower: tower.build(), fish: fish.build(), whale: whale.build(), angler: angler.build(), teeth: teeth.build() };
    }, [w, h, subW, subH]);

    const waterColors = useDerivedValue(() => {
        const p = progress.value;
        return [
            interpolateColor(p, DEPTH_STOPS, ['#3FC8E8', '#0F4C8A', '#061A40', '#02050F']),
            interpolateColor(p, DEPTH_STOPS, ['#1477A8', '#0A2A5E', '#030B22', '#01030A']),
        ];
    });
    const surfaceShift = useDerivedValue(() => [{ translateY: -smoothstep(0, 0.12, progress.value) * h * 0.5 }]);
    const surfaceOpacity = useDerivedValue(() => 1 - smoothstep(0.05, 0.3, progress.value));

    const snowPath = useDerivedValue(() => {
        const b = Skia.PathBuilder.Make();
        const t = elapsedMs.value;
        for (let i = 0; i < geo.snow.length; i++) {
            const s = geo.snow[i];
            const y = ((s.y - t * s.k * 4) % h + h) % h;
            b.addCircle(s.x + Math.sin(t / 2000 + i) * 6, y, s.r);
        }
        return b.build();
    });

    const bubbles = useDerivedValue(() => {
        const b = Skia.PathBuilder.Make();
        if (progress.value >= 1) return b.build();
        const t = elapsedMs.value;
        for (let i = 0; i < 9; i++) {
            const k = ((t / 2600 + i / 9) % 1);
            b.addCircle(subX - subW * 0.45 + Math.sin(t / 300 + i) * 5 - k * 10, subY - k * h * 0.3, 2 + k * 4);
        }
        return b.build();
    });

    // ---- the destination: seabed + chest, peeking from the bottom at the start ----
    const e = useDerivedValue(() => approach(progress.value, 10));
    const seabedTop = useDerivedValue(() => lerp(h * 0.96, seabedEnd, e.value));
    const seabed = useDerivedValue(() => {
        const b = Skia.PathBuilder.Make();
        const top = seabedTop.value;
        b.moveTo(0, top + 12);
        for (let x = 0; x <= w; x += w / 8) b.quadTo(x + w / 16, top - 6 + ((x * 7) % 13), x + w / 8, top + 10);
        b.lineTo(w, h + 10);
        b.lineTo(0, h + 10);
        b.close();
        for (const r of geo.rocks) b.addOval(Skia.XYWHRect(r.x - 30 * r.r, top + 2 - 18 * r.r, 60 * r.r, 30 * r.r));
        return b.build();
    });
    const weedsPath = useDerivedValue(() => {
        const b = Skia.PathBuilder.Make();
        const top = seabedTop.value;
        const t = elapsedMs.value;
        for (let i = 0; i < geo.weeds.length; i++) {
            const wd = geo.weeds[i];
            const len = subH * 2.2 * wd.hgt * lerp(0.4, 1, e.value);
            const sway = Math.sin(t / 900 + wd.ph) * len * 0.25;
            b.moveTo(wd.x, top + 10);
            b.quadTo(wd.x - sway, top - len * 0.5, wd.x + sway, top - len);
        }
        return b.build();
    });
    const chestScale = useDerivedValue(() => lerp(0.3, 1, e.value));
    const chestTransform = useDerivedValue(() => [{ translateX: subX }, { translateY: seabedTop.value + 8 }, { scale: chestScale.value }]);
    const lidOpen = useDerivedValue(() => smoothstep(0.965, 1, progress.value));
    const lidTransform = useDerivedValue(() => [
        { translateX: cw / 2 }, { translateY: -chH * 0.6 }, { rotate: -lidOpen.value * 1.1 }, { translateX: -cw / 2 }, { translateY: chH * 0.6 },
    ]);
    const beacon = useDerivedValue(() => 0.45 + 0.2 * Math.sin(elapsedMs.value / 400) + 0.35 * lidOpen.value);

    // ---- creatures ----
    const fishSchool = useDerivedValue(() => {
        const b = Skia.PathBuilder.Make();
        const k = windowK(progress.value, 0.04, 0.3);
        if (k <= 0 || k >= 1) return b.build();
        const t = elapsedMs.value;
        const size = subW * 0.22;
        for (let i = 0; i < 16; i++) {
            const row = i % 4, col = Math.floor(i / 4);
            const x = lerp(-w * 0.5, w * 1.5, k) - col * size * 1.3 - row * size * 0.4;
            const y = h * 0.62 + row * size * 0.6 + Math.sin(t / 350 + i) * 6 + col * 4;
            const m = Skia.Matrix();
            m.translate(x, y);
            m.scale(size, size);
            b.addPath(geo.fish, m);
        }
        return b.build();
    });

    const jellies = [0, 1, 2].map(i => ({ dx: [0.18, 0.78, 0.6][i], delay: i * 0.05, size: [1, 0.7, 0.85][i] }));

    const whaleTransform = useDerivedValue(() => {
        const k = windowK(progress.value, 0.42, 0.78);
        const len = w * 0.9;
        const x = lerp(w + len * 0.6, -len * 0.6, k);
        const y = h * 0.7 + Math.sin(elapsedMs.value / 1500) * 8;
        return [{ translateX: x }, { translateY: y }, { scale: len }, { rotate: Math.sin(elapsedMs.value / 1500) * 0.03 }];
    });

    const anglerTransform = useDerivedValue(() => {
        const k = windowK(progress.value, 0.72, 0.96);
        const size = subW * 0.75;
        const x = lerp(-size, w + size, k);
        const y = h * 0.62 + Math.sin(elapsedMs.value / 700) * 10;
        return [{ translateX: x }, { translateY: y }, { scale: size }];
    });
    const lurePos = useDerivedValue(() => {
        const t = elapsedMs.value;
        return { x: 0.62 + Math.sin(t / 500) * 0.04, y: -0.62 + Math.cos(t / 600) * 0.04 };
    });
    const lureStalk = useDerivedValue(() => {
        const b = Skia.PathBuilder.Make();
        b.moveTo(0.1, -0.38);
        b.quadTo(0.3, -0.75, lurePos.value.x, lurePos.value.y);
        return b.build();
    });
    const lureX = useDerivedValue(() => lurePos.value.x);
    const lureY = useDerivedValue(() => lurePos.value.y);

    // ---- the sub ----
    const subTransform = useDerivedValue(() => {
        const t = elapsedMs.value;
        return [{ translateX: subX + Math.sin(t / 2300) * w * 0.04 }, { translateY: subY + Math.sin(t / 700) * 5 }, { rotate: Math.sin(t / 1100) * 0.04 + 0.06 }];
    });
    const propScale = useDerivedValue(() => [{ scaleY: progress.value < 1 ? Math.sin(elapsedMs.value / 40) : 1 }]);
    const lightOpacity = useDerivedValue(() => smoothstep(0.3, 0.55, progress.value) * 0.55);

    return (
        <SceneCanvas style={{ width: w, height: h }}>
            <Rect x={0} y={0} width={w} height={h}>
                <LinearGradient start={vec(0, 0)} end={vec(0, h)} colors={waterColors} />
            </Rect>

            {/* surface + sun rays, left behind as we dive */}
            <Group transform={surfaceShift} opacity={surfaceOpacity}>
                {[0.15, 0.35, 0.55, 0.75, 0.92].map((x, i) => (
                    <Path key={i} path={`M ${w * x - 20} 0 L ${w * x + 20} 0 L ${w * x + 90 - i * 30} ${h * 0.7} L ${w * x + 20 - i * 30} ${h * 0.7} Z`} color="#FFFFFF" opacity={0.07} />
                ))}
                <Rect x={0} y={0} width={w} height={h * 0.05} color="#BFF3FF" opacity={0.35} />
            </Group>

            <Path path={snowPath} color="#CFE8FF" opacity={0.35} />

            {/* whale far in the background */}
            <Group transform={whaleTransform}>
                <Path path={geo.whale} color="#16467A" opacity={0.85} />
                <Circle cx={-0.38} cy={-0.03} r={0.012} color="#0A1A33" />
            </Group>

            {/* jellyfish */}
            {jellies.map((j, i) => <Jelly key={i} progress={progress} elapsedMs={elapsedMs} x={w * j.dx} h={h} size={subW * 0.45 * j.size} delay={j.delay} />)}

            <Path path={fishSchool} color="#FF9F43" />

            {/* seabed + chest */}
            <Circle cx={subX} cy={seabedTop} r={cw * 1.3} color={GOLD} opacity={beacon}>
                <BlurMask blur={40} style="normal" />
            </Circle>
            <Path path={weedsPath} style="stroke" strokeWidth={5} strokeCap="round" color="#1E7A5A" />
            <Path path={seabed}>
                <LinearGradient start={vec(0, h * 0.5)} end={vec(0, h)} colors={['#C9A86A', '#6B5530']} />
            </Path>
            <Group transform={chestTransform}>
                <Circle cx={0} cy={-chH * 0.6} r={cw * 0.55} color={GOLD} opacity={lidOpen}>
                    <BlurMask blur={20} style="normal" />
                </Circle>
                <RoundedRect x={-cw / 2} y={-chH * 0.6} width={cw} height={chH * 0.6} r={6} color="#7A4A22" />
                <Rect x={-cw / 2} y={-chH * 0.35} width={cw} height={chH * 0.08} color={GOLD} />
                <Rect x={-cw * 0.06} y={-chH * 0.5} width={cw * 0.12} height={chH * 0.2} color={GOLD} />
                <Group transform={lidTransform}>
                    <Path path={`M ${-cw / 2} ${-chH * 0.6} L ${-cw / 2} ${-chH * 0.8} Q 0 ${-chH * 1.08} ${cw / 2} ${-chH * 0.8} L ${cw / 2} ${-chH * 0.6} Z`} color="#8C5A2B" />
                    <Rect x={-cw / 2} y={-chH * 0.66} width={cw} height={chH * 0.06} color={GOLD} />
                </Group>
            </Group>

            {/* searchlight */}
            <Group transform={subTransform}>
                <Path path={`M ${subW * 0.42} ${subH * 0.1} L ${subW * 1.6} ${subH * 4.5} L ${-subW * 0.1} ${subH * 4.5} Z`} opacity={lightOpacity}>
                    <LinearGradient start={vec(subW * 0.4, 0)} end={vec(subW * 0.6, subH * 4.5)} colors={['#FFF6C8', '#FFF6C800']} />
                </Path>
            </Group>

            {/* anglerfish */}
            <Group transform={anglerTransform}>
                <Path path={geo.angler} color="#1B2238" />
                <Path path={geo.teeth} color="#E8ECFF" />
                <Circle cx={0.14} cy={-0.16} r={0.06} color="#D9F99D" />
                <Path path={lureStalk} style="stroke" strokeWidth={0.02} color="#3A4570" />
                <Circle cx={lureX} cy={lureY} r={0.12} color="#9BFFE0" opacity={0.6}>
                    <BlurMask blur={0.08} style="normal" />
                </Circle>
                <Circle cx={lureX} cy={lureY} r={0.045} color="#E8FFF7" />
            </Group>

            {/* submarine */}
            <Path path={bubbles} style="stroke" strokeWidth={1.5} color="#CFF4FF" opacity={0.6} />
            <Group transform={subTransform}>
                <Group transform={[{ translateX: -subW * 0.53 }]}>
                    <Group transform={propScale}>
                        <RoundedRect x={-subW * 0.04} y={-subH * 0.42} width={subW * 0.08} height={subH * 0.84} r={subW * 0.04} color="#5A6488" />
                    </Group>
                </Group>
                <Path path={geo.tower} color="#FF9E2C" />
                <Path path={geo.sub}>
                    <LinearGradient start={vec(0, -subH / 2)} end={vec(0, subH / 2)} colors={['#FFD45E', '#FF8A3D']} />
                </Path>
                {[-0.18, 0.05, 0.28].map((x, i) => (
                    <Group key={i}>
                        <Circle cx={subW * x} cy={0} r={subH * 0.2} color="#3B2A12" />
                        <Circle cx={subW * x} cy={0} r={subH * 0.14} color="#7DE8FF" />
                    </Group>
                ))}
                <Circle cx={subW * 0.47} cy={subH * 0.08} r={subH * 0.1} color="#FFF6C8">
                    <BlurMask blur={4} style="solid" />
                </Circle>
            </Group>
        </SceneCanvas>
    );
}

function Jelly({ progress, elapsedMs, x, h, size, delay }: { progress: SceneProps['progress']; elapsedMs: SceneProps['elapsedMs']; x: number; h: number; size: number; delay: number }) {
    // jellies drift *up* past the sub (we are going down)
    const transform = useDerivedValue(() => {
        const k = windowK(progress.value, 0.24 + delay, 0.56 + delay);
        const y = lerp(h + size * 2, -size * 2, k);
        const pulse = 1 + 0.08 * Math.sin(elapsedMs.value / 300 + delay * 50);
        return [{ translateX: x + Math.sin(elapsedMs.value / 1200 + delay * 20) * 15 }, { translateY: y }, { scaleX: pulse }, { scaleY: 2 - pulse }];
    });
    const tentacles = useDerivedValue(() => {
        const b = Skia.PathBuilder.Make();
        const t = elapsedMs.value;
        for (let i = 0; i < 5; i++) {
            const tx = -size * 0.4 + (i * size * 0.8) / 4;
            b.moveTo(tx, 0);
            for (let s = 1; s <= 6; s++) b.lineTo(tx + Math.sin(t / 250 + s * 0.8 + i) * size * 0.08, s * size * 0.22);
        }
        return b.build();
    });
    return (
        <Group transform={transform}>
            <Circle cx={0} cy={-size * 0.1} r={size * 0.7} color="#FF7AD9" opacity={0.25}>
                <BlurMask blur={size * 0.4} style="normal" />
            </Circle>
            <Path path={tentacles} style="stroke" strokeWidth={2} color="#FFB3EC" opacity={0.7} />
            <Path path={`M ${-size / 2} 0 A ${size / 2} ${size / 2} 0 0 1 ${size / 2} 0 Z`}>
                <LinearGradient start={vec(0, -size / 2)} end={vec(0, 0)} colors={['#FFC6F1', '#C15BFF']} />
            </Path>
        </Group>
    );
}
