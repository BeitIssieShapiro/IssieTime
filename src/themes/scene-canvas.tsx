import React, { useEffect, useState } from 'react';
import { Canvas } from '@shopify/react-native-skia';

/**
 * Skia `Canvas` for scenes. Skia hands the recorded scene to the native view once, on mount; if that
 * happens before the native view is ready, the canvas can stay blank for good (seen intermittently on
 * the Ready-screen preview). Scenes never re-render (they are driven by shared values), so nothing
 * would send it again. This re-sends the scene shortly after mount: a new children element makes the
 * Canvas re-render its tree, which re-records it and hands it over again.
 */
export function SceneCanvas({ children, ...props }: React.ComponentProps<typeof Canvas>) {
    const [, setPass] = useState(0);
    useEffect(() => {
        const ids = [80, 400].map((ms, i) => setTimeout(() => setPass(i + 1), ms));
        return () => ids.forEach(clearTimeout);
    }, []);
    return <Canvas {...props}><>{children}</></Canvas>;
}
