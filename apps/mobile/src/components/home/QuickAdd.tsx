import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { ErrorText, Icon, IconButton, Input, T, useColors, useReveal } from '@/components/ui';
import { t } from '@/i18n';
import { appAuth } from '@/lib/app-auth';
import { captureErrorMessage, sendCaptureImage, sendCaptureText } from '@/lib/capture-client';
import { newClientId } from '@/lib/id';
import { charCount, TEXT_MAX_CHARS } from '@/lib/text-limit';

/** 앱 안에서 추가 (source=in_app_*) — 공유 확장과 같은 /capture API */
export function QuickAdd({ onSent }: { onSent: () => void }) {
  const c = useColors();
  const [text, setText] = useState('');
  const [image, setImage] = useState<string | null>(null); // 고른 사진 — 보내기 버튼으로 보냄
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reveal = useReveal();
  const box = useRef<ViewInstance>(null);
  const height = useRef(0);
  const count = charCount(text);
  const over = count > TEXT_MAX_CHARS;
  // 같은 내용을 다시 보내면 같은 번호 → 앞서 보낸 것이 서버에 남았어도 1건만 생긴다. 내용마다 번호를 기억하고 성공하면 지운다
  const sending = useRef(new Map<string, string>());

  const send = async () => {
    if (!image && (!count || over)) return;
    setBusy(true);
    setError(null);
    const auth = await appAuth();
    const content = image ?? text.trim();
    const clientId = sending.current.get(content) ?? newClientId();
    sending.current.set(content, clientId);
    const r = image ? await sendCaptureImage(auth, { uri: image, clientId }) : await sendCaptureText(auth, { text, clientId });
    setBusy(false);
    if (r.ok) {
      sending.current.delete(content);
      // 사진과 글은 한 번에 하나씩 보낸다. 사진을 보냈으면 쓰던 글은 남긴다
      if (image) setImage(null);
      else setText('');
      onSent();
    } else setError(captureErrorMessage(r.code));
  };

  const pickImage = async () => {
    setError(null);
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      if (picked.canceled || !picked.assets[0]) return;
      setImage(picked.assets[0].uri);
    } catch (e) {
      // iCloud에만 있는 사진을 받지 못했거나 사진 파일이 깨졌을 때
      console.warn('pick image', e);
      setError(t.home.quickAdd.pickFailed);
    }
  };

  const canSend = image ? !busy : !!count && !over && !busy;

  return (
    <View
      ref={box}
      style={{ gap: 12 }}
      // 사진을 고르거나 보내지 못해 커지면 보내기 버튼·오류 글이 탭 막대 뒤로 숨을 수 있다 (작은 화면)
      onLayout={(e) => {
        const grew = e.nativeEvent.layout.height > height.current;
        height.current = e.nativeEvent.layout.height;
        if (grew && (image || error)) reveal(box.current);
      }}
    >
      <T v="item">{t.home.quickAdd.title}</T>
      {image && (
        <View style={styles.thumbRow}>
          <View>
            <Image source={{ uri: image }} style={[styles.thumb, { backgroundColor: c.fill, borderColor: c.divider }]} contentFit="cover" accessibilityLabel={t.home.quickAdd.pickedImage} />
            <Pressable
              onPress={() => {
                setImage(null);
                setError(null); // 뺀 사진에 대한 오류
              }}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={t.home.quickAdd.removeImage}
              hitSlop={8}
              style={[styles.thumbClose, { backgroundColor: c.inverse }]}
            >
              <Icon name="close" size={14} color={c.inverseText} />
            </Pressable>
          </View>
          <T v="caption" style={{ flex: 1 }}>{count ? t.home.quickAdd.imageFirstHint : t.home.quickAdd.imageHint}</T>
        </View>
      )}
      <View style={styles.inputRow}>
        <Input
          containerStyle={{ flex: 1 }}
          value={text}
          onChangeText={(v) => {
            setText(v);
            setError(null);
          }}
          placeholder={t.home.quickAdd.placeholder}
          accessibilityLabel={t.home.quickAdd.title}
          returnKeyType="send"
          onSubmitEditing={send}
          editable={!busy && !image}
          right={<IconButton name="image" label={t.home.quickAdd.addImage} onPress={pickImage} disabled={busy} />}
        />
        <Pressable
          onPress={send}
          disabled={!canSend}
          accessibilityRole="button"
          accessibilityLabel={image ? t.home.quickAdd.sendImage : t.common.send}
          style={[styles.send, { backgroundColor: canSend || busy ? c.primary : c.disabledBg }]}
        >
          {busy ? (
            <ActivityIndicator color={c.onPrimary} />
          ) : (
            <Icon name="send" size={20} color={canSend ? c.onPrimary : c.hint} />
          )}
        </Pressable>
      </View>
      {count > 0 && !image && (
        <T v="caption" style={over ? { color: c.error, fontWeight: '700' } : undefined}>
          {over ? t.common.over(count - TEXT_MAX_CHARS) : ''}
          {count}/{TEXT_MAX_CHARS}
        </T>
      )}
      {error && <ErrorText>{error}</ErrorText>}
    </View>
  );
}

const styles = StyleSheet.create({
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  thumbRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  // 테두리: 흰 스크린샷이 바탕에 묻히지 않게
  thumb: { width: 64, height: 64, borderRadius: 8, borderWidth: 1 },
  thumbClose: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  send: { width: 46, height: 44, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
});
