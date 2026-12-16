import React, { useMemo } from 'react';
import { BlurMask, Circle, Group, LinearGradient, Path, Rect, RoundedRect, Skia, vec } from '@shopify/react-native-skia';
import { SceneCanvas } from './scene-canvas';
import { useDerivedValue } from 'react-native-reanimated';
import { SceneProps } from './types';

// "Hourglass" (relax): a glass-and-brass hourglass on a dusk background with slowly drifting
// bokeh lights. Few moving parts on purpose - it should stay in the background.

const SAND_LIGHT = '#FFD98A';
const SAND_DARK = '#E8963C';
const BRASS_LIGHT = '#F6D28B';
const BRASS_DARK = '#A8742E';

interface BokehDef { x: number; y: number; r: number; speed: number; color: string }

function Bokeh({ b, elapsedMs, height }: { b: BokehDef; elapsedMs: SceneProps['elapsedMs']; height: number }) {
    const transform = useDerivedValue(() => {
        const span = height + b.r * 2;
        const y = (((b.y - elapsedMs.value * b.speed) % span) + span) % span - b.r;
        return [{ translateX: b.x + Math.sin(elapsedMs.value / 4000 + b.x) * 12 }, { translateY: y }];
    });
    return (
        <Group transform={transform}>
            <Circle cx={0} cy={0} r={b.r} color={b.color} opacity={0.16}>
                <BlurMask blur={b.r * 0.5} style="normal" />
            </Circle>
        </Group>
    );
}

export function HourglassScene({ progress, elapsedMs, width, height }: SceneProps) {
    const geo = useMemo(() => {
        const gh = Math.min(height * 0.74, width * 1.15);
        const gw = gh * 0.56;
        const cx = width / 2;
        const cy = height / 2;
        const capH = gh * 0.055;
        const y0 = cy - gh / 2 + capH; // top of glass
        const y1 = cy + gh / 2 - capH; // bottom of glass
        const bw = gw * 0.44; // bulb half-width
        const nw = gw * 0.035; // neck half-width
        const half = cy - y0;

        const glass = Skia.PathBuilder.Make();
        glass.moveTo(cx - bw, y0);
        glass.cubicTo(cx - bw, y0 + half * 0.62, cx - nw, cy - half * 0.28, cx - nw, cy);
        glass.cubicTo(cx - nw, cy + half * 0.28, cx - bw, y1 - half * 0.62, cx - bw, y1);
        glass.lineTo(cx + bw, y1);
        glass.cubicTo(cx + bw, y1 - half * 0.62, cx + nw, cy + half * 0.28, cx + nw, cy);
        glass.cubicTo(cx + nw, cy - half * 0.28, cx + bw, y0 + half * 0.62, cx + bw, y0);
        glass.close();

        const highlight = Skia.PathBuilder.Make();
        highlight.moveTo(cx - bw * 0.72, y0 + half * 0.1);
        highlight.cubicTo(cx - bw * 0.74, y0 + half * 0.5, cx - bw * 0.4, cy - half * 0.3, cx - nw * 3, cy - half * 0.12);
        highlight.moveTo(cx - nw * 3, cy + half * 0.12);
        highlight.cubicTo(cx - bw * 0.4, cy + half * 0.3, cx - bw * 0.74, y1 - half * 0.5, cx - bw * 0.72, y1 - half * 0.1);

        const bokeh = Array.from({ length: 9 }, (_, i) => {
            const rnd = (n: number) => {
                const v = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453;
                return v - Math.floor(v);
            };
            return {
                x: rnd(1) * width,
                y: rnd(2) * height,
                r: Math.min(width, height) * (0.04 + rnd(3) * 0.08),
                speed: 0.004 + rnd(4) * 0.008,
                color: i % 3 === 0 ? '#FF9EC7' : i % 3 === 1 ? '#FFC874' : '#9FB8FF',
            };
        });
        return { gh, gw, cx, cy, capH, y0, y1, bw, nw, glass: glass.build(), highlight: highlight.build(), bokeh };
    }, [width, height]);

    const { cx, cy, y0, y1, gw, gh, capH, bw } = geo;
    const startY = y0 + (cy - y0) * 0.22; // top bulb starts ~full

    const topSand = useDerivedValue(() => {
        const p = progress.value;
        // the bulb narrows toward the neck, so the level drops faster near the end
        const level = startY + (cy - startY) * (1 - Math.pow(1 - p, 0.6));
        const dip = Math.min((cy - level) * 0.35, gw * 0.12) * (p > 0 ? 1 : 0);
        const path = Skia.PathBuilder.Make();
        if (p >= 1) return path.build();
        path.moveTo(cx - gw, level);
        path.quadTo(cx, level + dip * 2, cx + gw, level);
        path.lineTo(cx + gw, cy + 1);
        path.lineTo(cx - gw, cy + 1);
        path.close();
        return path.build();
    });

    const pileTop = useDerivedValue(() => {
        const p = progress.value;
        const base = y1 - (y1 - cy) * 0.55 * p;
        const mound = (y1 - cy) * 0.16 * Math.min(1, p * 5);
        return { base, peak: base - mound };
    });

    const bottomSand = useDerivedValue(() => {
        const { base, peak } = pileTop.value;
        const path = Skia.PathBuilder.Make();
        if (progress.value <= 0) return path.build();
        path.moveTo(cx - gw, y1 + 1);
        path.lineTo(cx - gw, base);
        path.quadTo(cx - gw * 0.25, base, cx, peak);
        path.quadTo(cx + gw * 0.25, base, cx + gw, base);
        path.lineTo(cx + gw, y1 + 1);
        path.close();
        return path.build();
    });

    const stream = useDerivedValue(() => {
        const p = progress.value;
        const path = Skia.PathBuilder.Make();
        if (p <= 0 || p >= 1) return path.build();
        const bottom = pileTop.value.peak;
        path.addRect(Skia.XYWHRect(cx - 1.2, cy - 2, 2.4, bottom - cy + 2));
        // a few grains tumbling down the stream
        const len = bottom - cy;
        for (let i = 0; i < 7; i++) {
            const y = cy + ((elapsedMs.value * 0.32 + (i * len) / 7) % len);
            const x = cx + Math.sin(elapsedMs.value / 70 + i * 2.1) * 1.8;
            path.addCircle(x, y, 1.6);
        }
        return path.build();
    });

    const capW = bw * 2 + gw * 0.2;
    const postX = bw + gw * 0.07;

    return (
        <SceneCanvas style={{ width, height }}>
            <Rect x={0} y={0} width={width} height={height}>
                <LinearGradient start={vec(0, 0)} end={vec(width * 0.3, height)} colors={['#0D1B3D', '#2B1C4F', '#5A2A4F']} />
            </Rect>
            {geo.bokeh.map((b, i) => (
                <Bokeh key={i} b={b} elapsedMs={elapsedMs} height={height} />
            ))}

            {/* warm glow behind the glass */}
            <Circle cx={cx} cy={cy} r={gh * 0.45} color="#FFB547" opacity={0.12}>
                <BlurMask blur={60} style="normal" />
            </Circle>

            {/* posts */}
            {[-1, 1].map(side => (
                <RoundedRect key={side} x={cx + side * postX - gw * 0.025} y={y0 - capH * 0.2} width={gw * 0.05} height={y1 - y0 + capH * 0.4} r={gw * 0.025}>
                    <LinearGradient start={vec(cx + side * postX - gw * 0.025, 0)} end={vec(cx + side * postX + gw * 0.025, 0)} colors={[BRASS_DARK, BRASS_LIGHT, BRASS_DARK]} />
                </RoundedRect>
            ))}

            {/* glass + sand */}
            <Path path={geo.glass} color="#FFFFFF" opacity={0.07} />
            <Group clip={geo.glass}>
                <Path path={topSand}>
                    <LinearGradient start={vec(0, y0)} end={vec(0, cy)} colors={[SAND_LIGHT, SAND_DARK]} />
                </Path>
                <Path path={bottomSand}>
                    <LinearGradient start={vec(0, cy)} end={vec(0, y1)} colors={[SAND_LIGHT, SAND_DARK]} />
                </Path>
            </Group>
            <Path path={stream} color={SAND_LIGHT} />
            <Path path={geo.glass} style="stroke" strokeWidth={2.5} color="#FFFFFF" opacity={0.5} />
            <Path path={geo.highlight} style="stroke" strokeWidth={4} strokeCap="round" color="#FFFFFF" opacity={0.22} />

            {/* caps */}
            {[y0 - capH, y1].map((y, i) => (
                <RoundedRect key={i} x={cx - capW / 2} y={y} width={capW} height={capH} r={capH * 0.35}>
                    <LinearGradient start={vec(0, y)} end={vec(0, y + capH)} colors={[BRASS_LIGHT, BRASS_DARK]} />
                </RoundedRect>
            ))}
        </SceneCanvas>
    );
}
