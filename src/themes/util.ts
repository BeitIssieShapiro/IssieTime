/** small deterministic PRNG, so a scene's random layout is stable for a given seed */
export function mulberry32(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export function clamp01(v: number) {
    'worklet';
    return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function lerp(a: number, b: number, t: number) {
    'worklet';
    return a + (b - a) * t;
}

export function smoothstep(a: number, b: number, v: number) {
    'worklet';
    const t = clamp01((v - a) / (b - a));
    return t * t * (3 - 2 * t);
}

export interface Polyline {
    xs: number[];
    ys: number[];
    /** cumulative length at each sample */
    ls: number[];
    total: number;
    /** distance along the line at which each input point is reached */
    knots: number[];
}

/** Smooth Catmull-Rom curve through `pts`, sampled every ~`step` px. */
export function sampleCurve(pts: { x: number; y: number }[], step = 4): Polyline {
    const xs: number[] = [], ys: number[] = [], ls: number[] = [], knots: number[] = [0];
    let total = 0;
    const push = (x: number, y: number) => {
        if (xs.length) total += Math.hypot(x - xs[xs.length - 1], y - ys[ys.length - 1]);
        xs.push(x); ys.push(y); ls.push(total);
    };
    push(pts[0].x, pts[0].y);
    for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
        const n = Math.max(4, Math.ceil(Math.hypot(p2.x - p1.x, p2.y - p1.y) / step));
        for (let s = 1; s <= n; s++) {
            const t = s / n, t2 = t * t, t3 = t2 * t;
            push(
                0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
                0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
            );
        }
        knots.push(total);
    }
    return { xs, ys, ls, total, knots };
}

/** point on a sampled polyline at distance d (binary search) */
export function polylinePoint(xs: number[], ys: number[], ls: number[], d: number) {
    'worklet';
    const n = ls.length;
    if (d <= 0) return { x: xs[0], y: ys[0] };
    if (d >= ls[n - 1]) return { x: xs[n - 1], y: ys[n - 1] };
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (ls[mid] <= d) lo = mid; else hi = mid;
    }
    const seg = ls[hi] - ls[lo] || 1;
    const t = (d - ls[lo]) / seg;
    return { x: xs[lo] + (xs[hi] - xs[lo]) * t, y: ys[lo] + (ys[hi] - ys[lo]) * t };
}

/** 0→1 with slow start and fast end - "approaching" feel for a destination that grows */
export function approach(p: number, k = 8) {
    'worklet';
    return (Math.pow(k, p) - 1) / (k - 1);
}
