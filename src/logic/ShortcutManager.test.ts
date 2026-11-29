import { describe, expect, it, vi } from 'vitest'
import { ShortcutManager, comboOf, normalizeCombo } from './ShortcutManager'

// 브라우저가 보내는 것과 같은 keydown 이벤트. preventDefault가 동작하도록 cancelable로 만든다.
const keydown = (init: KeyboardEventInit) =>
  new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })

describe('ShortcutManager 단위 테스트 (설계서 3.5)', () => {
  it('U-33: Ctrl+S와 Cmd+S(metaKey)는 같은 함수를 실행하고 브라우저 기본 동작을 막는다', () => {
    const save = vi.fn()
    const shortcuts = new ShortcutManager()
    shortcuts.register('Ctrl+S', save)

    const ctrlS = keydown({ key: 's', code: 'KeyS', ctrlKey: true })
    const cmdS = keydown({ key: 's', code: 'KeyS', metaKey: true })

    expect(shortcuts.handle(ctrlS)).toBe(true)
    expect(shortcuts.handle(cmdS)).toBe(true)
    expect(save).toHaveBeenCalledTimes(2)
    expect(ctrlS.defaultPrevented).toBe(true)
    expect(cmdS.defaultPrevented).toBe(true)
  })
})

describe('comboOf', () => {
  it('Ctrl → Shift → Alt → 키 순서로, 영문 키는 대문자로 쓴다', () => {
    expect(comboOf(keydown({ key: 'Z', code: 'KeyZ', ctrlKey: true, shiftKey: true }))).toBe(
      'Ctrl+Shift+Z',
    )
    expect(comboOf(keydown({ key: 'f', code: 'KeyF', metaKey: true, altKey: true }))).toBe(
      'Ctrl+Alt+F',
    )
  })

  it('한글 입력 상태(e.key가 "ㄴ")에서도 e.code로 Ctrl+S를 알아본다', () => {
    expect(comboOf(keydown({ key: 'ㄴ', code: 'KeyS', ctrlKey: true }))).toBe('Ctrl+S')
  })

  it('한글 조합 중(e.key가 "Process")에도 e.code로 알아본다', () => {
    expect(comboOf(keydown({ key: 'Process', code: 'KeyZ', ctrlKey: true }))).toBe('Ctrl+Z')
  })

  it('숫자는 e.code의 숫자, 그 밖의 키는 e.key 이름을 쓴다', () => {
    expect(comboOf(keydown({ key: '!', code: 'Digit1', ctrlKey: true, shiftKey: true }))).toBe(
      'Ctrl+Shift+1',
    )
    expect(comboOf(keydown({ key: 'Escape', code: 'Escape' }))).toBe('Escape')
    expect(comboOf(keydown({ key: 'Enter', code: 'Enter', shiftKey: true }))).toBe('Shift+Enter')
    expect(comboOf(keydown({ key: ' ', code: 'Space', ctrlKey: true }))).toBe('Ctrl+Space')
  })

  it('수정 키만 눌렀으면 빈 문자열이다', () => {
    expect(comboOf(keydown({ key: 'Control', code: 'ControlLeft', ctrlKey: true }))).toBe('')
    expect(comboOf(keydown({ key: 'Meta', code: 'MetaLeft', metaKey: true }))).toBe('')
    expect(comboOf(keydown({ key: 'Shift', code: 'ShiftLeft', shiftKey: true }))).toBe('')
  })
})

describe('normalizeCombo', () => {
  it('대소문자와 순서, Cmd·Meta 표기를 comboOf와 같은 모양으로 맞춘다', () => {
    expect(normalizeCombo('ctrl+s')).toBe('Ctrl+S')
    expect(normalizeCombo('Cmd+Shift+z')).toBe('Ctrl+Shift+Z')
    expect(normalizeCombo('shift+meta+Z')).toBe('Ctrl+Shift+Z')
    expect(normalizeCombo('Escape')).toBe('Escape')
  })

  it('알 수 없는 수정 키나 키가 없는 조합은 오류다', () => {
    expect(() => normalizeCombo('Hyper+S')).toThrow()
    expect(() => normalizeCombo('Ctrl+')).toThrow()
  })
})

describe('ShortcutManager', () => {
  const setup = () => {
    const shortcuts = new ShortcutManager()
    const actions = { find: vi.fn(), save: vi.fn(), undo: vi.fn(), redo: vi.fn(), none: vi.fn() }
    shortcuts.register('Ctrl+F', actions.find)
    shortcuts.register('Ctrl+S', actions.save)
    shortcuts.register('Ctrl+Z', actions.undo)
    shortcuts.register('Ctrl+Y', actions.redo)
    // 다시 실행으로 쓰지 않고 브라우저 기본 동작만 막는다(docs/decisions.md 11/22)
    shortcuts.register('Ctrl+Shift+Z', actions.none)
    return { shortcuts, actions }
  }

  it('Ctrl+F·S·Z·Y를 각각의 함수로 실행한다', () => {
    const { shortcuts, actions } = setup()
    for (const code of ['KeyF', 'KeyS', 'KeyZ', 'KeyY']) {
      shortcuts.handle(keydown({ key: code.at(-1)!.toLowerCase(), code, ctrlKey: true }))
    }
    expect(actions.find).toHaveBeenCalledTimes(1)
    expect(actions.save).toHaveBeenCalledTimes(1)
    expect(actions.undo).toHaveBeenCalledTimes(1)
    expect(actions.redo).toHaveBeenCalledTimes(1)
  })

  it('Shift를 함께 누르면 다른 조합이다. Cmd+Shift+Z는 되돌리기를 실행하지 않고 기본 동작만 막는다', () => {
    const { shortcuts, actions } = setup()
    const event = keydown({ key: 'z', code: 'KeyZ', metaKey: true, shiftKey: true })
    expect(shortcuts.handle(event)).toBe(true)
    expect(event.defaultPrevented).toBe(true)
    expect(actions.undo).not.toHaveBeenCalled()
    expect(actions.none).toHaveBeenCalledTimes(1)
  })

  it('등록하지 않은 키(Ctrl+C·V, 글자 입력)는 실행하지 않고 기본 동작도 막지 않는다', () => {
    const { shortcuts } = setup()
    for (const init of [
      { key: 'c', code: 'KeyC', ctrlKey: true },
      { key: 'v', code: 'KeyV', metaKey: true },
      { key: 's', code: 'KeyS' }, // Ctrl 없이 s 입력
    ]) {
      const event = keydown(init)
      expect(shortcuts.handle(event)).toBe(false)
      expect(event.defaultPrevented).toBe(false)
    }
  })

  it('unregister하면 더 이상 실행하지 않는다', () => {
    const { shortcuts, actions } = setup()
    shortcuts.unregister('ctrl+s')
    const event = keydown({ key: 's', code: 'KeyS', ctrlKey: true })
    expect(shortcuts.handle(event)).toBe(false)
    expect(actions.save).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(false)
  })

  it('같은 조합을 다시 등록하면 나중 함수로 바뀐다', () => {
    const shortcuts = new ShortcutManager()
    const first = vi.fn()
    const second = vi.fn()
    shortcuts.register('Ctrl+S', first)
    shortcuts.register('cmd+s', second)
    shortcuts.handle(keydown({ key: 's', code: 'KeyS', ctrlKey: true }))
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('window의 keydown에 연결해 쓸 수 있다', () => {
    const shortcuts = new ShortcutManager()
    const find = vi.fn()
    shortcuts.register('Ctrl+F', find)
    const listener = (e: KeyboardEvent) => shortcuts.handle(e)
    window.addEventListener('keydown', listener)
    const event = keydown({ key: 'f', code: 'KeyF', metaKey: true })
    window.dispatchEvent(event)
    window.removeEventListener('keydown', listener)
    expect(find).toHaveBeenCalledTimes(1)
    expect(event.defaultPrevented).toBe(true)
  })
})
