import React, { useMemo } from 'react';
import { BlurMask, Circle, Group, LinearGradient, Path, Rect, Skia, vec } from '@shopify/react-native-skia';
import { SceneCanvas } from './scene-canvas';
import { useDerivedValue } from 'react-native-reanimated';
import { SceneProps } from './types';
import { clamp01, lerp, mulberry32, smoothstep } from './util';

// "Tower Stack" (adventure): blocks drop from the sky and stack into a wobbly tower that climbs
// toward a floating island with a flag - visible from the start. Some blocks are special (crystal,
// gold). The tower reaches the island exactly when time is up.

const BLOCK_COLORS = ['#FF5C7A', '#FF9E2C', '#22C7E8', '#7C5CFF', '#4ADE80'];
const KIND_CRYSTAL = 5;
const KIND_GOLD = 6;

interface Block { x: number; y: number; bw: number; kind: number; landAt: number; fromX: number }

export function TowerStackScene({ progress, elapsedMs, width: w, height: h, durationSec }: SceneProps) {
    const groundY = h * 0.9;
    const islandY = h * 0.2; // bottom of the floating island = top of the finished tower
    const cx = w / 2;
    const baseW = Math.min(w * 0.42, 320);
    const durationMs = durationSec * 1000;

    const { blocks, bh, clouds } = useMemo(() => {
        const rnd = mulberry32(Math.floor(Math.random() * 1e9));
        const n = Math.max(10, Math.min(36, Math.round(durationSec / 2.2)));
        const blockH = (groundY - islandY) / n;
        const list: Block[] = [];
        let offset = 0;
        for (let i = 0; i < n; i++) {
            const bw = baseW * (0.62 + rnd() * 0.38);
            offset = Math.max(-baseW * 0.15, Math.min(baseW * 0.15, offset + (rnd() - 0.5) * baseW * 0.16));
            const special = rnd();
            list.push({
                x: cx + offset - bw / 2,
                y: groundY - (i + 1) * blockH,
                bw,
                kind: special < 0.1 ? KIND_GOLD : special < 0.22 ? KIND_CRYSTAL : Math.floor(rnd() * BLOCK_COLORS.length),
                landAt: 0.02 + ((i + 1) / n) * 0.95,
                fromX: cx + (rnd() - 0.5) * w * 0.6,
            });
        }
        const cl = Array.from({ length: 6 }, () => ({ x: rnd() * w, y: h * (0.05 + rnd() * 0.5), s: 0.6 + rnd() * 0.8, k: 0.004 + rnd() * 0.008 }));
        return { blocks: list, bh: blockH, clouds: cl };
    }, [w, h, cx, baseW, groundY, islandY, durationSec]);

    const slotMs = (0.95 / blocks.length) * durationMs;
    const fallMs = Math.min(900, slotMs * 0.8);
    const fallP = fallMs / durationMs;

    // landed blocks, grouped by color/kind
    const stacked = useDerivedValue(() => {
        const p = progress.value;
        const groups = [] as ReturnType<typeof Skia.PathBuilder.Make>[];
        for (let i = 0; i < 7; i++) groups.push(Skia.PathBuilder.Make());
        for (let i = 0; i < blocks.length; i++) {
            const b = blocks[i];
            if (p < b.landAt) break;
            groups[b.kind].addRRect(Skia.RRectXY(Skia.XYWHRect(b.x, b.y + 1, b.bw, bh - 2), 4, 4));
        }
        return groups.map(g => g.build());
    });
    const stackedPaths = [0, 1, 2, 3, 4, 5, 6].map(i =>
        // eslint-disable-next-line react-hooks/rules-of-hooks -- fixed-length constant list
        useDerivedValue(() => stacked.value[i]),
    );

    // the one block currently falling (if any)
    const falling = useDerivedValue(() => {
        const p = progress.value;
        for (let i = 0; i < blocks.length; i++) {
            const b = blocks[i];
            if (p < b.landAt) {
                const k = clamp01((p - (b.landAt - fallP)) / fallP);
                if (k <= 0) return { i: -1, x: 0, y: 0, rot: 0 };
                const y = lerp(-bh * 2, b.y, k * k); // gravity
                const x = lerp(b.fromX - b.bw / 2, b.x, smoothstep(0, 0.8, k));
                return { i, x, y, rot: (1 - k) * 0.6 * (b.fromX > cx ? 1 : -1) };
            }
        }
        return { i: -1, x: 0, y: 0, rot: 0 };
    });
    const fallingPath = useDerivedValue(() => {
        const f = falling.value;
        const b = Skia.PathBuilder.Make();
        if (f.i < 0) return b.build();
        const bl = blocks[f.i];
        b.addRRect(Skia.RRectXY(Skia.XYWHRect(-bl.bw / 2, -bh / 2, bl.bw, bh - 2), 4, 4));
        return b.build();
    });
    const fallingTransform = useDerivedValue(() => {
        const f = falling.value;
        if (f.i < 0) return [{ translateX: -9999 }];
        return [{ translateX: f.x + blocks[f.i].bw / 2 }, { translateY: f.y + bh / 2 }, { rotate: f.rot }];
    });
    const fallingColor = useDerivedValue(() => {
        const f = falling.value;
        if (f.i < 0) return '#000000';
        const k = blocks[f.i].kind;
        return k === KIND_GOLD ? '#FFD45E' : k === KIND_CRYSTAL ? '#9BEFFF' : BLOCK_COLORS[k];
    });

    // wobble after each landing (around the tower base)
    const wobble = useDerivedValue(() => {
        const p = progress.value;
        let last = -1;
        for (let i = 0; i < blocks.length; i++) if (p >= blocks[i].landAt) last = i;
        if (last < 0) return [];
        const dt = (p - blocks[last].landAt) * durationMs;
        const a = 0.02 * Math.exp(-dt / 450) * Math.sin(dt / 70);
        return [{ translateX: cx }, { translateY: groundY }, { rotate: a }, { translateX: -cx }, { translateY: -groundY }];
    });
    // dust puff where the last block landed
    const dust = useDerivedValue(() => {
        const p = progress.value;
        const b = Skia.PathBuilder.Make();
        for (let i = blocks.length - 1; i >= 0; i--) {
            if (p >= blocks[i].landAt) {
                const dt = (p - blocks[i].landAt) * durationMs;
                if (dt < 380) {
                    const k = dt / 380;
                    const bl = blocks[i];
                    const r = bh * (0.15 + k * 0.35);
                    b.addCircle(bl.x - k * bh * 0.6, bl.y + bh - r * 0.3, r);
                    b.addCircle(bl.x + bl.bw + k * bh * 0.6, bl.y + bh - r * 0.3, r);
                }
                break;
            }
        }
        return b.build();
    });

    const cloudsPath = useDerivedValue(() => {
        const b = Skia.PathBuilder.Make();
        const t = elapsedMs.value;
        for (const c of clouds) {
            const x = ((c.x + t * c.k) % (w + 200)) - 100;
            b.addOval(Skia.XYWHRect(x - 50 * c.s, c.y - 14 * c.s, 100 * c.s, 28 * c.s));
            b.addOval(Skia.XYWHRect(x - 25 * c.s, c.y - 28 * c.s, 60 * c.s, 34 * c.s));
        }
        return b.build();
    });

    // the island + flag (the goal)
    const islandW = baseW * 1.5;
    const isl = Math.max(28, h * 0.06); // island thickness
    const island = useMemo(() => {
        const b = Skia.PathBuilder.Make();
        b.moveTo(cx - islandW / 2, islandY - isl);
        b.lineTo(cx + islandW / 2, islandY - isl);
        b.quadTo(cx + islandW * 0.42, islandY - isl * 0.2, cx + islandW * 0.25, islandY);
        b.lineTo(cx - islandW * 0.25, islandY);
        b.quadTo(cx - islandW * 0.42, islandY - isl * 0.2, cx - islandW / 2, islandY - isl);
        b.close();
        return b.build();
    }, [cx, islandW, islandY, isl]);
    const flag = useDerivedValue(() => {
        const b = Skia.PathBuilder.Make();
        const t = elapsedMs.value;
        const px = cx + islandW * 0.05;
        const top = islandY - isl - Math.min(h * 0.12, 90);
        const fw = Math.min(70, w * 0.1);
        b.moveTo(px, top);
        for (let s = 0; s <= 8; s++) b.lineTo(px + (fw * s) / 8, top + Math.sin(t / 180 + s * 0.7) * 4 * (s / 8));
        for (let s = 8; s >= 0; s--) b.lineTo(px + (fw * s) / 8, top + fw * 0.6 + Math.sin(t / 180 + s * 0.7) * 4 * (s / 8));
        b.close();
        return b.build();
    });
    const celebrate = useDerivedValue(() => smoothstep(0.97, 1, progress.value));
    const rays = useMemo(() => {
        const b = Skia.PathBuilder.Make();
        const fx = cx + islandW * 0.05, fy = islandY - isl - Math.min(h * 0.12, 90);
        for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2;
            b.moveTo(fx + Math.cos(a) * 30, fy + Math.sin(a) * 30);
            b.lineTo(fx + Math.cos(a) * 80, fy + Math.sin(a) * 80);
        }
        return b.build();
    }, [cx, islandW, islandY, isl, h]);

    // a bird crossing now and then
    const bird = useDerivedValue(() => {
        const b = Skia.PathBuilder.Make();
        for (const [a, z] of [[0.25, 0.4], [0.6, 0.75]]) {
            const k = clamp01((progress.value - a) / (z - a));
            if (k <= 0 || k >= 1) continue;
            const x = lerp(-40, w + 40, k);
            const y = h * 0.4 + Math.sin(k * 9) * 20;
            const f = Math.sin(elapsedMs.value / 90) * 10;
            b.moveTo(x - 16, y - f);
            b.quadTo(x - 8, y - 6, x, y);
            b.quadTo(x + 8, y - 6, x + 16, y - f);
        }
        return b.build();
    });

    const poleTop = islandY - isl - Math.min(h * 0.12, 90);
    return (
        <SceneCanvas style={{ width: w, height: h }}>
            <Rect x={0} y={0} width={w} height={h}>
                <LinearGradient start={vec(0, 0)} end={vec(0, h)} colors={['#1E2A78', '#3B5BDB', '#7FB2F0']} />
            </Rect>
            <Path path={cloudsPath} color="#FFFFFF" opacity={0.5} />
            <Path path={bird} style="stroke" strokeWidth={2.5} color="#1B2238" strokeCap="round" />

            {/* ground */}
            <Rect x={0} y={groundY} width={w} height={h - groundY} color="#2F6B3A" />
            <Rect x={0} y={groundY} width={w} height={6} color="#4ADE80" />

            {/* the tower */}
            <Group transform={wobble}>
                {stackedPaths.map((sp, i) => (
                    i === KIND_GOLD ? (
                        <Group key={i}>
                            <Path path={sp} color="#FFD45E">
                                <BlurMask blur={8} style="solid" />
                            </Path>
                        </Group>
                    ) : i === KIND_CRYSTAL ? (
                        <Path key={i} path={sp} color="#9BEFFF" opacity={0.75} />
                    ) : (
                        <Path key={i} path={sp} color={BLOCK_COLORS[i]} />
                    )
                ))}
                {/* subtle top highlight on every block */}
                {stackedPaths.map((sp, i) => <Path key={'s' + i} path={sp} style="stroke" strokeWidth={1.5} color="#FFFFFF" opacity={0.25} />)}
            </Group>
            <Path path={dust} color="#E8E2D0" opacity={0.6} />
            <Group transform={fallingTransform}>
                <Path path={fallingPath} color={fallingColor} />
            </Group>
            {/* goal: floating island + flag - drawn last, so blocks drop out from behind it */}
            <Circle cx={cx} cy={islandY - isl} r={islandW * 0.6} color="#FFE9A8" opacity={0.25}>
                <BlurMask blur={40} style="normal" />
            </Circle>
            <Path path={island} color="#6B4A2E" />
            <Rect x={cx - islandW / 2} y={islandY - isl - 8} width={islandW} height={12} color="#4ADE80" />
            <Rect x={cx + islandW * 0.05 - 2} y={poleTop} width={4} height={islandY - isl - poleTop} color="#E8ECFF" />
            <Path path={flag} color="#FF4F6D" />
            <Path path={rays} style="stroke" strokeWidth={4} strokeCap="round" color="#FFE45E" opacity={celebrate} />

        </SceneCanvas>
    );
}
