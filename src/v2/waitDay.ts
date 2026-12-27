// キャンセル待ちの案内（12/27 慶一郎さん：例文どおり「11月20日」と送ると来年の日付になり、「通信を確かめて」と断っていた）
//   受け付けていない先の日・お休みの日は、満席と言わず、キャンセル待ちも勧めない

/** 日ごとに出勤している担当の id。null＝読めなかった */
export type WorkDays = Record<string, string[]> | null

/** その日を選べない理由。too_far＝まだ受け付けていない先の日、closed＝だれも担当できない日、staff_off＝選んだ担当だけお休み。null＝選べる日 */
export function dayBlock(day: string, last: string, work: WorkDays, canDo: string[], staffId: string | null): 'too_far' | 'closed' | 'staff_off' | null {
  if (day > last) return 'too_far'
  const on = work?.[day]
  if (!on) return null // 出勤を読めなかった日は決めつけない（サーバーが確かめる）
  const able = canDo.length ? on.filter(id => canDo.includes(id)) : on
  if (!able.length) return 'closed'
  return staffId && !able.includes(staffId) ? 'staff_off' : null
}

/** 案内の例に使う、本当に満席の日（あしたから先・出勤があるのに空きが無い日）。無ければ null */
export function fullDay(open: string[], today: string, last: string, work: WorkDays, canDo: string[], staffId: string | null): string | null {
  if (!work) return null
  return Object.keys(work).sort().find(d => d > today && !open.includes(d) && dayBlock(d, last, work, canDo, staffId) === null) ?? null
}

/** 出勤のある最後の日（来月の出勤表がまだなら、今月の終わりまで）。読めなければ null */
export function lastWorkDay(work: WorkDays): string | null {
  return Object.keys(work ?? {}).sort().filter(d => work![d].length).pop() ?? null
}
