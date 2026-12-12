// expo-targets: 공유 확장(targets/share)의 JS 번들을 같이 만든다
const { getDefaultConfig } = require('expo/metro-config');
const { withTargets } = require('expo-targets/metro');

module.exports = withTargets(getDefaultConfig(__dirname));
