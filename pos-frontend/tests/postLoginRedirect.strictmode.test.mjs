import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { resolvePostLoginRedirect, usePostLoginRedirect } from '../src/utils/postLoginRedirect.js';

/**
 * Minimal DOM + sessionStorage harness untuk menjalankan React 19 createRoot
 * di bawah <React.StrictMode> (mode development) secara nyata di Node.
 */
function createMinimalDom() {
  class FakeNode {
    constructor(nodeType, nodeName) {
      this.nodeType = nodeType;
      this.nodeName = nodeName;
      this.childNodes = [];
      this.parentNode = null;
      this.ownerDocument = null;
    }
    get firstChild() {
      return this.childNodes[0] ?? null;
    }
    get nextSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.childNodes.indexOf(this);
      return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
    }
    appendChild(child) {
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      this.childNodes.push(child);
      return child;
    }
    insertBefore(child, ref) {
      if (!ref) return this.appendChild(child);
      if (child.parentNode) child.parentNode.removeChild(child);
      const idx = this.childNodes.indexOf(ref);
      child.parentNode = this;
      if (idx === -1) this.childNodes.push(child);
      else this.childNodes.splice(idx, 0, child);
      return child;
    }
    removeChild(child) {
      const idx = this.childNodes.indexOf(child);
      if (idx !== -1) this.childNodes.splice(idx, 1);
      child.parentNode = null;
      return child;
    }
    get textContent() {
      if (this.nodeType === 3) return this.nodeValue;
      return this.childNodes.map((c) => c.textContent).join('');
    }
    set textContent(val) {
      this.childNodes = [];
      if (val !== '' && val != null) {
        const t = new FakeText(String(val), this.ownerDocument);
        this.appendChild(t);
      }
    }
  }

  class FakeText extends FakeNode {
    constructor(text, doc) {
      super(3, '#text');
      this.nodeValue = String(text);
      this.ownerDocument = doc;
    }
  }

  class FakeElement extends FakeNode {
    constructor(tagName, doc) {
      super(1, tagName.toUpperCase());
      this.tagName = tagName.toUpperCase();
      this.ownerDocument = doc;
      this.namespaceURI = 'http://www.w3.org/1999/xhtml';
      this.attributes = new Map();
      this.style = {};
    }
    setAttribute(k, v) {
      this.attributes.set(k, String(v));
    }
    removeAttribute(k) {
      this.attributes.delete(k);
    }
    getAttribute(k) {
      return this.attributes.get(k) ?? null;
    }
    addEventListener() {}
    removeEventListener() {}
  }

  const fakeWindow = {
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return true;
    },
    navigator: { userAgent: 'node' },
    HTMLElement: FakeElement,
    HTMLIFrameElement: class HTMLIFrameElement {},
    Node: FakeNode,
  };

  const doc = {
    nodeType: 9,
    nodeName: '#document',
    defaultView: fakeWindow,
    createElement(tag) {
      return new FakeElement(tag, doc);
    },
    createElementNS(_ns, tag) {
      return new FakeElement(tag, doc);
    },
    createTextNode(text) {
      return new FakeText(text, doc);
    },
    createComment(text) {
      const n = new FakeNode(8, '#comment');
      n.nodeValue = String(text);
      n.ownerDocument = doc;
      return n;
    },
    addEventListener() {},
    removeEventListener() {},
  };
  doc.documentElement = new FakeElement('html', doc);
  doc.body = new FakeElement('body', doc);
  doc.documentElement.appendChild(doc.body);
  fakeWindow.document = doc;

  return { window: fakeWindow, document: doc };
}

function createFakeSessionStorage() {
  const store = new Map();
  return {
    getItem(k) {
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      store.set(k, String(v));
    },
    removeItem(k) {
      store.delete(k);
    },
    clear() {
      store.clear();
    },
  };
}

test('usePostLoginRedirect preserves redirect target under React.StrictMode double-render and cleans sessionStorage in useEffect', async () => {
  const { window, document } = createMinimalDom();
  const storage = createFakeSessionStorage();
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.window = window;
  globalThis.document = document;
  globalThis.HTMLElement = window.HTMLElement;
  globalThis.HTMLIFrameElement = class HTMLIFrameElement {};
  globalThis.Node = window.Node;
  globalThis.sessionStorage = storage;

  // 1. Skenario A: mount awal saat user sudah login & post_login_redirect tersimpan di sessionStorage
  storage.setItem('post_login_redirect', '/superadmin/payouts');
  let renderCount = 0;
  let lastTarget = null;

  function Harness({ user, loading = false }) {
    renderCount += 1;
    const target = usePostLoginRedirect({
      user,
      loading,
      isDeveloper: false,
      isSuperadmin: Boolean(user),
      defaultLanding: '/superadmin/dashboard',
    });
    lastTarget = target;
    return React.createElement('div', { 'data-target': target }, target);
  }

  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(
      React.createElement(
        React.StrictMode,
        null,
        React.createElement(Harness, { user: { id: 10, role: 'Superadmin' }, loading: false })
      )
    );
  });

  // Bukti StrictMode benar-benar melakukan double-render (>= 2)
  assert.ok(renderCount >= 2, `StrictMode harus memicu double-render (tercatat: ${renderCount})`);
  // Target redirect TIDAK boleh hilang akibat render ganda StrictMode
  assert.equal(lastTarget, '/superadmin/payouts');
  assert.equal(container.textContent, '/superadmin/payouts');
  // sessionStorage sudah dibersihkan di useEffect setelah commit
  assert.equal(storage.getItem('post_login_redirect'), null);

  await act(async () => {
    root.unmount();
  });

  // 2. Skenario B: mount di /login (user=null), lalu user login (user={id: 11}) -> redirect tetap terbaca & terhapus di useEffect
  storage.setItem('post_login_redirect', '/superadmin/reports/sales');
  renderCount = 0;
  lastTarget = null;
  const container2 = document.createElement('div');
  document.body.appendChild(container2);
  const root2 = createRoot(container2);

  await act(async () => {
    root2.render(
      React.createElement(
        React.StrictMode,
        null,
        React.createElement(Harness, { user: null, loading: false })
      )
    );
  });

  // Saat belum login, sessionStorage TIDAK boleh terhapus
  assert.equal(storage.getItem('post_login_redirect'), '/superadmin/reports/sales');
  assert.equal(lastTarget, '/superadmin/dashboard');

  await act(async () => {
    root2.render(
      React.createElement(
        React.StrictMode,
        null,
        React.createElement(Harness, { user: { id: 11, role: 'Superadmin' }, loading: false })
      )
    );
  });

  assert.equal(lastTarget, '/superadmin/reports/sales');
  assert.equal(container2.textContent, '/superadmin/reports/sales');
  assert.equal(storage.getItem('post_login_redirect'), null);

  // Re-render tambahan saat user masih sama (mis. context lain update) tetap mempertahankan target
  await act(async () => {
    root2.render(
      React.createElement(
        React.StrictMode,
        null,
        React.createElement(Harness, { user: { id: 11, role: 'Superadmin' }, loading: false })
      )
    );
  });
  assert.equal(lastTarget, '/superadmin/reports/sales');

  await act(async () => {
    root2.unmount();
  });
});

test('resolvePostLoginRedirect enforces role isolation and blocks open redirects', () => {
  assert.equal(resolvePostLoginRedirect('/superadmin/payouts', false, true, '/superadmin/dashboard'), '/superadmin/payouts');
  assert.equal(resolvePostLoginRedirect('/superadmin/developer-portal', false, true, '/superadmin/dashboard'), '/superadmin/dashboard');
  assert.equal(resolvePostLoginRedirect('/superadmin/developer-portal', true, false, '/superadmin/developer-portal'), '/superadmin/developer-portal');
  assert.equal(resolvePostLoginRedirect('/superadmin/payouts', true, false, '/superadmin/developer-portal'), '/superadmin/developer-portal');
  assert.equal(resolvePostLoginRedirect('/cashier/returns', false, false, '/cashier'), '/cashier/returns');
  assert.equal(resolvePostLoginRedirect('//evil.example/phish', false, true, '/superadmin/dashboard'), '/superadmin/dashboard');
  assert.equal(resolvePostLoginRedirect('/login', false, true, '/superadmin/dashboard'), '/superadmin/dashboard');
});
