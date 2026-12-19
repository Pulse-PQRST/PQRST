// 확인 창 하나 — 네이티브는 Alert, 웹은 window.confirm
//   react-native-web의 Alert.alert는 아무것도 띄우지 않음(버튼 콜백도 안 불림)
import { Alert, Platform } from 'react-native';

import { t } from '@/i18n';

type AskOptions = { destructive?: boolean; cancel?: string };

/** 확인을 누르면 true, 취소·바깥 누름이면 false */
export function ask(title: string, message: string, ok: string, opts: AskOptions = {}): Promise<boolean> {
  if (Platform.OS === 'web') {
    return Promise.resolve(typeof window !== 'undefined' && window.confirm(message ? `${title}\n\n${message}` : title));
  }
  return new Promise((resolve) =>
    Alert.alert(
      title,
      message,
      [
        { text: opts.cancel ?? t.common.cancel, style: 'cancel', onPress: () => resolve(false) },
        { text: ok, style: opts.destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    ),
  );
}
