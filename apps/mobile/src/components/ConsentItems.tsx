// 동의 항목 체크 — 회원가입(SignupPage)과 app/consent.tsx(이미 계정이 있는 사람)가 같이 쓴다
//   항목마다 따로 체크하고, 무엇에 동의하는지 접지 않고 바로 보여 준다
import * as WebBrowser from 'expo-web-browser';
import { Pressable, StyleSheet, View } from 'react-native';

import { t } from '@/i18n';
import type { ConsentKey } from '@/lib/consent';
import { PRIVACY_URL } from '@/lib/legal';

import { TextLink } from './FirstScreen';
import { Card, Checkbox, T } from './ui';

export function ConsentItems({
  items,
  checked,
  disabled,
  onChange,
}: {
  items: readonly ConsentKey[];
  checked: ConsentKey[];
  disabled?: boolean;
  onChange: (checked: ConsentKey[]) => void;
}) {
  const all = items.every((k) => checked.includes(k));
  return (
    <>
      <View style={{ gap: 12 }}>
        {items.length > 1 && (
          <Row label={t.consent.all} strong checked={all} disabled={disabled} onPress={() => onChange(all ? [] : [...items])} />
        )}
        {items.map((k) => {
          const { title, details } = t.consent.items[k];
          const on = checked.includes(k);
          return (
            <Card key={k} style={{ gap: 8 }}>
              <Row
                label={t.consent.required(title)}
                checked={on}
                disabled={disabled}
                onPress={() => onChange(on ? checked.filter((x) => x !== k) : [...checked, k])}
              />
              {details.map(([name, body]) => (
                <View key={name} style={styles.detail}>
                  <T v="caption" style={styles.name}>
                    {name}
                  </T>
                  <T v="caption" style={{ flex: 1 }}>
                    {body}
                  </T>
                </View>
              ))}
            </Card>
          );
        })}
      </View>
      <View style={{ gap: 8 }}>
        <T v="caption">{t.consent.refusal}</T>
        {items.includes('ai') && <T v="caption">{t.consent.warning}</T>}
      </View>
      {PRIVACY_URL && <TextLink label={t.consent.policyLink} onPress={() => WebBrowser.openBrowserAsync(PRIVACY_URL!)} />}
    </>
  );
}

function Row({
  label,
  strong,
  checked,
  disabled,
  onPress,
}: {
  label: string;
  strong?: boolean;
  checked: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={8}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled: !!disabled }}
      accessibilityLabel={label}
      style={[styles.row, strong && { paddingHorizontal: 16 }]}
    >
      <Checkbox checked={checked} />
      <T v={strong ? 'heading' : 'item'} style={{ flex: 1 }}>
        {label}
      </T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 32 },
  detail: { flexDirection: 'row', gap: 8, paddingLeft: 32 },
  name: { width: 72 },
});
