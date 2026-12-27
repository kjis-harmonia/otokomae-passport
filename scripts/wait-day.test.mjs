import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dayBlock, fullDay, lastWorkDay } from '../src/v2/waitDay.ts'

const T = 'teitei', G = 'gin', Y = 'yon'
const last = '2027-02-25'
const work = { '2026-12-27': [T, G, Y], '2026-12-28': [T, G, Y], '2027-01-01': [], '2027-01-05': [T, Y], '2027-01-06': [G], '2027-01-08': [T, G, Y] }

test('60日より先は、満席ではなく「まだ受け付けていない」', () => {
  assert.equal(dayBlock('2027-11-20', last, work, [T, G], T), 'too_far')
  assert.equal(dayBlock(last, last, work, [T, G], T), null)
})
test('お店の休み・選んだ担当だけの休みを分ける', () => {
  assert.equal(dayBlock('2027-01-01', last, work, [T, G], null), 'closed')
  assert.equal(dayBlock('2027-01-06', last, work, [T, G], T), 'staff_off')
  assert.equal(dayBlock('2027-01-06', last, work, [T, G], null), null)
  assert.equal(dayBlock('2027-01-06', last, work, [Y, T], null), 'closed') // 出勤しているのは、このメニューをしない人だけ
})
test('出勤を読めなければ決めつけない', () => assert.equal(dayBlock('2027-01-06', last, null, [T, G], T), null))
test('例に出すのは、出勤があるのに空きが無い日だけ', () => {
  assert.equal(fullDay(['2027-01-05', '2027-01-08'], '2026-12-27', last, work, [T, G], T), '2026-12-28')
  assert.equal(fullDay(['2026-12-28', '2027-01-05', '2027-01-08'], '2026-12-27', last, work, [T, G], T), null) // 残りは休みの日
  assert.equal(fullDay([], '2026-12-27', last, null, [T, G], T), null)
})
test('来月の出勤表がまだなら、出勤のある最後の日までと伝える', () => {
  assert.equal(lastWorkDay({ ...work, '2027-02-01': [], '2027-02-25': [] }), '2027-01-08')
  assert.equal(lastWorkDay(null), null)
})
