import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleProp, StyleSheet, Switch, Text, TextStyle, View, ViewStyle } from 'react-native';
import MaterialDesignIcons from '@react-native-vector-icons/material-design-icons';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Colors } from './colors';
import { fTranslate } from '../lang';

export type IconName = React.ComponentProps<typeof MaterialDesignIcons>['name'];

export function Icon({ name, size = 26, color = Colors.text }: { name: IconName; size?: number; color?: string }) {
    return <MaterialDesignIcons name={name} size={size} color={color} />;
}

export function AppText({ style, children, numberOfLines }: { style?: StyleProp<TextStyle>; children: React.ReactNode; numberOfLines?: number }) {
    return <Text style={[styles.text, style]} numberOfLines={numberOfLines}>{children}</Text>;
}

export function Title({ children, style, numberOfLines }: { children: React.ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number }) {
    return <AppText style={[styles.title, style]} numberOfLines={numberOfLines}>{children}</AppText>;
}

/** Gradient-filled pill button with a neon glow */
export function GlowButton({ text, icon, onPress, colors, style, big, testID }: {
    text: string; icon?: IconName; onPress: () => void; colors: string[]; style?: StyleProp<ViewStyle>; big?: boolean; testID?: string;
}) {
    const h = big ? 76 : 56;
    return (
        <Pressable testID={testID} onPress={onPress} style={({ pressed }) => [
            styles.glowBtn, { height: h, borderRadius: h / 2, shadowColor: colors[0], transform: [{ scale: pressed ? 0.96 : 1 }] }, style,
        ]}>
            <Svg style={StyleSheet.absoluteFill}>
                <Defs>
                    <LinearGradient id="g" x1="0" y1="0" x2="1" y2="1">
                        {colors.map((c, i) => <Stop key={i} offset={i / Math.max(1, colors.length - 1)} stopColor={c} />)}
                    </LinearGradient>
                </Defs>
                <Rect x="0" y="0" width="100%" height="100%" rx={h / 2} fill="url(#g)" />
            </Svg>
            <View style={styles.glowBtnContent}>
                {icon && <Icon name={icon} size={big ? 34 : 24} color="#0B1026" />}
                <AppText style={[styles.glowBtnText, big && { fontSize: 30 }]}>{text}</AppText>
            </View>
        </Pressable>
    );
}

export function IconButton({ icon, onPress, color = Colors.text, size = 26, style, testID }: {
    icon: IconName; onPress: () => void; color?: string; size?: number; style?: StyleProp<ViewStyle>; testID?: string;
}) {
    return (
        <Pressable testID={testID} onPress={onPress} hitSlop={10} style={({ pressed }) => [styles.iconBtn, { opacity: pressed ? 0.6 : 1 }, style]}>
            <Icon name={icon} size={size} color={color} />
        </Pressable>
    );
}

/** Teacher-only entry hold: disabled for now (opens instantly); set to true to require holding for `seconds`. */
const REQUIRE_HOLD = false;

/** Teacher-only entry: must be held for `seconds` (instant in __DEV__, like the sibling apps). */
export function HoldButton({ icon, onComplete, seconds = 3, testID }: { icon: IconName; onComplete: () => void; seconds?: number; testID?: string }) {
    const [countdown, setCountdown] = useState<number | null>(null);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const onCompleteRef = useRef(onComplete);
    onCompleteRef.current = onComplete;

    useEffect(() => {
        if (countdown === null) return;
        if (countdown === 0) {
            setCountdown(null);
            onCompleteRef.current();
            return;
        }
        timer.current = setTimeout(() => setCountdown(c => (c === null ? null : c - 1)), 1000);
        return () => { if (timer.current) clearTimeout(timer.current); };
    }, [countdown]);

    return (
        <Pressable testID={testID} hitSlop={10}
            onPressIn={() => setCountdown(__DEV__ || !REQUIRE_HOLD ? 0 : seconds)}
            onPressOut={() => setCountdown(null)}
            style={styles.holdBtn}>
            {countdown !== null && countdown > 0 && (
                <AppText style={styles.holdText}>{fTranslate('HoldToOpen', String(countdown))}</AppText>
            )}
            <View style={styles.iconBtn}><Icon name={icon} size={28} color={Colors.textDim} /></View>
        </Pressable>
    );
}

export function Segmented<T extends string | number>({ options, value, onChange, accent = Colors.adventure }: {
    options: { value: T; label: string; icon?: IconName; accent?: string }[]; value: T; onChange: (v: T) => void; accent?: string;
}) {
    return (
        <View style={styles.segmented}>
            {options.map(o => {
                const selected = o.value === value;
                const a = o.accent ?? accent;
                return (
                    <Pressable key={String(o.value)} onPress={() => onChange(o.value)}
                        style={[styles.segment, selected && { backgroundColor: a + '33', borderColor: a }]}>
                        {o.icon && <Icon name={o.icon} size={20} color={selected ? a : Colors.textDim} />}
                        <AppText style={[styles.segmentText, selected && { color: Colors.text }]}>{o.label}</AppText>
                    </Pressable>
                );
            })}
        </View>
    );
}

export function ToggleRow({ label, icon, value, onChange }: { label: string; icon: IconName; value: boolean; onChange: (v: boolean) => void }) {
    return (
        <View style={styles.row}>
            <Icon name={icon} size={24} color={Colors.textDim} />
            <AppText style={styles.rowLabel}>{label}</AppText>
            <Switch value={value} onValueChange={onChange} trackColor={{ true: Colors.adventure, false: Colors.border }} thumbColor="#fff" />
        </View>
    );
}

export function Stepper({ value, onChange, min, max, step = 1, label }: {
    value: number; onChange: (v: number) => void; min: number; max: number; step?: number; label: string;
}) {
    return (
        <View style={styles.stepper}>
            <IconButton icon="minus" onPress={() => onChange(Math.max(min, value - step))} style={styles.stepBtn} />
            <View style={styles.stepValue}>
                <AppText style={styles.stepNumber}>{value}</AppText>
                <AppText style={styles.stepLabel}>{label}</AppText>
            </View>
            <IconButton icon="plus" onPress={() => onChange(Math.min(max, value + step))} style={styles.stepBtn} />
        </View>
    );
}

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
    return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionLabel({ children }: { children: React.ReactNode }) {
    return <AppText style={styles.sectionLabel}>{children}</AppText>;
}

const styles = StyleSheet.create({
    text: { color: Colors.text, fontSize: 17 },
    title: { fontSize: 30, fontWeight: '900', letterSpacing: 0.5 },
    glowBtn: {
        overflow: 'visible', justifyContent: 'center', alignItems: 'center', paddingHorizontal: 32,
        shadowOpacity: 0.7, shadowRadius: 16, shadowOffset: { width: 0, height: 0 }, elevation: 8,
    },
    glowBtnContent: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    glowBtnText: { color: '#0B1026', fontSize: 20, fontWeight: '900', letterSpacing: 1 },
    iconBtn: {
        width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center',
        backgroundColor: Colors.surface + 'CC', borderWidth: 1, borderColor: Colors.border,
    },
    holdBtn: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    holdText: { color: Colors.textDim, fontSize: 15 },
    segmented: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
    segment: {
        flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 10,
        borderRadius: 14, borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.surface,
    },
    segmentText: { color: Colors.textDim, fontWeight: '700', fontSize: 16 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
    rowLabel: { flex: 1, fontSize: 17 },
    stepper: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    stepBtn: { width: 44, height: 44, borderRadius: 22 },
    stepValue: { alignItems: 'center', minWidth: 56 },
    stepNumber: { fontSize: 30, fontWeight: '900', fontVariant: ['tabular-nums'] },
    stepLabel: { color: Colors.textDim, fontSize: 13 },
    card: { backgroundColor: Colors.surface, borderRadius: 22, borderWidth: 1, borderColor: Colors.border, padding: 18 },
    sectionLabel: { color: Colors.textDim, fontSize: 14, fontWeight: '800', letterSpacing: 1.5, textTransform: 'uppercase', marginTop: 18, marginBottom: 8 },
});
