import React, { useCallback, useEffect } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeepAwake } from '@sayem314/react-native-keep-awake';
import { trigger } from 'react-native-haptic-feedback';
import { TimerDef, formatDuration } from '../models';
import { translate } from '../lang';
import { Colors } from '../ui/colors';
import { AppText, GlowButton, IconButton } from '../ui/components';
import { resolveTheme } from '../themes';
import { useTimerEngine } from '../timer-engine';
import { pauseMusic, playEndSound, playTick, resumeMusic, startMusic, stopMusic } from '../sounds';
import { CategoryColor, CategoryColor2 } from './home';

export function RunScreen({ timer, themeId, onExit }: { timer: TimerDef; themeId: string; onExit: () => void }) {
    useKeepAwake();
    const insets = useSafeAreaInsets();
    const { width, height } = useWindowDimensions();
    const theme = resolveTheme(timer.category, themeId);
    const { Scene } = theme;

    const onSecond = useCallback(() => {
        if (timer.ticking) playTick();
    }, [timer.ticking]);

    const onDone = useCallback(() => {
        if (timer.music) stopMusic();
        playEndSound(timer.endSound);
        trigger('notificationSuccess');
    }, [timer.music, timer.endSound]);

    const engine = useTimerEngine(timer.durationSec, onSecond, onDone);
    const { state, start, pause, resume, secondsLeft, progress, elapsedMs } = engine;

    const begin = useCallback(() => {
        start();
        if (timer.music) startMusic(timer.category);
    }, [start, timer.music, timer.category]);

    // start right away - the child already pressed Start on the previous screen
    useEffect(() => {
        begin();
        return () => stopMusic(200);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const togglePause = () => {
        if (state === 'running') {
            pause();
            if (timer.music) pauseMusic();
        } else if (state === 'paused') {
            resume();
            if (timer.music) resumeMusic();
        }
    };

    const accent = CategoryColor[timer.category];
    const done = state === 'done';

    return (
        <View style={styles.container}>
            <Scene progress={progress} elapsedMs={elapsedMs} width={width} height={height} durationSec={timer.durationSec} />

            {!done && (
                <View style={[styles.topBar, { top: insets.top + 10 }]}>
                    <IconButton icon="close" onPress={onExit} testID="exit-btn" />
                    {timer.showTimeLeft ? (
                        <View style={[styles.timePill, { borderColor: accent }]}>
                            <AppText style={styles.timeText}>{formatDuration(secondsLeft)}</AppText>
                        </View>
                    ) : <View />}
                    <IconButton icon={state === 'paused' ? 'play' : 'pause'} onPress={togglePause} testID="pause-btn" />
                </View>
            )}

            {state === 'paused' && (
                <Animated.View entering={FadeIn} style={styles.pausedOverlay} pointerEvents="none">
                    <AppText style={styles.pausedText}>{translate('Pause')}</AppText>
                </Animated.View>
            )}

            {done && (
                <Animated.View entering={FadeIn.duration(400)} style={styles.doneOverlay}>
                    <Animated.View entering={ZoomIn.springify().damping(12)} style={styles.doneBox}>
                        <AppText style={[styles.doneTitle, { color: accent, textShadowColor: accent }]}>{translate('WellDone')}</AppText>
                        <AppText style={styles.doneSub}>{translate('TimesUp')}</AppText>
                        <View style={styles.doneButtons}>
                            <GlowButton icon="replay" text={translate('Again')} colors={[Colors.surface2, Colors.border]} onPress={begin} testID="again-btn" />
                            <GlowButton icon="check" text={translate('Done')} colors={[accent, CategoryColor2[timer.category]]} onPress={onExit} testID="done-btn" />
                        </View>
                    </Animated.View>
                </Animated.View>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#000' },
    topBar: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    timePill: { backgroundColor: '#0B1026B3', borderWidth: 1.5, borderRadius: 22, paddingHorizontal: 20, paddingVertical: 6 },
    timeText: { fontSize: 30, fontWeight: '900', fontVariant: ['tabular-nums'], letterSpacing: 1 },
    pausedOverlay: { ...StyleSheet.absoluteFill, backgroundColor: '#0B102680', alignItems: 'center', justifyContent: 'center' },
    pausedText: { fontSize: 44, fontWeight: '900', letterSpacing: 4, color: Colors.textDim },
    doneOverlay: { ...StyleSheet.absoluteFill, backgroundColor: '#0B1026B3', alignItems: 'center', justifyContent: 'center', padding: 24 },
    doneBox: { alignItems: 'center', gap: 8 },
    doneTitle: { fontSize: 64, fontWeight: '900', textAlign: 'center', textShadowRadius: 24, textShadowOffset: { width: 0, height: 0 } },
    doneSub: { fontSize: 24, color: Colors.textDim, fontWeight: '700' },
    doneButtons: { flexDirection: 'row', gap: 16, marginTop: 28, flexWrap: 'wrap', justifyContent: 'center' },
});
