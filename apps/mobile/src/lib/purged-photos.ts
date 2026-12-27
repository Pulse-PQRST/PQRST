// 지운 글의 사진 파일 지우기. 글은 DB가 바로 지우지만 파일은 Storage API로만 지울 수 있다
//   지울 때마다, 그리고 앱을 켤 때 부른다. 실패한 것은 다음에 다시 지운다
import { supabase } from './supabase';

export async function sweepPhotos(): Promise<void> {
  try {
    const { data, error } = await supabase.rpc('purged_photos');
    if (error) throw error;
    const paths = (data ?? []) as string[];
    if (!paths.length) return;
    const removed = await supabase.storage.from('captures').remove(paths);
    if (removed.error) throw removed.error;
  } catch (e) {
    console.warn('sweep photos', String(e));
  }
}
