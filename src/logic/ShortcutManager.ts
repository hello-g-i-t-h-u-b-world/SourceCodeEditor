// 설계서 FR-23 단축키. 키 조합(예: "Ctrl+S")과 실행할 함수를 연결하고, 키 입력을 받아 그 함수를 실행한다.
// Windows의 Ctrl과 macOS의 Cmd(metaKey)를 같은 키로 처리한다.
//
// 조합 문자열은 Ctrl → Shift → Alt → 키 순서로 쓰고, 영문 키는 대문자로 쓴다. 예: "Ctrl+Shift+Z"
// 글자 키는 e.key 대신 e.code(KeyS)로 판단한다. 한글 입력 상태에서는 Ctrl+S의 e.key가 "ㄴ"이 되고,
// Shift를 누르면 e.key가 대문자로 바뀌기 때문이다.

const MODIFIER_KEYS = new Set(['Control', 'Meta', 'Shift', 'Alt', 'AltGraph', 'CapsLock', 'Process'])

// 키 이벤트 → "Ctrl+S". metaKey(Cmd)도 Ctrl로 본다. 수정 키만 누른 경우는 ''.
export function comboOf(event: KeyboardEvent): string {
  const key = keyName(event)
  if (key === '') return ''
  const parts: string[] = []
  if (event.ctrlKey || event.metaKey) parts.push('Ctrl')
  if (event.shiftKey) parts.push('Shift')
  if (event.altKey) parts.push('Alt')
  parts.push(key)
  return parts.join('+')
}

// 조합 문자열을 comboOf()와 같은 모양으로 맞춘다. "cmd+shift+z" → "Ctrl+Shift+Z"
export function normalizeCombo(combo: string): string {
  const names = combo.split('+').map((p) => p.trim())
  const key = names.pop() ?? ''
  const mods = new Set(names.map((n) => n.toLowerCase()))
  for (const mod of mods) {
    if (!['ctrl', 'control', 'cmd', 'meta', 'shift', 'alt', 'option'].includes(mod)) {
      throw new Error(`알 수 없는 수정 키입니다: ${mod}`)
    }
  }
  if (key === '') throw new Error(`키가 없는 조합입니다: ${combo}`)

  const parts: string[] = []
  if (mods.has('ctrl') || mods.has('control') || mods.has('cmd') || mods.has('meta')) parts.push('Ctrl')
  if (mods.has('shift')) parts.push('Shift')
  if (mods.has('alt') || mods.has('option')) parts.push('Alt')
  parts.push(key.length === 1 ? key.toUpperCase() : key)
  return parts.join('+')
}

export class ShortcutManager {
  private readonly actions = new Map<string, () => void>()

  // 같은 조합을 다시 등록하면 나중 것으로 바꾼다.
  register(combo: string, action: () => void): void {
    this.actions.set(normalizeCombo(combo), action)
  }

  unregister(combo: string): void {
    this.actions.delete(normalizeCombo(combo))
  }

  // 등록된 조합이면 브라우저 기본 동작(예: Ctrl+S 페이지 저장, Ctrl+F 찾기)을 막고 실행한 뒤 true를 돌려준다.
  // 등록되지 않은 키(Ctrl+C·V·X·A 등)는 건드리지 않고 false를 돌려준다.
  handle(event: KeyboardEvent): boolean {
    const action = this.actions.get(comboOf(event))
    if (!action) return false
    event.preventDefault()
    action()
    return true
  }
}

// 이벤트의 키 이름. 글자는 e.code로 "S", 숫자는 "1", 나머지는 e.key("Enter", "Escape", "F5" …).
function keyName(event: KeyboardEvent): string {
  const letter = /^Key([A-Z])$/.exec(event.code)
  if (letter) return letter[1]
  const digit = /^Digit([0-9])$/.exec(event.code)
  if (digit) return digit[1]
  if (MODIFIER_KEYS.has(event.key) || event.key === 'Dead' || event.key === 'Unidentified') return ''
  if (event.key === ' ') return 'Space'
  return event.key.length === 1 ? event.key.toUpperCase() : event.key
}
