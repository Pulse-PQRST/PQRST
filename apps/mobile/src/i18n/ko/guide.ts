// 저장하는 법 안내 (components/SaveGuide.tsx) — 온보딩과 홈 '저장하는 법 보기' 시트가 같이 씀
export const guide = {
  /** 온보딩 3단계 제목 · 홈 시트 제목 */
  title: '이렇게 저장해요',
  /** 1. 텍스트 공유 */
  text: {
    title: '텍스트: 선택 → 공유 → 앱 선택',
    limit: '1~2문장, 300자까지',
    select: '다른 앱에서 궁금한 문장을 길게 눌러 선택해요',
    androidMenu: "뜨는 메뉴에서 'PQRST에 저장'을 눌러요 (안 보이면 ⋮ 더보기)",
    androidShare: "또는 '공유'를 누르고 앱 목록에서 PQRST를 골라요",
    iosShare: "'공유…'를 누르고 앱 목록에서 PQRST를 골라요",
    iosEnable: "처음엔 목록 끝 '더보기'에서 PQRST를 켜 주세요",
  },
  /** 2. 스크린샷 공유 */
  screenshot: {
    title: '스크린샷: 찍고 → 공유',
    capture: '자막이나 글이 보이는 화면을 캡처해요',
    androidShare: "캡처 미리보기에서 '공유' → PQRST를 골라요",
    iosShare: '썸네일을 눌러 공유 → PQRST를 골라요',
    cropTip: '궁금한 부분만 보내면 더 정확해요',
  },
  /** 3. 앱에서 바로 저장 */
  inApp: {
    title: '앱에서 바로 저장하기',
    paste: '홈 입력창에 문장을 붙여넣거나',
    photo: '사진 버튼으로 스크린샷을 골라 보내요',
  },
  video: '사용법 영상',
  videoPending: '사용법 영상 준비 중',
};
