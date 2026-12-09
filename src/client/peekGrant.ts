// 부모 PIN을 거친 "미리 하기" 허가. 메모리에만 두므로 새로고침하거나 주소를 직접 치면 없다. 주소(hash)에는 싣지 않는다.
let grant: { profileId: string; stepId: string } | null = null;

export function grantPeek(profileId: string, stepId: string): void {
  grant = { profileId, stepId };
}

export function hasPeek(profileId: string, stepId: string): boolean {
  return grant !== null && grant.profileId === profileId && grant.stepId === stepId;
}

/** 단계 화면을 떠날 때 지운다. */
export function clearPeek(): void {
  grant = null;
}
