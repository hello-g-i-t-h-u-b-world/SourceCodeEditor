import { act, useEffect, useRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { EditorHandle } from '../components/Editor'
import { offsetOf, useSearch } from './useSearch'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('offsetOf', () => {
  const code = 'ab\n\tc\n'

  it('줄·열(1부터)을 글자 위치로 바꾼다', () => {
    expect(offsetOf(code, 1, 1)).toBe(0)
    expect(offsetOf(code, 1, 3)).toBe(2)
    expect(offsetOf(code, 2, 1)).toBe(3)
    expect(offsetOf(code, 2, 3)).toBe(5)
    expect(offsetOf(code, 3, 1)).toBe(6)
  })

  it('본문을 넘는 줄·열은 끝으로 맞춘다', () => {
    expect(offsetOf(code, 1, 99)).toBe(2)
    expect(offsetOf(code, 9, 1)).toBe(code.length)
    expect(offsetOf('', 1, 1)).toBe(0)
  })
})

// App처럼 useSearch를 쓰는 작은 화면. Editor 대신 selectRange가 커서만 옮긴다.
type Search = ReturnType<typeof useSearch>
let latest: Search
let content: string

function Harness({ initial }: { initial: string }) {
  const [text, setText] = useState(initial)
  const [cursor, setCursor] = useState({ line: 1, column: 1 })
  const editorRef = useRef<EditorHandle>({
    selectRange: (start) => {
      // 한 줄짜리 본문만 쓰므로 열 = 위치 + 1
      setCursor({ line: 1, column: start + 1 })
    },
    focus: () => {},
    selection: () => ({ start: 0, end: 0 }),
  })
  const search = useSearch({ content: text, cursor, editorRef, onReplace: setText })
  // 테스트가 읽을 수 있도록 그린 뒤에 밖으로 꺼낸다.
  useEffect(() => {
    latest = search
    content = text
  })
  return null
}

let box: HTMLDivElement
let root: Root

beforeEach(() => {
  box = document.createElement('div')
  root = createRoot(box)
})

afterEach(() => act(() => root.unmount()))

const start = (text: string) => {
  act(() => root.render(<Harness initial={text} />))
  act(() => latest.show())
}
const startsOf = () => latest.matches.map((m) => m.start)

describe('useSearch', () => {
  it('검색 창이 닫혀 있으면 찾지 않는다', () => {
    act(() => root.render(<Harness initial="count" />))
    act(() => latest.panelProps.onQueryChange('count'))
    expect(latest.matches).toEqual([])
  })

  it('검색어를 넣으면 바로 찾고 현재 위치는 커서 뒤 첫 결과다', () => {
    start('count Count count')
    act(() => latest.panelProps.onQueryChange('count'))
    expect(startsOf()).toEqual([0, 12])
    expect(latest.current).toBe(0)
    expect(latest.panelProps.total).toBe(2)
  })

  it('다음·이전은 결과를 선택하고 현재 위치가 따라 바뀐다 (U-14, U-15와 같은 순서)', () => {
    start('count Count count')
    act(() => latest.panelProps.onQueryChange('count'))
    act(() => latest.panelProps.onNext())
    expect(latest.current).toBe(1)
    act(() => latest.panelProps.onNext())
    expect(latest.current).toBe(0)
    act(() => latest.panelProps.onPrev())
    expect(latest.current).toBe(1)
  })

  it('단어 단위를 끄면 다른 단어의 일부도 찾는다', () => {
    start('count counter count')
    act(() => latest.panelProps.onQueryChange('count'))
    expect(startsOf()).toEqual([0, 14])
    act(() => latest.panelProps.onWholeWordChange(false))
    expect(startsOf()).toEqual([0, 6, 14])
  })

  it('모두 바꾸기는 본문을 바꾸고 "n개를 바꿨습니다"를 남긴다', () => {
    start('count counter count')
    act(() => latest.panelProps.onQueryChange('count'))
    act(() => latest.panelProps.onReplaceAll('total'))
    expect(content).toBe('total counter total')
    expect(latest.panelProps.message).toBe('2개를 바꿨습니다')
    expect(latest.matches).toEqual([]) // 바뀐 본문에서 다시 찾으면 count는 없다
  })

  it('검색어를 바꾸면 바꾼 개수 문구를 지운다', () => {
    start('a a')
    act(() => latest.panelProps.onQueryChange('a'))
    act(() => latest.panelProps.onReplaceAll('b'))
    act(() => latest.panelProps.onQueryChange('b'))
    expect(latest.panelProps.message).toBeNull()
  })

  it('닫으면 결과를 지운다', () => {
    start('count')
    act(() => latest.panelProps.onQueryChange('count'))
    act(() => latest.panelProps.onClose())
    expect(latest.open).toBe(false)
    expect(latest.matches).toEqual([])
  })
})
