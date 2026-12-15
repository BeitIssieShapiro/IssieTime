import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { issieAlert } from '@beitissieshapiro/issie-shared/dist/issie-alert';
import { Category, EndSound, MAX_DURATION_SEC, MIN_DURATION_SEC, TimerDef, formatDuration } from '../models';
import { fTranslate, isRTL, translate } from '../lang';
import { Colors, Gradients } from '../ui/colors';
import { AppText, Card, GlowButton, IconButton, Segmented, SectionLabel, Stepper, Title, ToggleRow } from '../ui/components';
import { playEndSound } from '../sounds';

const PRESETS = [10, 20, 30, 45, 60, 90, 120, 300];

export function EditTimerScreen({ timer, isNew, onSave, onDelete, onCancel }: {
    timer: TimerDef; isNew: boolean; onSave: (t: TimerDef) => void; onDelete: (t: TimerDef) => void; onCancel: () => void;
}) {
    const insets = useSafeAreaInsets();
    const [t, setT] = useState<TimerDef>(timer);
    const set = <K extends keyof TimerDef>(k: K, v: TimerDef[K]) => setT(prev => ({ ...prev, [k]: v }));

    const minutes = Math.floor(t.durationSec / 60);
    const seconds = t.durationSec % 60;
    const setDuration = (m: number, s: number) =>
        set('durationSec', Math.max(MIN_DURATION_SEC, Math.min(MAX_DURATION_SEC, m * 60 + s)));

    const save = () => {
        const name = t.name.trim();
        if (!name) {
            issieAlert(translate('NameRequired'));
            return;
        }
        onSave({ ...t, name });
    };

    const confirmDelete = () => {
        issieAlert(translate('DeleteTimerTitle'), fTranslate('DeleteTimerMsg', t.name), [
            { text: translate('Cancel'), style: 'cancel' },
            { text: translate('Delete'), style: 'destructive', onPress: () => onDelete(t) },
        ]);
    };

    return (
        <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
                <IconButton icon={isRTL() ? 'arrow-right' : 'arrow-left'} onPress={onCancel} testID="cancel-btn" />
                <Title style={{ flex: 1 }}>{translate(isNew ? 'AddTimer' : 'EditTimer')}</Title>
                {!isNew && <IconButton icon="trash-can-outline" color={Colors.danger} onPress={confirmDelete} testID="delete-btn" />}
            </View>

            <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40 }} keyboardShouldPersistTaps="handled">
                <SectionLabel>{translate('TimerName')}</SectionLabel>
                <TextInput testID="name-input" value={t.name} onChangeText={v => set('name', v)}
                    placeholder={translate('TimerNamePlaceholder')} placeholderTextColor={Colors.textDim}
                    style={[styles.input, { textAlign: isRTL() ? 'right' : 'left' }]} maxLength={40} />

                <SectionLabel>{translate('Duration')}</SectionLabel>
                <Card>
                    <View style={styles.durationRow}>
                        <Stepper label={translate('Minutes')} value={minutes} min={0} max={60} onChange={m => setDuration(m, seconds)} />
                        <AppText style={styles.colon}>:</AppText>
                        <Stepper label={translate('Seconds')} value={seconds} min={0} max={55} step={5} onChange={s => setDuration(minutes, s)} />
                    </View>
                    <View style={styles.presets}>
                        <Segmented value={t.durationSec} onChange={v => set('durationSec', v)}
                            options={PRESETS.map(p => ({ value: p, label: formatDuration(p) }))} />
                    </View>
                </Card>

                <SectionLabel>{translate('Category')}</SectionLabel>
                <Segmented<Category> value={t.category} onChange={v => set('category', v)} options={[
                    { value: 'adventure', label: translate('Adventure'), icon: 'lightning-bolt', accent: Colors.adventure },
                    { value: 'relax', label: translate('Relax'), icon: 'weather-night', accent: Colors.relax },
                ]} />
                <AppText style={styles.hint}>{translate(t.category === 'adventure' ? 'AdventureDesc' : 'RelaxDesc')}</AppText>

                <SectionLabel>{translate('Settings')}</SectionLabel>
                <Card style={{ paddingVertical: 6 }}>
                    <ToggleRow icon="music" label={translate('Music')} value={t.music} onChange={v => set('music', v)} />
                    <ToggleRow icon="metronome-tick" label={translate('Ticking')} value={t.ticking} onChange={v => set('ticking', v)} />
                    <ToggleRow icon="numeric" label={translate('ShowTimeLeft')} value={t.showTimeLeft} onChange={v => set('showTimeLeft', v)} />
                </Card>

                <SectionLabel>{translate('EndSound')}</SectionLabel>
                <Segmented<EndSound> value={t.endSound}
                    onChange={v => { set('endSound', v); playEndSound(v); }}
                    options={[
                        { value: 'fanfare', label: translate('SoundFanfare'), icon: 'trophy-outline' },
                        { value: 'powerup', label: translate('SoundPowerup'), icon: 'rocket-launch-outline' },
                        { value: 'chime', label: translate('SoundChime'), icon: 'bell-outline' },
                        { value: 'none', label: translate('SoundNone'), icon: 'volume-off' },
                    ]} />

                <GlowButton icon="content-save" text={translate('Save')} colors={Gradients.adventure} onPress={save} style={styles.save} testID="save-btn" />
            </ScrollView>
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    header: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 20 },
    input: {
        backgroundColor: Colors.surface, borderColor: Colors.border, borderWidth: 1.5, borderRadius: 16,
        color: Colors.text, fontSize: 20, paddingHorizontal: 16, paddingVertical: 14,
    },
    durationRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, direction: 'ltr' },
    colon: { fontSize: 30, fontWeight: '900', marginBottom: 18 },
    presets: { marginTop: 14 },
    hint: { color: Colors.textDim, fontSize: 15, marginTop: 8 },
    save: { marginTop: 28, alignSelf: 'center', minWidth: 220 },
});
