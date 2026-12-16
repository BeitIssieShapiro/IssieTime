import React, { useMemo } from 'react';
import { BlurMask, Circle, LinearGradient, Path, Rect, Skia, vec } from '@shopify/react-native-skia';
import { SceneCanvas } from './scene-canvas';
import { useDerivedValue } from 'react-native-reanimated';
import { SceneProps } from './types';
import { clamp01, mulberry32, smoothstep } from './util';

// "Star Sky" (relax): night over a quiet hill. One after another, stars light up and gentle lines
// join them into a picture - a fish, a house, a rocket... When the last picture is complete, time is
// up. All the pictures' stars are there from the start, dim - so the child sees how many pictures are
// still to come. Longer timers get more pictures. A shooting star crosses now and then.

// shapes in a unit box: points + edges (drawn in this order)
const SHAPES: { pts: [number, number][]; edges: [number, number][] }[] = [
    { // fish
        pts: [[0, 0.5], [0.35, 0.2], [0.7, 0.5], [0.35, 0.8], [1, 0.22], [1, 0.78]],
        edges: [[0, 1], [1, 2], [2, 3], [3, 0], [2, 4], [4, 5], [5, 2]],
    },
    { // house
        pts: [[0.12, 1], [0.12, 0.45], [0.5, 0.05], [0.88, 0.45], [0.88, 1]],
        edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0], [1, 3]],
    },
    { // heart
        pts: [[0.5, 0.3], [0.25, 0.08], [0, 0.32], [0.5, 1], [1, 0.32], [0.75, 0.08]],
        edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0]],
    },
    { // rocket
        pts: [[0.5, 0], [0.72, 0.32], [0.72, 0.78], [0.95, 1], [0.05, 1], [0.28, 0.78], [0.28, 0.32]],
        edges: [[0, 1], [1, 2], [2, 3], [2, 5], [5, 4], [5, 6], [6, 0]],
    },
    { // star
        pts: [[0.5, 0], [0.98, 0.36], [0.8, 0.95], [0.2, 0.95], [0.02, 0.36]],
        edges: [[0, 2], [2, 4], [4, 1], [1, 3], [3, 0]],
    },
    { // cat face
        pts: [[0.05, 0], [0.32, 0.3], [0.68, 0.3], [0.95, 0], [1, 0.68], [0.5, 1], [0, 0.68]],
        edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 0]],
    },
    { // sailboat
        pts: [[0.52, 0], [0.52, 0.68], [0.92, 0.68], [0, 0.8], [1, 0.8], [0.8, 1], [0.2, 1]],
        edges: [[0, 1], [1, 2], [2, 0], [3, 4], [4, 5], [5, 6], [6, 3]],
    },
    { // kite
        pts: [[0.5, 0], [0.88, 0.34], [0.5, 0.76], [0.12, 0.34], [0.68, 1]],
        edges: [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3], [2, 4]],
    },
];

interface Pic { pts: { x: number; y: number }[]; edges: [number, number][]; a: number; b: number }

export function StarSkyScene({ progress, elapsedMs, width: w, height: h, durationSec }: SceneProps) {
    const hillY = h * 0.8;
    const top = Math.max(70, h * 0.1);
    const minSide = Math.min(w, h);

    const geo = useMemo(() => {
        const rnd = mulberry32(Math.floor(Math.random() * 1e9));
        const n = Math.max(3, Math.min(SHAPES.length, Math.round(durationSec / 10)));
        // grid with cells as square as possible
        const skyH = hillY - top - minSide * 0.04;
        let cols = 1;
        for (let c = 1; c <= n; c++) {
            const rows = Math.ceil(n / c);
            const best = Math.abs(Math.log((w / cols) / (skyH / Math.ceil(n / cols))));
            if (Math.abs(Math.log((w / c) / (skyH / rows))) < best) cols = c;
        }
        const rowsN = Math.ceil(n / cols);
        const cw = w / cols, ch = skyH / rowsN;
        const size = Math.min(cw, ch) * 0.62;
        const order = SHAPES.map((_, i) => i).sort(() => rnd() - 0.5).slice(0, n);
        const slots = Array.from({ length: n }, (_, i) => i).sort(() => rnd() - 0.5);
        const span = 0.97 / n;
        const pics: Pic[] = order.map((si, k) => {
            const slot = slots[k];
            const col = slot % cols, row = Math.floor(slot / cols);
            const ox = col * cw + (cw - size) / 2 + (rnd() - 0.5) * (cw - size) * 0.5;
            const oy = top + row * ch + (ch - size) / 2 + (rnd() - 0.5) * (ch - size) * 0.5;
            const rot = (rnd() - 0.5) * 0.4;
            const pts = SHAPES[si].pts.map(([x, y]) => {
                const dx = (x - 0.5) * size, dy = (y - 0.5) * size;
                return { x: ox + size / 2 + dx * Math.cos(rot) - dy * Math.sin(rot), y: oy + size / 2 + dx * Math.sin(rot) + dy * Math.cos(rot) };
            });
            return { pts, edges: SHAPES[si].edges, a: 0.015 + k * span, b: 0.015 + (k + 1) * span - span * 0.08 };
        });
        const dust = Array.from({ length: 140 }, () => ({ x: rnd() * w, y: rnd() * hillY, r: 0.5 + rnd() * 1.2, ph: rnd() * 10 }));
        const hill = Skia.PathBuilder.Make();
        hill.moveTo(0, h);
        hill.lineTo(0, hillY + h * 0.03);
        hill.quadTo(w * 0.3, hillY - h * 0.05, w * 0.6, hillY);
        hill.quadTo(w * 0.85, hillY + h * 0.04, w, hillY - h * 0.02);
        hill.lineTo(w, h);
        hill.close();
        // a few pines on the hill
        const pines = Skia.PathBuilder.Make();
        for (let i = 0; i < 5; i++) {
            const x = w * (0.62 + i * 0.08 + rnd() * 0.03);
            const ph = minSide * (0.05 + rnd() * 0.05);
            const by = hillY + h * 0.01;
            pines.moveTo(x, by - ph);
            pines.lineTo(x + ph * 0.3, by);
            pines.lineTo(x - ph * 0.3, by);
            pines.close();
        }
        return { pics, dust, hill: hill.build(), pines: pines.build() };
    }, [w, h, hillY, top, minSide, durationSec]);

    const { pics, dust } = geo;
    const starR = Math.max(2.5, minSide * 0.009);
    const waiting = useMemo(() => {
        const b = Skia.PathBuilder.Make();
        pics.forEach(P => P.pts.forEach(q => b.addCircle(q.x, q.y, starR * 0.6)));
        return b.build();
    }, [pics, starR]);
    const waitingRings = useMemo(() => {
        const b = Skia.PathBuilder.Make();
        pics.forEach(P => P.pts.forEach(q => b.addCircle(q.x, q.y, starR * 1.8)));
        return b.build();
    }, [pics, starR]);

    // per picture: stars appear during the first 35% of its window, then the lines are traced
    const drawn = useDerivedValue(() => {
        const p = progress.value, t = elapsedMs.value;
        const stars = Skia.PathBuilder.Make();
        const halos = Skia.PathBuilder.Make();
        const lines = Skia.PathBuilder.Make();
        for (let i = 0; i < pics.length; i++) {
            const P = pics[i];
            if (p <= P.a) continue;
            const k = clamp01((p - P.a) / (P.b - P.a));
            const starsK = clamp01(k / 0.35);
            const linesK = clamp01((k - 0.35) / 0.65);
            for (let j = 0; j < P.pts.length; j++) {
                const on = clamp01(starsK * P.pts.length - j);
                if (on <= 0) continue;
                const tw = 0.85 + 0.15 * Math.sin(t / 500 + i * 3 + j);
                stars.addCircle(P.pts[j].x, P.pts[j].y, starR * on * tw);
                if (on < 1) halos.addCircle(P.pts[j].x, P.pts[j].y, starR * (1 + (1 - on) * 4));
            }
            const e = linesK * P.edges.length;
            for (let j = 0; j < P.edges.length && j < e; j++) {
                const f = Math.min(1, e - j);
                const A = P.pts[P.edges[j][0]], B = P.pts[P.edges[j][1]];
                lines.moveTo(A.x, A.y);
                lines.lineTo(A.x + (B.x - A.x) * f, A.y + (B.y - A.y) * f);
            }
        }
        return { stars: stars.build(), halos: halos.build(), lines: lines.build() };
    });
    const starsPath = useDerivedValue(() => drawn.value.stars);
    const halosPath = useDerivedValue(() => drawn.value.halos);
    const linesPath = useDerivedValue(() => drawn.value.lines);
    const lineOpacity = useDerivedValue(() => 0.45 + 0.35 * smoothstep(0.97, 1, progress.value));

    const dustPath = useDerivedValue(() => {
        const b = Skia.PathBuilder.Make();
        const t = elapsedMs.value;
        for (let i = 0; i < dust.length; i++) {
            const d = dust[i];
            b.addCircle(d.x, d.y, d.r * (0.6 + 0.4 * Math.sin(t / 900 + d.ph)));
        }
        return b.build();
    });

    // shooting star every ~9 s, for ~0.9 s
    const shooting = useDerivedValue(() => {
        const b = Skia.PathBuilder.Make();
        const t = elapsedMs.value;
        const cycle = 9000, k = (t % cycle) / 900;
        if (k >= 1) return b.build();
        const n = Math.floor(t / cycle);
        const x0 = w * (0.15 + ((n * 0.37) % 0.6)), y0 = top + h * 0.05 * ((n * 7) % 3);
        const len = minSide * 0.35;
        const hx = x0 + k * len, hy = y0 + k * len * 0.45;
        b.moveTo(hx - len * 0.3 * (1 - k * 0.5), hy - len * 0.135 * (1 - k * 0.5));
        b.lineTo(hx, hy);
        return b.build();
    });
    const shootingOpacity = useDerivedValue(() => {
        const k = (elapsedMs.value % 9000) / 900;
        return k < 1 ? Math.sin(k * Math.PI) : 0;
    });

    return (
        <SceneCanvas style={{ width: w, height: h }}>
            <Rect x={0} y={0} width={w} height={h}>
                <LinearGradient start={vec(0, 0)} end={vec(0, h)} colors={['#050818', '#0F1640', '#28306E']} />
            </Rect>
            <Circle cx={w * 0.3} cy={h * 0.35} r={minSide * 0.5} color="#4B2A8C" opacity={0.18}>
                <BlurMask blur={80} style="normal" />
            </Circle>
            <Path path={dustPath} color="#FFFFFF" opacity={0.5} />
            <Path path={shooting} style="stroke" strokeWidth={2} strokeCap="round" color="#FFFFFF" opacity={shootingOpacity}>
                <BlurMask blur={2} style="solid" />
            </Path>

            <Path path={waitingRings} style="stroke" strokeWidth={1} color="#9FB4FF" opacity={0.22} />
            <Path path={waiting} color="#C9D4FF" opacity={0.45} />

            <Path path={linesPath} style="stroke" strokeWidth={Math.max(1.5, minSide * 0.004)} color="#9FB4FF" opacity={lineOpacity} strokeCap="round">
                <BlurMask blur={3} style="solid" />
            </Path>
            <Path path={halosPath} style="stroke" strokeWidth={1.5} color="#FFF2C2" opacity={0.6} />
            <Path path={starsPath} color="#FFF6D8">
                <BlurMask blur={4} style="solid" />
            </Path>

            <Path path={geo.hill} color="#070A1C" />
            <Path path={geo.pines} color="#070A1C" />
        </SceneCanvas>
    );
}
