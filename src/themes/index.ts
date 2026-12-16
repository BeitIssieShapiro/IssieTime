import { memo } from 'react';
import { Category } from '../models';
import { Colors } from '../ui/colors';
import { AutumnTreeScene } from './autumn-tree';
import { DeepDiveScene } from './deep-dive';
import { HourglassScene } from './hourglass';
import { MoonMissionScene } from './moon-mission';
import { SunsetSeaScene } from './sunset-sea';
import { TowerStackScene } from './tower-stack';
import { TreasureDigScene } from './treasure-dig';
import { NeonChomperScene } from './neon-chomper';
import { RobotBuilderScene } from './robot-builder';
import { MazeRunScene } from './maze-run';
import { BikeRideScene } from './bike-ride';
import { DragonEggScene } from './dragon-egg';
import { SeedTreeScene } from './seed-tree';
import { StarSkyScene } from './star-sky';
import { RainJarScene } from './rain-jar';
import { AquariumScene } from './aquarium';
import { RaceLapsScene } from './race-laps';
import { MountainClimbScene } from './mountain-climb';
import { StarBlasterScene } from './star-blaster';
import { ThemeDef } from './types';

// Scenes are memoized: their props are stable (shared values + size), so parent re-renders
// (e.g. the seconds display) don't re-create their worklets.
// To add a theme: create a Scene component (see types.ts / SceneProps) and register it here.
export const Themes: ThemeDef[] = [
    { id: 'neon-chomper', category: 'adventure', nameKey: 'ThemeChomper', accent: Colors.adventure, Scene: memo(NeonChomperScene) },
    { id: 'moon-mission', category: 'adventure', nameKey: 'ThemeMoonMission', accent: '#FF4F6D', Scene: memo(MoonMissionScene) },
    { id: 'deep-dive', category: 'adventure', nameKey: 'ThemeDeepDive', accent: '#FFC23D', Scene: memo(DeepDiveScene) },
    { id: 'robot-builder', category: 'adventure', nameKey: 'ThemeRobotBuilder', accent: '#22E1FF', Scene: memo(RobotBuilderScene) },
    { id: 'tower-stack', category: 'adventure', nameKey: 'ThemeTowerStack', accent: '#4ADE80', Scene: memo(TowerStackScene) },
    { id: 'treasure-dig', category: 'adventure', nameKey: 'ThemeTreasureDig', accent: '#FF9E2C', Scene: memo(TreasureDigScene) },
    { id: 'maze-run', category: 'adventure', nameKey: 'ThemeMazeRun', accent: '#A78BFA', Scene: memo(MazeRunScene) },
    { id: 'bike-ride', category: 'adventure', nameKey: 'ThemeBikeRide', accent: '#3B82F6', Scene: memo(BikeRideScene) },
    { id: 'dragon-egg', category: 'adventure', nameKey: 'ThemeDragonEgg', accent: '#3DDC84', Scene: memo(DragonEggScene) },
    { id: 'race-laps', category: 'adventure', nameKey: 'ThemeRaceLaps', accent: '#FF4FD8', Scene: memo(RaceLapsScene) },
    { id: 'mountain-climb', category: 'adventure', nameKey: 'ThemeMountainClimb', accent: '#FACC15', Scene: memo(MountainClimbScene) },
    { id: 'star-blaster', category: 'adventure', nameKey: 'ThemeStarBlaster', accent: '#B6FF3B', Scene: memo(StarBlasterScene) },
    { id: 'hourglass', category: 'relax', nameKey: 'ThemeHourglass', accent: Colors.relax, Scene: memo(HourglassScene) },
    { id: 'autumn-tree', category: 'relax', nameKey: 'ThemeAutumnTree', accent: '#F08A3C', Scene: memo(AutumnTreeScene) },
    { id: 'sunset-sea', category: 'relax', nameKey: 'ThemeSunsetSea', accent: '#FF8A4C', Scene: memo(SunsetSeaScene) },
    { id: 'seed-tree', category: 'relax', nameKey: 'ThemeSeedTree', accent: '#5DBB63', Scene: memo(SeedTreeScene) },
    { id: 'star-sky', category: 'relax', nameKey: 'ThemeStarSky', accent: '#9FB4FF', Scene: memo(StarSkyScene) },
    { id: 'rain-jar', category: 'relax', nameKey: 'ThemeRainJar', accent: '#7FD3FF', Scene: memo(RainJarScene) },
    { id: 'aquarium', category: 'relax', nameKey: 'ThemeAquarium', accent: '#2EC4B6', Scene: memo(AquariumScene) },
];

export function themesFor(category: Category) {
    return Themes.filter(t => t.category === category);
}

/** the requested theme if it fits the category, else the category's first theme */
export function resolveTheme(category: Category, themeId?: string): ThemeDef {
    const list = themesFor(category);
    return list.find(t => t.id === themeId) ?? list[0] ?? Themes[0];
}
