import type { BracketInfo, Match, Token, TokenType } from '../types'

// 색 표시 층이 그릴 조각 하나. className이 null이면 색 없이 그린다.
export interface Segment {
  text: string
  className: string | null
}

// 토큰 종류 → CSS 클래스 (설계서 3.2 출력). 여기에 없는 종류(identifier, symbol, space)는 기본 글자색으로 그린다.
const CLASS_OF: Partial<Record<TokenType, string>> = {
  keyword: 'tok-keyword',
  number: 'tok-number',
  preprocessor: 'tok-preprocessor',
  comment: 'tok-comment',
  string: 'tok-string',
  char: 'tok-string',
}

// 괄호 하나의 클래스. 짝이 있으면 깊이에 따라 3가지 색을 번갈아 쓰고(br-0~br-2),
// 짝이 없으면 빨간 글자와 물결 밑줄(br-error)이다(FR-15, FR-17).
// 커서 옆 괄호와 그 짝(active)에는 테두리(br-active)를 더한다.
function bracketClass(info: BracketInfo, active: readonly number[]) {
  if (info.partner === null) return 'br-error'
  const color = `br-${info.depth % 3}`
  return active.includes(info.offset) ? `${color} br-active` : color
}

// 토큰 목록을 색 조각으로 바꾼다. 색이 같은 이웃 토큰은 한 조각으로 합쳐 span 수를 줄인다.
// 괄호는 이웃과 색이 같아도 하나씩 따로 둔다. 테두리가 괄호 한 글자에만 그려지게 하기 위해서다.
// brackets는 SyntaxReport.brackets(토큰 순서와 같다), active는 테두리를 그릴 괄호 위치이다.
// 토큰이 본문을 빈틈없이 덮지 않으면(본문과 토큰이 어긋난 경우) 색 없이 본문 전체를 한 조각으로 돌려준다.
export function segmentsOf(
  code: string,
  tokens: Token[],
  brackets: BracketInfo[] = [],
  active: readonly number[] = [],
): Segment[] {
  if (!coversAll(code, tokens)) return code ? [{ text: code, className: null }] : []

  const segments: Segment[] = []
  let start = 0
  let current: string | null = null
  let lastWasBracket = false
  let b = 0 // brackets에서 다음에 볼 위치. 토큰과 같은 순서라 앞으로만 간다

  for (const token of tokens) {
    let className = CLASS_OF[token.type] ?? null
    let isBracket = false // 검사 결과가 있는 괄호인지. 없으면 기호처럼 이웃과 합친다
    if (token.type === 'bracket') {
      while (b < brackets.length && brackets[b].offset < token.start) b++
      if (brackets[b]?.offset === token.start) {
        className = bracketClass(brackets[b], active)
        isBracket = true
      }
    }

    if (token.start > start && (isBracket || lastWasBracket || className !== current)) {
      segments.push({ text: code.slice(start, token.start), className: current })
      start = token.start
    }
    current = className
    lastWasBracket = isBracket
  }
  if (start < code.length) segments.push({ text: code.slice(start), className: current })

  return segments
}

function coversAll(code: string, tokens: Token[]) {
  let pos = 0
  for (const t of tokens) {
    if (t.start !== pos || t.end <= t.start) return false
    pos = t.end
  }
  return pos === code.length
}

// 검색 결과 배경을 조각에 더한다. 찾은 곳은 search-match(노랑), 현재 위치는 search-current(주황)이다(FR-20).
// 찾은 곳은 토큰 경계와 상관없이 놓이므로(예: a(b는 기호와 괄호에 걸친다) 그 경계에서 조각을 더 자른다.
// matches는 앞에서부터 겹치지 않게 정렬되어 있다(SearchEngine.search). O(조각 수 + 결과 수)
export function withMatches(segments: Segment[], matches: readonly Match[], current: number): Segment[] {
  if (matches.length === 0) return segments

  const out: Segment[] = []
  let m = 0 // 아직 끝나지 않은 첫 결과
  let pos = 0 // 지금 조각이 시작하는 본문 위치

  for (const segment of segments) {
    const end = pos + segment.text.length
    let at = pos // 이 조각에서 아직 내보내지 않은 첫 위치
    while (at < end) {
      while (m < matches.length && matches[m].end <= at) m++
      const match = matches[m]
      if (!match || match.start >= end) {
        // 이 조각의 남은 부분에는 결과가 없다
        out.push({ text: segment.text.slice(at - pos), className: segment.className })
        break
      }
      if (match.start > at) {
        // 결과 앞의 글자
        out.push({ text: segment.text.slice(at - pos, match.start - pos), className: segment.className })
        at = match.start
      }
      // 결과 안의 글자. 결과가 조각 밖으로 이어지면 조각 끝에서 자른다.
      const stop = Math.min(match.end, end)
      const background = m === current ? 'search-current' : 'search-match'
      out.push({
        text: segment.text.slice(at - pos, stop - pos),
        className: segment.className ? `${segment.className} ${background}` : background,
      })
      at = stop
    }
    pos = end
  }
  return out
}
