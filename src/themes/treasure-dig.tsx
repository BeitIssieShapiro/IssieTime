import React, { useMemo } from 'react';
import { BlurMask, Circle, Group, LinearGradient, Path, Rect, RoundedRect, Skia, vec } from '@shopify/react-native-skia';
import { SceneCanvas } from './scene-canvas';
import { useDerivedValue } from 'react-native-reanimated';
import { SceneProps } from './types';
import { lerp, mulberry32, polylinePoint, sampleCurve, smoothstep } from './util';

// "Treasure Dig" (adventure): a drill tunnels down through colorful earth layers toward a treasure
// chest that sits at the bottom from the start. On the way it uncovers surprises - gems, fossils,
// bones, a dino skull. The tunnel route is random every run; the chest opens when time is up.

const GOLD = '#FFD45E';
const LAYERS = [
    { at: 0.13, color: '#7A4B2A' },
    { at: 0.32, color: '#A0612F' },
    { at: 0.5, color: '#6A6F84' },
    { at: 0.68, color: '#3E2D63' },
    { at: 0.84, color: '#2C1A2A' },
];

type FindKind = 'gem' | 'ammonite' | 'bone' | 'skull' | 'coins' | 'key';
interface Find { kind: FindKind; x: number; y: number; d: number; color: string; rot: number; size: number }

export function TreasureDigScene({ progress, elapsedMs, width: w, height: h, durationSec }: SceneProps) {
    const skyH = h * 0.13;
    const dw = Math.max(40, Math.min(Math.min(w, h) * 0.085, 80)); // drill size
    const chestW = dw * 2.1;
    const chestH = chestW * 0.7;
    const chestY = h * 0.95; // chest bottom
    const cx = w / 2;
    const durationMs = durationSec * 1000;

    const geo = useMemo(() => {
        const rnd = mulberry32(Math.floor(Math.random() * 1e9));
        // wavy layer boundaries
        const layers = LAYERS.map((L, i) => {
            const b = Skia.PathBuilder.Make();
            const y0 = h * L.at;
            b.moveTo(0, y0);
            for (let x = 0; x <= w; x += w / 6) b.quadTo(x + w / 12, y0 + (rnd() - 0.5) * h * 0.04, x + w / 6, y0 + (rnd() - 0.5) * h * 0.015);
            b.lineTo(w, h);
            b.lineTo(0, h);
            b.close();
            return { path: b.build(), color: L.color, i };
        });
        // pebbles / crystals as texture
        const deco = Skia.PathBuilder.Make();
        const crystals = Skia.PathBuilder.Make();
        for (let i = 0; i < 60; i++) {
            const x = rnd() * w, y = skyH + rnd() * (h - skyH);
            if (y > h * 0.68 && y < h * 0.84 && rnd() < 0.5) {
                const s = 6 + rnd() * 12;
                crystals.moveTo(x, y);
                crystals.lineTo(x + s * 0.35, y - s);
                crystals.lineTo(x + s * 0.7, y);
                crystals.close();
            } else {
                deco.addOval(Skia.XYWHRect(x, y, 4 + rnd() * 10, 3 + rnd() * 6));
            }
        }
        // random winding route from the surface down to the chest
        const pts: { x: number; y: number }[] = [{ x: w * (0.25 + rnd() * 0.5), y: skyH - dw * 0.2 }];
        const legs = 6 + Math.floor(rnd() * 3);
        const bottom = chestY - chestH - dw * 0.55;
        for (let i = 1; i < legs; i++) {
            const y = lerp(skyH, bottom, i / legs) + (rnd() - 0.5) * h * 0.04;
            const prev = pts[pts.length - 1];
            let x = w * (0.12 + rnd() * 0.76);
            if (Math.abs(x - prev.x) < w * 0.2) x = prev.x + (x > prev.x ? 1 : -1) * w * 0.25; // keep it swinging
            pts.push({ x: Math.max(w * 0.1, Math.min(w * 0.9, x)), y });
        }
        pts.push({ x: cx, y: bottom });
        const line = sampleCurve(pts);
        const tunnel = Skia.PathBuilder.Make();
        tunnel.moveTo(line.xs[0], line.ys[0]);
        for (let i = 1; i < line.xs.length; i++) tunnel.lineTo(line.xs[i], line.ys[i]);

        // finds next to the route, revealed as the drill passes
        const count = Math.max(6, Math.min(16, Math.round(durationSec / 4)));
        const kinds: FindKind[] = ['gem', 'ammonite', 'bone', 'coins', 'gem', 'key', 'ammonite', 'gem', 'bone', 'coins'];
        const gemColors = ['#22E1FF', '#4ADE80', '#FF4F6D', '#B57CFF'];
        const finds: Find[] = [];
        const skullAt = Math.floor(count * 0.55);
        for (let k = 0; k < count; k++) {
            const d = line.total * (0.08 + (0.84 * (k + 0.5)) / count);
            const p = polylinePoint(line.xs, line.ys, line.ls, d);
            const q = polylinePoint(line.xs, line.ys, line.ls, d + 4);
            const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
            const side = rnd() < 0.5 ? -1 : 1;
            const kind = k === skullAt ? 'skull' : kinds[k % kinds.length];
            const off = dw * (kind === 'skull' ? 1.6 : 1.05);
            finds.push({
                kind,
                x: Math.max(dw, Math.min(w - dw, p.x - ((q.y - p.y) / len) * off * side)),
                y: p.y + ((q.x - p.x) / len) * off * side,
                d,
                color: gemColors[k % gemColors.length],
                rot: (rnd() - 0.5) * 1.2,
                size: dw * (kind === 'skull' ? 1.3 : 0.55),
            });
        }
        return { layers, deco: deco.build(), crystals: crystals.build(), line, tunnel: tunnel.build(), finds };
    }, [w, h, skyH, dw, chestY, chestH, cx, durationSec]);

    const { xs, ys, ls, total } = geo.line;

    const drillTransform = useDerivedValue(() => {
        const d = progress.value * total;
        const p = polylinePoint(xs, ys, ls, d);
        const a = polylinePoint(xs, ys, ls, d - dw * 0.5);
        const b = polylinePoint(xs, ys, ls, d + dw * 0.5);
        const heading = Math.atan2(b.y - a.y, b.x - a.x);
        const shake = progress.value < 1 ? Math.sin(elapsedMs.value / 25) * 1.2 : 0;
        return [{ translateX: p.x + shake }, { translateY: p.y }, { rotate: heading - Math.PI / 2 }];
    });
    // spinning drill stripes
    const drillStripes = useDerivedValue(() => {
        const b = Skia.PathBuilder.Make();
        const ph = progress.value < 1 ? (elapsedMs.value / 60) % 1 : 0;
        for (let i = 0; i < 4; i++) {
            const t = (i + ph) / 4;
            const y = dw * 0.35 + t * dw * 0.6;
            const half = dw * 0.32 * (1 - t);
            b.moveTo(-half, y);
            b.lineTo(half, y + dw * 0.08);
        }
        return b.build();
    });
    // flying dirt at the drill tip
    const dirt = useDerivedValue(() => {
        const b = Skia.PathBuilder.Make();
        if (progress.value >= 1) return b.build();
        const t = elapsedMs.value;
        for (let i = 0; i < 10; i++) {
            const k = (t / 500 + i / 10) % 1;
            const ang = Math.PI / 2 + (i % 2 ? 1 : -1) * (0.6 + (i % 5) * 0.2);
            b.addCircle(Math.cos(ang) * dw * (0.5 + k * 0.9), dw * 0.85 - Math.sin(ang) * dw * k * 0.4 - k * dw * 0.6, 2 + (1 - k) * 2.5);
        }
        return b.build();
    });

    const chestOpen = useDerivedValue(() => smoothstep(0.965, 1, progress.value));
    const lidTransform = useDerivedValue(() => [
        { translateX: cx + chestW / 2 }, { translateY: chestY - chestH * 0.6 }, { rotate: -chestOpen.value * 1.2 },
        { translateX: -(cx + chestW / 2) }, { translateY: -(chestY - chestH * 0.6) },
    ]);
    const chestGlow = useDerivedValue(() => 0.35 + 0.15 * Math.sin(elapsedMs.value / 500) + 0.5 * chestOpen.value);
    const sparkle = useDerivedValue(() => {
        const b = Skia.PathBuilder.Make();
        const t = elapsedMs.value;
        for (let i = 0; i < 4; i++) {
            const k = (t / 900 + i / 4) % 1;
            const s = Math.sin(k * Math.PI) * dw * 0.18;
            const x = cx + (i - 1.5) * chestW * 0.3;
            const y = chestY - chestH * (0.9 + 0.3 * ((i * 7) % 3) / 3);
            b.moveTo(x - s, y); b.lineTo(x + s, y);
            b.moveTo(x, y - s); b.lineTo(x, y + s);
        }
        return b.build();
    });

    return (
        <SceneCanvas style={{ width: w, height: h }}>
            {/* sky + grass */}
            <Rect x={0} y={0} width={w} height={skyH + 10}>
                <LinearGradient start={vec(0, 0)} end={vec(0, skyH)} colors={['#3B82F6', '#93C5FD']} />
            </Rect>
            {geo.layers.map(L => (
                <Path key={L.i} path={L.path} color={L.color} />
            ))}
            <Rect x={0} y={skyH - 6} width={w} height={10} color="#4ADE80" />
            <Path path={geo.deco} color="#000000" opacity={0.15} />
            <Path path={geo.crystals} color="#B57CFF" opacity={0.7}>
                <BlurMask blur={3} style="solid" />
            </Path>

            {/* chest (the goal) */}
            <Circle cx={cx} cy={chestY - chestH * 0.5} r={chestW * 0.9} color={GOLD} opacity={chestGlow}>
                <BlurMask blur={30} style="normal" />
            </Circle>
            <RoundedRect x={cx - chestW / 2} y={chestY - chestH * 0.6} width={chestW} height={chestH * 0.6} r={6} color="#7A4A22" />
            <Rect x={cx - chestW / 2} y={chestY - chestH * 0.36} width={chestW} height={chestH * 0.08} color={GOLD} />
            <Rect x={cx - chestW * 0.06} y={chestY - chestH * 0.5} width={chestW * 0.12} height={chestH * 0.2} color={GOLD} />
            <Group transform={lidTransform}>
                <Path path={`M ${cx - chestW / 2} ${chestY - chestH * 0.6} L ${cx - chestW / 2} ${chestY - chestH * 0.8} Q ${cx} ${chestY - chestH * 1.1} ${cx + chestW / 2} ${chestY - chestH * 0.8} L ${cx + chestW / 2} ${chestY - chestH * 0.6} Z`} color="#8C5A2B" />
                <Rect x={cx - chestW / 2} y={chestY - chestH * 0.66} width={chestW} height={chestH * 0.06} color={GOLD} />
            </Group>
            <Path path={sparkle} style="stroke" strokeWidth={2} strokeCap="round" color="#FFF6C8" />

            {/* the tunnel dug so far */}
            <Path path={geo.tunnel} start={0} end={progress} style="stroke" strokeWidth={dw * 1.15} strokeCap="round" strokeJoin="round" color="#1A0F0A" />
            <Path path={geo.tunnel} start={0} end={progress} style="stroke" strokeWidth={dw * 0.85} strokeCap="round" strokeJoin="round" color="#2B1A12" />

            {/* finds */}
            {geo.finds.map((f, i) => <FindItem key={i} f={f} progress={progress} total={total} durationMs={durationMs} />)}

            {/* drill */}
            <Group transform={drillTransform}>
                <Path path={dirt} color="#C48A55" />
                <Path path={`M ${-dw * 0.36} ${dw * 0.3} L ${dw * 0.36} ${dw * 0.3} L 0 ${dw * 1.0} Z`}>
                    <LinearGradient start={vec(-dw * 0.36, 0)} end={vec(dw * 0.36, 0)} colors={['#9AA6D6', '#F2F4FF', '#7A84B0']} />
                </Path>
                <Path path={drillStripes} style="stroke" strokeWidth={2} color="#4A5280" />
                <RoundedRect x={-dw * 0.42} y={-dw * 0.5} width={dw * 0.84} height={dw * 0.82} r={dw * 0.18}>
                    <LinearGradient start={vec(0, -dw * 0.5)} end={vec(0, dw * 0.3)} colors={['#FFD45E', '#FF8A3D']} />
                </RoundedRect>
                <RoundedRect x={-dw * 0.26} y={-dw * 0.34} width={dw * 0.52} height={dw * 0.28} r={dw * 0.1} color="#7DE8FF" />
                <Circle cx={dw * 0.3} cy={dw * 0.12} r={dw * 0.06} color="#FF4F6D" />
            </Group>
        </SceneCanvas>
    );
}

function FindItem({ f, progress, total, durationMs }: { f: Find; progress: SceneProps['progress']; total: number; durationMs: number }) {
    const transform = useDerivedValue(() => {
        const since = (progress.value * total - f.d) / total * durationMs;
        if (since < 0) return [{ translateX: -9999 }];
        const k = Math.min(1, since / 400);
        const pop = k < 1 ? Math.sin(k * Math.PI * 0.9) * 0.35 + k : 1;
        return [{ translateX: f.x }, { translateY: f.y }, { rotate: f.rot }, { scale: pop }];
    });
    const ring = useDerivedValue(() => {
        const since = (progress.value * total - f.d) / total * durationMs;
        return since >= 0 && since < 500 ? 1 - since / 500 : 0;
    });
    const ringR = useDerivedValue(() => f.size * (1 + (1 - ring.value) * 1.2));
    const s = f.size;
    return (
        <Group transform={transform}>
            <Circle cx={0} cy={0} r={s * 1.1} color={f.kind === 'gem' ? f.color : '#FFF1C8'} opacity={0.3}>
                <BlurMask blur={s * 0.5} style="normal" />
            </Circle>
            <Circle cx={0} cy={0} r={ringR} style="stroke" strokeWidth={2.5} color="#FFFFFF" opacity={ring} />
            {f.kind === 'gem' && (
                <Path path={`M ${-s * 0.5} ${-s * 0.15} L ${-s * 0.25} ${-s * 0.45} L ${s * 0.25} ${-s * 0.45} L ${s * 0.5} ${-s * 0.15} L 0 ${s * 0.5} Z`}>
                    <LinearGradient start={vec(-s * 0.5, -s * 0.45)} end={vec(s * 0.5, s * 0.5)} colors={['#FFFFFF', f.color, f.color]} />
                </Path>
            )}
            {f.kind === 'ammonite' && (
                <Path path={spiral(s * 0.5)} style="stroke" strokeWidth={Math.max(2, s * 0.09)} strokeCap="round" color="#E8D5A8" />
            )}
            {f.kind === 'bone' && (
                <Group>
                    <RoundedRect x={-s * 0.45} y={-s * 0.08} width={s * 0.9} height={s * 0.16} r={s * 0.08} color="#F1E6CC" />
                    {[-1, 1].map(sx => [-1, 1].map(sy => (
                        <Circle key={`${sx}${sy}`} cx={sx * s * 0.45} cy={sy * s * 0.1} r={s * 0.12} color="#F1E6CC" />
                    )))}
                </Group>
            )}
            {f.kind === 'skull' && (
                <Group>
                    <Path path={`M ${-s * 0.5} ${s * 0.05} Q ${-s * 0.45} ${-s * 0.4} ${s * 0.05} ${-s * 0.38} Q ${s * 0.45} ${-s * 0.35} ${s * 0.55} ${-s * 0.05} L ${s * 0.5} ${s * 0.12} L ${-s * 0.2} ${s * 0.12} L ${-s * 0.5} ${s * 0.25} Z`} color="#EFE3C6" />
                    <Path path={`M ${-s * 0.15} ${s * 0.18} L ${s * 0.45} ${s * 0.18} L ${s * 0.4} ${s * 0.3} L ${-s * 0.1} ${s * 0.32} Z`} color="#E2D3B0" />
                    {[0, 1, 2, 3, 4].map(i => (
                        <Path key={i} path={`M ${-s * 0.1 + i * s * 0.11} ${s * 0.12} l ${s * 0.04} ${s * 0.09} l ${s * 0.04} ${-s * 0.09} Z`} color="#FFFFFF" />
                    ))}
                    <Circle cx={-s * 0.05} cy={-s * 0.12} r={s * 0.09} color="#2B1A12" />
                    <Circle cx={s * 0.3} cy={-s * 0.05} r={s * 0.05} color="#2B1A12" />
                </Group>
            )}
            {f.kind === 'coins' && (
                <Group>
                    {[[-0.22, 0.1], [0.2, 0.12], [0, -0.1]].map(([x, y], i) => (
                        <Group key={i}>
                            <Circle cx={x * s} cy={y * s} r={s * 0.24} color="#E0A82E" />
                            <Circle cx={x * s} cy={y * s} r={s * 0.17} color={GOLD} />
                        </Group>
                    ))}
                </Group>
            )}
            {f.kind === 'key' && (
                <Group>
                    <Circle cx={-s * 0.3} cy={0} r={s * 0.18} style="stroke" strokeWidth={s * 0.09} color={GOLD} />
                    <Rect x={-s * 0.14} y={-s * 0.045} width={s * 0.62} height={s * 0.09} color={GOLD} />
                    <Rect x={s * 0.3} y={0} width={s * 0.07} height={s * 0.16} color={GOLD} />
                    <Rect x={s * 0.4} y={0} width={s * 0.07} height={s * 0.11} color={GOLD} />
                </Group>
            )}
        </Group>
    );
}

function spiral(r: number) {
    let d = '';
    for (let i = 0; i <= 60; i++) {
        const a = (i / 60) * Math.PI * 5;
        const rr = (r * i) / 60;
        d += `${i === 0 ? 'M' : 'L'} ${(Math.cos(a) * rr).toFixed(1)} ${(Math.sin(a) * rr).toFixed(1)} `;
    }
    return d;
}
