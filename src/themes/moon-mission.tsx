import React, { useMemo } from 'react';
import { BlurMask, Circle, Group, LinearGradient, Path, RadialGradient, Rect, Skia, vec } from '@shopify/react-native-skia';
import { SceneCanvas } from './scene-canvas';
import { SharedValue, useDerivedValue } from 'react-native-reanimated';
import { SceneProps } from './types';
import { lerp, mulberry32, smoothstep } from './util';

// "Moon Mission" (adventure): we ride behind the rocket as it flies *into* the screen toward the moon.
// Everything lives in one 3D space projected with perspective, so nothing pops up from nowhere:
// the moon is a tiny disc at the vanishing point from the start and grows all the way; stars and
// planets along the route are visible far ahead, grow as we approach and slide past us.
//
// World units: moon radius = 1. Camera at z = zCam looking down +z. The distance to the moon shrinks
// exponentially (dz = DZ0 * (DZ1/DZ0)^p), so the moon grows at a steady perceived rate and the
// rocket slows down as it arrives.

const DZ0 = 24; // distance to the moon at the start
const DZ1 = 2.1; // distance at arrival (moon big, but still whole on screen)
const MOON_Z = DZ0;

const PLANETS = [
    { z: 6, x: -1.6, y: -0.7, r: 0.45, c1: '#FF9F5A', c2: '#B4325A', ring: false },
    { z: 12.5, x: 1.7, y: 0.5, r: 0.6, c1: '#7CE0FF', c2: '#3B4FD9', ring: true },
    { z: 17.5, x: -1.5, y: 0.55, r: 0.35, c1: '#B6FF8A', c2: '#2E8F6B', ring: false },
    { z: 20.8, x: 1.25, y: -0.6, r: 0.22, c1: '#FFD45E', c2: '#C2410C', ring: false },
].sort((a, b) => b.z - a.z); // far ones first (painter's order)

function camZ(p: number) {
    'worklet';
    return MOON_Z - DZ0 * Math.pow(DZ1 / DZ0, p);
}

export function MoonMissionScene({ progress, elapsedMs, width: w, height: h }: SceneProps) {
    const minSide = Math.min(w, h);
    const f = minSide * 0.95; // focal length, px
    const vx = w / 2;
    const vy = h * 0.4; // vanishing point (the moon sits here)
    const moonPx = 100; // moon drawn at this radius, then scaled

    const geo = useMemo(() => {
        const rnd = mulberry32(7);
        // stars spread through the whole journey; at each depth they cover the visible frustum
        const stars = Array.from({ length: 420 }, () => {
            const z = 0.3 + rnd() * (MOON_Z + 6);
            const spanX = ((w / 2) / f) * z * 1.3;
            const spanY = ((h / 2) / f) * z * 1.3;
            return { x: (rnd() * 2 - 1) * spanX, y: (rnd() * 2 - 1) * spanY, z };
        });
        const craters = Array.from({ length: 14 }, () => ({ a: rnd() * Math.PI * 2, d: Math.sqrt(rnd()) * 0.85, r: 0.04 + rnd() * 0.1 }));
        return { stars, craters };
    }, [w, h, f]);

    const zCam = useDerivedValue(() => camZ(progress.value));

    // stars as short streaks pointing away from the vanishing point; streak length ~ speed
    const starPaths = useDerivedValue(() => {
        const far = Skia.PathBuilder.Make();
        const near = Skia.PathBuilder.Make();
        const zc = zCam.value;
        const moving = progress.value < 1;
        const streak = moving ? 0.035 * (MOON_Z - zc) : 0; // speed is proportional to the remaining distance
        for (let i = 0; i < geo.stars.length; i++) {
            const s = geo.stars[i];
            const dz = s.z - zc;
            if (dz < 0.15) continue; // passed us
            const sx = vx + (s.x / dz) * f;
            const sy = vy + (s.y / dz) * f;
            if (sx < -20 || sx > w + 20 || sy < -20 || sy > h + 20) continue;
            const dz2 = dz + streak;
            const tx = vx + (s.x / dz2) * f;
            const ty = vy + (s.y / dz2) * f;
            const b = dz < 6 ? near : far;
            b.moveTo(tx, ty);
            b.lineTo(sx + 0.01, sy);
        }
        return { far: far.build(), near: near.build() };
    });
    const farStars = useDerivedValue(() => starPaths.value.far);
    const nearStars = useDerivedValue(() => starPaths.value.near);

    const moonTransform = useDerivedValue(() => {
        const r = f / (MOON_Z - zCam.value); // px radius of a radius-1 moon
        return [{ translateX: vx }, { translateY: vy }, { scale: r / moonPx }];
    });
    const arrival = useDerivedValue(() => smoothstep(0.94, 1, progress.value));

    // rocket seen from behind, riding just ahead of the camera
    const rs = Math.max(60, Math.min(minSide * 0.17, 140));
    // The rocket flies away from us: over the whole journey it rises up the screen and gets smaller,
    // ending on the moon's lower half. It leans to the side (so it reads as a ship) while its nose
    // keeps pointing toward the vanishing point.
    const endY = vy + (f / DZ1) * 0.45;
    const rocketTransform = useDerivedValue(() => {
        const t = elapsedMs.value;
        const p = progress.value;
        const calm = 1 - arrival.value;
        const x = vx + Math.sin(t / 1300) * w * 0.05 * calm;
        const y = lerp(h * 0.8, endY, p) + Math.sin(t / 700) * 4 * calm;
        const toTarget = Math.atan2(vx - x, y - vy); // nose toward the vanishing point
        return [{ translateX: x }, { translateY: y }, { rotate: toTarget + 0.42 + Math.sin(t / 1600) * 0.06 }, { scale: lerp(1, 0.4, p) }];
    });
    const flameR = useDerivedValue(() => {
        const t = elapsedMs.value;
        return rs * (0.28 + 0.05 * Math.sin(t / 37) + 0.03 * Math.sin(t / 19)) * (1 - 0.7 * arrival.value);
    });
    const flameGlowR = useDerivedValue(() => flameR.value * 2.4);

    return (
        <SceneCanvas style={{ width: w, height: h }}>
            <Rect x={0} y={0} width={w} height={h}>
                <LinearGradient start={vec(0, 0)} end={vec(0, h)} colors={['#03040F', '#0B0A24', '#160B30']} />
            </Rect>
            {/* faint nebula around the destination */}
            <Circle cx={vx} cy={vy} r={minSide * 0.6} color="#4B2A8C" opacity={0.25}>
                <BlurMask blur={80} style="normal" />
            </Circle>

            <Path path={farStars} style="stroke" strokeWidth={1.3} strokeCap="round" color="#FFFFFF" opacity={0.75} />

            {/* moon at the vanishing point */}
            <Group transform={moonTransform}>
                <Circle cx={0} cy={0} r={moonPx * 1.12} color="#BFD4FF" opacity={0.3}>
                    <BlurMask blur={18} style="normal" />
                </Circle>
                <Circle cx={0} cy={0} r={moonPx}>
                    <RadialGradient c={vec(-moonPx * 0.3, -moonPx * 0.3)} r={moonPx * 1.4} colors={['#F4F1E8', '#C9C6D9', '#7D7B98']} />
                </Circle>
                {geo.craters.map((c, i) => (
                    <Circle key={i} cx={Math.cos(c.a) * c.d * moonPx} cy={Math.sin(c.a) * c.d * moonPx} r={c.r * moonPx} color="#6E6B8C" opacity={0.35} />
                ))}
            </Group>

            {PLANETS.map((pl, i) => <Planet key={i} pl={pl} zCam={zCam} f={f} vx={vx} vy={vy} w={w} h={h} />)}

            <Path path={nearStars} style="stroke" strokeWidth={2.4} strokeCap="round" color="#FFFFFF" />

            {/* rocket from behind: body, 4 fins, nozzle and flame toward us */}
            <Group transform={rocketTransform}>
                <Circle cx={0} cy={0} r={flameGlowR} color="#FF7A2F" opacity={0.45}>
                    <BlurMask blur={20} style="normal" />
                </Circle>
                {/* body tapering away from us toward the nose */}
                <Path path={`M ${-rs * 0.4} 0 Q ${-rs * 0.36} ${-rs * 0.62} 0 ${-rs * 1.0} Q ${rs * 0.36} ${-rs * 0.62} ${rs * 0.4} 0 Z`}>
                    <LinearGradient start={vec(-rs * 0.4, 0)} end={vec(rs * 0.4, 0)} colors={['#8E9AC8', '#F2F4FF', '#A9B4E0']} />
                </Path>
                <Path path={`M ${-rs * 0.13} ${-rs * 0.86} Q 0 ${-rs * 0.92} ${rs * 0.13} ${-rs * 0.86} Q ${rs * 0.07} ${-rs * 0.96} 0 ${-rs * 1.0} Q ${-rs * 0.07} ${-rs * 0.96} ${-rs * 0.13} ${-rs * 0.86} Z`} color="#FF4F6D" />
                <Circle cx={0} cy={-rs * 0.55} r={rs * 0.09} color="#3A4270" />
                <Circle cx={0} cy={-rs * 0.55} r={rs * 0.065} color="#7DE8FF" />
                {[0, 1, 2, 3].map(k => (
                    <Group key={k} transform={[{ rotate: Math.PI / 4 + (k * Math.PI) / 2 }]}>
                        <Path path={`M ${-rs * 0.09} ${-rs * 0.3} L ${-rs * 0.05} ${-rs * 0.72} L ${rs * 0.05} ${-rs * 0.72} L ${rs * 0.09} ${-rs * 0.3} Z`} color="#FF4F6D" />
                    </Group>
                ))}
                <Circle cx={0} cy={0} r={rs * 0.42}>
                    <RadialGradient c={vec(-rs * 0.15, -rs * 0.18)} r={rs * 0.5} colors={['#F2F4FF', '#B8C1E8', '#6B76A8']} />
                </Circle>
                <Circle cx={0} cy={0} r={rs * 0.3} color="#3A4270" />
                <Circle cx={0} cy={0} r={flameR}>
                    <RadialGradient c={vec(0, 0)} r={rs * 0.32} colors={['#FFFFFF', '#FFF6B0', '#FFB13B', '#FF4F2F']} />
                </Circle>
            </Group>
        </SceneCanvas>
    );
}

function Planet({ pl, zCam, f, vx, vy, w, h }: {
    pl: typeof PLANETS[number]; zCam: SharedValue<number>; f: number; vx: number; vy: number; w: number; h: number;
}) {
    const base = 100;
    const transform = useDerivedValue(() => {
        const dz = pl.z - zCam.value;
        if (dz < 0.12) return [{ translateX: -99999 }];
        const r = (pl.r / dz) * f;
        const x = vx + (pl.x / dz) * f;
        const y = vy + (pl.y / dz) * f;
        if (x + r < 0 || x - r > w || y + r < 0 || y - r > h) return [{ translateX: -99999 }];
        return [{ translateX: x }, { translateY: y }, { scale: r / base }];
    });
    return (
        <Group transform={transform}>
            <Circle cx={0} cy={0} r={base * 1.15} color={pl.c1} opacity={0.25}>
                <BlurMask blur={20} style="normal" />
            </Circle>
            <Circle cx={0} cy={0} r={base}>
                <RadialGradient c={vec(-base * 0.4, -base * 0.4)} r={base * 1.6} colors={[pl.c1, pl.c2, '#0A0A20']} />
            </Circle>
            {pl.ring && (
                <Group transform={[{ rotate: -0.35 }, { scaleY: 0.28 }]}>
                    <Circle cx={0} cy={0} r={base * 1.7} style="stroke" strokeWidth={base * 0.3} color="#E9D8FF" opacity={0.55} />
                </Group>
            )}
        </Group>
    );
}
