import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TimerDef, formatDuration } from '../models';
import { LANGUAGE_SETTINGS, isRTL, translate } from '../lang';
import { Colors, Gradients } from '../ui/colors';
import { AppText, Card, GlowButton, Icon, IconButton, Segmented, SectionLabel, Title } from '../ui/components';
import { CategoryColor, CategoryIcon } from './home';

/** Teacher area: language + timer management. */
export function SettingsScreen({ timers, language, onLanguage, onEdit, onAdd, onBack }: {
    timers: TimerDef[]; language: number; onLanguage: (l: number) => void;
    onEdit: (t: TimerDef) => void; onAdd: () => void; onBack: () => void;
}) {
    const insets = useSafeAreaInsets();
    return (
        <View style={[styles.container, { paddingTop: insets.top + 8 }]}>
            <View style={styles.header}>
                <IconButton icon={isRTL() ? 'arrow-right' : 'arrow-left'} onPress={onBack} testID="back-btn" />
                <Title>{translate('Settings')}</Title>
            </View>
            <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 32 }}>
                <SectionLabel>{translate('Language')}</SectionLabel>
                <Segmented value={language} onChange={onLanguage} options={[
                    { value: LANGUAGE_SETTINGS.default, label: translate('LangDevice'), icon: 'cellphone' },
                    { value: LANGUAGE_SETTINGS.hebrew, label: 'עברית' },
                    { value: LANGUAGE_SETTINGS.arabic, label: 'العربية' },
                    { value: LANGUAGE_SETTINGS.english, label: 'English' },
                ]} />

                <SectionLabel>{translate('Timers')}</SectionLabel>
                <Card style={{ paddingVertical: 4 }}>
                    {timers.map((t, i) => (
                        <Pressable key={t.id} testID={`edit-${t.name}`} onPress={() => onEdit(t)}
                            style={[styles.timerRow, i > 0 && styles.divider]}>
                            <Icon name={CategoryIcon[t.category]} size={24} color={CategoryColor[t.category]} />
                            <AppText style={styles.timerName} numberOfLines={1}>{t.name}</AppText>
                            <AppText style={styles.timerTime}>{formatDuration(t.durationSec)}</AppText>
                            <Icon name="pencil" size={22} color={Colors.textDim} />
                        </Pressable>
                    ))}
                    {timers.length === 0 && <AppText style={styles.empty}>—</AppText>}
                </Card>
                <GlowButton icon="plus" text={translate('AddTimer')} colors={Gradients.adventure} onPress={onAdd} style={styles.add} testID="add-timer-btn" />
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    header: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 20 },
    timerRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 },
    divider: { borderTopWidth: 1, borderTopColor: Colors.border },
    timerName: { flex: 1, fontSize: 18, fontWeight: '700' },
    timerTime: { fontSize: 18, fontWeight: '800', color: Colors.textDim, fontVariant: ['tabular-nums'] },
    empty: { color: Colors.textDim, textAlign: 'center', paddingVertical: 12 },
    add: { marginTop: 20, alignSelf: 'center' },
});
