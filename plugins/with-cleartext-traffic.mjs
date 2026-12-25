import { withAndroidManifest, withAppBuildGradle } from 'expo/config-plugins';

export default function withCleartextTraffic(config) {
  config = withAndroidManifest(config, (modConfig) => {
    const application = modConfig.modResults.manifest.application?.[0];
    if (!application) {
      throw new Error('Android manifest application is missing');
    }

    application.$ ??= {};
    application.$['android:allowBackup'] = 'false';
    application.$['android:usesCleartextTraffic'] = 'false';
    return modConfig;
  });

  return withAppBuildGradle(config, (modConfig) => {
    const gradle = modConfig.modResults.contents;
    const argument = '-DCMAKE_OBJECT_PATH_MAX=120';

    if (!gradle.includes(argument)) {
      modConfig.modResults.contents = gradle.replace(
        /    defaultConfig \{\n/,
        `    defaultConfig {\n        externalNativeBuild {\n            cmake {\n                arguments "${argument}"\n            }\n        }\n`
      );
    }

    return modConfig;
  });
}
