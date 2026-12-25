(function () {
  'use strict';

  var root = document.documentElement;
  var body = document.body;
  var themeToggle = document.querySelector('[data-theme-toggle]');

  function currentTheme() {
    return root.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  }

  function applyTheme(mode) {
    if (mode === 'light') {
      root.setAttribute('data-theme', 'light');
    } else {
      root.removeAttribute('data-theme');
    }
    if (themeToggle) {
      themeToggle.setAttribute('aria-label', mode === 'light' ? 'Switch to dark theme' : 'Switch to light theme');
    }
  }

  applyTheme(currentTheme());

  if (themeToggle) {
    themeToggle.addEventListener('click', function () {
      var next = currentTheme() === 'light' ? 'dark' : 'light';
      applyTheme(next);
      try {
        localStorage.setItem('vedo-theme', next);
      } catch (error) {
        // Storage is optional; the theme still changes for this page view.
      }
    });
  }

  var menuButton = document.querySelector('[data-docs-menu]');
  var overlay = document.querySelector('[data-docs-overlay]');

  function setMenu(open) {
    body.classList.toggle('docs-sidebar-open', open);
    if (menuButton) menuButton.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (overlay) overlay.hidden = !open;
    if (open) {
      var firstLink = document.querySelector('.docs-sidebar a');
      if (firstLink) firstLink.focus();
    }
  }

  if (menuButton) {
    menuButton.addEventListener('click', function () {
      setMenu(!body.classList.contains('docs-sidebar-open'));
    });
  }
  if (overlay) {
    overlay.addEventListener('click', function () {
      setMenu(false);
    });
  }
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && body.classList.contains('docs-sidebar-open')) {
      setMenu(false);
      if (menuButton) menuButton.focus();
    }
  });

  var pagePath = window.location.pathname;
  document.querySelectorAll('.docs-nav-link').forEach(function (link) {
    var target = new URL(link.getAttribute('href'), window.location.href);
    if (target.pathname === pagePath) {
      link.classList.add('is-active');
      link.setAttribute('aria-current', 'page');
    }
  });

  var currentComponent = body.getAttribute('data-component');
  document.querySelectorAll('.docs-guide-link').forEach(function (link) {
    if (link.getAttribute('data-guide') === currentComponent) {
      link.classList.add('is-active');
    }
    link.addEventListener('click', function () {
      if (window.matchMedia && window.matchMedia('(max-width: 960px)').matches) setMenu(false);
    });
  });

  document.querySelectorAll('.docs-nav-link').forEach(function (link) {
    link.addEventListener('click', function () {
      if (window.matchMedia && window.matchMedia('(max-width: 960px)').matches) setMenu(false);
    });
  });
})();
