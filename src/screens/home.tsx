import React from 'react';
import { FlatList, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TimerDef, formatDuration } from '../models';
import { translate } from '../lang';
import { Colors } from '../ui/colors';
import { AppText, HoldButton, Icon, Title } from '../ui/components';

export const CategoryIcon = { adventure: 'lightning-bolt', relax: 'weather-night' } as const;
export const CategoryColor = { adventure: Colors.adventure, relax: Colors.relax } as const;
export const CategoryColor2 = { adventure: Colors.adventure2, relax: Colors.relax2 } as const;

export function HomeScreen({ timers, onSelect, onOpenSettings }: {
    timers: TimerDef[]; onSelect: (t: TimerDef) => void; onOpenSettings: () => void;
}) {
    const insets = useSafeAreaInsets();
    const { width } = useWindowDimensions();
    const columns = Math.max(1, Math.floor((width - 32) / 280));

    return (
        <View style={[styles.container, { paddingTop: insets.top + 12 }]}>
            <View style={styles.header}>
                <View>
                    <Title style={styles.logo}>Issie<AppText style={[styles.logo, { color: Colors.adventure }]}>Time</AppText></Title>
                    <AppText style={styles.subtitle}>{translate('ChooseTimer')}</AppText>
                </View>
                <HoldButton icon="cog" onComplete={onOpenSettings} testID="settings-btn" />
            </View>

            <FlatList
                key={columns}
                data={timers}
                numColumns={columns}
                keyExtractor={t => t.id}
                contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24, gap: 16 }}
                columnWrapperStyle={columns > 1 ? { gap: 16 } : undefined}
                ListEmptyComponent={<AppText style={styles.empty}>{translate('NoTimers')}</AppText>}
                renderItem={({ item }) => <TimerCard timer={item} onPress={() => onSelect(item)} columns={columns} />}
            />
        </View>
    );
}

function TimerCard({ timer, onPress, columns }: { timer: TimerDef; onPress: () => void; columns: number }) {
    const accent = CategoryColor[timer.category];
    return (
        <Pressable testID={`timer-${timer.name}`} onPress={onPress}
            style={({ pressed }) => [styles.card, { borderColor: accent + '88', shadowColor: accent, flex: 1 / columns, transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
            <View style={[styles.cardIcon, { backgroundColor: accent + '22', borderColor: accent }]}>
                <Icon name={CategoryIcon[timer.category]} size={30} color={accent} />
            </View>
            <View style={{ flex: 1 }}>
                <AppText style={styles.cardName} numberOfLines={2}>{timer.name}</AppText>
                <AppText style={[styles.cardCategory, { color: accent }]}>{translate(timer.category === 'adventure' ? 'Adventure' : 'Relax')}</AppText>
            </View>
            <AppText style={styles.cardTime}>{formatDuration(timer.durationSec)}</AppText>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20 },
    logo: { fontSize: 38, fontWeight: '900', letterSpacing: 1 },
    subtitle: { color: Colors.textDim, fontSize: 18, marginTop: 2 },
    empty: { color: Colors.textDim, textAlign: 'center', marginTop: 60, fontSize: 18 },
    card: {
        flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18, borderRadius: 24, borderWidth: 1.5,
        backgroundColor: Colors.surface, shadowOpacity: 0.35, shadowRadius: 14, shadowOffset: { width: 0, height: 0 }, elevation: 4,
    },
    cardIcon: { width: 56, height: 56, borderRadius: 18, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
    cardName: { fontSize: 21, fontWeight: '800' },
    cardCategory: { fontSize: 14, fontWeight: '700', marginTop: 2, letterSpacing: 0.5 },
    cardTime: { fontSize: 26, fontWeight: '900', fontVariant: ['tabular-nums'] },
});
