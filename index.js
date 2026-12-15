/**
 * @format
 */
import { AppRegistry, I18nManager } from 'react-native';
import App from './src/App';
import { name as appName } from './app.json';
import { initLanguage } from './src/lang';
import { getLanguageSetting } from './src/storage';

// Direction is applied by the app itself (root `direction` style, from the chosen language), so the
// device's own RTL setting must not flip the layout a second time.
I18nManager.allowRTL(false);
I18nManager.forceRTL(false);

initLanguage(getLanguageSetting());

AppRegistry.registerComponent(appName, () => App);
