import './globals.css';
import { StrictMode, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import { InternationalizationProvider } from '@astryxdesign/core/i18n';
import koKR from '@astryxdesign/core/locales/ko-KR.generated.js';
import { Theme } from '@astryxdesign/core/theme';
import { krdsStudentTheme } from './theme/krdsStudentTheme';

const appModules = import.meta.glob<{ default: ComponentType }>('./App.tsx', {
  eager: true,
});
const App = appModules['./App.tsx']?.default;

const KOREAN_MESSAGES = {
  'ko-KR': {
    ...koKR,
    '@astryx.field.optional': '선택',
    '@astryx.field.required': '필수',
  },
};

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <InternationalizationProvider locale="ko-KR" messages={KOREAN_MESSAGES}>
        <Theme theme={krdsStudentTheme} mode="light">
          {App ? <App /> : null}
        </Theme>
      </InternationalizationProvider>
    </StrictMode>,
  );
}
