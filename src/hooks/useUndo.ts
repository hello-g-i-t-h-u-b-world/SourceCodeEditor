import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { EditorHandle } from '../components/Editor'
import { UndoController, type EditKind } from '../logic/UndoController'
import type { Snapshot } from '../types'

interface UseUndoOptions {
  activeId: string | null // 지금 열린 탭의 파일 id
  openIds: readonly string[] // 열려 있는 모든 탭의 파일 id. 닫힌 탭의 기록은 지운다
  content: string // 지금 열린 파일의 본문
  editorRef: RefObject<EditorHandle | null>
  onRestore: (content: string) => void // 되돌린 내용을 본문에 넣는다(App의 handleChange). ●도 켜진다
}

// Undo/Redo를 화면에 연결한다 (FR-13). 규칙은 UndoController에 있고, 이 훅은 Editor·App과 이어 주기만 한다.
// App(김민서)은 이 훅을 부르고 결과를 Editor의 props와 단축키에 넘긴다.
export function useUndo({ activeId, openIds, content, editorRef, onRestore }: UseUndoOptions) {
  const [controller] = useState(() => new UndoController())
  // 되돌린 뒤 복원할 선택 위치. 본문이 바뀐 다음(textarea 값이 바뀐 다음)에 적용해야 한다.
  const restoreSelection = useRef<Snapshot | null>(null)

  useEffect(() => () => controller.dispose(), [controller])

  const openKey = openIds.join('\n')
  useEffect(() => {
    controller.keepOnly(openKey === '' ? [] : openKey.split('\n'))
  }, [controller, openKey])

  // 되돌린 본문이 화면에 들어간 뒤 선택 위치를 복원하고 그 줄까지 스크롤한다.
  useLayoutEffect(() => {
    const target = restoreSelection.current
    if (target === null || target.content !== content) return
    restoreSelection.current = null
    editorRef.current?.selectRange(target.selectionStart, target.selectionEnd)
  }, [content, editorRef])

  // 지금 화면의 상태(본문 + 선택 위치)
  const current = (): Snapshot | null => {
    const selection = editorRef.current?.selection()
    if (activeId === null || !selection) return null
    return { content, selectionStart: selection.start, selectionEnd: selection.end }
  }

  const apply = (snapshot: Snapshot | null) => {
    if (snapshot === null) return
    if (snapshot.content === content) {
      editorRef.current?.selectRange(snapshot.selectionStart, snapshot.selectionEnd)
      return
    }
    restoreSelection.current = snapshot
    onRestore(snapshot.content)
  }

  return {
    // Editor의 onBeforeEdit: 내용이 바뀌기 직전 상태
    onBeforeEdit: (before: Snapshot, kind: EditKind) => {
      if (activeId !== null) controller.beforeEdit(activeId, before, kind)
    },
    // Editor의 onComposingChange: 한글 조합 시작·끝
    onComposingChange: (composing: boolean) => controller.setComposing(composing),
    // 모두 바꾸기처럼 코드로 본문을 바꾸기 직전에 부른다
    recordNow: () => {
      const snapshot = current()
      if (snapshot && activeId !== null) controller.beforeEdit(activeId, snapshot, 'immediate')
    },
    // Ctrl/Cmd+Z
    undo: () => {
      const snapshot = current()
      if (snapshot && activeId !== null) apply(controller.undo(activeId, snapshot))
    },
    // Ctrl/Cmd+Y
    redo: () => {
      const snapshot = current()
      if (snapshot && activeId !== null) apply(controller.redo(activeId, snapshot))
    },
  }
}
