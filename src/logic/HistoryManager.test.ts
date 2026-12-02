import { describe, expect, it } from 'vitest'
import type { Snapshot } from '../types'
import { HistoryManager, sizeOf } from './HistoryManager'

// 내용과 커서 위치(선택 없음)로 편집 상태를 만든다.
const at = (content: string, cursor = content.length): Snapshot => ({
  content,
  selectionStart: cursor,
  selectionEnd: cursor,
})

// 화면에서 A → B → C로 고친 것처럼 기록한다. 고칠 때마다 바뀌기 전 상태를 record한다.
const editedABC = () => {
  const history = new HistoryManager()
  history.record(at('A')) // A → B
  history.record(at('B')) // B → C
  return history // 지금 화면은 C
}

describe('HistoryManager 단위 테스트 (설계서 3.5)', () => {
  it('U-21: 상태 A → B → C로 기록하고 undo 2번이면 A, 이어서 redo 1번이면 B', () => {
    const history = editedABC()
    let screen = at('C')
    screen = history.undo(screen)!
    expect(screen.content).toBe('B')
    screen = history.undo(screen)!
    expect(screen.content).toBe('A')
    screen = history.redo(screen)!
    expect(screen.content).toBe('B')
  })

  it('U-22: undo 1번 뒤 새로 record하면 redo할 기록이 없다(redo는 null)', () => {
    const history = editedABC()
    const screen = history.undo(at('C'))! // B
    history.record(screen) // B에서 새로 고침 → D
    expect(history.canRedo).toBe(false)
    expect(history.redo(at('D'))).toBeNull()
  })

  it('U-23: record 101번이면 가장 오래된 기록이 버려져 undo는 100번까지만 된다', () => {
    const history = new HistoryManager()
    for (let i = 0; i < 101; i++) history.record(at(`v${i}`)) // v0 ~ v100 기록, 지금 화면은 v101
    let screen = at('v101')
    for (let i = 100; i >= 1; i--) {
      screen = history.undo(screen)!
      expect(screen.content).toBe(`v${i}`)
    }
    expect(history.canUndo).toBe(false)
    expect(history.undo(screen)).toBeNull() // v0은 버려졌다
  })
})

describe('HistoryManager 되돌리기·다시 실행', () => {
  it('처음에는 되돌리기도 다시 실행도 할 수 없고 null을 돌려준다', () => {
    const history = new HistoryManager()
    expect(history.canUndo).toBe(false)
    expect(history.canRedo).toBe(false)
    expect(history.undo(at('x'))).toBeNull()
    expect(history.redo(at('x'))).toBeNull()
  })

  it('null을 돌려줄 때는 지금 상태를 기록하지 않는다', () => {
    const history = new HistoryManager()
    history.undo(at('x'))
    expect(history.canRedo).toBe(false)
    history.redo(at('x'))
    expect(history.canUndo).toBe(false)
  })

  it('선택 위치도 함께 돌려준다', () => {
    const history = new HistoryManager()
    const before: Snapshot = { content: 'int a;', selectionStart: 4, selectionEnd: 5 }
    history.record(before)
    expect(history.undo(at('int b;'))).toEqual(before)
  })

  it('undo와 redo를 번갈아 해도 상태가 그대로 오간다', () => {
    const history = editedABC()
    let screen = at('C')
    for (let round = 0; round < 3; round++) {
      screen = history.undo(screen)!
      expect(screen.content).toBe('B')
      screen = history.redo(screen)!
      expect(screen.content).toBe('C')
    }
    expect(history.canRedo).toBe(false)
    expect(history.canUndo).toBe(true)
  })

  it('끝까지 되돌린 뒤 끝까지 다시 실행하면 처음 화면으로 돌아온다', () => {
    const history = editedABC()
    let screen = at('C')
    screen = history.undo(history.undo(screen)!)!
    expect(screen.content).toBe('A')
    screen = history.redo(history.redo(screen)!)!
    expect(screen.content).toBe('C')
    expect(history.redo(screen)).toBeNull()
  })

  it('clear하면 두 스택을 모두 비운다(탭을 닫을 때)', () => {
    const history = editedABC()
    history.undo(at('C'))
    history.clear()
    expect(history.canUndo).toBe(false)
    expect(history.canRedo).toBe(false)
    expect(history.undo(at('C'))).toBeNull()
  })
})

describe('HistoryManager 보관 한도', () => {
  it('크기는 내용 글자 수 × 2바이트이다', () => {
    expect(sizeOf(at('abc'))).toBe(6)
    expect(sizeOf(at('합계'))).toBe(4)
  })

  it('100개가 찬 뒤 undo·redo를 해도 되돌릴 수 있는 기록은 100개 그대로다', () => {
    const history = new HistoryManager()
    for (let i = 0; i < 100; i++) history.record(at(`v${i}`))
    let screen = history.undo(at('v100'))! // v99, redo에 v100
    screen = history.redo(screen)! // v100, undo에 v99
    let count = 0
    while (history.undo(screen)) {
      screen = at(`back${count}`)
      count++
    }
    expect(count).toBe(100)
  })

  it('합계 10MB를 넘으면 가장 오래된 기록부터 버린다 (1MB 파일 기준 5개 = 10MB)', () => {
    const history = new HistoryManager()
    const mb = 512 * 1024 // 글자 수. × 2바이트 = 1MB
    // 2MB 기록(1MB 파일의 내용 = 글자 수 1M × 2바이트)을 6번 기록하면 12MB
    for (let i = 0; i < 6; i++) history.record(at(String(i).repeat(mb * 2)))
    let screen = at('now')
    const restored: string[] = []
    for (let next = history.undo(screen); next; next = history.undo(screen)) {
      restored.push(next.content[0])
      screen = next
    }
    // 5개(10MB)만 남고 가장 오래된 0번이 버려졌다. 되돌릴 때 redo로 옮겨도 합계는 10MB 안이다
    expect(restored).toEqual(['5', '4', '3', '2', '1'])
  })

  it('되돌린 뒤 새로 기록하면 버린 redo 기록만큼 크기가 줄어 오래된 기록을 덜 버린다', () => {
    const history = new HistoryManager()
    const mb4 = (c: string) => c.repeat(2 * 1024 * 1024) // 글자 2M개 × 2바이트 = 4MB
    history.record(at('old')) // 작은 기록. 화면은 x(4MB)
    history.record(at(mb4('x'))) // undo: old, x(4MB). 화면은 y(4MB)
    let screen = history.undo(at(mb4('y')))! // redo: y(4MB). 합계 8MB. 화면은 x
    history.record(screen) // redo를 비우고(−4MB) x를 다시 기록(+4MB). undo: old, x. 합계 4MB
    history.record(at(mb4('w'))) // undo: old, x, w. 합계 8MB라 old는 남는다(redo를 빼지 않았다면 12MB)
    screen = at(mb4('z'))
    const restored: string[] = []
    for (let next = history.undo(screen); next; next = history.undo(screen)) {
      restored.push(next.content.slice(0, 3))
      screen = next
    }
    expect(restored).toEqual(['www', 'xxx', 'old'])
  })
})
