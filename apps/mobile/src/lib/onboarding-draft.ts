// 계정을 만들기 전에 고른 온보딩 0-1 값 (session.tsx 'none' → 'ready')
//   계정이 생기면 루트가 OnboardingStart → ProfileProvider + onboarding 화면으로 바뀌면서 화면 상태가 사라지므로,
//   고른 언어를 여기 잠깐 둔다. onboarding 화면은 라우터가 여러 번 마운트할 수 있어서(Stack.Protected 이동)
//   읽을 때 지우지 않고, 온보딩을 마칠 때 지운다. 저장소에 남기지 않음
let draftLangs: string[] | null = null;

export function setDraftLangs(langs: string[]) {
  draftLangs = [...langs];
}

export function getDraftLangs(): string[] | null {
  return draftLangs ? [...draftLangs] : null;
}

export function clearDraftLangs() {
  draftLangs = null;
}
