import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react'
import type { EditKind } from '../logic/UndoController'
import type { Match, Snapshot, SyntaxReport } from '../types'
import { lineIndexOf, scrollTopFor } from './editorScroll'
import HighlightLayer from './HighlightLayer'

// App이 ref로 부르는 Editor 메서드. 검색(SearchEngine)이 돌려준 위치로 옮길 때 쓴다(이재성 요청 11/27).
export interface EditorHandle {
  // start~end를 선택하고, 그 줄이 보이지 않으면 화면 가운데로 스크롤한다. 편집 영역에 포커스를 주지 않으면
  // 검색 창 입력이 끊기므로 focus는 고를 수 있게 한다.
  selectRange(start: number, end: number, options?: { focus?: boolean }): void
  focus(): void
  selection(): { start: number; end: number } // 지금 선택 위치. Undo 기록에 쓴다(이재성 12/7)
}

interface EditorProps {
  content: string
  report: SyntaxReport | null // C 파일이 아니면 null → 색 없이 그린다
  matches?: readonly Match[] // 검색 창에서 찾은 곳(노랑 배경). 검색 창이 닫혀 있으면 빈 배열
  currentMatch?: number // 현재 위치(주황 배경). 없으면 -1
  onChange: (content: string) => void
  onCursorChange: (line: number, column: number) => void
  // Undo 연결(이재성 12/7). 내용이 바뀌기 직전 상태와 편집 종류, 한글 조합 시작·끝을 알린다(useUndo)
  onBeforeEdit?: (before: Snapshot, kind: EditKind) => void
  onComposingChange?: (composing: boolean) => void
  ref?: Ref<EditorHandle>
}

// 붙여넣기·잘라내기·끌어다 놓기는 바로 한 단계로 기록한다. 나머지 입력·삭제는 0.5초 단위로 묶는다(설계서 3.4 6)
const IMMEDIATE_INPUTS = new Set([
  'insertFromPaste',
  'insertFromPasteAsQuotation',
  'insertFromDrop',
  'deleteByCut',
  'deleteByDrag',
  'insertReplacementText',
])

const snapshotOf = (el: HTMLTextAreaElement): Snapshot => ({
  content: el.value,
  selectionStart: el.selectionStart,
  selectionEnd: el.selectionEnd,
})

const TAB = '    ' // Tab 키는 공백 4칸(FR-10)

const NO_MATCHES: readonly Match[] = []

export default function Editor({
  content,
  report,
  matches = NO_MATCHES,
  currentMatch = -1,
  onChange,
  onCursorChange,
  onBeforeEdit,
  onComposingChange,
  ref,
}: EditorProps) {
  const gutterRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const layerRef = useRef<HTMLPreElement>(null)
  const [caret, setCaret] = useState(0) // selectionStart. 색 표시 층이 커서 옆 괄호를 찾을 때 쓴다(11/26)
  const lineCount = content.split('\n').length
  // 오류가 있는 줄(1부터). 줄 번호 옆에 빨간 점을 찍는다(FR-17)
  const issueLines = useMemo(() => new Set(report?.issues.map((i) => i.line) ?? []), [report])

  const reportCursor = (el: HTMLTextAreaElement) => {
    const before = el.value.slice(0, el.selectionStart).split('\n')
    onCursorChange(before.length, before[before.length - 1].length + 1)
    setCaret(el.selectionStart)
  }

  // 색 표시 층과 줄 번호를 textarea의 스크롤 위치에 맞춘다.
  // textarea는 스크롤바가 생기면 그만큼 보이는 영역이 줄어든다. 두 층도 같은 크기만큼 줄여야
  // 맨 끝까지 스크롤했을 때 최대 스크롤 값이 같아져 글자가 어긋나지 않는다.
  const syncScroll = useCallback(() => {
    const textarea = textareaRef.current
    if (!textarea) return
    const scrollbarX = textarea.offsetHeight - textarea.clientHeight // 가로 스크롤바 높이
    const scrollbarY = textarea.offsetWidth - textarea.clientWidth // 세로 스크롤바 너비

    const layer = layerRef.current
    if (layer) {
      layer.style.bottom = `${scrollbarX}px`
      layer.style.right = `${scrollbarY}px`
      layer.scrollTop = textarea.scrollTop
      layer.scrollLeft = textarea.scrollLeft
    }
    const gutter = gutterRef.current
    if (gutter) {
      gutter.style.marginBottom = `${scrollbarX}px`
      gutter.scrollTop = textarea.scrollTop
    }
  }, [])

  useImperativeHandle(
    ref,
    () => ({
      selectRange(start, end, options = {}) {
        const el = textareaRef.current
        if (!el) return
        if (options.focus ?? true) el.focus({ preventScroll: true })
        el.setSelectionRange(start, end)
        el.scrollTop = scrollTopFor(lineIndexOf(el.value, start), el.scrollTop, el.clientHeight)
        syncScroll()
        reportCursor(el)
      },
      focus() {
        textareaRef.current?.focus()
      },
      selection() {
        const el = textareaRef.current
        return { start: el?.selectionStart ?? 0, end: el?.selectionEnd ?? 0 }
      },
    }),
  )

  // 내용이 바뀌기 직전(beforeinput)에 그때의 상태를 알린다. React의 onBeforeInput은 삭제·잘라내기를 알려 주지
  // 않아서 브라우저 이벤트를 직접 단다. 브라우저 자체 되돌리기(오른쪽 클릭 메뉴 등)는 편집기 기록과 어긋나므로 막는다.
  const onBeforeEditRef = useRef(onBeforeEdit)
  useLayoutEffect(() => {
    onBeforeEditRef.current = onBeforeEdit
  })
  useEffect(() => {
    const textarea = textareaRef.current
    if (!textarea) return
    const onBeforeInput = (e: InputEvent) => {
      if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') {
        e.preventDefault()
        return
      }
      onBeforeEditRef.current?.(snapshotOf(textarea), IMMEDIATE_INPUTS.has(e.inputType) ? 'immediate' : 'typing')
    }
    textarea.addEventListener('beforeinput', onBeforeInput)
    return () => textarea.removeEventListener('beforeinput', onBeforeInput)
  }, [])

  // 본문이 바뀌면 스크롤바가 생기거나 없어질 수 있으므로 그릴 때마다 다시 맞춘다.
  useLayoutEffect(syncScroll)

  // 창 크기가 바뀌어도 다시 맞춘다.
  useEffect(() => {
    const textarea = textareaRef.current
    if (!textarea) return
    const observer = new ResizeObserver(syncScroll)
    observer.observe(textarea)
    return () => observer.disconnect()
  }, [syncScroll])

  return (
    <div className="editor">
      <div className="gutter" ref={gutterRef} aria-hidden="true">
        {Array.from({ length: lineCount }, (_, i) => (
          <div key={i} className={issueLines.has(i + 1) ? 'line-error' : undefined}>
            {i + 1}
          </div>
        ))}
      </div>
      {/* 뒤: 색을 입힌 글자(<pre>), 앞: 글자를 투명하게 한 textarea. 입력·선택·이동은 textarea가 맡는다. */}
      <div className="code-wrap">
        <HighlightLayer
          ref={layerRef}
          code={content}
          report={report}
          matches={matches}
          currentMatch={currentMatch}
          cursor={caret}
        />
        <textarea
          ref={textareaRef}
          className="code-area"
          value={content}
          spellCheck={false}
          onChange={(e) => {
            onChange(e.target.value)
            reportCursor(e.target)
          }}
          onKeyDown={(e) => {
            // Tab만 기본 동작(포커스 이동)을 막고 공백 4칸을 넣는다. 나머지 이동·편집 키는 textarea 기본 동작(설계서 3.4 3)
            if (e.key !== 'Tab' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return
            e.preventDefault()
            const el = e.currentTarget
            onBeforeEdit?.(snapshotOf(el), 'typing') // setRangeText는 beforeinput을 보내지 않는다
            el.setRangeText(TAB, el.selectionStart, el.selectionEnd, 'end')
            onChange(el.value)
            reportCursor(el)
          }}
          onSelect={(e) => reportCursor(e.currentTarget)}
          onCompositionStart={() => onComposingChange?.(true)}
          onCompositionEnd={() => onComposingChange?.(false)}
          onScroll={syncScroll}
        />
      </div>
    </div>
  )
}
