// '알림 시간' · '알림 받지 않을 시간' 시트 (plan.md §12-D #2·#7) — 설정(9-5)과 온보딩 0-4가 같이 쓴다
//   알림 시간: 첫 줄 '최근 공부한 시간대 (자동)'(기본 켬) + 직접 추가한 시간(최대 5개, 행마다 시간 휠·빼기) + '+ 시간 추가'
//   받지 않을 시간: 기본 없음, 켜면 시작·끝 시간 2개 (그 사이 알림은 끝나는 시각으로, 재촉은 그날 건너뜀)
import { View } from 'react-native';

import { MAX_CUSTOM_TIMES } from '@/lib/profile';

import { TimePicker } from './NativeControls';
import { AddRow, IconButton, ListItem, Sheet, T, Toggle, useColors } from './ui';

export function TimesSheet({
  visible,
  onClose,
  autoTime,
  autoLabel,
  times,
  onChange,
  showAuto = true,
}: {
  visible: boolean;
  onClose: () => void;
  autoTime: boolean;
  /** '보통 20:30쯤' — 계산값 */
  autoLabel: string;
  times: string[];
  onChange: (next: { auto_time: boolean; times: string[] }) => void;
  showAuto?: boolean;
}) {
  const c = useColors();
  const sorted = [...times].sort();
  const set = (list: string[]) => onChange({ auto_time: autoTime, times: [...new Set(list)].sort() });
  // 새 시간: 마지막 시간 + 1시간, 없으면 20:00
  const next = () => {
    const last = sorted[sorted.length - 1];
    if (!last) return '20:00';
    const h = (Number(last.split(':')[0]) + 1) % 24;
    return `${String(h).padStart(2, '0')}:${last.split(':')[1]}`;
  };
  const off = !autoTime && !sorted.length;

  return (
    <Sheet visible={visible} onClose={onClose} title="알림 시간">
      <View>
        {showAuto && (
          <ListItem
            title="최근 공부한 시간대 (자동)"
            sub={autoLabel}
            divider={sorted.length > 0}
            right={
              <Toggle
                label="최근 공부한 시간대"
                value={autoTime}
                onChange={(v) => onChange({ auto_time: v, times: sorted })}
              />
            }
          />
        )}
        {sorted.map((t, i) => (
          <View
            key={`${t}-${i}`}
            style={{
              minHeight: 56,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              borderBottomWidth: i < sorted.length - 1 ? 0.5 : 0,
              borderBottomColor: c.line,
            }}
          >
            <T v="item" style={{ flex: 1 }}>
              매일
            </T>
            <TimePicker value={t} onChange={(v) => set(sorted.map((x, k) => (k === i ? v : x)))} />
            <IconButton name="minus" label={`${t} 빼기`} color={c.error} onPress={() => set(sorted.filter((_, k) => k !== i))} />
          </View>
        ))}
      </View>
      {sorted.length < MAX_CUSTOM_TIMES ? (
        <AddRow label="+ 시간 추가" onPress={() => set([...sorted, next()])} />
      ) : (
        <T v="caption">직접 추가는 {MAX_CUSTOM_TIMES}개까지예요</T>
      )}
      {off && showAuto && <T v="caption">자동도 끄고 시간도 없으면 복습 알림이 오지 않아요 (복습 알림을 끈 것과 같아요)</T>}
      <T v="caption">공부하지 않은 날은 21시에 한 번 더 알려드려요</T>
    </Sheet>
  );
}

export function QuietSheet({
  visible,
  onClose,
  quiet,
  onChange,
}: {
  visible: boolean;
  onClose: () => void;
  quiet: [string, string] | null;
  onChange: (q: [string, string] | null) => void;
}) {
  const c = useColors();
  return (
    <Sheet visible={visible} onClose={onClose} title="알림 받지 않을 시간">
      <ListItem
        title="사용"
        sub={quiet ? `${quiet[0]}–${quiet[1]}` : '없음'}
        divider={!!quiet}
        right={<Toggle label="알림 받지 않을 시간" value={!!quiet} onChange={(v) => onChange(v ? ['23:00', '08:00'] : null)} />}
      />
      {quiet && (
        <View style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52 }}>
            <T v="item" style={{ flex: 1 }}>
              시작
            </T>
            <TimePicker value={quiet[0]} onChange={(v) => onChange([v, quiet[1]])} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52, borderTopWidth: 0.5, borderTopColor: c.line }}>
            <T v="item" style={{ flex: 1 }}>
              끝
            </T>
            <TimePicker value={quiet[1]} onChange={(v) => onChange([quiet[0], v])} />
          </View>
        </View>
      )}
      <T v="caption">이 시간에 걸리는 알림은 끝나는 시각으로 미뤄요</T>
    </Sheet>
  );
}
