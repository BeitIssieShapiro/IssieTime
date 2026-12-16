import React, { useMemo } from 'react';
import { BlurMask, Circle, DashPathEffect, Group, LinearGradient, Path, Rect, RoundedRect, Skia, vec } from '@shopify/react-native-skia';
import { SceneCanvas } from './scene-canvas';
import { useDerivedValue } from 'react-native-reanimated';
import { SceneProps } from './types';
import { mulberry32, polylinePoint } from './util';

// "Race Laps" (adventure): a race car speeds around a circuit seen from above. The whole track is on
// screen, and a row of lap lights in the infield shows from the start how many laps there are - one
// lights up each time the car crosses the checkered line; the last lap ends exactly when time is up.
// The car moves at a steady speed, so lap lights + car position = time left. Longer timers get more laps.

const CAR = '#FF4FD8';
const CAR2 = '#7C5CFF';
const LIGHT = '#FFD23F';

export function RaceLapsScene({ progress, elapsedMs, width: w, height: h, durationSec }: SceneProps) {
    const minSide = Math.min(w, h);
    const top = Math.max(96, h * 0.12);
    const pad = minSide * 0.1;
    const trackW = Math.max(26, minSide * 0.09);
    const laps = Math.max(3, Math.min(12, Math.round(durationSec / 10)));

    const geo = useMemo(() => {
        const rnd = mulberry32(3);
        // center line = rounded rectangle, sampled clockwise starting mid-top (the finish line)
        const x0 = pad, y0 = top + trackW * 0.6, x1 = w - pad, y1 = h - pad;
        const r = Math.min((x1 - x0) / 2, (y1 - y0) / 2) * 0.85;
        const xs: number[] = [], ys: number[] = [], ls: number[] = [];
        let total = 0;
        const push = (x: number, y: number) => {
            if (xs.length) total += Math.hypot(x - xs[xs.length - 1], y - ys[ys.length - 1]);
            xs.push(x); ys.push(y); ls.push(total);
        };
        const line = (ax: number, ay: number, bx: number, by: number) => {
            const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 4));
            for (let i = 1; i <= n; i++) push(ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n);
        };
        const arc = (cx: number, cy: number, a0: number) => {
            const n = Math.ceil((r * Math.PI) / 2 / 4);
            for (let i = 1; i <= n; i++) {
                const a = a0 + ((Math.PI / 2) * i) / n;
                push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
            }
        };
        const mx = (x0 + x1) / 2;
        push(mx, y0);
        line(mx, y0, x1 - r, y0);
        arc(x1 - r, y0 + r, -Math.PI / 2);
        line(x1, y0 + r, x1, y1 - r);
        arc(x1 - r, y1 - r, 0);
        line(x1 - r, y1, x0 + r, y1);
        arc(x0 + r, y1 - r, Math.PI / 2);
        line(x0, y1 - r, x0, y0 + r);
        arc(x0 + r, y0 + r, Math.PI);
        line(x0 + r, y0, mx, y0);

        const pb = Skia.PathBuilder.Make();
        pb.moveTo(xs[0], ys[0]);
        for (let i = 1; i < xs.length; i++) pb.lineTo(xs[i], ys[i]);
        pb.close();
        const track = pb.build();

        // crowd: dots in the stands just outside the track
        const crowd: { x: number; y: number; c: string; ph: number }[] = [];
        const colors = ['#FF5470', '#22E1FF', '#FFD23F', '#5CFFB0', '#F3F5FF', '#A78BFA'];
        const gap = trackW * 0.95;
        for (let i = 0; i < xs.length; i += 5) {
            // outward normal of a clockwise loop
            const j = Math.min(xs.length - 1, i + 1);
            const dx = xs[j] - xs[i], dy = ys[j] - ys[i], len = Math.hypot(dx, dy) || 1;
            const nx = -dy / len, ny = dx / len;
            for (let row = 0; row < 2; row++) {
                const x = xs[i] + nx * (gap + row * 7) * -1, y = ys[i] + ny * (gap + row * 7) * -1;
                if (x < 4 || x > w - 4 || y < top - 10 || y > h - 4) continue;
                crowd.push({ x, y, c: colors[Math.floor(rnd() * colors.length)], ph: rnd() * 10 });
            }
        }
        // lap lights in the infield
        const lightR = Math.max(6, Math.min(trackW * 0.32, ((x1 - x0) - trackW * 3) / (laps * 2.8)));
        const lights = Array.from({ length: laps }, (_, i) => ({
            x: mx + (i - (laps - 1) / 2) * lightR * 2.8,
            y: (y0 + y1) / 2,
        }));
        const finish = { x: mx, y: y0 };
        return { xs, ys, ls, total, track, crowd, lights, lightR, finish, inner: { x0, y0, x1, y1, r } };
    }, [w, h, top, pad, trackW, laps]);

    const { xs, ys, ls, total, crowd, lights, lightR } = geo;
    const carL = trackW * 0.62, carW = trackW * 0.34;

    const carT = useDerivedValue(() => {
        const d = progress.value * laps * total;
        const m = d >= laps * total ? total : d % total;
        const p = polylinePoint(xs, ys, ls, m);
        const a = polylinePoint(xs, ys, ls, Math.max(0, m - 6));
        const b = polylinePoint(xs, ys, ls, Math.min(total, m + 6));
        return [{ translateX: p.x }, { translateY: p.y }, { rotate: Math.atan2(b.y - a.y, b.x - a.x) }];
    });
    // light trail behind the car (start/end are fractions of one lap of the track path)
    const trailFrac = Math.min(0.15, (trackW * 4) / total);
    const lapFrac = useDerivedValue(() => {
        const q = progress.value * laps;
        return q >= laps ? 1 : q - Math.floor(q);
    });
    const trailStart = useDerivedValue(() => Math.max(0, lapFrac.value - trailFrac));

    const lightPaths = useDerivedValue(() => {
        const done = Math.floor(progress.value * laps + 1e-6);
        const on = Skia.PathBuilder.Make(), off = Skia.PathBuilder.Make(), cur = Skia.PathBuilder.Make();
        const t = elapsedMs.value;
        for (let i = 0; i < lights.length; i++) {
            const L = lights[i];
            if (i < done) on.addCircle(L.x, L.y, lightR);
            else {
                off.addCircle(L.x, L.y, lightR);
                if (i === done) cur.addCircle(L.x, L.y, lightR * (1.25 + 0.12 * Math.sin(t / 200)));
            }
        }
        return { on: on.build(), off: off.build(), cur: cur.build() };
    });
    const lightsOn = useDerivedValue(() => lightPaths.value.on);
    const lightsOff = useDerivedValue(() => lightPaths.value.off);
    const lightCur = useDerivedValue(() => lightPaths.value.cur);

    const crowdPath = useMemo(() => {
        const byColor: Record<string, ReturnType<typeof Skia.PathBuilder.Make>> = {};
        crowd.forEach(c => {
            if (!byColor[c.c]) byColor[c.c] = Skia.PathBuilder.Make();
            byColor[c.c].addCircle(c.x, c.y, 2.6);
        });
        return Object.entries(byColor).map(([c, b]) => ({ c, p: b.build() }));
    }, [crowd]);
    // the crowd cheers (bounces) when the car passes the finish
    const cheer = useDerivedValue(() => {
        const lapPos = lapFrac.value;
        const near = Math.min(lapPos, 1 - lapPos) * total < trackW * 4 ? 1 : 0;
        return [{ translateY: near * Math.abs(Math.sin(elapsedMs.value / 70)) * -2 }];
    });

    const flagCell = trackW / 4;
    const { inner, finish } = geo;

    return (
        <SceneCanvas style={{ width: w, height: h }}>
            <Rect x={0} y={0} width={w} height={h}>
                <LinearGradient start={vec(0, 0)} end={vec(0, h)} colors={['#0B2A1E', '#0F3B2A']} />
            </Rect>
            {/* infield */}
            <RoundedRect x={inner.x0 + trackW} y={inner.y0 + trackW} width={inner.x1 - inner.x0 - trackW * 2} height={inner.y1 - inner.y0 - trackW * 2} r={Math.max(4, inner.r - trackW)} color="#14532D" opacity={0.6} />

            <Group transform={cheer}>
                {crowdPath.map(({ c, p }) => <Path key={c} path={p} color={c} />)}
            </Group>

            {/* track: curbs, asphalt, center dashes */}
            <Path path={geo.track} style="stroke" strokeWidth={trackW + 8} color="#F3F5FF" />
            <Path path={geo.track} style="stroke" strokeWidth={trackW + 8} color="#FF5470">
                <DashPathEffect intervals={[12, 12]} />
            </Path>
            <Path path={geo.track} style="stroke" strokeWidth={trackW} color="#2B2F45" />
            <Path path={geo.track} style="stroke" strokeWidth={2} color="#F3F5FF" opacity={0.5}>
                <DashPathEffect intervals={[14, 12]} />
            </Path>

            {/* checkered finish line */}
            {Array.from({ length: 8 }, (_, i) => (
                <Rect key={i} x={finish.x - flagCell + (i % 2) * flagCell} y={finish.y - trackW / 2 + Math.floor(i / 2) * flagCell}
                    width={flagCell} height={flagCell} color={(i + Math.floor(i / 2)) % 2 ? '#111111' : '#F3F5FF'} />
            ))}

            {/* lap lights */}
            <Path path={lightsOff} color="#0B1026" opacity={0.7} />
            <Path path={lightsOff} style="stroke" strokeWidth={2} color={LIGHT} opacity={0.45} />
            <Path path={lightCur} style="stroke" strokeWidth={2} color={LIGHT} />
            <Path path={lightsOn} color={LIGHT}>
                <BlurMask blur={6} style="solid" />
            </Path>

            {/* trail + car */}
            <Path path={geo.track} start={trailStart} end={lapFrac} style="stroke" strokeWidth={carW * 0.8} color={CAR} opacity={0.45} strokeCap="round">
                <BlurMask blur={6} style="normal" />
            </Path>
            <Group transform={carT}>
                <Rect x={-carL * 0.38} y={-carW * 0.68} width={carL * 0.22} height={carW * 0.26} color="#111111" />
                <Rect x={-carL * 0.38} y={carW * 0.42} width={carL * 0.22} height={carW * 0.26} color="#111111" />
                <Rect x={carL * 0.2} y={-carW * 0.64} width={carL * 0.18} height={carW * 0.22} color="#111111" />
                <Rect x={carL * 0.2} y={carW * 0.42} width={carL * 0.18} height={carW * 0.22} color="#111111" />
                <RoundedRect x={-carL / 2} y={-carW / 2} width={carL} height={carW} r={carW * 0.4}>
                    <LinearGradient start={vec(-carL / 2, 0)} end={vec(carL / 2, 0)} colors={[CAR2, CAR]} />
                </RoundedRect>
                <Rect x={-carL * 0.55} y={-carW * 0.55} width={carL * 0.1} height={carW * 1.1} color={CAR2} />
                <RoundedRect x={-carL * 0.08} y={-carW * 0.25} width={carL * 0.26} height={carW * 0.5} r={carW * 0.2} color="#0A0F2C" />
                <Circle cx={carL * 0.48} cy={-carW * 0.28} r={carW * 0.1} color="#FFF6C8" />
                <Circle cx={carL * 0.48} cy={carW * 0.28} r={carW * 0.1} color="#FFF6C8" />
            </Group>
        </SceneCanvas>
    );
}
