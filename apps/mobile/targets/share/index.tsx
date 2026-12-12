// 공유 확장 진입점 — 이름 'Share'는 target.config.js의 name과 같아야 한다
import { createTarget } from 'expo-targets';

import ShareSheet from './ShareSheet';

export const share = createTarget<'share'>('Share', ShareSheet);
