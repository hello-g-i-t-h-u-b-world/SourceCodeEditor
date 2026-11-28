import { useEffect, useRef, useState } from 'react'
import './FindReplacePanel.css'

// 검색·바꾸기 창 (FR-19~FR-22). 상태와 동작은 useSearch 훅이 갖고, 이 창은 그리기와 키 처리만 한다.
export interface FindReplacePanelProps {
  query: string
  wholeWord: boolean // 단어 단위. 기본값은 켜짐
  total: number // 찾은 개수
  current: number // 현재 위치(0부터). 결과가 없으면 -1
  message: string | null // 모두 바꾸기 뒤 "n개를 바꿨습니다"
  focusKey: number // 바뀔 때마다 찾기 칸에 포커스를 주고 글자를 선택한다(창이 열린 채 Ctrl+F)
  onQueryChange: (query: string) => void
  onWholeWordChange: (wholeWord: boolean) => void
  onNext: () => void
  onPrev: () => void
  onReplaceAll: (replacement: string) => void
  onClose: () => void
}

// "2/3", 결과가 없으면 "결과 없음", 검색어가 비어 있으면 아무것도 표시하지 않는다(설계서 2.4, 2.5).
function countLabel(query: string, total: number, current: number): string {
  if (query === '') return ''
  if (total === 0) return '결과 없음'
  return `${current + 1}/${total}`
}

export default function FindReplacePanel({
  query,
  wholeWord,
  total,
  current,
  message,
  focusKey,
  onQueryChange,
  onWholeWordChange,
  onNext,
  onPrev,
  onReplaceAll,
  onClose,
}: FindReplacePanelProps) {
  const [replacement, setReplacement] = useState('')
  const findRef = useRef<HTMLInputElement>(null)
  const noResult = total === 0 // 검색어가 비어 있을 때도 0개라서 버튼이 비활성이 된다

  useEffect(() => {
    findRef.current?.focus()
    findRef.current?.select()
  }, [focusKey])

  return (
    <div
      className="find-panel"
      role="search"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          onClose()
        }
      }}
    >
      <div className="find-row">
        <input
          ref={findRef}
          value={query}
          placeholder="찾기"
          aria-label="찾을 내용"
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={(e) => {
            // Enter 다음, Shift+Enter 이전 (설계서 2.4 키보드)
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
            e.preventDefault()
            if (e.shiftKey) onPrev()
            else onNext()
          }}
        />
        <span className="match-count" aria-live="polite">
          {countLabel(query, total, current)}
        </span>
        <button type="button" title="이전 (Shift+Enter)" disabled={noResult} onClick={onPrev}>
          ↑
        </button>
        <button type="button" title="다음 (Enter)" disabled={noResult} onClick={onNext}>
          ↓
        </button>
        <button type="button" className="find-close" title="닫기 (Esc)" onClick={onClose}>
          ✕
        </button>
      </div>
      <div className="find-row">
        <input
          value={replacement}
          placeholder="바꾸기"
          aria-label="바꿀 내용"
          onChange={(e) => setReplacement(e.target.value)}
        />
        <button type="button" disabled={noResult} onClick={() => onReplaceAll(replacement)}>
          모두 바꾸기
        </button>
      </div>
      <div className="find-row find-options">
        <label>
          <input
            type="checkbox"
            checked={wholeWord}
            onChange={(e) => onWholeWordChange(e.target.checked)}
          />
          단어 단위
        </label>
        {message && <span className="replace-message">{message}</span>}
      </div>
    </div>
  )
}
