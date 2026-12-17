import { withAndroidManifest } from 'expo/config-plugins';

export default function withCleartextTraffic(config) {
  return withAndroidManifest(config, (modConfig) => {
    const application = modConfig.modResults.manifest.application?.[0];
    if (!application) {
      throw new Error('Android manifest application is missing');
    }

    application.$ ??= {};
    application.$['android:usesCleartextTraffic'] = 'true';
    return modConfig;
  });
}
