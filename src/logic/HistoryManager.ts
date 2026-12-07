import type { Snapshot } from '../types'

// 설계서 FR-13 Undo/Redo, 3.4 6) 두 개의 스택.
// 편집 상태(내용 + 선택 위치)를 undo 스택과 redo 스택에 보관한다. 열린 파일마다 하나씩 만든다.
//
// - record(바뀌기 전 상태): undo 스택에 넣고 redo 스택을 비운다(새로 고치면 다시 실행할 수 없다).
// - undo(지금 상태): 지금 상태를 redo 스택에 넣고 undo 스택 맨 위를 돌려준다.
// - redo(지금 상태): 지금 상태를 undo 스택에 넣고 redo 스택 맨 위를 돌려준다.
// 돌려받은 상태를 화면에 적용하는 일은 App·Editor가 한다.
//
// 기록은 undo 스택 최대 100개, 두 스택 합계 10MB까지 보관하고 넘으면 가장 오래된 undo 기록부터 버린다.
// 크기는 내용 글자 수 × 2바이트(자바스크립트 문자열의 UTF-16 크기)로 계산한다.
// 입력 묶기(0.5초)와 한글 조합 처리는 이 클래스가 아니라 Editor에 연결할 때 처리한다(docs/interfaces.md).
export class HistoryManager {
  static readonly MAX_COUNT = 100
  static readonly MAX_BYTES = 10 * 1024 * 1024

  private undoStack: Snapshot[] = []
  private redoStack: Snapshot[] = []
  private bytes = 0 // 두 스택에 든 기록의 크기 합계

  get canUndo(): boolean {
    return this.undoStack.length > 0
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0
  }

  record(before: Snapshot): void {
    this.redoStack.forEach((s) => (this.bytes -= sizeOf(s)))
    this.redoStack = []
    this.push(this.undoStack, before)
  }

  // 되돌릴 기록이 없으면 null. 이때 current는 기록하지 않는다.
  undo(current: Snapshot): Snapshot | null {
    const previous = this.pop(this.undoStack)
    if (previous === null) return null
    this.push(this.redoStack, current)
    return previous
  }

  // 다시 실행할 기록이 없으면 null. 이때 current는 기록하지 않는다.
  redo(current: Snapshot): Snapshot | null {
    const next = this.pop(this.redoStack)
    if (next === null) return null
    this.push(this.undoStack, current)
    return next
  }

  clear(): void {
    this.undoStack = []
    this.redoStack = []
    this.bytes = 0
  }

  private push(stack: Snapshot[], snapshot: Snapshot) {
    stack.push(snapshot)
    this.bytes += sizeOf(snapshot)
    this.trim()
  }

  private pop(stack: Snapshot[]): Snapshot | null {
    const snapshot = stack.pop()
    if (snapshot === undefined) return null
    this.bytes -= sizeOf(snapshot)
    return snapshot
  }

  // 100개나 10MB를 넘으면 가장 오래된 undo 기록부터 버린다.
  // redo 기록은 undo 기록보다 최근 것이라 남긴다. undo 기록을 다 버려도 10MB를 넘으면(1MB 파일 기준으로는
  // 생기지 않는다) redo 기록도 오래된 것부터 버린다.
  private trim() {
    while (this.undoStack.length > HistoryManager.MAX_COUNT) this.dropOldest(this.undoStack)
    while (this.bytes > HistoryManager.MAX_BYTES && this.undoStack.length > 0) {
      this.dropOldest(this.undoStack)
    }
    while (this.bytes > HistoryManager.MAX_BYTES && this.redoStack.length > 0) {
      this.dropOldest(this.redoStack)
    }
  }

  private dropOldest(stack: Snapshot[]) {
    const oldest = stack.shift()
    if (oldest) this.bytes -= sizeOf(oldest)
  }
}

// 기록 하나의 크기(바이트). 선택 위치 숫자는 작아서 세지 않는다.
export const sizeOf = (snapshot: Snapshot) => snapshot.content.length * 2
