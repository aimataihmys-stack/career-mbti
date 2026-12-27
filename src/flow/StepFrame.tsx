import type { JSX, ReactNode } from 'react';
import { Button } from '@astryxdesign/core/Button';

export interface StepAction {
  label: string;
  onClick: () => void;
  isDisabled?: boolean;
  isLoading?: boolean;
}

export interface StepFrameProps {
  title: string;
  description?: string;
  /** 화면 아래 고정되는 큰 버튼 하나 */
  primary?: StepAction;
  /** 건너뛰기처럼 덜 중요한 행동 */
  secondary?: StepAction;
  /** 아래 버튼이 꺼져 있을 때 색만으로 구분하지 않고 이유를 한 줄로 안내한다. */
  disabledHint?: string;
  /** 아래 버튼이 켜져 있을 때 위에 한 줄 상태를 표시한다(예: 고른 직업). */
  footStatus?: string;
  children: ReactNode;
}

/** 모든 단계가 같은 자리(제목, 내용, 아래 버튼)를 쓰게 하는 틀. */
export function StepFrame({
  title,
  description,
  primary,
  secondary,
  disabledHint,
  footStatus,
  children,
}: StepFrameProps): JSX.Element {
  const showHint = Boolean(
    disabledHint && (primary?.isDisabled || secondary?.isDisabled),
  );
  const showStatus = !showHint && Boolean(footStatus);
  const hasBothActions = Boolean(primary && secondary);

  return (
    <section className="step-frame">
      {title || description ? (
        <header className="step-frame__head">
          {title ? (
            <h1 className="step-frame__title" tabIndex={-1} data-step-heading="true">
              {title}
            </h1>
          ) : null}
          {description ? <p className="step-frame__desc">{description}</p> : null}
        </header>
      ) : null}
      <div className="step-frame__body">
        <div className="step-frame__body-inner">{children}</div>
      </div>
      {primary || secondary ? (
        <footer className="step-frame__foot">
          {showHint ? (
            <p className="step-frame__hint" role="status" aria-live="polite">
              {disabledHint}
            </p>
          ) : null}
          {showStatus ? (
            <p className="step-frame__status" role="status" aria-live="polite">
              {footStatus}
            </p>
          ) : null}
          <div
            className={
              hasBothActions
                ? 'step-frame__foot-inner step-frame__foot-inner--dual'
                : 'step-frame__foot-inner'
            }
          >
            {secondary ? (
              <div className="step-frame__action-secondary">
                <Button
                  variant="secondary"
                  size="md"
                  width="100%"
                  label={secondary.label}
                  isDisabled={secondary.isDisabled}
                  isLoading={secondary.isLoading}
                  onClick={secondary.onClick}
                />
              </div>
            ) : null}
            {primary ? (
              <div className="step-frame__action-primary">
                <Button
                  variant="primary"
                  size="md"
                  width="100%"
                  label={primary.label}
                  isDisabled={primary.isDisabled}
                  isLoading={primary.isLoading}
                  onClick={primary.onClick}
                />
              </div>
            ) : null}
          </div>
        </footer>
      ) : null}
    </section>
  );
}
