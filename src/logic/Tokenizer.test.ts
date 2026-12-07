import { describe, expect, it } from 'vitest'
import type { Token, TokenType } from '../types'
import { Tokenizer } from './Tokenizer'

const tokenizer = new Tokenizer()

// 토큰을 [종류, 글자, unclosed] 형태로 바꿔 비교하기 쉽게 한다. 공백 토큰은 뺀다.
const view = (code: string) =>
  tokenizer
    .tokenize(code)
    .filter((t) => t.type !== 'space')
    .map((t) => [t.type, code.slice(t.start, t.end), t.unclosed] as const)

const ofType = (code: string, type: TokenType) =>
  tokenizer.tokenize(code).filter((t) => t.type === type)

// 토큰을 순서대로 이어 붙이면 원문과 같아야 한다(빈틈·겹침 없음).
const expectCoversAll = (code: string, tokens: Token[]) => {
  let pos = 0
  for (const t of tokens) {
    expect(t.start).toBe(pos)
    expect(t.end).toBeGreaterThan(t.start)
    pos = t.end
  }
  expect(pos).toBe(code.length)
  expect(tokens.map((t) => code.slice(t.start, t.end)).join('')).toBe(code)
}

describe('Tokenizer 단위 테스트 (설계서 3.5)', () => {
  it('U-01: 한 줄 주석 안의 괄호는 bracket 토큰이 되지 않는다', () => {
    const code = 'int a; // (x'
    const comments = ofType(code, 'comment')
    expect(comments).toHaveLength(1)
    expect(code.slice(comments[0].start, comments[0].end)).toBe('// (x')
    expect(ofType(code, 'bracket')).toHaveLength(0)
  })

  it('U-02: 닫히지 않은 /* 주석은 파일 끝까지이고 unclosed이다', () => {
    const code = '/* a */ b /* c'
    const comments = ofType(code, 'comment')
    expect(comments).toHaveLength(2)
    expect(comments[0]).toMatchObject({ start: 0, end: 7, unclosed: false })
    expect(comments[1]).toMatchObject({ start: 10, end: code.length, unclosed: true })
  })

  it('U-03: 역슬래시 뒤의 따옴표에서는 문자열이 끝나지 않는다', () => {
    const code = 's = "a\\"b(";'
    const strings = ofType(code, 'string')
    expect(strings).toHaveLength(1)
    expect(code.slice(strings[0].start, strings[0].end)).toBe('"a\\"b("')
    expect(strings[0].unclosed).toBe(false)
    expect(ofType(code, 'bracket')).toHaveLength(0)
  })

  it("U-04: 문자 '(' 안의 괄호는 bracket 토큰이 되지 않는다", () => {
    const code = "c = '(';"
    const chars = ofType(code, 'char')
    expect(chars).toHaveLength(1)
    expect(code.slice(chars[0].start, chars[0].end)).toBe("'('")
    expect(ofType(code, 'bracket')).toHaveLength(0)
  })

  it('U-05: 줄 끝까지 닫히지 않은 문자열은 줄 끝에서 끝나고, 다음 줄은 따로 토큰이 된다', () => {
    const code = '"abc\nx'
    expect(view(code)).toEqual([
      ['string', '"abc', true],
      ['identifier', 'x', false],
    ])
  })

  it('U-06: #include는 preprocessor, int는 keyword, x는 identifier, 10은 number (2단계)', () => {
    const code = '#include <stdio.h>\nint x = 10;'
    expect(view(code)).toEqual([
      ['preprocessor', '#include', false],
      ['symbol', '<', false],
      ['identifier', 'stdio', false],
      ['symbol', '.', false],
      ['identifier', 'h', false],
      ['symbol', '>', false],
      ['keyword', 'int', false],
      ['identifier', 'x', false],
      ['symbol', '=', false],
      ['number', '10', false],
      ['symbol', ';', false],
    ])
  })
})

describe('Tokenizer 1단계 규칙', () => {
  it('괄호 6종은 한 글자씩 bracket 토큰이 된다', () => {
    expect(view('({[]})').map(([type, text]) => `${type}:${text}`)).toEqual([
      'bracket:(',
      'bracket:{',
      'bracket:[',
      'bracket:]',
      'bracket:}',
      'bracket:)',
    ])
  })

  it('이어진 공백, 탭, 줄바꿈은 space 토큰 하나로 묶는다', () => {
    const tokens = tokenizer.tokenize('a \t\n  b')
    expect(tokens.map((t) => t.type)).toEqual(['identifier', 'space', 'identifier'])
    expect(tokens[1]).toMatchObject({ start: 1, end: 6 })
  })

  it('한 줄 주석은 줄바꿈을 포함하지 않는다', () => {
    const code = '// a\nb'
    expect(view(code)).toEqual([
      ['comment', '// a', false],
      ['identifier', 'b', false],
    ])
  })

  it('여러 줄 주석은 줄이 바뀌어도 */ 까지 하나의 토큰이다', () => {
    const code = '/* a\n ( b */)'
    expect(view(code)).toEqual([
      ['comment', '/* a\n ( b */', false],
      ['bracket', ')', false],
    ])
  })

  it('/*/ 는 주석이 닫힌 것이 아니다', () => {
    expect(view('/*/ x')).toEqual([['comment', '/*/ x', true]])
  })

  it('문자열 안의 주석 기호는 주석이 아니다', () => {
    expect(view('"// /* x"')).toEqual([['string', '"// /* x"', false]])
  })

  it('주석 안의 따옴표는 문자열을 시작하지 않는다', () => {
    expect(view('/* " */ "a"')).toEqual([
      ['comment', '/* " */', false],
      ['string', '"a"', false],
    ])
  })

  it("문자 '\\'' 처럼 역슬래시로 감싼 따옴표도 처리한다", () => {
    expect(view("'\\''")).toEqual([['char', "'\\''", false]])
  })

  it('역슬래시 두 개 뒤의 따옴표에서는 문자열이 끝난다', () => {
    expect(view('"a\\\\" x')).toEqual([
      ['string', '"a\\\\"', false],
      ['identifier', 'x', false],
    ])
  })

  it('줄 끝의 역슬래시는 문자열을 다음 줄로 잇는다', () => {
    expect(view('"a\\\nb"')).toEqual([['string', '"a\\\nb"', false]])
  })

  it('본문 끝이 역슬래시여도 범위 밖을 읽지 않는다', () => {
    const code = '"abc\\'
    const tokens = tokenizer.tokenize(code)
    expect(tokens).toEqual([{ type: 'string', start: 0, end: code.length, unclosed: true }])
  })

  it('따옴표 하나만 있으면 본문 끝까지 unclosed 문자열이다', () => {
    expect(view('"')).toEqual([['string', '"', true]])
  })

  it('이모지처럼 두 칸짜리 글자는 쪼개지 않는다', () => {
    expect(view('😀')).toEqual([['symbol', '😀', false]])
  })

  it('빈 본문은 토큰이 없다', () => {
    expect(tokenizer.tokenize('')).toEqual([])
  })
})

describe('Tokenizer 2단계 규칙', () => {
  // [종류:글자] 목록. 공백 토큰은 뺀다.
  const kinds = (code: string) => view(code).map(([type, text]) => `${type}:${text}`)

  it('공백 없이 붙여 쓴 count=0;도 count, =, 0, ;로 나눈다', () => {
    expect(kinds('count=0;')).toEqual(['identifier:count', 'symbol:=', 'number:0', 'symbol:;'])
  })

  it('C 키워드 32개는 모두 keyword이다', () => {
    const keywords =
      'auto break case char const continue default do double else enum extern float for goto if ' +
      'int long register return short signed sizeof static struct switch typedef union unsigned void volatile while'
    const tokens = view(keywords)
    expect(tokens).toHaveLength(32)
    expect(tokens.every(([type]) => type === 'keyword')).toBe(true)
  })

  it('키워드와 비슷한 단어, 대문자, C++ 키워드는 identifier이다', () => {
    expect(kinds('integer For INT _if if2 printf main bool class')).toEqual([
      'identifier:integer',
      'identifier:For',
      'identifier:INT',
      'identifier:_if',
      'identifier:if2',
      'identifier:printf',
      'identifier:main',
      'identifier:bool',
      'identifier:class',
    ])
  })

  it('단어는 영문자·숫자·_가 이어지는 동안이다', () => {
    expect(kinds('max_value2+_tmp')).toEqual([
      'identifier:max_value2',
      'symbol:+',
      'identifier:_tmp',
    ])
  })

  it('숫자는 숫자·영문자·.이 이어지는 동안이다 (10, 3.14, 0x1F, 10L, 1.5f)', () => {
    expect(kinds('10 3.14 0x1F 10L 1.5f 0777 10UL')).toEqual([
      'number:10',
      'number:3.14',
      'number:0x1F',
      'number:10L',
      'number:1.5f',
      'number:0777',
      'number:10UL',
    ])
  })

  it('지수 표기의 부호는 숫자에 넣고, 그 밖의 + -는 기호다', () => {
    expect(kinds('1e-5 2.5E+3 0x1p-3 a-1 0xE-1')).toEqual([
      'number:1e-5',
      'number:2.5E+3',
      'number:0x1p-3',
      'identifier:a',
      'symbol:-',
      'number:1',
      'number:0xE', // 16진수의 E는 지수가 아니다
      'symbol:-',
      'number:1',
    ])
  })

  it('숫자로 시작하지 않는 .5와 단어 안의 숫자는 숫자 토큰이 아니다', () => {
    expect(kinds('.5 x1')).toEqual(['symbol:.', 'number:5', 'identifier:x1'])
  })

  it('전처리기는 # 과 바로 뒤 지시어 단어까지이고, 줄의 나머지는 다른 규칙으로 읽는다', () => {
    expect(kinds('#define MAX 100')).toEqual([
      'preprocessor:#define',
      'identifier:MAX',
      'number:100',
    ])
    expect(kinds('#include "my.h"')).toEqual(['preprocessor:#include', 'string:"my.h"'])
  })

  it('줄 앞에 공백·탭만 있으면 # 은 전처리기이다', () => {
    expect(kinds('int a;\n  \t#ifdef X\n#endif')).toEqual([
      'keyword:int',
      'identifier:a',
      'symbol:;',
      'preprocessor:#ifdef',
      'identifier:X',
      'preprocessor:#endif',
    ])
  })

  it('# 과 지시어 사이의 공백도 전처리기에 넣는다', () => {
    expect(kinds('#  define X')).toEqual(['preprocessor:#  define', 'identifier:X'])
  })

  it('줄 중간의 # 은 기호이다', () => {
    expect(kinds('a #b')).toEqual(['identifier:a', 'symbol:#', 'identifier:b'])
    // 설계서대로 줄 앞에 공백만 있을 때만 전처리기로 본다. 앞에 주석이 있으면 기호다
    expect(kinds('/* c */ #define')).toEqual(['comment:/* c */', 'symbol:#', 'identifier:define'])
  })

  it('지시어 단어가 없는 # 은 # 한 글자만 전처리기이다', () => {
    expect(kinds('#\n# 1')).toEqual(['preprocessor:#', 'preprocessor:#', 'number:1'])
  })

  it('주석·문자열 안의 키워드, 숫자, # 은 따로 토큰이 되지 않는다', () => {
    expect(kinds('// int 10 #if\n"for 3 #x"')).toEqual([
      'comment:// int 10 #if',
      'string:"for 3 #x"',
    ])
  })

  it('한글은 단어가 아니므로 한 글자씩 symbol이다', () => {
    expect(kinds('합계=a합')).toEqual([
      'symbol:합',
      'symbol:계',
      'symbol:=',
      'identifier:a',
      'symbol:합',
    ])
  })
})

describe('토큰을 이어 붙이면 원문과 같다', () => {
  const samples = [
    '',
    'int a; // (x',
    '/* a */ b /* c',
    's = "a\\"b(";',
    "c = '(';",
    '"abc\nx',
    '#include <stdio.h>\n\n/* 프로그램 시작 */\nint main(void) {\n\tprintf("Hello, World!\\n");\n\treturn 0;\n}\n',
    'f(a[0]) { s = "}"; } )',
    '\t합계 += i;\t\t/* 탭 */\r\n',
    '"abc\\',
    '😀 "😀" // 😀',
    '#include <stdio.h>\n#  define MAX 0x1p-3\nint x=10;',
    '1e-5+2.5E+3-0xE-1',
    '#\n  #if\na #b',
    'int 1',
  ]

  it.each(samples)('%j', (code) => {
    expectCoversAll(code, tokenizer.tokenize(code))
  })

  it('1,000줄 본문도 빈틈없이 나눈다', () => {
    const line = '\tfor (int i = 0; i < n; i++) { s += "a(b"; } // 주석 (\n'
    const code = line.repeat(1000)
    const tokens = tokenizer.tokenize(code)
    expectCoversAll(code, tokens)
    expect(tokens.filter((t) => t.type === 'comment')).toHaveLength(1000)
  })
})
