import React, { useMemo } from 'react';
import { BlurMask, Circle, Group, LinearGradient, Path, PathOp, Rect, Skia, vec } from '@shopify/react-native-skia';
import { SceneCanvas } from './scene-canvas';
import { interpolateColor, useDerivedValue } from 'react-native-reanimated';
import { SceneProps } from './types';
import { lerp, mulberry32, smoothstep } from './util';

// "Sunset Sea" (relax): the sun slowly sinks into a calm sea while a small sailboat drifts across.
// By the end the sky is night - stars and the moon come out.

const STOPS = [0, 0.55, 1];

export function SunsetSeaScene({ progress, elapsedMs, width: w, height: h }: SceneProps) {
    const hy = h * 0.6; // horizon
    const sunR = Math.min(w, h) * 0.09;
    const boatW = Math.max(60, Math.min(w * 0.13, 130));

    const geo = useMemo(() => {
        const rnd = mulberry32(5);
        const stars = Array.from({ length: 90 }, () => ({ x: rnd() * w, y: rnd() * hy * 0.85, r: 0.6 + rnd() * 1.4, ph: rnd() * 10 }));
        const mr = Math.min(w, h) * 0.045;
        const moon = Skia.Path.MakeFromOp(
            Skia.Path.Circle(w * 0.8, h * 0.14, mr),
            Skia.Path.Circle(w * 0.8 + mr * 0.45, h * 0.14 - mr * 0.2, mr * 0.9),
            PathOp.Difference,
        ) ?? Skia.Path.Circle(w * 0.8, h * 0.14, mr);
        const hull = Skia.PathBuilder.Make();
        hull.moveTo(-boatW * 0.5, 0);
        hull.lineTo(boatW * 0.5, 0);
        hull.lineTo(boatW * 0.36, boatW * 0.16);
        hull.lineTo(-boatW * 0.38, boatW * 0.16);
        hull.close();
        const sail = Skia.PathBuilder.Make();
        sail.moveTo(-boatW * 0.02, -boatW * 0.75);
        sail.quadTo(boatW * 0.32, -boatW * 0.35, boatW * 0.34, -boatW * 0.06);
        sail.lineTo(-boatW * 0.02, -boatW * 0.06);
        sail.close();
        sail.moveTo(-boatW * 0.07, -boatW * 0.6);
        sail.lineTo(-boatW * 0.36, -boatW * 0.06);
        sail.lineTo(-boatW * 0.07, -boatW * 0.06);
        sail.close();
        return { stars, moon, hull: hull.build(), sail: sail.build() };
    }, [w, h, hy, boatW]);

    const skyColors = useDerivedValue(() => {
        const p = progress.value;
        return [
            interpolateColor(p, STOPS, ['#3B6FB6', '#2B2D6B', '#040820']),
            interpolateColor(p, STOPS, ['#F6B26B', '#C94F6D', '#111A45']),
            interpolateColor(p, STOPS, ['#FFE0A3', '#FF8A4C', '#24306B']),
        ];
    });
    const seaColors = useDerivedValue(() => {
        const p = progress.value;
        return [
            interpolateColor(p, STOPS, ['#3A86B8', '#4A3A7A', '#0E1640']),
            interpolateColor(p, STOPS, ['#123E6B', '#1A1A45', '#050A20']),
        ];
    });

    const sunY = useDerivedValue(() => lerp(hy - h * 0.38, hy + sunR * 1.3, Math.pow(progress.value, 1.1)));
    const sunColor = useDerivedValue(() => interpolateColor(progress.value, [0, 0.6, 1], ['#FFF1B8', '#FF9A4C', '#FF5A3C']));
    const sunGlow = useDerivedValue(() => 0.5 * (1 - smoothstep(0.85, 1, progress.value)));

    // shimmering reflection under the sun
    const reflection = useDerivedValue(() => {
        const b = Skia.PathBuilder.Make();
        const p = progress.value;
        if (p >= 0.98) return b.build();
        const t = elapsedMs.value;
        const rows = 12;
        for (let i = 0; i < rows; i++) {
            const y = hy + 6 + i * ((h - hy) * 0.55) / rows;
            const width = sunR * (1.4 - i * 0.07) * (0.7 + 0.3 * Math.sin(t / 500 + i * 1.3));
            b.addRect(Skia.XYWHRect(w / 2 - width / 2 + Math.sin(t / 900 + i) * 6, y, width, 2.2));
        }
        return b.build();
    });
    const reflectionOpacity = useDerivedValue(() => 0.55 * (1 - smoothstep(0.7, 0.98, progress.value)));

    const waves = useDerivedValue(() => {
        const b = Skia.PathBuilder.Make();
        const t = elapsedMs.value;
        for (let j = 0; j < 5; j++) {
            const y0 = hy + (h - hy) * (0.12 + j * 0.18);
            const amp = 2 + j * 1.5;
            const len = 60 + j * 30;
            b.moveTo(0, y0);
            for (let x = 0; x <= w; x += 12) {
                b.lineTo(x, y0 + Math.sin(x / len + t / (1400 - j * 120) + j) * amp);
            }
        }
        return b.build();
    });

    const starsPath = useDerivedValue(() => {
        const b = Skia.PathBuilder.Make();
        const t = elapsedMs.value;
        for (let i = 0; i < geo.stars.length; i++) {
            const s = geo.stars[i];
            b.addCircle(s.x, s.y, s.r * (0.75 + 0.25 * Math.sin(t / 700 + s.ph)));
        }
        return b.build();
    });
    const starsOpacity = useDerivedValue(() => smoothstep(0.6, 1, progress.value));
    const moonOpacity = useDerivedValue(() => smoothstep(0.75, 1, progress.value));

    const boatTransform = useDerivedValue(() => {
        const x = lerp(w * 0.12, w * 0.88, progress.value);
        const t = elapsedMs.value;
        const y = hy + (h - hy) * 0.3 + Math.sin(t / 800) * 3;
        return [{ translateX: x }, { translateY: y }, { rotate: Math.sin(t / 1100) * 0.04 }];
    });
    const sailColor = useDerivedValue(() => interpolateColor(progress.value, STOPS, ['#FFF8EC', '#FFD2B8', '#AEB6DA']));
    const lantern = useDerivedValue(() => smoothstep(0.7, 1, progress.value));

    return (
        <SceneCanvas style={{ width: w, height: h }}>
            <Rect x={0} y={0} width={w} height={hy}>
                <LinearGradient start={vec(0, 0)} end={vec(0, hy)} colors={skyColors} />
            </Rect>
            <Path path={starsPath} color="#FFFFFF" opacity={starsOpacity} />
            <Path path={geo.moon} color="#F4F1E0" opacity={moonOpacity}>
                <BlurMask blur={2} style="solid" />
            </Path>

            <Group clip={Skia.XYWHRect(0, 0, w, hy)}>
                <Circle cx={w / 2} cy={sunY} r={sunR * 2.4} color={sunColor} opacity={sunGlow}>
                    <BlurMask blur={50} style="normal" />
                </Circle>
                <Circle cx={w / 2} cy={sunY} r={sunR} color={sunColor} />
            </Group>

            <Rect x={0} y={hy} width={w} height={h - hy}>
                <LinearGradient start={vec(0, hy)} end={vec(0, h)} colors={seaColors} />
            </Rect>
            <Path path={reflection} color="#FFD08A" opacity={reflectionOpacity} />
            <Path path={waves} style="stroke" strokeWidth={1.5} color="#FFFFFF" opacity={0.12} />

            <Group transform={boatTransform}>
                <Circle cx={-boatW * 0.05} cy={-boatW * 0.1} r={boatW * 0.25} color="#FFC46B" opacity={lantern}>
                    <BlurMask blur={14} style="normal" />
                </Circle>
                <Rect x={-boatW * 0.05} y={-boatW * 0.78} width={boatW * 0.03} height={boatW * 0.78} color="#3A2A2A" />
                <Path path={geo.sail} color={sailColor} />
                <Path path={geo.hull} color="#2A1E2E" />
                <Circle cx={-boatW * 0.05} cy={-boatW * 0.1} r={boatW * 0.035} color="#FFE6A8" opacity={lantern} />
            </Group>
        </SceneCanvas>
    );
}
