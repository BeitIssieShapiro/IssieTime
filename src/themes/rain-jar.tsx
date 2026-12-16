import React, { useMemo } from 'react';
import { BlurMask, Circle, DashPathEffect, Group, LinearGradient, Oval, Path, Rect, Skia, vec } from '@shopify/react-native-skia';
import { SceneCanvas } from './scene-canvas';
import { interpolateColor, useDerivedValue } from 'react-native-reanimated';
import { SceneProps } from './types';
import { lerp, mulberry32, smoothstep } from './util';

// "Rain Jar" (relax): a glass jar stands out in a gentle rain. A dashed line with a star marks how
// full it should get - visible from the start - and the water rises steadily up to that line.
// The jar's sides are straight below the shoulder, so the water height is exactly the time passed.
// When the jar is full the rain stops and a rainbow comes out.

const WATER = ['#7FD3FF', '#2E7DD1'];
const DROPS_IN = 3;

export function RainJarScene({ progress, elapsedMs, width: w, height: h }: SceneProps) {
    const minSide = Math.min(w, h);
    const JW = Math.min(w * 0.42, h * 0.3);
    const JH = JW * 1.3;
    const cx = w / 2;
    const B = h * 0.84; // jar bottom
    const T = B - JH; // rim
    const neckHalf = JW * 0.34;
    const shoulderY = T + JH * 0.26;
    const fillY = shoulderY + JH * 0.06; // the "full" line
    const emptyY = B - JH * 0.03;
    const groundY = B + minSide * 0.01;

    const geo = useMemo(() => {
        const rnd = mulberry32(17);
        const L = cx - JW / 2, R = cx + JW / 2, r = JW * 0.12;
        const drawJar = (closed: boolean) => {
            const outline = Skia.PathBuilder.Make();
            outline.moveTo(cx - neckHalf, T);
            outline.lineTo(cx - neckHalf, T + JH * 0.1);
            outline.quadTo(L, T + JH * 0.12, L, shoulderY);
            outline.lineTo(L, B - r);
            outline.quadTo(L, B, L + r, B);
            outline.lineTo(R - r, B);
            outline.quadTo(R, B, R, B - r);
            outline.lineTo(R, shoulderY);
            outline.quadTo(R, T + JH * 0.12, cx + neckHalf, T + JH * 0.1);
            outline.lineTo(cx + neckHalf, T);
            if (closed) outline.close();
            return outline.build();
        };
        const open = drawJar(false);
        const inside = drawJar(true);
        const fillLine = Skia.PathBuilder.Make();
        fillLine.moveTo(L + 4, fillY);
        fillLine.lineTo(R - 4, fillY);
        const drops = Array.from({ length: 70 }, () => ({ x: rnd() * w, speed: 0.5 + rnd() * 0.35, off: rnd() * (h + 60), len: 10 + rnd() * 14 }));
        const into = Array.from({ length: DROPS_IN }, (_, i) => ({ x: cx + (rnd() - 0.5) * neckHalf * 1.2, period: 1100 + rnd() * 900, off: i * 700 }));
        const puddles = Array.from({ length: 7 }, () => ({ x: rnd() * w, y: groundY + rnd() * (h - groundY) * 0.8, period: 1300 + rnd() * 1500, off: rnd() * 2000 }));
        const hills = Skia.PathBuilder.Make();
        hills.moveTo(0, groundY);
        hills.lineTo(0, groundY - h * 0.12);
        hills.quadTo(w * 0.25, groundY - h * 0.22, w * 0.5, groundY - h * 0.1);
        hills.quadTo(w * 0.78, groundY - h * 0.02, w, groundY - h * 0.15);
        hills.lineTo(w, groundY);
        hills.close();
        // a little star next to the fill line
        const star = Skia.PathBuilder.Make();
        const sx = R + minSide * 0.04, sR = minSide * 0.022;
        for (let k = 0; k < 10; k++) {
            const a = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? sR * 0.45 : sR;
            if (k) star.lineTo(sx + Math.cos(a) * rr, fillY + Math.sin(a) * rr); else star.moveTo(sx + Math.cos(a) * rr, fillY + Math.sin(a) * rr);
        }
        star.close();
        return { open, inside, fillLine: fillLine.build(), drops, into, puddles, hills: hills.build(), star: star.build() };
    }, [w, h, cx, JW, JH, T, B, neckHalf, shoulderY, fillY, groundY, minSide]);

    const { drops, into, puddles } = geo;
    const level = useDerivedValue(() => lerp(emptyY, fillY, progress.value));
    const rainOn = useDerivedValue(() => 1 - smoothstep(0.96, 1, progress.value));

    const water = useDerivedValue(() => {
        const b = Skia.PathBuilder.Make();
        const y0 = level.value, t = elapsedMs.value;
        const amp = 1.5 + 1.5 * rainOn.value;
        b.moveTo(cx - JW, B + 2);
        for (let x = cx - JW / 2 - 2; x <= cx + JW / 2 + 2; x += 6) b.lineTo(x, y0 + Math.sin(x / 14 + t / 380) * amp);
        b.lineTo(cx + JW, B + 2);
        b.close();
        return b.build();
    });

    const rain = useDerivedValue(() => {
        const b = Skia.PathBuilder.Make();
        if (rainOn.value <= 0) return b.build();
        const t = elapsedMs.value;
        for (let i = 0; i < drops.length; i++) {
            const d = drops[i];
            const y = ((t * d.speed + d.off) % (h + 60)) - 30;
            b.moveTo(d.x - d.len * 0.15, y - d.len);
            b.lineTo(d.x, y);
        }
        return b.build();
    });

    // a few drops fall right into the jar and ripple the surface
    const intoJar = useDerivedValue(() => {
        const dropsB = Skia.PathBuilder.Make();
        const ripples = Skia.PathBuilder.Make();
        if (rainOn.value <= 0) return { drops: dropsB.build(), ripples: ripples.build() };
        const t = elapsedMs.value, y1 = level.value;
        for (let i = 0; i < into.length; i++) {
            const d = into[i];
            const k = ((t + d.off) % d.period) / d.period;
            if (k < 0.7) {
                const y = lerp(-20, y1, k / 0.7);
                dropsB.moveTo(d.x, y - 14);
                dropsB.lineTo(d.x, y);
            } else {
                const r = ((k - 0.7) / 0.3) * neckHalf * 0.9;
                ripples.addOval(Skia.XYWHRect(d.x - r, y1 - r * 0.22, r * 2, r * 0.44));
            }
        }
        for (let i = 0; i < puddles.length; i++) {
            const pd = puddles[i];
            const k = ((t + pd.off) % pd.period) / pd.period;
            const r = k * minSide * 0.04;
            ripples.addOval(Skia.XYWHRect(pd.x - r, pd.y - r * 0.25, r * 2, r * 0.5));
        }
        return { drops: dropsB.build(), ripples: ripples.build() };
    });
    const jarDrops = useDerivedValue(() => intoJar.value.drops);
    const ripplePath = useDerivedValue(() => intoJar.value.ripples);
    const rainOpacity = useDerivedValue(() => 0.5 * rainOn.value);

    const skyColors = useDerivedValue(() => {
        const k = smoothstep(0.9, 1, progress.value);
        return [interpolateColor(k, [0, 1], ['#2B3A5C', '#4E8FD6']), interpolateColor(k, [0, 1], ['#5D7391', '#BFE3FF'])];
    });
    const rainbow = useDerivedValue(() => smoothstep(0.95, 1, progress.value));
    const starGlow = useDerivedValue(() => 0.6 + 0.4 * smoothstep(0.97, 1, progress.value) + 0.1 * Math.sin(elapsedMs.value / 500));

    return (
        <SceneCanvas style={{ width: w, height: h }}>
            <Rect x={0} y={0} width={w} height={groundY}>
                <LinearGradient start={vec(0, 0)} end={vec(0, groundY)} colors={skyColors} />
            </Rect>
            <Group opacity={rainbow}>
                {['#FF5470', '#FF9E2C', '#FFD23F', '#5CFFB0', '#22E1FF', '#7C5CFF'].map((c, i) => (
                    <Circle key={c} cx={w * 0.5} cy={groundY} r={Math.max(w, h) * 0.5 - i * minSide * 0.03} style="stroke" strokeWidth={minSide * 0.03} color={c} opacity={0.5} />
                ))}
            </Group>
            <Path path={geo.hills} color="#36506B" />
            <Rect x={0} y={groundY} width={w} height={h - groundY}>
                <LinearGradient start={vec(0, groundY)} end={vec(0, h)} colors={['#3E6B4A', '#22402C']} />
            </Rect>
            <Path path={ripplePath} style="stroke" strokeWidth={1.2} color="#DDEEFF" opacity={rainOpacity} />

            {/* stone under the jar */}
            <Oval x={cx - JW * 0.7} y={B - minSide * 0.02} width={JW * 1.4} height={minSide * 0.07} color="#5B6475" />

            {/* water inside the jar */}
            <Group clip={geo.inside}>
                <Rect x={cx - JW} y={T} width={JW * 2} height={JH} color="#FFFFFF" opacity={0.08} />
                <Path path={water}>
                    <LinearGradient start={vec(0, fillY)} end={vec(0, B)} colors={WATER} />
                </Path>
            </Group>

            {/* fill line + star: the goal */}
            <Path path={geo.fillLine} style="stroke" strokeWidth={2.5} color="#FFFFFF" opacity={0.85}>
                <DashPathEffect intervals={[8, 6]} />
            </Path>
            <Path path={geo.star} color="#FFD23F" opacity={starGlow}>
                <BlurMask blur={3} style="solid" />
            </Path>

            {/* glass */}
            <Path path={geo.open} style="stroke" strokeWidth={Math.max(3, JW * 0.025)} color="#E6F4FF" opacity={0.8} strokeJoin="round" />
            <Rect x={cx - neckHalf - 4} y={T - 4} width={neckHalf * 2 + 8} height={8} color="#E6F4FF" opacity={0.85} />
            <Rect x={cx - JW * 0.38} y={shoulderY + JH * 0.1} width={JW * 0.06} height={JH * 0.45} color="#FFFFFF" opacity={0.25} />

            <Path path={jarDrops} style="stroke" strokeWidth={2} color="#CFE9FF" strokeCap="round" />
            <Path path={rain} style="stroke" strokeWidth={1.4} color="#CFE0F5" opacity={rainOpacity} strokeCap="round" />
        </SceneCanvas>
    );
}
