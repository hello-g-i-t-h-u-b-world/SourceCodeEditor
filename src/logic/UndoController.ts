import type { Snapshot } from '../types'
import { HistoryManager } from './HistoryManager'

// 편집 종류. typing은 이어서 입력하면 한 덩어리로 묶고, immediate는 바로 한 단계로 기록한다.
// immediate: 붙여넣기, 잘라내기, 끌어다 놓기, 모두 바꾸기 (설계서 3.4 6)
export type EditKind = 'typing' | 'immediate'

// 설계서 3.4 6) Undo 연결 규칙을 담는다. 화면(React)과 상관없이 단위 테스트할 수 있게 클래스로 둔다.
// - 파일 id마다 HistoryManager를 하나씩 둔다.
// - 연속 입력은 입력이 시작될 때의 상태를 기억해 두었다가, 0.5초 동안 입력이 없으면 한 번 기록한다.
// - 한글 조합 중에는 기록하지 않고, 조합이 끝난 뒤 0.5초를 다시 센다.
// - 붙여넣기·잘라내기·모두 바꾸기는 실행 직전 상태를 바로 기록한다.
// - 되돌리기·다시 실행 전에 아직 기록하지 않은 입력이 있으면 먼저 기록한다.
export class UndoController {
  static readonly GROUP_MS = 500

  private readonly histories = new Map<string, HistoryManager>()
  private pending: { fileId: string; before: Snapshot } | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private composing = false

  // 내용이 바뀌기 직전에 부른다. before는 바뀌기 전의 내용과 선택 위치이다.
  beforeEdit(fileId: string, before: Snapshot, kind: EditKind): void {
    if (kind === 'immediate') {
      this.flush()
      this.historyOf(fileId).record(before)
      return
    }
    if (this.pending && this.pending.fileId !== fileId) this.flush()
    if (!this.pending) this.pending = { fileId, before }
    this.restartTimer()
  }

  setComposing(composing: boolean): void {
    this.composing = composing
    if (!composing && this.pending) this.restartTimer()
  }

  // 기다리던 입력 덩어리를 지금 기록한다.
  flush(): void {
    this.clearTimer()
    if (!this.pending) return
    this.historyOf(this.pending.fileId).record(this.pending.before)
    this.pending = null
  }

  // 돌려받은 상태를 화면에 적용한다. 되돌릴 기록이 없거나 한글 조합 중이면 null
  undo(fileId: string, current: Snapshot): Snapshot | null {
    if (this.composing) return null
    this.flush()
    return this.histories.get(fileId)?.undo(current) ?? null
  }

  redo(fileId: string, current: Snapshot): Snapshot | null {
    if (this.composing) return null
    this.flush()
    return this.histories.get(fileId)?.redo(current) ?? null
  }

  // 열려 있는 파일의 기록만 남긴다. 탭을 닫으면 그 파일의 기록을 지운다(설계서 2.3 메모리).
  keepOnly(openIds: Iterable<string>): void {
    const open = new Set(openIds)
    for (const id of [...this.histories.keys()]) {
      if (!open.has(id)) this.histories.delete(id)
    }
    if (this.pending && !open.has(this.pending.fileId)) {
      this.clearTimer()
      this.pending = null
    }
  }

  dispose(): void {
    this.clearTimer()
  }

  private historyOf(fileId: string): HistoryManager {
    let history = this.histories.get(fileId)
    if (!history) {
      history = new HistoryManager()
      this.histories.set(fileId, history)
    }
    return history
  }

  // 0.5초 뒤에 기록한다. 그 사이 입력이 또 오면 처음부터 다시 센다.
  // 시간이 됐을 때 한글을 조합하고 있으면 기다리고, 조합이 끝날 때(setComposing(false)) 다시 센다.
  private restartTimer() {
    this.clearTimer()
    this.timer = setTimeout(() => {
      this.timer = null
      if (!this.composing) this.flush()
    }, UndoController.GROUP_MS)
  }

  private clearTimer() {
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
  }
}
