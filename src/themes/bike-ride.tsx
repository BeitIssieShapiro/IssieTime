import React, { useMemo } from 'react';
import { BlurMask, Circle, Group, LinearGradient, Path, Rect, Skia, vec } from '@shopify/react-native-skia';
import { SceneCanvas } from './scene-canvas';
import { useDerivedValue } from 'react-native-reanimated';
import { SceneProps } from './types';
import { smoothstep } from './util';

// "Bike Ride" (adventure): a kid rides a bike over rolling hills, collecting stars on the way, and
// crosses the finish line exactly when time is up. A track map at the bottom (like in racing games)
// shows the whole route from the start, with the finish flag and the bike's position, so the child
// always sees how much is left. Everything (wheels, pedals, legs, scenery) is
// driven by the distance ridden = progress * track length, so pausing freezes the ride.
// Longer timers get a longer track (more hills, trees and stars).

const SKY = ['#1F5FD1', '#5FA8F5', '#BDE6FF'];
const BIKE = '#FF4F6D';
const SHIRT = '#22E1FF';
const HELMET = '#FFD23F';
const SKIN = '#F2B48C';
const PANTS = '#2B2F6B';

function hash(i: number) {
    'worklet';
    const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
    return s - Math.floor(s);
}

/** a P-periodic ridge line, sampled over [0, 2P] and closed down to `bottom` */
function ridge(P: number, top: number, amp: number, bottom: number, phase: number) {
    const b = Skia.PathBuilder.Make();
    b.moveTo(0, bottom);
    for (let x = 0; x <= 2 * P; x += 6) {
        const a = (x / P) * Math.PI * 2;
        b.lineTo(x, top + amp * (0.5 * Math.sin(a + phase) + 0.3 * Math.sin(2 * a + phase * 2) + 0.2 * Math.sin(3 * a + 1)));
    }
    b.lineTo(2 * P, bottom);
    b.close();
    return b.build();
}

export function BikeRideScene({ progress, elapsedMs, width: w, height: h, durationSec }: SceneProps) {
    const s = Math.max(70, Math.min(Math.min(w, h) * 0.22, 170)); // bike size
    const wheelR = s * 0.3;
    const bikeX = w * 0.3;
    const baseY = h * 0.74;
    const amp = h * 0.045;
    const L1 = w * 0.45, L2 = w * 0.17;
    const total = Math.max(w * 3, durationSec * w * 0.22);
    const finishFlat = w * 0.8;

    const ground = (x: number) => {
        'worklet';
        const flat = 1 - smoothstep(total - finishFlat, total - w * 0.1, x); // flat run-in to the finish
        const start = smoothstep(-w * 0.5, w * 0.2, x);
        return baseY + amp * start * flat * (0.6 * Math.sin(x / L1 + 1) + 0.4 * Math.sin(x / L2));
    };

    const geo = useMemo(() => ({
        far: ridge(w, h * 0.42, h * 0.12, h, 0.4),
        mid: ridge(w * 1.3, h * 0.58, h * 0.07, h, 2.1),
        stars: (() => {
            const n = Math.max(6, Math.round(total / (w * 0.5)));
            return Array.from({ length: n }, (_, k) => ({ x: ((k + 1) * total) / (n + 1), lift: s * (0.9 + 0.1 * ((k * 37) % 5)) }));
        })(),
        spokes: (() => {
            const b = Skia.PathBuilder.Make();
            for (let k = 0; k < 6; k++) {
                const a = (k * Math.PI) / 3;
                b.moveTo(-Math.cos(a) * wheelR, -Math.sin(a) * wheelR);
                b.lineTo(Math.cos(a) * wheelR, Math.sin(a) * wheelR);
            }
            return b.build();
        })(),
    }), [w, h, total, s, wheelR]);
    const { stars } = geo;

    const dist = useDerivedValue(() => progress.value * total);
    const camX = useDerivedValue(() => dist.value - bikeX);

    const farT = useDerivedValue(() => [{ translateX: -((camX.value * 0.12) % w + w) % w }]);
    const midT = useDerivedValue(() => [{ translateX: -((camX.value * 0.35) % (w * 1.3) + w * 1.3) % (w * 1.3) }]);

    const clouds = useDerivedValue(() => {
        const b = Skia.PathBuilder.Make();
        const span = w + 240;
        for (let i = 0; i < 5; i++) {
            const x = ((hash(i) * span - camX.value * 0.06 - elapsedMs.value * 0.006) % span + span) % span - 120;
            const y = h * (0.1 + 0.22 * hash(i + 9));
            const r = Math.min(w, h) * (0.04 + 0.03 * hash(i + 3));
            b.addCircle(x, y, r);
            b.addCircle(x + r * 1.1, y + r * 0.2, r * 0.8);
            b.addCircle(x - r * 1.1, y + r * 0.25, r * 0.7);
        }
        return b.build();
    });

    // ground + road + dashes + roadside trees, all in world space shifted by the camera
    const land = useDerivedValue(() => {
        const cx = camX.value;
        const grass = Skia.PathBuilder.Make();
        const road = Skia.PathBuilder.Make();
        const dashes = Skia.PathBuilder.Make();
        const trunks = Skia.PathBuilder.Make();
        const crowns = Skia.PathBuilder.Make();
        grass.moveTo(0, h);
        for (let x = 0; x <= w + 8; x += 8) {
            const y = ground(cx + x);
            grass.lineTo(x, y);
            if (x === 0) road.moveTo(x, y); else road.lineTo(x, y);
        }
        grass.lineTo(w + 8, h);
        grass.close();
        const dash = 46;
        for (let k = Math.floor(cx / dash); k * dash < cx + w; k++) {
            if (k % 2) continue;
            const x0 = k * dash - cx, x1 = x0 + dash * 0.6;
            dashes.moveTo(x0, ground(k * dash) + s * 0.06);
            dashes.lineTo(x1, ground(k * dash + dash * 0.6) + s * 0.06);
        }
        const spacing = w * 0.28;
        for (let k = Math.floor((cx - w * 0.2) / spacing); k * spacing < cx + w + spacing; k++) {
            if (hash(k) < 0.35) continue;
            const wx = k * spacing + hash(k + 50) * spacing * 0.6;
            if (wx > total - w * 0.15 && wx < total + w * 0.15) continue; // keep the finish clear
            const x = wx - cx;
            const gy = ground(wx) - s * 0.12;
            const th = s * (0.55 + 0.5 * hash(k + 7));
            trunks.addRect(Skia.XYWHRect(x - s * 0.04, gy - th, s * 0.08, th));
            crowns.addCircle(x, gy - th, th * 0.42);
            crowns.addCircle(x - th * 0.22, gy - th * 0.75, th * 0.3);
            crowns.addCircle(x + th * 0.24, gy - th * 0.78, th * 0.3);
        }
        return { grass: grass.build(), road: road.build(), dashes: dashes.build(), trunks: trunks.build(), crowns: crowns.build() };
    });
    const grassPath = useDerivedValue(() => land.value.grass);
    const roadPath = useDerivedValue(() => land.value.road);
    const dashPath = useDerivedValue(() => land.value.dashes);
    const trunkPath = useDerivedValue(() => land.value.trunks);
    const crownPath = useDerivedValue(() => land.value.crowns);

    const starPaths = useDerivedValue(() => {
        const left = Skia.PathBuilder.Make();
        const pops = Skia.PathBuilder.Make();
        const d = dist.value, cx = camX.value, t = elapsedMs.value;
        for (let i = 0; i < stars.length; i++) {
            const st = stars[i];
            const x = st.x - cx;
            if (x < -60 || x > w + 60) continue;
            const y = ground(st.x) - st.lift + Math.sin(t / 400 + i) * 4;
            if (st.x > d + s * 0.2) {
                const R = s * 0.13, r = R * 0.45;
                for (let k = 0; k < 10; k++) {
                    const a = -Math.PI / 2 + (k * Math.PI) / 5 + Math.sin(t / 700 + i) * 0.2;
                    const rr = k % 2 ? r : R;
                    if (k === 0) left.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
                    else left.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
                }
                left.close();
            } else {
                const k = (d + s * 0.2 - st.x) / (s * 1.5);
                if (k < 1) pops.addCircle(x, y - k * s * 0.4, s * 0.1 * (1 + k * 2.5));
            }
        }
        return { left: left.build(), pops: pops.build() };
    });
    const starsLeft = useDerivedValue(() => starPaths.value.left);
    const starPops = useDerivedValue(() => starPaths.value.pops);

    const finishT = useDerivedValue(() => [{ translateX: total - camX.value }, { translateY: ground(total) }]);

    // the bike: placed on the ground under its hubs, tilted with the slope
    const bikeT = useDerivedValue(() => {
        const d = dist.value;
        const yr = ground(d - s * 0.5), yf = ground(d + s * 0.5);
        const ang = Math.atan2(yf - yr, s);
        const bump = progress.value < 1 ? Math.sin(d / 9) * 0.8 : 0;
        return [{ translateX: bikeX }, { translateY: (yr + yf) / 2 - wheelR + bump }, { rotate: ang }];
    });
    const wheelRot = useDerivedValue(() => dist.value / wheelR);
    const rearWheel = useDerivedValue(() => [{ translateX: -s * 0.5 }, { rotate: wheelRot.value }]);
    const frontWheel = useDerivedValue(() => [{ translateX: s * 0.5 }, { rotate: wheelRot.value }]);

    // pedals + legs (two-bone IK from the hip to each pedal)
    const BB = { x: -s * 0.05, y: s * 0.04 };
    const HIP = { x: -s * 0.2, y: -s * 0.56 };
    const crank = s * 0.14, thigh = s * 0.4, shin = s * 0.4;
    const legs = useDerivedValue(() => {
        const th = dist.value / (wheelR * 1.6);
        const out = [Skia.PathBuilder.Make(), Skia.PathBuilder.Make()];
        const cranks = Skia.PathBuilder.Make();
        for (let k = 0; k < 2; k++) {
            const a = th + k * Math.PI;
            const fx = BB.x + Math.cos(a) * crank, fy = BB.y + Math.sin(a) * crank;
            cranks.moveTo(BB.x, BB.y);
            cranks.lineTo(fx, fy);
            const dx = fx - HIP.x, dy = fy - HIP.y;
            const d = Math.min(Math.hypot(dx, dy), thigh + shin - 0.01);
            const along = (thigh * thigh - shin * shin + d * d) / (2 * d);
            const up = Math.sqrt(Math.max(0, thigh * thigh - along * along));
            const ux = dx / d, uy = dy / d;
            // knee bends forward (to +x): perpendicular (uy, -ux) has positive x for a downward leg
            const kx = HIP.x + ux * along + uy * up, ky = HIP.y + uy * along - ux * up;
            const b = out[k];
            b.moveTo(HIP.x, HIP.y);
            b.lineTo(kx, ky);
            b.lineTo(fx, fy);
            b.moveTo(fx - s * 0.06, fy);
            b.lineTo(fx + s * 0.08, fy);
        }
        return { near: out[0].build(), far: out[1].build(), cranks: cranks.build() };
    });
    const nearLeg = useDerivedValue(() => legs.value.near);
    const farLeg = useDerivedValue(() => legs.value.far);
    const crankPath = useDerivedValue(() => legs.value.cranks);

    const frame = useMemo(() => {
        const R = { x: -s * 0.5, y: 0 }, F = { x: s * 0.5, y: 0 };
        const seat = { x: -s * 0.2, y: -s * 0.48 }, head = { x: s * 0.33, y: -s * 0.5 };
        const b = Skia.PathBuilder.Make();
        b.moveTo(R.x, R.y); b.lineTo(BB.x, BB.y); b.lineTo(seat.x, seat.y); b.lineTo(R.x, R.y);
        b.moveTo(seat.x, seat.y); b.lineTo(head.x, head.y); b.lineTo(BB.x, BB.y);
        b.moveTo(head.x, head.y); b.lineTo(F.x, F.y);
        b.moveTo(head.x, head.y); b.lineTo(s * 0.3, -s * 0.64); b.lineTo(s * 0.4, -s * 0.66);
        const saddle = Skia.PathBuilder.Make();
        saddle.moveTo(-s * 0.3, -s * 0.5); saddle.lineTo(-s * 0.1, -s * 0.52); saddle.lineTo(-s * 0.13, -s * 0.47); saddle.lineTo(-s * 0.28, -s * 0.46); saddle.close();
        const body = Skia.PathBuilder.Make();
        body.moveTo(HIP.x, HIP.y); body.lineTo(s * 0.02, -s * 0.98);
        const arm = Skia.PathBuilder.Make();
        arm.moveTo(s * 0.02, -s * 0.92); arm.lineTo(s * 0.2, -s * 0.78); arm.lineTo(s * 0.38, -s * 0.66);
        return { frame: b.build(), saddle: saddle.build(), body: body.build(), arm: arm.build() };
    }, [s]); // eslint-disable-line react-hooks/exhaustive-deps

    const flagWave = useDerivedValue(() => {
        const b = Skia.PathBuilder.Make();
        const t = elapsedMs.value;
        const bw = s * 2.2, bh = s * 0.42, top = -s * 1.9;
        const cells = 8, rowsN = 2;
        for (let r = 0; r < rowsN; r++) {
            for (let c = 0; c < cells; c++) {
                if ((r + c) % 2) continue;
                const x0 = -bw / 2 + (c * bw) / cells;
                const y0 = top + (r * bh) / rowsN + Math.sin(t / 300 + c * 0.8) * 3;
                b.addRect(Skia.XYWHRect(x0, y0, bw / cells, bh / rowsN));
            }
        }
        return b.build();
    });
    // track map: the whole route's hill profile, the finish flag, and the bike on it
    const mapW = w * 0.78, mapX = (w - mapW) / 2;
    const mapY = baseY + (h - baseY) * 0.62;
    const mapAmp = Math.min((h - baseY) * 0.16, 14);
    const mapPt = (k: number) => {
        'worklet';
        return { x: mapX + k * mapW, y: mapY + ((ground(k * total) - baseY) / amp) * mapAmp };
    };
    const MAP_N = 120;
    const mapAll = useMemo(() => {
        const b = Skia.PathBuilder.Make();
        for (let i = 0; i <= MAP_N; i++) {
            const q = mapPt(i / MAP_N);
            if (i) b.lineTo(q.x, q.y); else b.moveTo(q.x, q.y);
        }
        return b.build();
    }, [w, h, total]); // eslint-disable-line react-hooks/exhaustive-deps
    const mapDone = useDerivedValue(() => {
        const b = Skia.PathBuilder.Make();
        const p = progress.value;
        const n = Math.ceil(p * MAP_N);
        b.moveTo(mapX, mapPt(0).y);
        for (let i = 1; i <= n; i++) {
            const q = mapPt(Math.min(p, i / MAP_N));
            b.lineTo(q.x, q.y);
        }
        return b.build();
    });
    const mapMarker = useDerivedValue(() => {
        const q = mapPt(progress.value);
        return [{ translateX: q.x }, { translateY: q.y }];
    });
    const mapEnd = mapPt(1);
    const flagCell = Math.max(3, mapAmp * 0.45);

    const sunGlow = useDerivedValue(() => 0.4 + 0.1 * Math.sin(elapsedMs.value / 900));

    return (
        <SceneCanvas style={{ width: w, height: h }}>
            <Rect x={0} y={0} width={w} height={h}>
                <LinearGradient start={vec(0, 0)} end={vec(0, h * 0.7)} colors={SKY} />
            </Rect>
            <Circle cx={w * 0.82} cy={h * 0.2} r={Math.min(w, h) * 0.13} color="#FFF3B0" opacity={sunGlow}>
                <BlurMask blur={30} style="normal" />
            </Circle>
            <Circle cx={w * 0.82} cy={h * 0.2} r={Math.min(w, h) * 0.065} color="#FFF6C8" />
            <Path path={clouds} color="#FFFFFF" opacity={0.85} />

            <Group transform={farT}>
                <Path path={geo.far} color="#6C8FD6" />
            </Group>
            <Group transform={midT}>
                <Path path={geo.mid} color="#3FA36B" />
            </Group>

            <Path path={trunkPath} color="#6B4226" />
            <Path path={crownPath} color="#2E8B57" />
            <Path path={grassPath}>
                <LinearGradient start={vec(0, baseY - amp)} end={vec(0, h)} colors={['#5BC85B', '#2F7D3A']} />
            </Path>
            <Path path={roadPath} style="stroke" strokeWidth={s * 0.18} color="#4A4E69" />
            <Path path={dashPath} style="stroke" strokeWidth={3} color="#F3F5FF" opacity={0.8} strokeCap="round" />

            {/* finish arch */}
            <Group transform={finishT}>
                <Rect x={-s * 1.15} y={-s * 1.9} width={s * 0.08} height={s * 1.9} color="#F3F5FF" />
                <Rect x={s * 1.07} y={-s * 1.9} width={s * 0.08} height={s * 1.9} color="#F3F5FF" />
                <Rect x={-s * 1.1} y={-s * 1.9} width={s * 2.2} height={s * 0.42} color="#F3F5FF" />
                <Path path={flagWave} color="#111111" />
            </Group>

            <Path path={starsLeft} color={HELMET}>
                <BlurMask blur={5} style="solid" />
            </Path>
            <Path path={starPops} style="stroke" strokeWidth={3} color={HELMET} opacity={0.8} />

            {/* track map */}
            <Path path={mapAll} style="stroke" strokeWidth={6} color="#0B1026" opacity={0.35} strokeCap="round" />
            <Path path={mapDone} style="stroke" strokeWidth={6} color={HELMET} strokeCap="round" />
            <Circle cx={mapX} cy={mapPt(0).y} r={5} color="#F3F5FF" />
            <Rect x={mapEnd.x - 1} y={mapEnd.y - flagCell * 4.5} width={2.5} height={flagCell * 4.5} color="#F3F5FF" />
            {[0, 1, 2, 3, 4, 5].map(i => (
                <Rect key={i} x={mapEnd.x + 1.5 + (i % 3) * flagCell} y={mapEnd.y - flagCell * 4.5 + Math.floor(i / 3) * flagCell}
                    width={flagCell} height={flagCell} color={(i + Math.floor(i / 3)) % 2 ? '#111111' : '#F3F5FF'} />
            ))}
            <Group transform={mapMarker}>
                <Circle cx={0} cy={0} r={9} color="#F3F5FF" />
                <Circle cx={0} cy={0} r={6.5} color={BIKE} />
            </Group>

            {/* kid on a bike */}
            <Group transform={bikeT}>
                <Path path={farLeg} style="stroke" strokeWidth={s * 0.09} color="#1C1F4A" strokeCap="round" strokeJoin="round" />
                <Group transform={rearWheel}>
                    <Circle cx={0} cy={0} r={wheelR} style="stroke" strokeWidth={s * 0.06} color="#1C1C2A" />
                    <Path path={geo.spokes} style="stroke" strokeWidth={1.5} color="#C9CCE0" />
                </Group>
                <Group transform={frontWheel}>
                    <Circle cx={0} cy={0} r={wheelR} style="stroke" strokeWidth={s * 0.06} color="#1C1C2A" />
                    <Path path={geo.spokes} style="stroke" strokeWidth={1.5} color="#C9CCE0" />
                </Group>
                <Path path={frame.frame} style="stroke" strokeWidth={s * 0.055} color={BIKE} strokeCap="round" strokeJoin="round" />
                <Path path={crankPath} style="stroke" strokeWidth={s * 0.04} color="#2A2A3A" strokeCap="round" />
                <Path path={frame.saddle} color="#1C1C2A" />
                <Path path={frame.body} style="stroke" strokeWidth={s * 0.17} color={SHIRT} strokeCap="round" />
                <Path path={nearLeg} style="stroke" strokeWidth={s * 0.1} color={PANTS} strokeCap="round" strokeJoin="round" />
                <Path path={frame.arm} style="stroke" strokeWidth={s * 0.07} color={SKIN} strokeCap="round" strokeJoin="round" />
                <Circle cx={s * 0.07} cy={-s * 1.1} r={s * 0.12} color={SKIN} />
                <Path path={`M ${-s * 0.07} ${-s * 1.12} A ${s * 0.14} ${s * 0.14} 0 0 1 ${s * 0.21} ${-s * 1.12} Z`} color={HELMET} />
                <Circle cx={s * 0.14} cy={-s * 1.08} r={s * 0.02} color="#1C1C2A" />
            </Group>
        </SceneCanvas>
    );
}
