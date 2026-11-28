import { useMemo, useState, type RefObject } from 'react'
import type { EditorHandle } from '../components/Editor'
import type { FindReplacePanelProps } from '../components/FindReplacePanel'
import { SearchEngine } from '../logic/SearchEngine'
import type { Match } from '../types'

interface UseSearchOptions {
  content: string // 지금 열린 파일의 본문. 열린 파일이 없으면 ''
  cursor: { line: number; column: number } // 상태 표시줄과 같은 커서 위치(1부터)
  editorRef: RefObject<EditorHandle | null>
  onReplace: (content: string) => void // 모두 바꾸기 결과를 본문에 넣는다(App의 handleChange)
}

// 검색·바꾸기 창의 상태와 동작 (FR-19~FR-22).
// App(김민서)은 이 훅을 부르고 결과를 FindReplacePanel과 Editor에 넘기기만 한다.
//
// 현재 위치는 따로 저장하지 않고 "커서 뒤의 첫 결과"로 매번 정한다(설계서 2.5 "검색 창이 열린 채 내용을 편집함").
// 다음·이전은 그 결과를 선택해 커서를 옮기므로, 커서가 옮겨지면 현재 위치도 따라 바뀐다.
// 사용자가 본문을 클릭해 커서를 옮겨도 현재 위치가 그 뒤의 첫 결과로 바뀐다.
export function useSearch({ content, cursor, editorRef, onReplace }: UseSearchOptions) {
  const [engine] = useState(() => new SearchEngine())
  const [open, setOpen] = useState(false)
  const [focusKey, setFocusKey] = useState(0) // Ctrl+F를 누를 때마다 바뀌어 찾기 칸에 포커스를 준다
  const [query, setQuery] = useState('')
  const [wholeWord, setWholeWord] = useState(true) // 단어 단위 기본값은 켜짐(설계서 2.4)
  const [message, setMessage] = useState<string | null>(null) // "3개를 바꿨습니다"

  const offset = offsetOf(content, cursor.line, cursor.column)

  // 본문, 검색어, 단어 단위, 커서가 바뀌면 다시 찾는다. 검색 창이 닫혀 있으면 찾지 않는다. O(n)
  const { matches, current } = useMemo(() => {
    const found = engine.search(open ? content : '', open ? query : '', wholeWord, offset)
    return { matches: found as readonly Match[], current: engine.currentIndex }
  }, [engine, open, content, query, wholeWord, offset])

  // 찾은 곳을 선택하고 그 줄까지 스크롤한다. 찾기 칸에서 Enter를 계속 누를 수 있도록 포커스는 옮기지 않는다.
  const select = (match: Match | null) => {
    if (match) editorRef.current?.selectRange(match.start, match.end, { focus: false })
  }

  const panelProps: FindReplacePanelProps = {
    query,
    wholeWord,
    total: matches.length,
    current,
    message,
    focusKey,
    onQueryChange: (value) => {
      setQuery(value)
      setMessage(null)
    },
    onWholeWordChange: (value) => {
      setWholeWord(value)
      setMessage(null)
    },
    onNext: () => select(engine.next()),
    onPrev: () => select(engine.prev()),
    onReplaceAll: (replacement) => {
      const result = engine.replaceAll(content, replacement)
      if (result.count > 0) onReplace(result.text)
      setMessage(`${result.count}개를 바꿨습니다`)
    },
    onClose: () => {
      setOpen(false)
      setMessage(null)
      editorRef.current?.focus()
    },
  }

  return {
    open,
    // Ctrl+F: 검색 창을 열고 찾기 칸에 포커스를 준다
    show: () => {
      setOpen(true)
      setFocusKey((k) => k + 1)
    },
    matches,
    current,
    panelProps,
  }
}

// 줄·열(1부터) → 본문 맨 앞부터 센 글자 위치. 줄이나 열이 본문을 넘으면 끝으로 맞춘다.
export function offsetOf(content: string, line: number, column: number): number {
  let start = 0 // line번째 줄이 시작하는 위치
  for (let l = 1; l < line; l++) {
    const newline = content.indexOf('\n', start)
    if (newline === -1) return content.length
    start = newline + 1
  }
  const lineEnd = content.indexOf('\n', start)
  const end = lineEnd === -1 ? content.length : lineEnd
  return Math.min(start + column - 1, end)
}
