import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // 설계서 2.3 개발 환경: 5173 포트를 고정한다. 다른 포트로 뜨면 주소가 바뀌어 localStorage에 저장한 파일이 보이지 않는다.
  server: { port: 5173, strictPort: true },
  test: {
    // HighlightLayer 같은 컴포넌트 테스트에서 DOM을 쓰기 위해 jsdom 환경을 사용한다.
    environment: 'jsdom',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
})
