import { cleanup, fireEvent, render } from '@testing-library/react';
import { Link, MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearScrollNav } from '../config/scrollNav';
import { RouteEffects } from './RouteEffects';

describe('RouteEffects', () => {
  const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
  const originalMatchMedia = window.matchMedia;
  let scrolledElements: HTMLElement[];

  beforeEach(() => {
    clearScrollNav();
    scrolledElements = [];
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      scrolledElements.push(this);
    };
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
  });

  afterEach(() => {
    cleanup();
    clearScrollNav();
    HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
    window.matchMedia = originalMatchMedia;
    vi.restoreAllMocks();
  });

  it('scrolls to a hash target inside the active route block on initial load', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/rules/#rule-chat-01']}>
        <RouteEffects />
        <section id="page-rules">
          <div id="rule-chat-01">chat rule 01</div>
          <div id="rule-vc-01">vc rule 01</div>
        </section>
      </MemoryRouter>,
    );

    const rulesBlock = container.querySelector<HTMLElement>('#page-rules');
    const ruleChat = container.querySelector<HTMLElement>('#rule-chat-01');
    expect(rulesBlock).not.toBeNull();
    expect(ruleChat).not.toBeNull();
    expect(scrolledElements).toEqual([ruleChat]);
    expect(scrolledElements).not.toContain(rulesBlock);
  });

  it('scrolls cleanly when navigating between hashes within /rules', () => {
    const { container, getByRole } = render(
      <MemoryRouter initialEntries={['/rules/#rule-chat-01']}>
        <RouteEffects />
        <nav>
          <Link to="/rules/#rule-vc-01">jump to vc rule</Link>
        </nav>
        <section id="page-rules">
          <div id="rule-chat-01">chat rule 01</div>
          <div id="rule-vc-01">vc rule 01</div>
        </section>
      </MemoryRouter>,
    );

    const rulesBlock = container.querySelector<HTMLElement>('#page-rules');
    const ruleChat = container.querySelector<HTMLElement>('#rule-chat-01');
    const ruleVc = container.querySelector<HTMLElement>('#rule-vc-01');
    expect(scrolledElements).toEqual([ruleChat]);

    fireEvent.click(getByRole('link', { name: 'jump to vc rule' }));

    expect(scrolledElements).toEqual([ruleChat, ruleVc]);
    expect(scrolledElements).not.toContain(rulesBlock);
    expect(rulesBlock?.classList.contains('page-block-enter')).toBe(false);
  });
});
