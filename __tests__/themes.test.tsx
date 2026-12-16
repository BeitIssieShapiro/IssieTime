// Smoke test for all scenes: renders each one (with Skia and Reanimated mocked) at several progress
// values and preview/run sizes, and checks that no derived value throws or produces NaN.
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const derived: (() => unknown)[] = [];

jest.mock('react-native-reanimated', () => ({
    useSharedValue: (v: unknown) => ({ value: v }),
    useDerivedValue: (fn: () => unknown) => {
        derived.push(fn);
        return { get value() { return fn(); } };
    },
    interpolateColor: () => '#000000',
}));

jest.mock('@shopify/react-native-skia', () => {
    const R = require('react');
    const check = (...n: number[]) => n.forEach(v => { if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`bad number ${v}`); });
    const builder = () => {
        let built = false;
        const b: any = {
            moveTo: (x: number, y: number) => { check(x, y); return b; },
            lineTo: (x: number, y: number) => { check(x, y); return b; },
            quadTo: (...a: number[]) => { check(...a); return b; },
            cubicTo: (...a: number[]) => { check(...a); return b; },
            addCircle: (x: number, y: number, r: number) => { check(x, y, r); return b; },
            addRect: () => b, addOval: () => b, addRRect: () => b, addPath: () => b, close: () => b,
            build: () => { if (built) throw new Error('build() twice'); built = true; return {}; },
        };
        return b;
    };
    const comp = (name: string) => (props: any) => R.createElement(name, props, props.children);
    const names = ['Canvas', 'Rect', 'RoundedRect', 'Circle', 'Oval', 'Path', 'Group', 'LinearGradient', 'RadialGradient', 'SweepGradient', 'BlurMask', 'DashPathEffect', 'Line', 'Text', 'Image'];
    const out: any = Object.fromEntries(names.map(n => [n, comp(n)]));
    out.vec = (x: number, y: number) => ({ x, y });
    out.PathOp = { Difference: 0, Union: 1, Intersect: 2 };
    out.Skia = {
        PathBuilder: { Make: builder },
        Path: { Make: () => ({}), Circle: () => ({}), MakeFromOp: () => ({}), MakeFromSVGString: () => ({}) },
        XYWHRect: (...a: number[]) => { check(...a); return {}; },
        RRectXY: () => ({}),
        Matrix: () => { const m: any = { translate: () => m, scale: () => m, rotate: () => m }; return m; },
        Color: (c: string) => c,
    };
    return out;
});

import { Themes } from '../src/themes';

const RUNS = Number((globalThis as any).process?.env?.SCENE_RUNS ?? 5);

const sizes = [
    { width: 460, height: 310, durationSec: 20 }, // phone preview
    { width: 390, height: 844, durationSec: 90 }, // phone run
    { width: 1024, height: 768, durationSec: 300 }, // tablet landscape run
];

describe.each(Themes.map(t => [t.id, t] as const))('%s', (_id, theme) => {
    test.each(sizes)('renders at $width x $height', size => {
      for (let run = 0; run < RUNS; run++) { // scenes with random layouts: try many
        derived.length = 0;
        const progress = { value: 0 };
        const elapsedMs = { value: 0 };
        const { Scene } = theme;
        let r: TestRenderer.ReactTestRenderer | undefined;
        act(() => { r = TestRenderer.create(<Scene progress={progress as any} elapsedMs={elapsedMs as any} {...size} />); });
        for (const p of [0, 0.013, 0.25, 0.5, 0.77, 0.96, 0.999, 1]) {
            progress.value = p;
            elapsedMs.value = p * size.durationSec * 1000 + 123;
            derived.forEach(fn => fn());
        }
        act(() => r!.unmount());
      }
    });
});
