import React, { useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TimerDef, formatDuration } from '../models';
import { isRTL, translate } from '../lang';
import { Colors } from '../ui/colors';
import { AppText, GlowButton, IconButton, Title } from '../ui/components';
import { resolveTheme, themesFor } from '../themes';
import { ThemeDef } from '../themes/types';
import { useDemoDriver } from '../timer-engine';
import { CategoryColor, CategoryColor2 } from './home';

/** Before starting: the child picks a theme (within the timer's category) and hits Start. */
export function ReadyScreen({ timer, onBack, onStart }: {
    timer: TimerDef; onBack: () => void; onStart: (themeId: string) => void;
}) {
    const insets = useSafeAreaInsets();
    const { width, height } = useWindowDimensions();
    const [theme, setTheme] = useState(() => resolveTheme(timer.category, timer.themeId));
    const themes = themesFor(timer.category);
    const accent = CategoryColor[timer.category];

    const landscape = width > height;
    const previewW = landscape ? Math.min(width * 0.55, 720) : width - 40;
    const previewH = landscape ? height - insets.top - insets.bottom - 140 : Math.min(height * 0.45, previewW * 1.1);

    return (
        <View style={[styles.container, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }]}>
            <View style={styles.header}>
                <IconButton icon={isRTL() ? 'arrow-right' : 'arrow-left'} onPress={onBack} testID="back-btn" />
                <View style={{ flex: 1, alignItems: 'center' }}>
                    <Title numberOfLines={1}>{timer.name}</Title>
                </View>
                <View style={[styles.timeBadge, { borderColor: accent }]}>
                    <AppText style={styles.timeBadgeText}>{formatDuration(timer.durationSec)}</AppText>
                </View>
            </View>

            <View style={[styles.body, landscape && { flexDirection: 'row' }]}>
                <View style={[styles.preview, { width: previewW, height: previewH, borderColor: theme.accent }]}>
                    <ThemePreview key={theme.id} theme={theme} width={previewW} height={previewH} durationSec={timer.durationSec} />
                </View>

                <View style={[styles.side, landscape && { flex: 1, paddingHorizontal: 24 }]}>
                    <AppText style={styles.pickLabel}>{translate('ChooseTheme')}</AppText>
                    <View style={styles.themeList}>
                        {themes.map(t => (
                            <Pressable key={t.id} testID={`theme-${t.id}`} onPress={() => setTheme(t)}
                                style={[styles.themeChip, t.id === theme.id && { borderColor: t.accent, backgroundColor: t.accent + '26' }]}>
                                <View style={[styles.dot, { backgroundColor: t.accent, shadowColor: t.accent }]} />
                                <AppText style={styles.themeName}>{translate(t.nameKey)}</AppText>
                            </Pressable>
                        ))}
                    </View>
                    <GlowButton big testID="start-btn" icon="play" text={translate('Start')}
                        colors={[CategoryColor[timer.category], CategoryColor2[timer.category]]}
                        onPress={() => onStart(theme.id)} style={styles.start} />
                </View>
            </View>
        </View>
    );
}

function ThemePreview({ theme, width, height, durationSec }: { theme: ThemeDef; width: number; height: number; durationSec: number }) {
    const { progress, elapsedMs } = useDemoDriver();
    const { Scene } = theme;
    return <Scene progress={progress} elapsedMs={elapsedMs} width={width} height={height} durationSec={Math.min(durationSec, 20)} />;
}

const styles = StyleSheet.create({
    container: { flex: 1, paddingHorizontal: 20 },
    header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
    timeBadge: { borderWidth: 1.5, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 6 },
    timeBadgeText: { fontSize: 22, fontWeight: '900', fontVariant: ['tabular-nums'] },
    body: { flex: 1, alignItems: 'center', gap: 16 },
    preview: { borderRadius: 28, overflow: 'hidden', borderWidth: 2 },
    side: { alignSelf: 'stretch', justifyContent: 'center' },
    pickLabel: { color: Colors.textDim, fontSize: 16, fontWeight: '800', letterSpacing: 1.5, textTransform: 'uppercase', marginBottom: 10, textAlign: 'center' },
    // wraps, so every theme is always visible (no hidden horizontal scroll)
    themeList: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingVertical: 4, justifyContent: 'center' },
    themeChip: {
        flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, paddingVertical: 14,
        borderRadius: 18, borderWidth: 2, borderColor: Colors.border, backgroundColor: Colors.surface,
    },
    dot: { width: 14, height: 14, borderRadius: 7, shadowOpacity: 0.9, shadowRadius: 6, shadowOffset: { width: 0, height: 0 } },
    themeName: { fontSize: 18, fontWeight: '800' },
    start: { marginTop: 20, alignSelf: 'center', minWidth: 240 },
});
