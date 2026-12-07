import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Snapshot } from '../types'
import { UndoController } from './UndoController'

const at = (content: string, cursor = content.length): Snapshot => ({
  content,
  selectionStart: cursor,
  selectionEnd: cursor,
})

// 글자를 하나씩 입력한다. 글자마다 바뀌기 직전 상태를 알린다(Editor의 beforeinput과 같다).
const type = (undo: UndoController, fileId: string, from: string, text: string) => {
  let content = from
  for (const c of text) {
    undo.beforeEdit(fileId, at(content), 'typing')
    content += c
  }
  return content
}

describe('UndoController (설계서 3.4 6 Undo 연결 규칙)', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('이어서 입력한 글자는 0.5초 뒤 한 덩어리로 기록되어 Ctrl+Z 한 번에 되돌아간다', () => {
    const undo = new UndoController()
    const now = type(undo, 'a', '', 'int x;')
    vi.advanceTimersByTime(500)
    expect(undo.undo('a', at(now))?.content).toBe('')
    expect(undo.undo('a', at(''))).toBeNull()
  })

  it('0.5초 넘게 쉬면 다음 입력은 새 덩어리이다', () => {
    const undo = new UndoController()
    let now = type(undo, 'a', '', 'int')
    vi.advanceTimersByTime(600)
    now = type(undo, 'a', now, ' x;')
    vi.advanceTimersByTime(600)
    const back1 = undo.undo('a', at(now))!
    expect(back1.content).toBe('int')
    expect(undo.undo('a', back1)?.content).toBe('')
  })

  it('입력 사이 간격이 0.5초보다 짧으면 계속 같은 덩어리이다', () => {
    const undo = new UndoController()
    let now = ''
    for (const c of 'abc') {
      now = type(undo, 'a', now, c)
      vi.advanceTimersByTime(400)
    }
    vi.advanceTimersByTime(500)
    expect(undo.undo('a', at(now))?.content).toBe('')
  })

  it('기록 전에 Ctrl+Z를 누르면 기다리던 입력을 먼저 기록하고 되돌린다', () => {
    const undo = new UndoController()
    const now = type(undo, 'a', 'x', 'yz')
    expect(undo.undo('a', at(now))?.content).toBe('x') // 0.5초가 지나지 않았다
  })

  it('붙여넣기·잘라내기·모두 바꾸기는 직전 입력과 나눠 바로 한 단계로 기록한다', () => {
    const undo = new UndoController()
    let now = type(undo, 'a', '', 'ab') // 입력 중(아직 기록 안 됨)
    undo.beforeEdit('a', at(now), 'immediate') // 붙여넣기 직전
    now = 'abPASTE'
    const back1 = undo.undo('a', at(now))!
    expect(back1.content).toBe('ab')
    expect(undo.undo('a', back1)?.content).toBe('')
  })

  it('한글 조합 중에는 0.5초가 지나도 기록하지 않고, 조합이 끝난 뒤 다시 센다', () => {
    const undo = new UndoController()
    undo.setComposing(true)
    undo.beforeEdit('a', at(''), 'typing') // ㅎ
    undo.beforeEdit('a', at('ㅎ'), 'typing') // 하
    vi.advanceTimersByTime(2000)
    undo.setComposing(false)
    vi.advanceTimersByTime(300)
    undo.beforeEdit('a', at('하'), 'typing') // 0.5초 안에 이어서 ㄴ
    vi.advanceTimersByTime(500)
    // 조합 중 2초 동안 기록했다면 '하'로 먼저 돌아간다. 한 덩어리이므로 처음 상태로 한 번에 돌아간다
    const back = undo.undo('a', at('한'))!
    expect(back.content).toBe('')
    expect(undo.undo('a', back)).toBeNull()
  })

  it('한글 조합 중에는 Ctrl+Z·Y를 무시한다', () => {
    const undo = new UndoController()
    type(undo, 'a', '', 'ab')
    vi.advanceTimersByTime(500)
    undo.setComposing(true)
    expect(undo.undo('a', at('ab'))).toBeNull()
    expect(undo.redo('a', at('ab'))).toBeNull()
    undo.setComposing(false)
    expect(undo.undo('a', at('ab'))?.content).toBe('')
  })

  it('조합이 끝나면 0.5초 뒤에 한 덩어리로 기록된다', () => {
    const undo = new UndoController()
    undo.setComposing(true)
    undo.beforeEdit('a', at('a'), 'typing')
    undo.setComposing(false)
    vi.advanceTimersByTime(500)
    // 기록된 뒤라 다시 실행 기록이 남는다: undo → redo가 동작
    const back = undo.undo('a', at('a한'))!
    expect(back.content).toBe('a')
    expect(undo.redo('a', back)?.content).toBe('a한')
  })

  it('되돌린 뒤 다시 실행하면 되돌리기 전 상태와 선택 위치로 돌아간다', () => {
    const undo = new UndoController()
    const now = type(undo, 'a', '', 'abc')
    vi.advanceTimersByTime(500)
    const screen: Snapshot = { content: now, selectionStart: 1, selectionEnd: 3 }
    const back = undo.undo('a', screen)!
    expect(undo.redo('a', back)).toEqual(screen)
  })

  it('되돌린 뒤 새로 입력하면 다시 실행할 수 없다', () => {
    const undo = new UndoController()
    const now = type(undo, 'a', '', 'abc')
    vi.advanceTimersByTime(500)
    const back = undo.undo('a', at(now))!
    type(undo, 'a', back.content, 'x')
    expect(undo.redo('a', at('x'))).toBeNull()
  })

  it('파일마다 기록을 따로 둔다', () => {
    const undo = new UndoController()
    const a = type(undo, 'a', '', 'aaa')
    const b = type(undo, 'b', '', 'bbb') // 다른 파일 입력이 오면 a의 덩어리는 바로 기록
    vi.advanceTimersByTime(500)
    expect(undo.undo('b', at(b))?.content).toBe('')
    expect(undo.undo('a', at(a))?.content).toBe('')
    expect(undo.undo('a', at(''))).toBeNull()
  })

  it('닫힌 탭의 기록은 지운다 (기다리던 입력도 버린다)', () => {
    const undo = new UndoController()
    type(undo, 'a', '', 'saved')
    vi.advanceTimersByTime(500)
    type(undo, 'b', '', 'typing')
    undo.keepOnly(['c'])
    vi.advanceTimersByTime(500)
    expect(undo.undo('a', at('saved'))).toBeNull()
    expect(undo.undo('b', at('typing'))).toBeNull()
  })

  it('열려 있는 탭의 기록은 남긴다', () => {
    const undo = new UndoController()
    type(undo, 'a', '', 'x')
    undo.keepOnly(['a'])
    expect(undo.undo('a', at('x'))?.content).toBe('')
  })

  it('기록이 없는 파일에서 Ctrl+Z·Y는 null이다', () => {
    const undo = new UndoController()
    expect(undo.undo('none', at(''))).toBeNull()
    expect(undo.redo('none', at(''))).toBeNull()
  })

  it('dispose하면 기다리던 타이머를 지운다', () => {
    const undo = new UndoController()
    type(undo, 'a', '', 'x')
    undo.dispose()
    expect(vi.getTimerCount()).toBe(0)
  })
})
