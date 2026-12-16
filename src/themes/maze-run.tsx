import React, { useMemo } from 'react';
import { BlurMask, Circle, Group, LinearGradient, Path, Rect, Skia, vec } from '@shopify/react-native-skia';
import { SceneCanvas } from './scene-canvas';
import { useDerivedValue } from 'react-native-reanimated';
import { SceneProps } from './types';
import { mulberry32, polylinePoint, sampleCurve, smoothstep } from './util';

// "Maze Run" (adventure): a glowing explorer finds its way through a labyrinth and reaches the exit
// exactly when time is up. The maze is new on every run. The explorer doesn't take the direct route:
// it sometimes wanders into a dead end (to grab a gem) and turns back. The exit glows from the start,
// and the gems are spaced evenly in time, so "gems left" = "time left". Longer timers get a bigger maze.

const WALL = '#7C5CFF';
const TRAIL = '#22E1FF';
const GEM = '#FFD23F';
const EXIT = '#5CFFB0';

interface Cell { c: number; r: number }

function makeMaze(w: number, h: number, durationSec: number, seed: number) {
    const rnd = mulberry32(seed);
    const top = Math.max(96, h * 0.1); // keep clear of the top bar
    const pad = Math.max(12, Math.min(w, h) * 0.04);
    const areaW = w - pad * 2, areaH = h - top - pad;
    // cell size from the duration: ~ one cell per 0.6 s of route, within readable limits
    const wantCells = Math.max(30, Math.min(260, durationSec * 4));
    let cell = Math.sqrt((areaW * areaH) / wantCells);
    cell = Math.max(28, Math.min(cell, Math.min(areaW, areaH) / 4));
    const cols = Math.max(4, Math.floor(areaW / cell));
    const rows = Math.max(4, Math.floor(areaH / cell));
    const ox = (w - cols * cell) / 2;
    const oy = top + (areaH - rows * cell) / 2;
    const idx = (c: number, r: number) => r * cols + c;

    // east[i] / south[i] = 1: passage from cell i to its east / south neighbour
    const east = new Uint8Array(cols * rows);
    const south = new Uint8Array(cols * rows);
    const seen = new Uint8Array(cols * rows);
    const parent = new Int32Array(cols * rows).fill(-1);
    // recursive backtracker (iterative)
    const stack: Cell[] = [{ c: 0, r: rows - 1 }];
    seen[idx(0, rows - 1)] = 1;
    while (stack.length) {
        const cur = stack[stack.length - 1];
        const nb: Cell[] = [];
        if (cur.c > 0 && !seen[idx(cur.c - 1, cur.r)]) nb.push({ c: cur.c - 1, r: cur.r });
        if (cur.c < cols - 1 && !seen[idx(cur.c + 1, cur.r)]) nb.push({ c: cur.c + 1, r: cur.r });
        if (cur.r > 0 && !seen[idx(cur.c, cur.r - 1)]) nb.push({ c: cur.c, r: cur.r - 1 });
        if (cur.r < rows - 1 && !seen[idx(cur.c, cur.r + 1)]) nb.push({ c: cur.c, r: cur.r + 1 });
        if (!nb.length) { stack.pop(); continue; }
        const n = nb[Math.floor(rnd() * nb.length)];
        if (n.c !== cur.c) east[idx(Math.min(n.c, cur.c), n.r)] = 1;
        else south[idx(n.c, Math.min(n.r, cur.r))] = 1;
        seen[idx(n.c, n.r)] = 1;
        parent[idx(n.c, n.r)] = idx(cur.c, cur.r);
        stack.push(n);
    }

    // start bottom-left, exit top-right; the solution is the tree path between them
    const exitI = idx(cols - 1, 0);
    const toRoot = (i: number) => { const out = [i]; while (parent[i] >= 0) { i = parent[i]; out.push(i); } return out; };
    const solution = toRoot(exitI).reverse(); // root (= start) ... exit

    const neighbours = (i: number) => {
        const c = i % cols, r = Math.floor(i / cols), out: number[] = [];
        if (c > 0 && east[idx(c - 1, r)]) out.push(idx(c - 1, r));
        if (c < cols - 1 && east[i]) out.push(idx(c + 1, r));
        if (r > 0 && south[idx(c, r - 1)]) out.push(idx(c, r - 1));
        if (r < rows - 1 && south[i]) out.push(idx(c, r + 1));
        return out;
    };

    // route = solution with a few short detours into side branches (walk in, turn back)
    const onSolution = new Uint8Array(cols * rows);
    solution.forEach(i => (onSolution[i] = 1));
    const route: number[] = [];
    for (let k = 0; k < solution.length; k++) {
        const i = solution[k];
        route.push(i);
        if (k === solution.length - 1 || rnd() > 0.28) continue;
        const side = neighbours(i).filter(n => !onSolution[n]);
        if (!side.length) continue;
        const depth = 2 + Math.floor(rnd() * 4);
        const walk: number[] = [];
        let prev = i, cur = side[Math.floor(rnd() * side.length)];
        for (let d = 0; d < depth; d++) {
            walk.push(cur);
            const next = neighbours(cur).filter(n => n !== prev);
            if (!next.length) break;
            prev = cur;
            cur = next[Math.floor(rnd() * next.length)];
        }
        route.push(...walk, ...walk.slice(0, -1).reverse(), i);
    }

    const center = (i: number) => ({ x: ox + ((i % cols) + 0.5) * cell, y: oy + (Math.floor(i / cols) + 0.5) * cell });
    const line = sampleCurve(route.map(center), 3);

    // walls
    const b = Skia.PathBuilder.Make();
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const i = idx(c, r), x = ox + c * cell, y = oy + r * cell;
            if (c < cols - 1 && !east[i]) { b.moveTo(x + cell, y); b.lineTo(x + cell, y + cell); }
            if (r < rows - 1 && !south[i]) { b.moveTo(x, y + cell); b.lineTo(x + cell, y + cell); }
        }
    }
    // outer frame with openings at start (left of bottom-left cell) and exit (right of top-right cell)
    b.moveTo(ox, oy + (rows - 1) * cell);
    b.lineTo(ox, oy);
    b.lineTo(ox + cols * cell, oy);
    b.moveTo(ox + cols * cell, oy + cell);
    b.lineTo(ox + cols * cell, oy + rows * cell);
    b.lineTo(ox, oy + rows * cell);

    // gems are spread *evenly in time* along the route (on cells the route reaches for the first time),
    // so the number of gems left always tells how much time is left. Some land in the dead ends -
    // that's why the explorer goes in there.
    const gems: { x: number; y: number; d: number }[] = [];
    const seenCell = new Set<number>();
    const fresh: number[] = []; // route indices that enter a new cell
    route.forEach((i, k) => { if (!seenCell.has(i)) { seenCell.add(i); fresh.push(k); } });
    const nGems = Math.max(6, Math.min(36, Math.round(solution.length / 2.5)));
    const used = new Set<number>();
    for (let g = 1; g <= nGems; g++) {
        const target = (g / (nGems + 1)) * line.total;
        let best = -1;
        for (const k of fresh) {
            if (used.has(k)) continue;
            if (best < 0 || Math.abs(line.knots[k] - target) < Math.abs(line.knots[best] - target)) best = k;
        }
        if (best < 0) break;
        used.add(best);
        gems.push({ ...center(route[best]), d: line.knots[best] });
    }

    const trailPath = Skia.PathBuilder.Make();
    trailPath.moveTo(line.xs[0], line.ys[0]);
    for (let i = 1; i < line.xs.length; i++) trailPath.lineTo(line.xs[i], line.ys[i]);

    return {
        cell, ox, oy, cols, rows,
        walls: b.build(),
        line, trail: trailPath.build(), gems,
        exit: center(exitI),
        exitDoor: { x: ox + cols * cell, y: oy + cell / 2 },
    };
}

export function MazeRunScene({ progress, elapsedMs, width: w, height: h, durationSec }: SceneProps) {
    const seed = useMemo(() => Math.floor(Math.random() * 1e9), []);
    const maze = useMemo(() => makeMaze(w, h, durationSec, seed), [w, h, durationSec, seed]);
    const { line, gems, cell } = maze;
    const { xs, ys, ls, total } = line;
    const heroR = cell * 0.26;
    const gemR = cell * 0.12;
    const durationMs = durationSec * 1000;

    const hero = useDerivedValue(() => {
        const p = polylinePoint(xs, ys, ls, progress.value * total);
        return [{ translateX: p.x }, { translateY: p.y }];
    });
    const heroPulse = useDerivedValue(() => heroR * (1.8 + 0.25 * Math.sin(elapsedMs.value / 200)));

    // the trail fades behind the explorer: a bright recent part over a faint full part
    const recentFrac = Math.min(0.5, (cell * 6) / total);
    const recentStart = useDerivedValue(() => Math.max(0, progress.value - recentFrac));

    const gemPaths = useDerivedValue(() => {
        const left = Skia.PathBuilder.Make();
        const pops = Skia.PathBuilder.Make();
        const dist = progress.value * total;
        const t = elapsedMs.value;
        for (let i = 0; i < gems.length; i++) {
            const g = gems[i];
            if (g.d > dist) {
                const s = gemR * (1 + 0.15 * Math.sin(t / 300 + i));
                left.moveTo(g.x, g.y - s * 1.3);
                left.lineTo(g.x + s, g.y);
                left.lineTo(g.x, g.y + s * 1.3);
                left.lineTo(g.x - s, g.y);
                left.close();
            } else {
                const since = ((dist - g.d) / total) * durationMs;
                if (since < 400) pops.addCircle(g.x, g.y, gemR * (1 + (since / 400) * 3));
            }
        }
        return { left: left.build(), pops: pops.build() };
    });
    const gemsLeft = useDerivedValue(() => gemPaths.value.left);
    const gemPops = useDerivedValue(() => gemPaths.value.pops);

    const exitGlow = useDerivedValue(() => 0.3 + 0.5 * smoothstep(0.6, 1, progress.value) + 0.15 * Math.sin(elapsedMs.value / 350));
    const wallGlow = useDerivedValue(() => 0.5 + 0.5 * smoothstep(0.97, 1, progress.value));

    return (
        <SceneCanvas style={{ width: w, height: h }}>
            <Rect x={0} y={0} width={w} height={h}>
                <LinearGradient start={vec(0, 0)} end={vec(0, h)} colors={['#070B1F', '#140A33']} />
            </Rect>
            <Rect x={maze.ox} y={maze.oy} width={maze.cols * cell} height={maze.rows * cell} color="#0E1238" />

            {/* exit */}
            <Circle cx={maze.exit.x} cy={maze.exit.y} r={cell * 0.9} color={EXIT} opacity={exitGlow}>
                <BlurMask blur={16} style="normal" />
            </Circle>
            <Rect x={maze.exitDoor.x - 3} y={maze.exitDoor.y - cell * 0.4} width={6} height={cell * 0.8} color={EXIT} />

            {/* walls */}
            <Path path={maze.walls} style="stroke" strokeWidth={Math.max(3, cell * 0.12)} color={WALL} opacity={wallGlow} strokeCap="round">
                <BlurMask blur={6} style="normal" />
            </Path>
            <Path path={maze.walls} style="stroke" strokeWidth={Math.max(2, cell * 0.07)} color="#B9A8FF" strokeCap="round" />

            {/* trail */}
            <Path path={maze.trail} start={0} end={progress} style="stroke" strokeWidth={cell * 0.1} color={TRAIL} opacity={0.18} strokeCap="round" strokeJoin="round" />
            <Path path={maze.trail} start={recentStart} end={progress} style="stroke" strokeWidth={cell * 0.18} color={TRAIL} opacity={0.5} strokeCap="round" strokeJoin="round">
                <BlurMask blur={5} style="normal" />
            </Path>

            {/* gems */}
            <Path path={gemsLeft} color={GEM}>
                <BlurMask blur={4} style="solid" />
            </Path>
            <Path path={gemPops} style="stroke" strokeWidth={2} color={GEM} opacity={0.8} />

            {/* explorer */}
            <Group transform={hero}>
                <Circle cx={0} cy={0} r={heroPulse} color={TRAIL} opacity={0.35}>
                    <BlurMask blur={12} style="normal" />
                </Circle>
                <Circle cx={0} cy={0} r={heroR} color="#E9FCFF" />
                <Circle cx={-heroR * 0.35} cy={-heroR * 0.15} r={heroR * 0.16} color="#0A0F2C" />
                <Circle cx={heroR * 0.35} cy={-heroR * 0.15} r={heroR * 0.16} color="#0A0F2C" />
            </Group>
        </SceneCanvas>
    );
}
