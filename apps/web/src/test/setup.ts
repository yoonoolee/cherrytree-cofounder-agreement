import '@testing-library/jest-dom/vitest';

// jsdom lays nothing out, so it has no scrolling; tests that care spy on it.
Element.prototype.scrollIntoView ??= () => {};

// The URL tags index.html ships with; usePageMeta rewrites them per page.
beforeEach(() => {
  document.head.innerHTML = `
    <link rel="canonical" href="https://cherrytree.app/" />
    <meta property="og:url" content="https://cherrytree.app/" />
    <meta property="twitter:url" content="https://cherrytree.app/" />
  `;
});
