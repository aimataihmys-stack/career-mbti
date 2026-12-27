import type { JSX, ReactNode } from 'react';
import { Icon } from '@astryxdesign/core/Icon';
import { Link } from '@astryxdesign/core/Link';
import { ChevronLeftIcon } from '@heroicons/react/24/outline';

export interface StandaloneShellProps {
  title: string;
  backLabel: string;
  onBack: () => void;
  actionLabel?: string;
  onAction?: () => void;
  children: ReactNode;
}

/** 흐름 밖의 별도 화면(갤러리, QR 노래 재생 화면)용 최소 상단 바 셸. */
export function StandaloneShell({
  title,
  backLabel,
  onBack,
  actionLabel,
  onAction,
  children,
}: StandaloneShellProps): JSX.Element {
  return (
    <div className="standalone-shell">
      <Link href="#main-content" isStandalone>
        본문 바로가기
      </Link>

      <header className="standalone-topbar">
        <div className="standalone-topbar__inner">
          <button
            type="button"
            className="flow-topbar__back"
            onClick={onBack}
          >
            <Icon icon={ChevronLeftIcon} size="sm" color="inherit" />
            <span>{backLabel}</span>
          </button>

          {title ? <p className="standalone-topbar__title">{title}</p> : null}

          {actionLabel && onAction ? (
            <button
              type="button"
              className="flow-topbar__gallery"
              onClick={onAction}
            >
              {actionLabel}
            </button>
          ) : (
            <span className="flow-topbar__spacer" aria-hidden="true" />
          )}
        </div>
      </header>

      <main id="main-content" className="standalone-main">
        {children}
      </main>
    </div>
  );
}
