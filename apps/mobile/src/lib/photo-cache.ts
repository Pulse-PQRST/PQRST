// 앱 캐시에 남은 사진 지우기 (로그아웃·계정 삭제 뒤). OS가 알아서 비우기도 하지만 언제인지 알 수 없다
//   고른 사진(ImagePicker), 보내려고 줄인 사진(ImageManipulator), 화면에 보인 사진(expo-image)
//   공유 확장이 만든 것은 확장의 캐시에 있어 앱에서 지울 수 없다
import { Directory, Paths } from 'expo-file-system';
import { Image } from 'expo-image';
import { Platform } from 'react-native';

const FOLDERS = ['ImagePicker', 'ImageManipulator'];

export async function clearPhotoCache(): Promise<void> {
  if (Platform.OS === 'web') return;
  for (const name of FOLDERS) {
    try {
      const dir = new Directory(Paths.cache, name);
      if (dir.exists) dir.delete();
    } catch (e) {
      console.warn('photo cache', name, String(e));
    }
  }
  await Promise.all([Image.clearMemoryCache(), Image.clearDiskCache()]).catch((e) => console.warn('photo cache', String(e)));
}
