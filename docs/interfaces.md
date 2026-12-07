# 문법 검사 · 검색 · Undo · 단축키 메서드 목록 (이재성)

설계서 3.3~3.4를 코드 이름으로 옮긴 초안이다. 11/15 주간 점검에서 확정하고, 바뀐 점은 `docs/decisions.md`에 남긴다.
타입(`Token`, `BracketInfo`, `SyntaxIssue`, `SyntaxReport`, `Match`, `Snapshot`)은 `src/types.ts`에 있다.

## 파일 위치

| 파일 | 내용 | 시작 |
|---|---|---|
| `src/components/HighlightLayer.tsx` | 색 표시 층 | 11/17 |
| `src/logic/Tokenizer.ts` | 토큰화 | 11/19 |
| `src/logic/SyntaxChecker.ts` | 괄호 짝 맞추기, 오류 | 11/23 |
| `src/logic/SearchEngine.ts` | 검색, 다음·이전, 모두 바꾸기 | 11/27 |
| `src/components/FindReplacePanel.tsx` | 검색·바꾸기 창 (그리기와 키 처리) | 11/28 |
| `src/hooks/useSearch.ts` | 검색 창 상태와 동작, App 연결 | 11/28 |
| `src/logic/ShortcutManager.ts` | 단축키 | 11/29 |
| `src/logic/HistoryManager.ts` | Undo/Redo | 12/1 |

단위 테스트는 같은 폴더에 `Tokenizer.test.ts`처럼 둔다.

## Tokenizer

```ts
class Tokenizer {
  // C 코드를 앞에서부터 한 번 읽어 토큰 목록을 만든다. O(n)
  // 토큰을 순서대로 이어 붙이면 원문과 같다(빈틈·겹침 없음).
  tokenize(code: string): Token[]
}
```

- 11/30 2단계까지 끝났다. 설계서 3.4 토큰화 표의 규칙을 모두 쓴다: 주석, 문자열, 문자, 전처리기(줄 앞에 공백만 있을 때 `#`과 지시어 단어), keyword(C 키워드 32개, `C_KEYWORDS`로 내보냄)·identifier(영문자·_로 시작), number(숫자로 시작), 괄호, 공백, 그 밖의 글자는 한 글자씩 symbol(한글 포함).
- 색: keyword 파랑 `tok-keyword`, number 청록 `tok-number`, preprocessor 보라 `tok-preprocessor`, 주석 초록, 문자열·문자 주황. identifier와 symbol은 기본 글자색.

## SyntaxChecker

```ts
class SyntaxChecker {
  constructor(tokenizer?: Tokenizer)

  // 토큰화 → 스택으로 괄호 짝 맞추기 → 오류 목록. O(n)
  check(code: string): SyntaxReport

  // 마지막 check() 결과에서 offset 위치 괄호의 짝 위치. 괄호가 아니거나 짝이 없으면 null
  partnerOf(offset: number): number | null
}

// offset → 줄·열(1부터). SyntaxIssue를 만들 때 쓴다.
function positionOf(code: string, offset: number): { line: number; column: number }
```

`SyntaxIssue`에는 줄·열과 함께 `offset`(0부터 센 글자 위치)도 담는다. 상태바와 줄 번호 옆 빨간 점은 줄·열을, 커서 이동과 색 표시 층은 offset을 쓴다. 괄호 오류는 그 괄호의 위치, 닫히지 않은 주석·문자열은 토큰이 시작하는 위치이다.

오류 문구 (설계서 2.4 "문법 오류 메시지"와 같다. 상태바는 앞에 `N번째 줄 M열: `을 붙인다)

| 경우 | 문구 |
|---|---|
| 짝이 없는 여는 괄호 | `'('의 짝이 되는 ')'가 없습니다.` |
| 스택이 빈 채 닫는 괄호 | `여는 괄호 없이 '}'가 나왔습니다.` |
| 종류가 다른 닫는 괄호 | `']'가 앞의 '('와 짝이 맞지 않습니다.` |
| 닫히지 않은 주석 | `주석(/*)이 닫히지 않았습니다.` |
| 닫히지 않은 문자열·문자 | `문자열(")이 닫히지 않았습니다.` / `문자(')가 닫히지 않았습니다.` |

닫는 괄호의 종류가 스택 맨 위와 다를 때: 스택 안쪽에 같은 종류의 여는 괄호가 있으면 그 위의 여는 괄호들을 "짝 없음"으로 꺼내고 짝을 맞춘다. 없으면 닫는 괄호만 "짝이 맞지 않음"이고 스택은 그대로 둔다.

App에서는 `useSyntaxReport(content, extension)` 훅(`src/hooks/useSyntaxReport.ts`)으로 결과를 받는다. C 파일이 아니면 `null`이다.

## SearchEngine

```ts
class SearchEngine {
  // 대소문자 구분, 글자 그대로 비교(indexOf). wholeWord가 참이면 다른 단어의 일부는 건너뛴다.
  // 현재 위치는 cursor 이후 첫 결과로 정한다(없으면 0번).
  search(text: string, query: string, wholeWord: boolean, cursor?: number): Match[]

  readonly matches: Match[]
  readonly currentIndex: number // 결과가 없으면 -1

  next(): Match | null // 마지막 다음은 처음. 결과가 없으면 null
  prev(): Match | null // 처음 이전은 마지막

  // 마지막 search() 결과를 모두 바꾼다. 앞에서부터 조각을 모아 한 번에 합친다. O(n)
  replaceAll(text: string, replacement: string): { text: string; count: number }
}
```

- 현재 위치: `cursor` 위치에서 시작하는 결과도 포함한다. 커서가 단어 맨 앞에 있으면 그 단어가 현재 위치다.
- `replaceAll()`: 마지막 `search()` 뒤에 본문이 바뀌었으면 같은 검색어·단어 단위로 다시 찾은 뒤 바꾼다. 바꾼 뒤에는 위치가 모두 달라지므로 결과를 비운다(`matches`는 빈 배열, `currentIndex`는 -1). 검색 창은 바뀐 본문으로 다시 `search()`한다.
- `isWordChar(c)`, `isWholeWord(text, i, query)`도 내보낸다. 단어 글자는 영문자·숫자·`_`이고 한글은 아니다.

선택 영역을 옮기고 그 줄까지 스크롤하는 일은 Editor(김민서)가 한다.

## 검색·바꾸기 창 (useSearch, FindReplacePanel)

App은 `useSearch({ content, cursor, editorRef, onReplace })`를 부르고 결과를 넘기기만 한다.

```ts
const search = useSearch({ content: activeFile?.content ?? '', cursor, editorRef, onReplace: handleChange })
// Ctrl+F → search.show()
{search.open && <FindReplacePanel {...search.panelProps} />}
<Editor matches={search.matches} currentMatch={search.current} ... />
```

- 찾기 칸에 입력하면 바로 찾는다. 본문, 검색어, 단어 단위, 커서 중 하나가 바뀌면 다시 찾는다(검색 창이 열려 있을 때만).
- 현재 위치는 따로 저장하지 않고 커서 뒤의 첫 결과로 정한다. 다음·이전은 `editorRef.current.selectRange(start, end, { focus: false })`로 그 결과를 선택하고, 커서가 옮겨지면 현재 위치도 따라 바뀐다. 포커스는 찾기 칸에 남아 Enter를 계속 누를 수 있다.
- 찾기 칸에서 Enter 다음, Shift+Enter 이전, Esc 닫기. 닫으면 배경을 지우고 편집 영역에 포커스를 돌려준다.
- 결과가 없으면 "결과 없음", 이전·다음·모두 바꾸기 비활성. 검색어가 비어 있으면 개수를 표시하지 않는다.
- 모두 바꾸기는 `onReplace(바뀐 본문)`을 부르고 창에 "n개를 바꿨습니다"를 표시한다. 12/2~12/3 Undo 연결 때 이 직전 상태를 기록한다.
- 배경: 찾은 곳 `search-match`(노랑), 현재 위치 `search-current`(주황). C 파일이 아니어도 그린다.

## HistoryManager

파일마다 하나씩 만든다. App이 `Map<파일 id, HistoryManager>`로 보관하고 탭을 닫으면 지운다.

```ts
class HistoryManager {
  static readonly MAX_COUNT = 100
  static readonly MAX_BYTES = 10 * 1024 * 1024 // content.length × 2바이트로 계산

  record(before: Snapshot): void // undo 스택에 넣고 redo 스택을 비운다
  undo(current: Snapshot): Snapshot | null // 돌려받은 상태를 화면에 적용한다
  redo(current: Snapshot): Snapshot | null
  clear(): void

  readonly canUndo: boolean
  readonly canRedo: boolean
}
```

- 12/1 구현했다. 100개는 undo 스택 개수, 10MB는 두 스택에 든 기록의 합계이다. 넘으면 가장 오래된 undo 기록부터 버린다.
- `undo`·`redo`가 null을 돌려줄 때(기록 없음)는 넘겨준 지금 상태를 기록하지 않는다.
- 크기 계산 함수 `sizeOf(snapshot)`도 내보낸다(내용 글자 수 × 2).

입력 묶기(0.5초), 붙여넣기·잘라내기·모두 바꾸기 직전 기록, 한글 조합 중 건너뛰기는 Editor에 연결할 때(12/2~12/3) 함께 처리한다.

## Undo 연결 (useUndo, UndoController) — 12/7

- `UndoController`(src/logic): 파일 id별 HistoryManager, 0.5초 입력 묶기, 한글 조합 중 건너뛰기, 붙여넣기·잘라내기·모두 바꾸기 직전 바로 기록, 되돌리기 전 기다리던 입력 먼저 기록, 닫힌 탭 기록 지우기.
- `useUndo`(src/hooks): App이 부르는 훅. `onBeforeEdit`, `onComposingChange`는 Editor에, `undo`, `redo`는 Ctrl+Z·Y에, `recordNow`는 모두 바꾸기 직전에 넘긴다.
- Editor에 더한 것: `onBeforeEdit(before, kind)`, `onComposingChange(composing)` props와 `EditorHandle.selection()`. 내용이 바뀌기 직전 상태는 브라우저의 `beforeinput` 이벤트로 알린다(Tab 4칸은 직접 알림).
- 검색 창 입력 칸에서 누른 Ctrl+Z·Y는 본문을 되돌리지 않는다. 대화상자가 열려 있으면 단축키를 처리하지 않는다(기존과 같음).

## ShortcutManager

```ts
class ShortcutManager {
  register(combo: string, action: () => void): void // combo 예: "Ctrl+S", "Ctrl+Y"
  unregister(combo: string): void

  // 등록된 조합이면 preventDefault() 후 실행하고 true를 돌려준다.
  handle(event: KeyboardEvent): boolean
}

// 키 이벤트 → "Ctrl+S". metaKey(Cmd)도 Ctrl로 본다.
// 한글 입력 상태에서는 e.key가 "ㄴ"이 되므로 글자는 e.code("KeyS")로 판단한다.
function comboOf(event: KeyboardEvent): string
```

조합 문자열은 `Ctrl` → `Shift` → `Alt` → 키 순서로 쓰고, 영문 키는 대문자로 쓴다.
`register`와 `unregister`는 `"cmd+s"`, `"ctrl+S"`처럼 써도 `normalizeCombo()`로 같은 모양(`"Ctrl+S"`)으로 맞춘다. 같은 조합을 다시 등록하면 나중 것으로 바뀐다. 수정 키만 누른 이벤트는 `comboOf()`가 `''`를 돌려주어 아무것도 실행하지 않는다.

App에서 쓰는 예(11/30 김민서 연결):

```ts
const [shortcuts] = useState(() => new ShortcutManager())
useEffect(() => {
  shortcuts.register('Ctrl+F', () => search.show())
  shortcuts.register('Ctrl+S', handleSave)
  shortcuts.register('Ctrl+Shift+Z', () => {}) // 브라우저 기본 다시 실행만 막는다
  // Ctrl+Z, Ctrl+Y는 12/2 Undo 연결 때 등록
  const onKeyDown = (e: KeyboardEvent) => shortcuts.handle(e)
  window.addEventListener('keydown', onKeyDown)
  return () => window.removeEventListener('keydown', onKeyDown)
})
```

등록하는 단축키는 Ctrl+F(검색 창), Ctrl+S(저장), Ctrl+Z(되돌리기), Ctrl+Y(다시 실행) 네 개다. macOS에서는 같은 글자에 Cmd를 눌러도 같게 동작한다. Ctrl+Shift+Z(macOS에서는 Cmd+Shift+Z)는 다시 실행으로 쓰지 않지만, 브라우저 기본 동작만 막는 빈 동작으로 등록한다. 막지 않으면 브라우저가 textarea에서 자체 다시 실행을 해서 HistoryManager 기록과 본문이 어긋난다(설계서 3.4의 "브라우저 기본 되돌리기는 막는다").

## HighlightLayer props

```ts
interface HighlightLayerProps {
  code: string
  report: SyntaxReport | null // C 파일(.c, .h)이 아니면 null → 색 없이 본문만 그린다
  matches: Match[] // 찾은 곳: 노랑 배경
  currentMatch: number // 현재 위치: 주황 배경. 없으면 -1
  cursor: number // textarea의 selectionStart. 커서 옆 괄호와 짝에 테두리
  ref?: Ref<HTMLPreElement> // Editor가 scrollTop·scrollLeft를 맞출 때 쓴다
}
```

괄호 클래스(`HighlightLayer.css`): 짝이 있으면 `br-0`~`br-2`(depth % 3, 금색·자주·하늘, 굵게), 짝이 없으면 `br-error`(빨간 글자, 물결 밑줄), 커서 옆 괄호와 그 짝은 `br-active`(outline 테두리)를 더한다. 커서 앞 글자를 먼저 보고, 짝 있는 괄호가 아니면 뒤 글자를 본다. 짝은 `useSyntaxReport`의 검사기에서 `partnerOf()`로 찾는다.

## 김민서에게 필요한 것

| 언제 | 무엇 |
|---|---|
| 11/18 | Editor가 HighlightLayer를 textarea 뒤에 겹치고, 커서 위치(offset)와 스크롤 값을 넘겨 줌 |
| 11/25 | App이 `useSyntaxReport()`로 받은 `report.issues`로 상태바 문구와 줄 번호 옆 빨간 점을 그림 (11/26 기준 아직 없음: 상태바는 "문법 검사: 대기 중") |
| 11/28 | Editor에 "start~end를 선택하고 그 줄까지 스크롤" 메서드 (끝남: `EditorHandle.selectRange`, `feat/file-manager`) |
| 11/30 | App의 keydown 처리를 `ShortcutManager.handle()`로 바꿈 |
| 12/2 | Editor 입력 처리에 HistoryManager 연결(함께) |
| 12/3 | 파일 삭제·예외 처리 PR (12/4 조립에서 합치기 위해) |

## 설계서와 달라진 점

| 날짜 | 내용 | 이유 |
|---|---|---|
| 11/22 | `SyntaxIssue`에 `offset` 추가 | 커서 이동과 색 표시 층은 offset을 쓰므로, 줄·열에서 다시 계산하지 않도록 함께 담는다 |
| 11/25 | 닫는 괄호 종류가 스택 맨 위와 달라도, 안쪽에 같은 종류가 있으면 그 위의 여는 괄호를 짝 없음으로 꺼내고 짝을 맞춘다 | 설계서 의사코드대로면 함수 안에서 `)` 하나만 빠져도 함수의 `{`와 `}`까지 오류가 되어 3개로 번진다. 대체 시나리오 3처럼 빠진 괄호 하나만 오류가 되게 한다. U-07~U-12 결과는 같다 |

## 결정한 것

| 날짜 | 내용 |
|---|---|
| 11/22 | 다시 실행 단축키는 Windows 방식인 Ctrl+Y만 쓴다. macOS 방식인 Cmd+Shift+Z는 다시 실행으로 쓰지 않고 브라우저 기본 동작만 막는다. macOS에서는 FR-23대로 Cmd를 Ctrl로 보므로 Cmd+Y가 다시 실행이다 |
| 11/22 | 로직 클래스(Tokenizer, SyntaxChecker, SearchEngine, HistoryManager, ShortcutManager)는 `src/logic/`에 둔다 |
