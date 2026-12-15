import React, { useCallback, useEffect, useState } from 'react';
import { BackHandler, StatusBar, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import BootSplash from 'react-native-bootsplash';
import { IssieAlertHost } from '@beitissieshapiro/issie-shared/dist/issie-alert';
import { TimerDef, newTimerId } from './models';
import { layoutDirection, loadLanguage } from './lang';
import { getLanguageSetting, loadTimers, saveTimers, setLanguageSetting } from './storage';
import { Colors } from './ui/colors';
import { HomeScreen } from './screens/home';
import { ReadyScreen } from './screens/ready';
import { RunScreen } from './screens/run';
import { SettingsScreen } from './screens/settings';
import { EditTimerScreen } from './screens/edit-timer';
import { initSounds } from './sounds';

type Route =
    | { name: 'home' }
    | { name: 'ready'; timer: TimerDef }
    | { name: 'run'; timer: TimerDef; themeId: string }
    | { name: 'settings' }
    | { name: 'edit'; timer: TimerDef; isNew: boolean };

function emptyTimer(): TimerDef {
    return { id: newTimerId(), name: '', durationSec: 30, category: 'adventure', music: true, ticking: false, showTimeLeft: true, endSound: 'fanfare' };
}

export default function App() {
    const [timers, setTimers] = useState<TimerDef[]>(loadTimers);
    const [route, setRoute] = useState<Route>({ name: 'home' });
    const [language, setLanguage] = useState(getLanguageSetting);
    // bumped on language change, to re-render everything with the new strings/direction
    const [langVersion, setLangVersion] = useState(0);

    useEffect(() => {
        initSounds();
        BootSplash.hide({ fade: true });
    }, []);

    const updateTimers = useCallback((next: TimerDef[]) => {
        setTimers(next);
        saveTimers(next);
    }, []);

    const back = useCallback(() => {
        switch (route.name) {
            case 'ready': case 'settings': setRoute({ name: 'home' }); return true;
            case 'run': setRoute({ name: 'ready', timer: route.timer }); return true;
            case 'edit': setRoute({ name: 'settings' }); return true;
            default: return false;
        }
    }, [route]);

    useEffect(() => {
        const sub = BackHandler.addEventListener('hardwareBackPress', back);
        return () => sub.remove();
    }, [back]);

    const changeLanguage = (l: number) => {
        setLanguageSetting(l);
        loadLanguage(l);
        setLanguage(l);
        setLangVersion(v => v + 1);
    };

    const startTimer = (timer: TimerDef, themeId: string) => {
        // remember the child's pick for next time
        if (timer.themeId !== themeId) {
            const updated = { ...timer, themeId };
            updateTimers(timers.map(t => (t.id === timer.id ? updated : t)));
            timer = updated;
        }
        setRoute({ name: 'run', timer, themeId });
    };

    let screen: React.ReactNode;
    switch (route.name) {
        case 'home':
            screen = <HomeScreen timers={timers} onSelect={t => setRoute({ name: 'ready', timer: t })} onOpenSettings={() => setRoute({ name: 'settings' })} />;
            break;
        case 'ready':
            screen = <ReadyScreen timer={route.timer} onBack={back} onStart={id => startTimer(route.timer, id)} />;
            break;
        case 'run':
            screen = <RunScreen timer={route.timer} themeId={route.themeId} onExit={() => setRoute({ name: 'ready', timer: route.timer })} />;
            break;
        case 'settings':
            screen = (
                <SettingsScreen timers={timers} language={language} onLanguage={changeLanguage} onBack={back}
                    onAdd={() => setRoute({ name: 'edit', timer: emptyTimer(), isNew: true })}
                    onEdit={t => setRoute({ name: 'edit', timer: t, isNew: false })} />
            );
            break;
        case 'edit':
            screen = (
                <EditTimerScreen timer={route.timer} isNew={route.isNew} onCancel={back}
                    onSave={t => {
                        updateTimers(route.isNew ? [...timers, t] : timers.map(x => (x.id === t.id ? t : x)));
                        setRoute({ name: 'settings' });
                    }}
                    onDelete={t => {
                        updateTimers(timers.filter(x => x.id !== t.id));
                        setRoute({ name: 'settings' });
                    }} />
            );
            break;
    }

    return (
        <SafeAreaProvider>
            <StatusBar barStyle="light-content" />
            <View key={langVersion} style={[styles.root, { direction: layoutDirection() }]}>
                {screen}
                <IssieAlertHost />
            </View>
        </SafeAreaProvider>
    );
}

const styles = StyleSheet.create({
    root: { flex: 1, backgroundColor: Colors.bg },
});
