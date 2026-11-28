import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import FindReplacePanel, { type FindReplacePanelProps } from './FindReplacePanel'

// act()로 감싼 업데이트를 React가 기다리도록 알린다.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let box: HTMLDivElement
let root: Root

beforeEach(() => {
  box = document.createElement('div')
  document.body.appendChild(box)
  root = createRoot(box)
})

afterEach(() => {
  act(() => root.unmount())
  box.remove()
})

const handlers = () => ({
  onQueryChange: vi.fn(),
  onWholeWordChange: vi.fn(),
  onNext: vi.fn(),
  onPrev: vi.fn(),
  onReplaceAll: vi.fn(),
  onClose: vi.fn(),
})

const show = (props: Partial<FindReplacePanelProps> = {}) => {
  const all: FindReplacePanelProps = {
    query: 'count',
    wholeWord: true,
    total: 3,
    current: 1,
    message: null,
    focusKey: 0,
    ...handlers(),
    ...props,
  }
  act(() => root.render(<FindReplacePanel {...all} />))
  return all
}

const findInput = () => box.querySelector<HTMLInputElement>('input[aria-label="찾을 내용"]')!
const replaceInput = () => box.querySelector<HTMLInputElement>('input[aria-label="바꿀 내용"]')!
const button = (label: string) =>
  [...box.querySelectorAll('button')].find((b) => b.textContent === label || b.title.startsWith(label))!
const press = (el: Element, key: string, shiftKey = false) =>
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true }))
  })

// React가 관리하는 input에 글자를 넣는다(값을 바꾸고 input 이벤트를 보낸다).
const typeInto = (input: HTMLInputElement, value: string) =>
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    setter.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })

describe('FindReplacePanel', () => {
  it('현재/전체를 "2/3"처럼 보여 준다', () => {
    show()
    expect(box.querySelector('.match-count')!.textContent).toBe('2/3')
  })

  it('결과가 없으면 "결과 없음"이고 이전·다음·모두 바꾸기가 비활성이다 (설계서 2.5)', () => {
    show({ total: 0, current: -1 })
    expect(box.querySelector('.match-count')!.textContent).toBe('결과 없음')
    expect(button('이전').disabled).toBe(true)
    expect(button('다음').disabled).toBe(true)
    expect(button('모두 바꾸기').disabled).toBe(true)
  })

  it('검색어가 비어 있으면 개수를 표시하지 않고 버튼은 비활성이다', () => {
    show({ query: '', total: 0, current: -1 })
    expect(box.querySelector('.match-count')!.textContent).toBe('')
    expect(button('다음').disabled).toBe(true)
  })

  it('찾기 칸에서 Enter는 다음, Shift+Enter는 이전이다', () => {
    const props = show()
    press(findInput(), 'Enter')
    press(findInput(), 'Enter', true)
    expect(props.onNext).toHaveBeenCalledTimes(1)
    expect(props.onPrev).toHaveBeenCalledTimes(1)
  })

  it('Esc를 누르면 닫는다', () => {
    const props = show()
    press(replaceInput(), 'Escape')
    expect(props.onClose).toHaveBeenCalledTimes(1)
  })

  it('찾기 칸에 입력하면 onQueryChange로 알린다', () => {
    const props = show({ query: '' })
    typeInto(findInput(), 'total')
    expect(props.onQueryChange).toHaveBeenCalledWith('total')
  })

  it('모두 바꾸기는 바꾸기 칸의 글자를 넘긴다', () => {
    const props = show()
    typeInto(replaceInput(), 'total')
    act(() => button('모두 바꾸기').click())
    expect(props.onReplaceAll).toHaveBeenCalledWith('total')
  })

  it('단어 단위 체크박스는 기본값을 보여 주고 바꾸면 알린다', () => {
    const props = show()
    const checkbox = box.querySelector<HTMLInputElement>('input[type="checkbox"]')!
    expect(checkbox.checked).toBe(true)
    act(() => checkbox.click())
    expect(props.onWholeWordChange).toHaveBeenCalledWith(false)
  })

  it('모두 바꾸기 뒤 "n개를 바꿨습니다"를 보여 준다', () => {
    show({ message: '3개를 바꿨습니다' })
    expect(box.querySelector('.replace-message')!.textContent).toBe('3개를 바꿨습니다')
  })

  it('열리면 찾기 칸에 포커스를 준다', () => {
    show()
    expect(document.activeElement).toBe(findInput())
  })
})
