// 화면 읽기에 상태 알려 주기 (체크 · 펼침 · 기다리는 중)
//   iOS는 checkbox 역할과 checked·expanded·busy 상태를 RN이 영어로 읽는다. RN에 든 한국어 파일이 비어 있다 (RN 0.88)
//   → iOS에는 버튼 역할과 한국어 값을 준다. Android는 TalkBack이 스스로 한국어로 읽으므로 그대로 넘긴다
//   켬·끔 스위치(role switch)는 iOS도 스스로 읽으니 쓰지 않는다
import { type AccessibilityProps, Platform } from 'react-native';

import { t } from '../i18n';

const IOS = Platform.OS === 'ios';

export function a11yState({
  disabled,
  checked,
  expanded,
  busy,
}: {
  disabled?: boolean;
  checked?: boolean;
  expanded?: boolean;
  busy?: boolean;
}): Pick<AccessibilityProps, 'accessibilityState' | 'accessibilityValue'> {
  if (!IOS) return { accessibilityState: { disabled, checked, expanded, busy } };
  const words = [
    checked === undefined ? null : checked ? t.common.a11y.checked : t.common.a11y.unchecked,
    expanded === undefined ? null : expanded ? t.common.a11y.expanded : t.common.a11y.collapsed,
    busy ? t.common.a11y.busy : null,
  ].filter(Boolean);
  return { accessibilityState: { disabled }, accessibilityValue: words.length ? { text: words.join(', ') } : undefined };
}

/** 줄 하나를 통째로 읽는 이름. 빈 것은 뺀다 */
export const spoken = (parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(', ');

/** 체크하는 줄·상자 */
export function a11yCheckbox(checked: boolean, disabled?: boolean): AccessibilityProps {
  return { accessibilityRole: IOS ? 'button' : 'checkbox', ...a11yState({ checked, disabled }) };
}
