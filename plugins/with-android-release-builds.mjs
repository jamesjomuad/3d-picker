import { withAppBuildGradle, withGradleProperties } from 'expo/config-plugins';

const releaseGradleProperties = {
  'android.enableMinifyInReleaseBuilds': 'true',
  'android.enableShrinkResourcesInReleaseBuilds': 'true',
  'expo.gif.enabled': 'false',
  'expo.webp.enabled': 'false',
};

export default function withAndroidReleaseBuilds(config) {
  config = withGradleProperties(config, (modConfig) => {
    for (const [key, value] of Object.entries(releaseGradleProperties)) {
      const property = modConfig.modResults.find(
        (entry) => entry.type === 'property' && entry.key === key
      );
      if (property) {
        property.value = value;
      } else {
        modConfig.modResults.push({ type: 'property', key, value });
      }
    }

    return modConfig;
  });

  return withAppBuildGradle(config, (modConfig) => {
    const contents = modConfig.modResults.contents;
    const lineEnding = contents.includes('\r\n') ? '\r\n' : '\n';
    const releaseHeader = new RegExp(`(^        release \\{)(${lineEnding})`, 'm');
    const match = releaseHeader.exec(contents);
    if (!match) {
      throw new Error('Android release build type is missing from app/build.gradle');
    }

    const blockStart = match.index + match[0].length;
    const blockEnd = contents.indexOf(`${lineEnding}        }`, blockStart);
    if (blockEnd === -1) {
      throw new Error('Could not locate the end of the Android release build type');
    }

    const releaseBlock = contents.slice(blockStart, blockEnd);
    const abiFilters = releaseBlock.match(/^\s*abiFilters\s+(.+)$/m);
    if (abiFilters && abiFilters[1].trim() !== "'arm64-v8a'") {
      throw new Error('Android release ABI filter conflicts with arm64-v8a-only configuration');
    }

    let updatedContents = contents;
    if (!abiFilters) {
      const filterBlock = [
        '            ndk {',
        "                abiFilters 'arm64-v8a'",
        '            }',
        '',
      ].join(lineEnding);
      updatedContents = [
        contents.slice(0, blockStart),
        filterBlock,
        contents.slice(blockStart),
      ].join('');
    }

    if (!updatedContents.includes('android.defaultConfig.ndk.abiFilters.clear()')) {
      const releaseAbiConfiguration = [
        '',
        'androidComponents {',
        '    finalizeDsl { android ->',
        '        android.defaultConfig.ndk.abiFilters.clear()',
        '    }',
        '}',
        '',
      ].join(lineEnding);
      updatedContents += releaseAbiConfiguration;
    }

    modConfig.modResults.contents = updatedContents;
    return modConfig;
  });
}
