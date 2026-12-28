// 동의 항목 체크 — 회원가입(SignupPage)과 app/consent.tsx(이미 계정이 있는 사람)가 같이 쓴다
//   항목마다 따로 체크한다. 무엇에 동의하는지는 접어 두고, 항목마다 있는 '자세히 보기'를 누르면 펼친다
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { t } from '@/i18n';
import { a11yCheckbox, a11yState } from '@/lib/a11y';
import { type ConsentKey, isRequired } from '@/lib/consent';
import { PRIVACY_URL } from '@/lib/legal';

import { TextLink } from './FirstScreen';
import { Card, Checkbox, Icon, T, useColors } from './ui';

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
          const on = checked.includes(k);
          return (
            <Card key={k} style={{ gap: 0 }}>
              <Row
                label={(isRequired(k) ? t.consent.required : t.consent.optional)(t.consent.items[k].title)}
                checked={on}
                disabled={disabled}
                onPress={() => onChange(on ? checked.filter((x) => x !== k) : [...checked, k])}
              />
              {t.consent.items[k].details.length > 0 && <Details item={k} />}
            </Card>
          );
        })}
      </View>
      <View style={{ gap: 8 }}>
        <T v="caption">{t.consent.refusal}</T>
        {items.includes('quality') && <T v="caption">{t.consent.optionalNote}</T>}
        {items.includes('ai') && <T v="caption">{t.consent.warning}</T>}
      </View>
      {PRIVACY_URL && <TextLink label={t.consent.policyLink} onPress={() => WebBrowser.openBrowserAsync(PRIVACY_URL!)} />}
    </>
  );
}

/** 접어 둔 내용. 체크하는 중(disabled)에도 읽을 수 있다 */
function Details({ item }: { item: ConsentKey }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const label = open ? t.consent.less : t.consent.more;
  return (
    <View style={styles.details}>
      <Pressable
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        accessibilityLabel={`${t.consent.items[item].title} ${label}`}
        {...a11yState({ expanded: open })}
        style={styles.more}
      >
        <T v="sub">{label}</T>
        <Icon name={open ? 'up' : 'down'} size={16} color={c.sub} />
      </Pressable>
      {open && (
        <View style={{ gap: 8, paddingBottom: 8 }}>
          <ConsentDetails item={item} />
        </View>
      )}
    </View>
  );
}

/** 무엇에 동의하는지. 설정의 '개인정보 처리 동의'(ConsentSheet)도 쓴다 */
export function ConsentDetails({ item }: { item: ConsentKey }) {
  // 글씨를 키우면 이름 칸이 좁아 '이전받는 자'가 중간에서 끊긴다 → 위아래로 놓는다
  const stacked = useWindowDimensions().fontScale > 1.3;
  return t.consent.items[item].details.map(([name, body]) => (
    <View key={name} style={[styles.detail, stacked && styles.stacked]}>
      <T v="caption" style={stacked ? { fontWeight: '600' } : styles.name}>
        {name}
      </T>
      <T v="caption" style={!stacked && { flex: 1 }}>
        {body}
      </T>
    </View>
  ));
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
      {...a11yCheckbox(checked, !!disabled)}
      accessibilityLabel={label}
      style={[styles.row, strong && styles.all]}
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
  // 아래 카드의 안쪽 여백 16 + 테두리 1 → 체크 상자가 한 줄로 선다
  all: { paddingHorizontal: 17 },
  // 체크 상자 20 + 간격 12 → 제목 글자와 같은 자리에서 시작한다. 버튼 높이 44의 아래 여백은 카드 여백과 겹친다
  details: { paddingLeft: 32, marginBottom: -8 },
  more: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, minHeight: 44 },
  detail: { flexDirection: 'row', gap: 8 },
  stacked: { flexDirection: 'column', gap: 2 },
  name: { width: 72 },
});
