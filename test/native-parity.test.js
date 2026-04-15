import { describe, it, expect } from "vitest";
import createTreeWalker from "../src/index.js";

// ---------------------------------------------------------------------------
// Regression test suite: native TreeWalker parity
//
// Every test in this file constructs a DOM tree that contains NO shadow roots,
// then runs the same operation against both `document.createTreeWalker` (the
// native implementation provided by jsdom) and the library's
// `createTreeWalker`.  The results must be identical.
// ---------------------------------------------------------------------------

// ---- helpers --------------------------------------------------------------

/** Collect every node returned by `walker.nextNode()` into an array. */
function collectAll(walker) {
  const nodes = [];
  let node;
  while ((node = walker.nextNode()) !== null) {
    nodes.push(node);
  }
  return nodes;
}

/**
 * Create both a native and a library walker with the same arguments, collect
 * all nodes from each, and return them for comparison.
 */
function collectBoth(root, whatToShow, filter) {
  const args = [root];
  if (whatToShow !== undefined) args.push(whatToShow);
  if (filter !== undefined) args.push(filter);

  const nativeWalker = document.createTreeWalker(...args);
  const libWalker = createTreeWalker(...args);

  return {
    native: collectAll(nativeWalker),
    lib: collectAll(libWalker),
  };
}

/**
 * Build a simple DOM tree:
 *
 *   <div#root>
 *     <p#p1>
 *       "hello"
 *       <span#span1>"world"</span>
 *     </p>
 *     <p#p2>"foo"</p>
 *   </div>
 */
function buildSimpleTree() {
  const root = document.createElement("div");
  root.id = "root";

  const p1 = document.createElement("p");
  p1.id = "p1";
  const text1 = document.createTextNode("hello");
  const span1 = document.createElement("span");
  span1.id = "span1";
  const text2 = document.createTextNode("world");
  span1.appendChild(text2);
  p1.appendChild(text1);
  p1.appendChild(span1);

  const p2 = document.createElement("p");
  p2.id = "p2";
  const text3 = document.createTextNode("foo");
  p2.appendChild(text3);

  root.appendChild(p1);
  root.appendChild(p2);

  return { root, p1, p2, span1, text1, text2, text3 };
}

/**
 * Build a wider/deeper tree for ordering tests:
 *
 *   <div#root>
 *     <div#a>
 *       <span#a1/>
 *       <span#a2/>
 *     </div>
 *     <div#b>
 *       <span#b1>
 *         <em#b1i/>
 *       </span>
 *     </div>
 *     <div#c/>
 *   </div>
 */
function buildWiderTree() {
  const root = document.createElement("div");
  root.id = "root";

  const a = document.createElement("div");
  a.id = "a";
  const a1 = document.createElement("span");
  a1.id = "a1";
  const a2 = document.createElement("span");
  a2.id = "a2";
  a.appendChild(a1);
  a.appendChild(a2);

  const b = document.createElement("div");
  b.id = "b";
  const b1 = document.createElement("span");
  b1.id = "b1";
  const b1i = document.createElement("em");
  b1i.id = "b1i";
  b1.appendChild(b1i);
  b.appendChild(b1);

  const c = document.createElement("div");
  c.id = "c";

  root.appendChild(a);
  root.appendChild(b);
  root.appendChild(c);

  return { root, a, a1, a2, b, b1, b1i, c };
}

/**
 * Build a tree with mixed node types (elements, text, comments):
 *
 *   <div#root>
 *     <p#p1/>
 *     "some text"
 *     <!-- a comment -->
 *     <span#span1/>
 *   </div>
 */
function buildMixedNodeTree() {
  const root = document.createElement("div");
  root.id = "root";

  const p1 = document.createElement("p");
  p1.id = "p1";
  const text = document.createTextNode("some text");
  const comment = document.createComment("a comment");
  const span1 = document.createElement("span");
  span1.id = "span1";

  root.appendChild(p1);
  root.appendChild(text);
  root.appendChild(comment);
  root.appendChild(span1);

  return { root, p1, text, comment, span1 };
}

// ---- tests ----------------------------------------------------------------

describe("native parity – DFS traversal ordering", () => {
  it("visits all nodes in the same depth-first pre-order", () => {
    const { root } = buildSimpleTree();
    const { native, lib } = collectBoth(root);

    expect(lib).toEqual(native);
  });

  it("produces the same order for a wider/deeper tree", () => {
    const { root } = buildWiderTree();
    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ELEMENT);

    expect(lib).toEqual(native);
  });

  it("handles many siblings in the correct order", () => {
    const root = document.createElement("div");
    for (let i = 0; i < 20; i++) {
      const child = document.createElement("span");
      child.id = `s${i}`;
      root.appendChild(child);
    }

    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ELEMENT);
    expect(lib).toEqual(native);
  });

  it("handles a deeply nested chain (100 levels)", () => {
    const root = document.createElement("div");
    let current = root;
    for (let i = 0; i < 100; i++) {
      const child = document.createElement("div");
      current.appendChild(child);
      current = child;
    }

    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ELEMENT);
    expect(lib).toEqual(native);
  });

  it("does not include the root node itself", () => {
    const { root } = buildSimpleTree();

    const nativeWalker = document.createTreeWalker(root);
    const libWalker = createTreeWalker(root);

    expect(collectAll(nativeWalker)).not.toContain(root);
    expect(collectAll(libWalker)).not.toContain(root);
  });

  it("returns null on empty root (no children)", () => {
    const root = document.createElement("div");

    const nativeWalker = document.createTreeWalker(root);
    const libWalker = createTreeWalker(root);

    expect(nativeWalker.nextNode()).toBeNull();
    expect(libWalker.nextNode()).toBeNull();
  });

  it("returns null after exhaustion and stays null on repeated calls", () => {
    const { root } = buildSimpleTree();

    const nativeWalker = document.createTreeWalker(root);
    const libWalker = createTreeWalker(root);

    collectAll(nativeWalker);
    collectAll(libWalker);

    expect(nativeWalker.nextNode()).toBeNull();
    expect(nativeWalker.nextNode()).toBeNull();
    expect(libWalker.nextNode()).toBeNull();
    expect(libWalker.nextNode()).toBeNull();
  });

  it("handles a single child", () => {
    const root = document.createElement("div");
    const child = document.createElement("span");
    root.appendChild(child);

    const { native, lib } = collectBoth(root);
    expect(lib).toEqual(native);
  });
});

describe("native parity – whatToShow filtering", () => {
  it("SHOW_ALL returns all nodes in the same order", () => {
    const { root } = buildSimpleTree();
    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ALL);
    expect(lib).toEqual(native);
  });

  it("SHOW_ELEMENT returns only element nodes", () => {
    const { root } = buildSimpleTree();
    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ELEMENT);
    expect(lib).toEqual(native);
  });

  it("SHOW_TEXT returns only text nodes", () => {
    const { root } = buildSimpleTree();
    const { native, lib } = collectBoth(root, NodeFilter.SHOW_TEXT);
    expect(lib).toEqual(native);
  });

  it("SHOW_COMMENT returns only comment nodes", () => {
    const { root } = buildMixedNodeTree();
    const { native, lib } = collectBoth(root, NodeFilter.SHOW_COMMENT);
    expect(lib).toEqual(native);
  });

  it("combined SHOW_ELEMENT | SHOW_TEXT", () => {
    const { root } = buildMixedNodeTree();
    const { native, lib } = collectBoth(
      root,
      NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
    );
    expect(lib).toEqual(native);
  });

  it("combined SHOW_ELEMENT | SHOW_COMMENT", () => {
    const { root } = buildMixedNodeTree();
    const { native, lib } = collectBoth(
      root,
      NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_COMMENT,
    );
    expect(lib).toEqual(native);
  });

  it("combined SHOW_TEXT | SHOW_COMMENT", () => {
    const { root } = buildMixedNodeTree();
    const { native, lib } = collectBoth(
      root,
      NodeFilter.SHOW_TEXT | NodeFilter.SHOW_COMMENT,
    );
    expect(lib).toEqual(native);
  });

  it("whatToShow = 0 returns nothing", () => {
    const { root } = buildSimpleTree();
    const { native, lib } = collectBoth(root, 0);
    expect(lib).toEqual(native);
    expect(lib).toEqual([]);
  });

  it("explicit undefined whatToShow defaults to SHOW_ALL", () => {
    const { root } = buildSimpleTree();
    // Per Web IDL, an optional parameter with a default value treats explicit
    // `undefined` the same as omitting the argument — the default is used.
    const nativeWalker = document.createTreeWalker(root, undefined);
    const libWalker = createTreeWalker(root, undefined);
    expect(collectAll(libWalker)).toEqual(collectAll(nativeWalker));
    expect(libWalker.whatToShow).toBe(nativeWalker.whatToShow);
  });

  it("explicit null whatToShow is coerced to 0 (show nothing)", () => {
    const { root } = buildSimpleTree();
    const nativeWalker = document.createTreeWalker(root, null);
    const libWalker = createTreeWalker(root, null);
    expect(collectAll(libWalker)).toEqual(collectAll(nativeWalker));
    expect(libWalker.whatToShow).toBe(nativeWalker.whatToShow);
  });

  it("boolean true whatToShow is coerced to 1 (SHOW_ELEMENT)", () => {
    const { root } = buildSimpleTree();
    const nativeWalker = document.createTreeWalker(root, true);
    const libWalker = createTreeWalker(root, true);
    expect(collectAll(libWalker)).toEqual(collectAll(nativeWalker));
    expect(libWalker.whatToShow).toBe(nativeWalker.whatToShow);
  });

  it("string whatToShow is coerced via ToUint32", () => {
    const { root } = buildSimpleTree();
    const nativeWalker = document.createTreeWalker(root, "5");
    const libWalker = createTreeWalker(root, "5");
    expect(collectAll(libWalker)).toEqual(collectAll(nativeWalker));
    expect(libWalker.whatToShow).toBe(nativeWalker.whatToShow);
  });

  it("float whatToShow is truncated to integer", () => {
    const { root } = buildSimpleTree();
    // 1.9 should truncate to 1 (SHOW_ELEMENT)
    const nativeWalker = document.createTreeWalker(root, 1.9);
    const libWalker = createTreeWalker(root, 1.9);
    expect(collectAll(libWalker)).toEqual(collectAll(nativeWalker));
    expect(libWalker.whatToShow).toBe(nativeWalker.whatToShow);
  });

  it("negative whatToShow is converted via ToUint32", () => {
    const { root } = buildSimpleTree();
    // -1 >>> 0 === 0xFFFFFFFF (SHOW_ALL)
    const nativeWalker = document.createTreeWalker(root, -1);
    const libWalker = createTreeWalker(root, -1);
    expect(collectAll(libWalker)).toEqual(collectAll(nativeWalker));
    expect(libWalker.whatToShow).toBe(nativeWalker.whatToShow);
  });

  it("SHOW_ELEMENT still descends through invisible text nodes", () => {
    // Elements nested under text-only-visible parents still appear
    const root = document.createElement("div");
    const p = document.createElement("p");
    const span = document.createElement("span");
    p.appendChild(document.createTextNode("text"));
    p.appendChild(span);
    root.appendChild(p);

    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ELEMENT);
    expect(lib).toEqual(native);
  });
});

describe("native parity – filter functions", () => {
  it("null filter accepts all nodes", () => {
    const { root } = buildSimpleTree();
    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ALL, null);
    expect(lib).toEqual(native);
  });

  it("filter as a plain function", () => {
    const { root } = buildSimpleTree();
    const filter = (node) =>
      node.nodeType === Node.ELEMENT_NODE && node.tagName === "P"
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_SKIP;

    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ELEMENT, filter);
    expect(lib).toEqual(native);
  });

  it("filter as an object with acceptNode", () => {
    const { root } = buildSimpleTree();
    const filter = {
      acceptNode(node) {
        return node.tagName === "P"
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_SKIP;
      },
    };

    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ELEMENT, filter);
    expect(lib).toEqual(native);
  });

  it("FILTER_SKIP skips the node but still descends into children", () => {
    const { root } = buildWiderTree();
    const filter = {
      acceptNode(node) {
        // Skip <div> elements, but accept everything else
        return node.tagName === "DIV"
          ? NodeFilter.FILTER_SKIP
          : NodeFilter.FILTER_ACCEPT;
      },
    };

    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ELEMENT, filter);
    expect(lib).toEqual(native);
    // All non-div descendants should still appear
    expect(lib.length).toBeGreaterThan(0);
  });

  it("FILTER_REJECT skips the node AND its entire subtree", () => {
    const { root } = buildWiderTree();
    const filter = {
      acceptNode(node) {
        // Reject the first <div> child ("a") and its entire subtree
        return node.id === "a"
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT;
      },
    };

    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ELEMENT, filter);
    expect(lib).toEqual(native);
    // a, a1, a2 should all be absent
    const ids = lib.map((n) => n.id);
    expect(ids).not.toContain("a");
    expect(ids).not.toContain("a1");
    expect(ids).not.toContain("a2");
  });

  it("filter returning FILTER_ACCEPT for all nodes matches no-filter", () => {
    const { root } = buildSimpleTree();
    const filter = { acceptNode: () => NodeFilter.FILTER_ACCEPT };
    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ALL, filter);
    expect(lib).toEqual(native);
  });
});

describe("native parity – filter return value coercion", () => {
  // The DOM spec converts the filter's return value to an unsigned short.
  // Values that coerce to 1 (FILTER_ACCEPT), 2 (FILTER_REJECT), or
  // 3 (FILTER_SKIP) have their standard meaning.  Other values are treated
  // as FILTER_SKIP by native implementations (the node is skipped but its
  // subtree is still traversed).

  it("filter returning true (coerces to 1 = FILTER_ACCEPT)", () => {
    const { root } = buildSimpleTree();
    const filter = { acceptNode: () => true };
    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ELEMENT, filter);
    expect(lib).toEqual(native);
    expect(lib.length).toBeGreaterThan(0);
  });

  it("filter returning false (coerces to 0) skips nodes but descends", () => {
    const { root } = buildSimpleTree();
    const filter = { acceptNode: () => false };
    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ELEMENT, filter);
    expect(lib).toEqual(native);
    expect(lib).toEqual([]);
  });

  it("filter returning 0 skips nodes but descends", () => {
    const root = document.createElement("div");
    const parent = document.createElement("div");
    parent.id = "parent";
    const child = document.createElement("span");
    child.id = "child";
    parent.appendChild(child);
    const sibling = document.createElement("div");
    sibling.id = "sibling";
    root.appendChild(parent);
    root.appendChild(sibling);

    const filter = {
      acceptNode(node) {
        return node.id === "parent" ? 0 : NodeFilter.FILTER_ACCEPT;
      },
    };

    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ELEMENT, filter);
    expect(lib).toEqual(native);
    // 0 should act like SKIP (not REJECT) — child should still appear
    const ids = lib.map((n) => n.id);
    expect(ids).toContain("child");
    expect(ids).toContain("sibling");
  });

  it("filter returning undefined skips nodes but descends", () => {
    const root = document.createElement("div");
    const parent = document.createElement("div");
    parent.id = "parent";
    const child = document.createElement("span");
    child.id = "child";
    parent.appendChild(child);
    root.appendChild(parent);

    const filter = {
      acceptNode(node) {
        return node.id === "parent" ? undefined : NodeFilter.FILTER_ACCEPT;
      },
    };

    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ELEMENT, filter);
    expect(lib).toEqual(native);
    const ids = lib.map((n) => n.id);
    expect(ids).toContain("child");
  });

  it("filter returning null skips nodes but descends", () => {
    const root = document.createElement("div");
    const parent = document.createElement("div");
    parent.id = "parent";
    const child = document.createElement("span");
    child.id = "child";
    parent.appendChild(child);
    root.appendChild(parent);

    const filter = {
      acceptNode(node) {
        return node.id === "parent" ? null : NodeFilter.FILTER_ACCEPT;
      },
    };

    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ELEMENT, filter);
    expect(lib).toEqual(native);
    const ids = lib.map((n) => n.id);
    expect(ids).toContain("child");
  });

  it("filter returning string '1' (coerces to 1 = FILTER_ACCEPT)", () => {
    const { root } = buildSimpleTree();
    const filter = { acceptNode: () => "1" };
    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ELEMENT, filter);
    expect(lib).toEqual(native);
    expect(lib.length).toBeGreaterThan(0);
  });

  it("filter returning string '2' (coerces to 2 = FILTER_REJECT)", () => {
    const { root } = buildSimpleTree();
    const filter = { acceptNode: () => "2" };
    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ELEMENT, filter);
    expect(lib).toEqual(native);
  });

  it("filter returning string '3' (coerces to 3 = FILTER_SKIP)", () => {
    const { root } = buildSimpleTree();
    const filter = { acceptNode: () => "3" };
    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ELEMENT, filter);
    expect(lib).toEqual(native);
  });

  it("filter returning NaN skips nodes but descends", () => {
    const { root } = buildSimpleTree();
    const filter = { acceptNode: () => NaN };
    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ELEMENT, filter);
    expect(lib).toEqual(native);
  });

  it("filter returning an object skips nodes but descends", () => {
    const { root } = buildSimpleTree();
    const filter = { acceptNode: () => ({}) };
    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ELEMENT, filter);
    expect(lib).toEqual(native);
  });

  it("filter returning 4 (out of range) skips nodes but descends", () => {
    const { root } = buildSimpleTree();
    const filter = { acceptNode: () => 4 };
    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ELEMENT, filter);
    expect(lib).toEqual(native);
  });

  it("filter returning -1 skips nodes but descends", () => {
    const { root } = buildSimpleTree();
    const filter = { acceptNode: () => -1 };
    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ELEMENT, filter);
    expect(lib).toEqual(native);
  });

  it("filter returning 100 skips nodes but descends", () => {
    const { root } = buildSimpleTree();
    const filter = { acceptNode: () => 100 };
    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ELEMENT, filter);
    expect(lib).toEqual(native);
  });

  it("filter returning Infinity skips nodes but descends", () => {
    const { root } = buildSimpleTree();
    const filter = { acceptNode: () => Infinity };
    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ELEMENT, filter);
    expect(lib).toEqual(native);
  });

  it("filter returning 1.5 (truncates to 1 = FILTER_ACCEPT)", () => {
    const { root } = buildSimpleTree();
    const filter = { acceptNode: () => 1.5 };
    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ELEMENT, filter);
    expect(lib).toEqual(native);
    expect(lib.length).toBeGreaterThan(0);
  });
});

describe("native parity – filter property", () => {
  it(".filter returns null when no filter is passed", () => {
    const { root } = buildSimpleTree();
    const nativeWalker = document.createTreeWalker(root);
    const libWalker = createTreeWalker(root);

    expect(nativeWalker.filter).toBeNull();
    expect(libWalker.filter).toBeNull();
  });

  it(".filter returns null when null is passed as filter", () => {
    const { root } = buildSimpleTree();
    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ALL, null);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ALL, null);

    expect(nativeWalker.filter).toBeNull();
    expect(libWalker.filter).toBeNull();
  });

  it(".filter returns the original object when an object filter is passed", () => {
    const { root } = buildSimpleTree();
    const filter = { acceptNode: () => NodeFilter.FILTER_ACCEPT };
    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ALL, filter);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ALL, filter);

    expect(nativeWalker.filter).toBe(filter);
    expect(libWalker.filter).toBe(filter);
  });

  it(".filter returns the function when a plain function filter is passed", () => {
    const { root } = buildSimpleTree();
    const filter = () => NodeFilter.FILTER_ACCEPT;
    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ALL, filter);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ALL, filter);

    expect(nativeWalker.filter).toBe(filter);
    expect(libWalker.filter).toBe(filter);
  });
});

describe("native parity – navigation methods", () => {
  it("currentNode starts at the root", () => {
    const { root } = buildSimpleTree();

    const nativeWalker = document.createTreeWalker(root);
    const libWalker = createTreeWalker(root);

    expect(nativeWalker.currentNode).toBe(root);
    expect(libWalker.currentNode).toBe(root);
  });

  it("currentNode updates after nextNode()", () => {
    const { root, p1 } = buildSimpleTree();

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    nativeWalker.nextNode();
    libWalker.nextNode();

    expect(nativeWalker.currentNode).toBe(p1);
    expect(libWalker.currentNode).toBe(p1);
  });

  it("firstChild() moves to the first acceptable child", () => {
    const { root, p1 } = buildSimpleTree();

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    const nativeResult = nativeWalker.firstChild();
    const libResult = libWalker.firstChild();

    expect(nativeResult).toBe(p1);
    expect(libResult).toBe(p1);
  });

  it("firstChild() returns null if no acceptable children exist", () => {
    const root = document.createElement("div");
    root.appendChild(document.createTextNode("text only"));

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    expect(nativeWalker.firstChild()).toBeNull();
    expect(libWalker.firstChild()).toBeNull();
  });

  it("firstChild() descends through FILTER_SKIP nodes", () => {
    const root = document.createElement("div");
    const skipped = document.createElement("div");
    skipped.id = "skipped";
    const inner = document.createElement("span");
    inner.id = "inner";
    skipped.appendChild(inner);
    root.appendChild(skipped);

    const filter = {
      acceptNode(node) {
        return node.id === "skipped"
          ? NodeFilter.FILTER_SKIP
          : NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );

    const nativeResult = nativeWalker.firstChild();
    const libResult = libWalker.firstChild();

    expect(nativeResult).toBe(inner);
    expect(libResult).toBe(inner);
  });

  it("parentNode() returns null at root", () => {
    const { root } = buildSimpleTree();

    const nativeWalker = document.createTreeWalker(root);
    const libWalker = createTreeWalker(root);

    expect(nativeWalker.parentNode()).toBeNull();
    expect(libWalker.parentNode()).toBeNull();
  });

  it("parentNode() moves back to the parent after nextNode()", () => {
    const { root, p1 } = buildSimpleTree();

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    nativeWalker.nextNode(); // -> p1
    libWalker.nextNode();

    const nativeParent = nativeWalker.parentNode();
    const libParent = libWalker.parentNode();

    expect(nativeParent).toBe(root);
    expect(libParent).toBe(root);
  });
});

describe("native parity – nextNode() after firstChild()", () => {
  it("does not revisit children already passed by firstChild()", () => {
    const root = document.createElement("div");
    const a = document.createElement("div");
    a.id = "a";
    const a1 = document.createElement("span");
    a1.id = "a1";
    const a2 = document.createElement("span");
    a2.id = "a2";
    a.appendChild(a1);
    a.appendChild(a2);
    const b = document.createElement("div");
    b.id = "b";
    root.appendChild(a);
    root.appendChild(b);

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Navigate to first child
    expect(nativeWalker.firstChild()).toBe(a);
    expect(libWalker.firstChild()).toBe(a);

    // Collect remaining nodes with nextNode()
    const nativeRemaining = collectAll(nativeWalker);
    const libRemaining = collectAll(libWalker);

    expect(libRemaining).toEqual(nativeRemaining);
  });

  it("firstChild then nextNode on a tree with many siblings", () => {
    const root = document.createElement("div");
    const a = document.createElement("div");
    a.id = "a";
    const b = document.createElement("div");
    b.id = "b";
    const c = document.createElement("div");
    c.id = "c";
    const a1 = document.createElement("span");
    a1.id = "a1";
    const a2 = document.createElement("span");
    a2.id = "a2";
    a.appendChild(a1);
    a.appendChild(a2);
    root.appendChild(a);
    root.appendChild(b);
    root.appendChild(c);

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    expect(nativeWalker.firstChild()).toBe(a);
    expect(libWalker.firstChild()).toBe(a);

    const nativeRemaining = collectAll(nativeWalker);
    const libRemaining = collectAll(libWalker);

    expect(libRemaining).toEqual(nativeRemaining);
    // a1, a2, b, c — not a duplicate 'a' subtree
    expect(libRemaining.map((n) => n.id)).toEqual(["a1", "a2", "b", "c"]);
  });

  it("nested firstChild then nextNode collects remaining correctly", () => {
    const root = document.createElement("div");
    const a = document.createElement("div");
    a.id = "a";
    const a1 = document.createElement("span");
    a1.id = "a1";
    const a1i = document.createElement("em");
    a1i.id = "a1i";
    a1.appendChild(a1i);
    a.appendChild(a1);
    const b = document.createElement("div");
    b.id = "b";
    root.appendChild(a);
    root.appendChild(b);

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // firstChild twice to drill down
    nativeWalker.firstChild(); // a
    libWalker.firstChild();
    nativeWalker.firstChild(); // a1
    libWalker.firstChild();

    const nativeRemaining = collectAll(nativeWalker);
    const libRemaining = collectAll(libWalker);

    expect(libRemaining).toEqual(nativeRemaining);
  });
});

describe("native parity – parentNode() respects whatToShow and filter", () => {
  it("parentNode() skips ancestors hidden by whatToShow", () => {
    // With SHOW_TEXT, parentNode should not return element ancestors
    const root = document.createElement("div");
    const p = document.createElement("p");
    const text = document.createTextNode("hello");
    p.appendChild(text);
    root.appendChild(p);

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_TEXT);

    nativeWalker.nextNode(); // text
    libWalker.nextNode();

    // No text-node ancestor exists within root, so parentNode should be null
    expect(libWalker.parentNode()).toEqual(nativeWalker.parentNode());
  });

  it("parentNode() skips FILTER_SKIP ancestors", () => {
    const root = document.createElement("div");
    root.id = "root";
    const outer = document.createElement("div");
    outer.id = "outer";
    const inner = document.createElement("span");
    inner.id = "inner";
    const deep = document.createElement("em");
    deep.id = "deep";
    inner.appendChild(deep);
    outer.appendChild(inner);
    root.appendChild(outer);

    const filter = {
      acceptNode(node) {
        return node.id === "inner"
          ? NodeFilter.FILTER_SKIP
          : NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);

    // Walk to 'deep' (inner is skipped by filter)
    nativeWalker.nextNode(); // outer
    libWalker.nextNode();
    nativeWalker.nextNode(); // deep
    libWalker.nextNode();

    // parentNode from 'deep' should skip 'inner' and return 'outer'
    const nativeParent = nativeWalker.parentNode();
    const libParent = libWalker.parentNode();

    expect(nativeParent.id).toBe("outer");
    expect(libParent).toEqual(nativeParent);
  });

  it("parentNode() skips FILTER_REJECT ancestors", () => {
    const root = document.createElement("div");
    root.id = "root";
    const outer = document.createElement("div");
    outer.id = "outer";
    const middle = document.createElement("div");
    middle.id = "middle";
    const inner = document.createElement("span");
    inner.id = "inner";
    middle.appendChild(inner);
    outer.appendChild(middle);
    root.appendChild(outer);

    // Reject 'middle' — but we've already navigated into it via nextNode
    const filter = {
      acceptNode(node) {
        return node.id === "middle"
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);

    // With REJECT on middle, nextNode from root goes: outer, then nothing
    // under middle since it's rejected. But let's use firstChild to position.
    nativeWalker.nextNode(); // outer
    libWalker.nextNode();

    const nativeParent = nativeWalker.parentNode();
    const libParent = libWalker.parentNode();

    expect(libParent).toEqual(nativeParent);
  });

  it("parentNode() with combined whatToShow and filter", () => {
    const root = document.createElement("div");
    root.id = "root";
    const wrapper = document.createElement("div");
    wrapper.id = "wrapper";
    wrapper.className = "skip-me";
    const child = document.createElement("span");
    child.id = "child";
    const grandchild = document.createElement("em");
    grandchild.id = "grandchild";
    child.appendChild(grandchild);
    wrapper.appendChild(child);
    root.appendChild(wrapper);

    const filter = {
      acceptNode(node) {
        return node.className === "skip-me"
          ? NodeFilter.FILTER_SKIP
          : NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);

    // Walk to grandchild (wrapper is skipped)
    nativeWalker.nextNode(); // child
    libWalker.nextNode();
    nativeWalker.nextNode(); // grandchild
    libWalker.nextNode();

    // parentNode from grandchild should return child (not wrapper)
    const nativeParent = nativeWalker.parentNode();
    const libParent = libWalker.parentNode();

    expect(nativeParent.id).toBe("child");
    expect(libParent).toEqual(nativeParent);
  });
});

describe("native parity – parentNode() then nextNode() resumption", () => {
  it("nextNode() after parentNode() revisits the subtree", () => {
    const root = document.createElement("div");
    const c1 = document.createElement("div");
    c1.id = "c1";
    const c1a = document.createElement("span");
    c1a.id = "c1a";
    const c1b = document.createElement("span");
    c1b.id = "c1b";
    const c2 = document.createElement("div");
    c2.id = "c2";
    c1.appendChild(c1a);
    c1.appendChild(c1b);
    root.appendChild(c1);
    root.appendChild(c2);

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    nativeWalker.nextNode(); // c1
    libWalker.nextNode();
    nativeWalker.nextNode(); // c1a
    libWalker.nextNode();

    nativeWalker.parentNode(); // back to c1
    libWalker.parentNode();

    // After going back to c1, nextNode should re-enter the subtree
    const nativeRemaining = collectAll(nativeWalker);
    const libRemaining = collectAll(libWalker);

    expect(libRemaining).toEqual(nativeRemaining);
  });

  it("parentNode() to root then nextNode() traverses entire tree", () => {
    const root = document.createElement("div");
    const a = document.createElement("div");
    a.id = "a";
    const b = document.createElement("div");
    b.id = "b";
    root.appendChild(a);
    root.appendChild(b);

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    nativeWalker.nextNode(); // a
    libWalker.nextNode();
    nativeWalker.parentNode(); // root
    libWalker.parentNode();

    const nativeRemaining = collectAll(nativeWalker);
    const libRemaining = collectAll(libWalker);

    expect(libRemaining).toEqual(nativeRemaining);
  });

  it("multiple parentNode() calls then nextNode()", () => {
    const root = document.createElement("div");
    const a = document.createElement("div");
    a.id = "a";
    const a1 = document.createElement("span");
    a1.id = "a1";
    const a1i = document.createElement("em");
    a1i.id = "a1i";
    a1.appendChild(a1i);
    a.appendChild(a1);
    const b = document.createElement("div");
    b.id = "b";
    root.appendChild(a);
    root.appendChild(b);

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Navigate deep
    nativeWalker.nextNode(); // a
    libWalker.nextNode();
    nativeWalker.nextNode(); // a1
    libWalker.nextNode();
    nativeWalker.nextNode(); // a1i
    libWalker.nextNode();

    // Go back two levels
    nativeWalker.parentNode(); // a1
    libWalker.parentNode();
    nativeWalker.parentNode(); // a
    libWalker.parentNode();

    const nativeRemaining = collectAll(nativeWalker);
    const libRemaining = collectAll(libWalker);

    expect(libRemaining).toEqual(nativeRemaining);
  });
});

describe("native parity – interleaved navigation methods", () => {
  it("firstChild, parentNode, firstChild sequence", () => {
    const root = document.createElement("div");
    const a = document.createElement("div");
    a.id = "a";
    const a1 = document.createElement("span");
    a1.id = "a1";
    const a2 = document.createElement("span");
    a2.id = "a2";
    a.appendChild(a1);
    a.appendChild(a2);
    const b = document.createElement("div");
    b.id = "b";
    root.appendChild(a);
    root.appendChild(b);

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    const nfc1 = nativeWalker.firstChild(); // a
    const lfc1 = libWalker.firstChild();
    expect(lfc1).toBe(nfc1);

    const npn = nativeWalker.parentNode(); // root
    const lpn = libWalker.parentNode();
    expect(lpn).toBe(npn);

    // firstChild from root again should return a
    const nfc2 = nativeWalker.firstChild();
    const lfc2 = libWalker.firstChild();
    expect(lfc2).toBe(nfc2);

    // then collect remaining
    const nativeRemaining = collectAll(nativeWalker);
    const libRemaining = collectAll(libWalker);
    expect(libRemaining).toEqual(nativeRemaining);
  });

  it("firstChild, nextNode, parentNode, nextNode sequence", () => {
    const root = document.createElement("div");
    const a = document.createElement("div");
    a.id = "a";
    const a1 = document.createElement("span");
    a1.id = "a1";
    a.appendChild(a1);
    const b = document.createElement("div");
    b.id = "b";
    const b1 = document.createElement("span");
    b1.id = "b1";
    b.appendChild(b1);
    root.appendChild(a);
    root.appendChild(b);

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // firstChild -> a
    expect(libWalker.firstChild()?.id).toBe(nativeWalker.firstChild()?.id);
    // nextNode -> a1
    expect(libWalker.nextNode()?.id).toBe(nativeWalker.nextNode()?.id);
    // parentNode -> a
    expect(libWalker.parentNode()?.id).toBe(nativeWalker.parentNode()?.id);
    // nextNode from a should continue correctly
    expect(libWalker.nextNode()?.id).toBe(nativeWalker.nextNode()?.id);

    // collect rest
    const nativeRemaining = collectAll(nativeWalker);
    const libRemaining = collectAll(libWalker);
    expect(libRemaining).toEqual(nativeRemaining);
  });

  it("nextNode to mid-tree, firstChild, then collect rest", () => {
    const root = document.createElement("div");
    const a = document.createElement("div");
    a.id = "a";
    const b = document.createElement("div");
    b.id = "b";
    const b1 = document.createElement("span");
    b1.id = "b1";
    const b2 = document.createElement("span");
    b2.id = "b2";
    b.appendChild(b1);
    b.appendChild(b2);
    const c = document.createElement("div");
    c.id = "c";
    root.appendChild(a);
    root.appendChild(b);
    root.appendChild(c);

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // nextNode -> a
    nativeWalker.nextNode();
    libWalker.nextNode();
    // nextNode -> b
    nativeWalker.nextNode();
    libWalker.nextNode();
    // firstChild of b -> b1
    expect(libWalker.firstChild()?.id).toBe(nativeWalker.firstChild()?.id);

    // collect remaining
    const nativeRemaining = collectAll(nativeWalker);
    const libRemaining = collectAll(libWalker);
    expect(libRemaining).toEqual(nativeRemaining);
  });

  it("parentNode then firstChild", () => {
    const root = document.createElement("div");
    const a = document.createElement("div");
    a.id = "a";
    const a1 = document.createElement("span");
    a1.id = "a1";
    const a2 = document.createElement("span");
    a2.id = "a2";
    a.appendChild(a1);
    a.appendChild(a2);
    const b = document.createElement("div");
    b.id = "b";
    root.appendChild(a);
    root.appendChild(b);

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // nextNode -> a, nextNode -> a1
    nativeWalker.nextNode();
    libWalker.nextNode();
    nativeWalker.nextNode();
    libWalker.nextNode();

    // parentNode -> a
    expect(libWalker.parentNode()?.id).toBe(nativeWalker.parentNode()?.id);

    // firstChild of a -> should be a1
    expect(libWalker.firstChild()?.id).toBe(nativeWalker.firstChild()?.id);

    // collect remaining
    const nativeRemaining = collectAll(nativeWalker);
    const libRemaining = collectAll(libWalker);
    expect(libRemaining).toEqual(nativeRemaining);
  });
});

describe("native parity – edge-case root nodes", () => {
  it("DocumentFragment as root", () => {
    const frag = document.createDocumentFragment();
    const el = document.createElement("div");
    el.id = "frag-child";
    frag.appendChild(el);

    const { native, lib } = collectBoth(frag, NodeFilter.SHOW_ELEMENT);
    expect(lib).toEqual(native);
  });

  it("root with only text children", () => {
    const root = document.createElement("div");
    root.appendChild(document.createTextNode("one"));
    root.appendChild(document.createTextNode("two"));

    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ALL);
    expect(lib).toEqual(native);
    expect(lib.length).toBe(2);
  });

  it("root with only comment children", () => {
    const root = document.createElement("div");
    root.appendChild(document.createComment("c1"));
    root.appendChild(document.createComment("c2"));

    const { native, lib } = collectBoth(root, NodeFilter.SHOW_COMMENT);
    expect(lib).toEqual(native);
    expect(lib.length).toBe(2);
  });
});

describe("native parity – complex tree structures", () => {
  it("interleaved elements, text, and comments in correct order", () => {
    const root = document.createElement("div");
    root.appendChild(document.createTextNode("t1"));
    const el1 = document.createElement("span");
    el1.appendChild(document.createTextNode("inner"));
    root.appendChild(el1);
    root.appendChild(document.createComment("c1"));
    root.appendChild(document.createTextNode("t2"));
    const el2 = document.createElement("em");
    root.appendChild(el2);

    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ALL);
    expect(lib).toEqual(native);
  });

  it("siblings at multiple levels are visited in correct order", () => {
    // Build a tree with siblings at each level
    //   root
    //     a
    //       a1, a2, a3
    //     b
    //       b1
    //         b1i, b1ii
    //       b2
    //     c
    const root = document.createElement("div");

    const a = document.createElement("div");
    a.id = "a";
    for (const id of ["a1", "a2", "a3"]) {
      const n = document.createElement("span");
      n.id = id;
      a.appendChild(n);
    }

    const b = document.createElement("div");
    b.id = "b";
    const b1 = document.createElement("div");
    b1.id = "b1";
    for (const id of ["b1i", "b1ii"]) {
      const n = document.createElement("span");
      n.id = id;
      b1.appendChild(n);
    }
    b.appendChild(b1);
    const b2 = document.createElement("span");
    b2.id = "b2";
    b.appendChild(b2);

    const c = document.createElement("div");
    c.id = "c";

    root.appendChild(a);
    root.appendChild(b);
    root.appendChild(c);

    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ELEMENT);
    expect(lib).toEqual(native);
    expect(lib.map((n) => n.id)).toEqual([
      "a",
      "a1",
      "a2",
      "a3",
      "b",
      "b1",
      "b1i",
      "b1ii",
      "b2",
      "c",
    ]);
  });

  it("FILTER_REJECT on a mid-level node prunes correctly", () => {
    const { root } = buildWiderTree();
    // Reject "b" — should prune b, b1, b1i but keep a-side and c
    const filter = {
      acceptNode(node) {
        return node.id === "b"
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT;
      },
    };

    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ELEMENT, filter);
    expect(lib).toEqual(native);
    const ids = lib.map((n) => n.id);
    expect(ids).toContain("a");
    expect(ids).not.toContain("b");
    expect(ids).not.toContain("b1");
    expect(ids).not.toContain("b1i");
    expect(ids).toContain("c");
  });

  it("FILTER_SKIP on a mid-level node still visits its descendants", () => {
    const { root } = buildWiderTree();
    // Skip "b" — b1 and b1i should still appear
    const filter = {
      acceptNode(node) {
        return node.id === "b"
          ? NodeFilter.FILTER_SKIP
          : NodeFilter.FILTER_ACCEPT;
      },
    };

    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ELEMENT, filter);
    expect(lib).toEqual(native);
    const ids = lib.map((n) => n.id);
    expect(ids).not.toContain("b");
    expect(ids).toContain("b1");
    expect(ids).toContain("b1i");
  });

  it("filter that only accepts leaf nodes", () => {
    const { root } = buildWiderTree();
    // Only accept nodes with no element children
    const filter = {
      acceptNode(node) {
        const hasElementChildren = Array.from(node.childNodes).some(
          (n) => n.nodeType === Node.ELEMENT_NODE,
        );
        return hasElementChildren
          ? NodeFilter.FILTER_SKIP
          : NodeFilter.FILTER_ACCEPT;
      },
    };

    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ELEMENT, filter);
    expect(lib).toEqual(native);
    // Only leaf elements: a1, a2, b1i, c
    expect(lib.map((n) => n.id)).toEqual(["a1", "a2", "b1i", "c"]);
  });

  it("whatToShow + filter combined", () => {
    const { root } = buildSimpleTree();
    // SHOW_ALL but filter only accepts text nodes with "o" in them
    const filter = {
      acceptNode(node) {
        if (node.nodeType === Node.TEXT_NODE && node.textContent.includes("o")) {
          return NodeFilter.FILTER_ACCEPT;
        }
        return NodeFilter.FILTER_SKIP;
      },
    };

    const { native, lib } = collectBoth(root, NodeFilter.SHOW_ALL, filter);
    expect(lib).toEqual(native);
    expect(lib.every((n) => n.nodeType === Node.TEXT_NODE)).toBe(true);
    expect(lib.every((n) => n.textContent.includes("o"))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// nextSibling / previousSibling – parent walk-up behaviour
// ---------------------------------------------------------------------------

describe("native parity – nextSibling()", () => {
  it("returns null when only child of ACCEPT parent", () => {
    //   root > parent(ACCEPT) > child(ACCEPT)
    //   root > uncle(ACCEPT)
    // nextSibling from child should be null — parent is ACCEPT so
    // we must not "escape" through it to reach uncle.
    const root = document.createElement("div");
    const parent = document.createElement("div");
    parent.id = "parent";
    const child = document.createElement("span");
    child.id = "child";
    parent.appendChild(child);
    const uncle = document.createElement("div");
    uncle.id = "uncle";
    root.appendChild(parent);
    root.appendChild(uncle);

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    nativeWalker.firstChild(); // parent
    nativeWalker.firstChild(); // child
    libWalker.firstChild();
    libWalker.firstChild();

    expect(nativeWalker.currentNode.id).toBe("child");
    expect(libWalker.currentNode.id).toBe("child");

    const nativeResult = nativeWalker.nextSibling();
    const libResult = libWalker.nextSibling();

    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });

  it("returns null when last of multiple children of ACCEPT parent", () => {
    const root = document.createElement("div");
    const parent = document.createElement("div");
    parent.id = "parent";
    const child1 = document.createElement("span");
    child1.id = "child1";
    const child2 = document.createElement("span");
    child2.id = "child2";
    parent.appendChild(child1);
    parent.appendChild(child2);
    const uncle = document.createElement("div");
    uncle.id = "uncle";
    root.appendChild(parent);
    root.appendChild(uncle);

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    nativeWalker.firstChild(); // parent
    nativeWalker.firstChild(); // child1
    nativeWalker.nextSibling(); // child2
    libWalker.firstChild();
    libWalker.firstChild();
    libWalker.nextSibling();

    expect(nativeWalker.currentNode.id).toBe("child2");
    expect(libWalker.currentNode.id).toBe("child2");

    const nativeResult = nativeWalker.nextSibling();
    const libResult = libWalker.nextSibling();

    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });

  it("escapes through SKIP parent to reach uncle", () => {
    const root = document.createElement("div");
    const parent = document.createElement("div");
    parent.id = "parent";
    const child = document.createElement("span");
    child.id = "child";
    parent.appendChild(child);
    const uncle = document.createElement("div");
    uncle.id = "uncle";
    root.appendChild(parent);
    root.appendChild(uncle);

    const filter = {
      acceptNode(node) {
        return node.id === "parent"
          ? NodeFilter.FILTER_SKIP
          : NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );

    nativeWalker.firstChild(); // child (parent is skipped)
    libWalker.firstChild();

    expect(nativeWalker.currentNode.id).toBe("child");
    expect(libWalker.currentNode.id).toBe("child");

    const nativeResult = nativeWalker.nextSibling();
    const libResult = libWalker.nextSibling();

    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });

  it("escapes through REJECT parent to reach uncle", () => {
    const root = document.createElement("div");
    const parent = document.createElement("div");
    parent.id = "parent";
    const child = document.createElement("span");
    child.id = "child";
    parent.appendChild(child);
    const uncle = document.createElement("div");
    uncle.id = "uncle";
    root.appendChild(parent);
    root.appendChild(uncle);

    const filter = {
      acceptNode(node) {
        return node.id === "parent"
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );

    // Position directly at child (nextNode won't reach it since parent is
    // REJECT, so use the currentNode setter).
    nativeWalker.currentNode = child;
    libWalker.currentNode = child;

    const nativeResult = nativeWalker.nextSibling();
    const libResult = libWalker.nextSibling();

    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });
});

describe("native parity – previousSibling()", () => {
  it("returns null when only child of ACCEPT parent", () => {
    const root = document.createElement("div");
    const uncle = document.createElement("div");
    uncle.id = "uncle";
    const parent = document.createElement("div");
    parent.id = "parent";
    const child = document.createElement("span");
    child.id = "child";
    parent.appendChild(child);
    root.appendChild(uncle);
    root.appendChild(parent);

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Navigate to child
    nativeWalker.nextNode(); // uncle
    nativeWalker.nextNode(); // parent
    nativeWalker.nextNode(); // child
    libWalker.nextNode();
    libWalker.nextNode();
    libWalker.nextNode();

    expect(nativeWalker.currentNode.id).toBe("child");
    expect(libWalker.currentNode.id).toBe("child");

    const nativeResult = nativeWalker.previousSibling();
    const libResult = libWalker.previousSibling();

    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });

  it("returns null when first of multiple children of ACCEPT parent", () => {
    const root = document.createElement("div");
    const uncle = document.createElement("div");
    uncle.id = "uncle";
    const parent = document.createElement("div");
    parent.id = "parent";
    const child1 = document.createElement("span");
    child1.id = "child1";
    const child2 = document.createElement("span");
    child2.id = "child2";
    parent.appendChild(child1);
    parent.appendChild(child2);
    root.appendChild(uncle);
    root.appendChild(parent);

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Navigate to child1
    nativeWalker.nextNode(); // uncle
    nativeWalker.nextNode(); // parent
    nativeWalker.nextNode(); // child1
    libWalker.nextNode();
    libWalker.nextNode();
    libWalker.nextNode();

    expect(nativeWalker.currentNode.id).toBe("child1");
    expect(libWalker.currentNode.id).toBe("child1");

    const nativeResult = nativeWalker.previousSibling();
    const libResult = libWalker.previousSibling();

    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });

  it("escapes through SKIP parent to reach uncle", () => {
    const root = document.createElement("div");
    const uncle = document.createElement("div");
    uncle.id = "uncle";
    const parent = document.createElement("div");
    parent.id = "parent";
    const child = document.createElement("span");
    child.id = "child";
    parent.appendChild(child);
    root.appendChild(uncle);
    root.appendChild(parent);

    const filter = {
      acceptNode(node) {
        return node.id === "parent"
          ? NodeFilter.FILTER_SKIP
          : NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );

    // Walk to child (parent is skipped)
    nativeWalker.nextNode(); // uncle
    nativeWalker.nextNode(); // child (parent skipped)
    libWalker.nextNode();
    libWalker.nextNode();

    expect(nativeWalker.currentNode.id).toBe("child");
    expect(libWalker.currentNode.id).toBe("child");

    const nativeResult = nativeWalker.previousSibling();
    const libResult = libWalker.previousSibling();

    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });
});

// ---------------------------------------------------------------------------
// previousNode – filter call count
// ---------------------------------------------------------------------------

describe("native parity – previousNode()", () => {
  it("calls the filter the same number of times as native", () => {
    const root = document.createElement("div");
    const a = document.createElement("span");
    a.id = "a";
    const b = document.createElement("span");
    b.id = "b";
    root.appendChild(a);
    root.appendChild(b);

    let nativeCount = 0;
    let libCount = 0;

    const nativeFilter = {
      acceptNode() {
        nativeCount++;
        return NodeFilter.FILTER_ACCEPT;
      },
    };
    const libFilter = {
      acceptNode() {
        libCount++;
        return NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      nativeFilter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      libFilter,
    );

    // Walk forward to b
    nativeWalker.nextNode(); // a
    nativeWalker.nextNode(); // b
    libWalker.nextNode();
    libWalker.nextNode();

    // Reset counters, then walk backward one step
    nativeCount = 0;
    libCount = 0;

    nativeWalker.previousNode();
    libWalker.previousNode();

    expect(libCount).toBe(nativeCount);
  });

  it("calls the filter the same number of times as native when falling back to sibling after SKIP descendant", () => {
    // Tree that triggers the walk-back path in previousNode():
    //
    //   root
    //     ├── target (FILTER_ACCEPT)
    //     │     └── skipped (FILTER_SKIP, no children)
    //     └── start (FILTER_ACCEPT)
    //
    // From "start", previousNode() evaluates "target" then descends
    // into "skipped" (SKIP with no children). The descent fails, so
    // the code falls back to "target" itself. The filter is called
    // on "target" twice (once during sibling evaluation, once during
    // fallback) — matching native TreeWalker behavior.

    const root = document.createElement("div");

    const target = document.createElement("div");
    target.id = "target";
    root.appendChild(target);

    const skipped = document.createElement("span");
    skipped.id = "skipped";
    target.appendChild(skipped);

    const start = document.createElement("div");
    start.id = "start";
    root.appendChild(start);

    const makeFilter = () => {
      const counts = new Map();
      return {
        counts,
        filter: {
          acceptNode(node) {
            counts.set(node, (counts.get(node) || 0) + 1);
            if (node.id === "skipped") return NodeFilter.FILTER_SKIP;
            return NodeFilter.FILTER_ACCEPT;
          },
        },
      };
    };

    const nf = makeFilter();
    const lf = makeFilter();

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      nf.filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      lf.filter,
    );

    // Position at "start"
    nativeWalker.currentNode = start;
    libWalker.currentNode = start;
    nf.counts.clear();
    lf.counts.clear();

    const nativeResult = nativeWalker.previousNode();
    const libResult = libWalker.previousNode();

    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);

    // The filter should be called the same number of times per node
    expect(lf.counts.get(target) ?? 0).toBe(nf.counts.get(target) ?? 0);
    expect(lf.counts.get(skipped) ?? 0).toBe(nf.counts.get(skipped) ?? 0);
  });

  it("returns root from the first child", () => {
    // The native TreeWalker (at least in jsdom) returns root from
    // previousNode when currentNode is root's first child.
    const root = document.createElement("div");
    root.id = "root";
    const child = document.createElement("span");
    child.id = "child";
    root.appendChild(child);

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    nativeWalker.nextNode(); // child
    libWalker.nextNode();

    const nativeResult = nativeWalker.previousNode();
    const libResult = libWalker.previousNode();

    expect(libResult).toBe(nativeResult);
  });

  it("returns root from the first child with SHOW_ALL", () => {
    const root = document.createElement("div");
    root.id = "root";
    const text = document.createTextNode("hello");
    root.appendChild(text);

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ALL);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ALL);

    nativeWalker.nextNode(); // text
    libWalker.nextNode();

    const nativeResult = nativeWalker.previousNode();
    const libResult = libWalker.previousNode();

    expect(libResult).toBe(nativeResult);
  });

  it("descent stops at REJECT last child and returns sibling's descendant", () => {
    // sib has children [b-c1(ACCEPT), b-c2(REJECT)]
    // previousNode from the node after sib should correctly skip b-c2
    // and find b-c1.
    const root = document.createElement("div");
    const b = document.createElement("div");
    b.id = "b";
    const bc1 = document.createElement("span");
    bc1.id = "b-c1";
    const bc2 = document.createElement("span");
    bc2.id = "b-c2";
    b.appendChild(bc1);
    b.appendChild(bc2);
    const c = document.createElement("div");
    c.id = "c";
    root.appendChild(b);
    root.appendChild(c);

    const filter = {
      acceptNode(node) {
        return node.id === "b-c2"
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );

    nativeWalker.currentNode = c;
    libWalker.currentNode = c;

    const nativeResult = nativeWalker.previousNode();
    const libResult = libWalker.previousNode();

    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });

  it("descent with REJECT last child that has its own children", () => {
    // sib > [A(ACCEPT), B(REJECT, has child B1(ACCEPT))]
    // B is rejected so B1 is pruned; previousNode should return A.
    const root = document.createElement("div");
    const sib = document.createElement("div");
    sib.id = "sib";
    const a = document.createElement("span");
    a.id = "a";
    const b = document.createElement("div");
    b.id = "b";
    const b1 = document.createElement("em");
    b1.id = "b1";
    b.appendChild(b1);
    sib.appendChild(a);
    sib.appendChild(b);
    const target = document.createElement("div");
    target.id = "target";
    root.appendChild(sib);
    root.appendChild(target);

    const filter = {
      acceptNode(node) {
        return node.id === "b"
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );

    nativeWalker.currentNode = target;
    libWalker.currentNode = target;

    const nativeResult = nativeWalker.previousNode();
    const libResult = libWalker.previousNode();

    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });

  it("descent through SKIP child to find deeper ACCEPT grandchild", () => {
    // sib > [A(ACCEPT), B(SKIP, has child B1(ACCEPT))]
    // B is SKIP so descent continues into B; B1 is the deepest last
    // descendant and is ACCEPT.
    const root = document.createElement("div");
    const sib = document.createElement("div");
    sib.id = "sib";
    const a = document.createElement("span");
    a.id = "a";
    const b = document.createElement("div");
    b.id = "b";
    const b1 = document.createElement("em");
    b1.id = "b1";
    b.appendChild(b1);
    sib.appendChild(a);
    sib.appendChild(b);
    const target = document.createElement("div");
    target.id = "target";
    root.appendChild(sib);
    root.appendChild(target);

    const filter = {
      acceptNode(node) {
        return node.id === "b"
          ? NodeFilter.FILTER_SKIP
          : NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );

    nativeWalker.currentNode = target;
    libWalker.currentNode = target;

    const nativeResult = nativeWalker.previousNode();
    const libResult = libWalker.previousNode();

    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });

  it("descent with REJECT grandchild during descent through SKIP child", () => {
    // sib > C(SKIP) > [G1(ACCEPT), G2(REJECT)]
    // Descent enters C (SKIP), tries G2 (REJECT, stops), falls to G1
    // (ACCEPT).
    const root = document.createElement("div");
    const sib = document.createElement("div");
    sib.id = "sib";
    const c = document.createElement("div");
    c.id = "c";
    const g1 = document.createElement("span");
    g1.id = "g1";
    const g2 = document.createElement("span");
    g2.id = "g2";
    c.appendChild(g1);
    c.appendChild(g2);
    sib.appendChild(c);
    const target = document.createElement("div");
    target.id = "target";
    root.appendChild(sib);
    root.appendChild(target);

    const filter = {
      acceptNode(node) {
        if (node.id === "c") return NodeFilter.FILTER_SKIP;
        if (node.id === "g2") return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );

    nativeWalker.currentNode = target;
    libWalker.currentNode = target;

    const nativeResult = nativeWalker.previousNode();
    const libResult = libWalker.previousNode();

    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });

  it("descent with SKIP node whose children are all REJECT", () => {
    // sib(ACCEPT) > C(SKIP) > [G1(REJECT), G2(REJECT)]
    // No acceptable descendant in C, so sib itself should be returned.
    const root = document.createElement("div");
    const sib = document.createElement("div");
    sib.id = "sib";
    const c = document.createElement("div");
    c.id = "c";
    const g1 = document.createElement("span");
    g1.id = "g1";
    const g2 = document.createElement("span");
    g2.id = "g2";
    c.appendChild(g1);
    c.appendChild(g2);
    sib.appendChild(c);
    const target = document.createElement("div");
    target.id = "target";
    root.appendChild(sib);
    root.appendChild(target);

    const filter = {
      acceptNode(node) {
        if (node.id === "c") return NodeFilter.FILTER_SKIP;
        if (node.id === "g1" || node.id === "g2")
          return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );

    nativeWalker.currentNode = target;
    libWalker.currentNode = target;

    const nativeResult = nativeWalker.previousNode();
    const libResult = libWalker.previousNode();

    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });

  it("descent with SKIP and REJECT at multiple levels", () => {
    // sib > A(SKIP) > B(SKIP) > [C1(ACCEPT), C2(REJECT)]
    const root = document.createElement("div");
    const sib = document.createElement("div");
    sib.id = "sib";
    const a = document.createElement("div");
    a.id = "a";
    const b = document.createElement("div");
    b.id = "b";
    const c1 = document.createElement("span");
    c1.id = "c1";
    const c2 = document.createElement("span");
    c2.id = "c2";
    b.appendChild(c1);
    b.appendChild(c2);
    a.appendChild(b);
    sib.appendChild(a);
    const target = document.createElement("div");
    target.id = "target";
    root.appendChild(sib);
    root.appendChild(target);

    const filter = {
      acceptNode(node) {
        if (node.id === "a" || node.id === "b") return NodeFilter.FILTER_SKIP;
        if (node.id === "c2") return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );

    nativeWalker.currentNode = target;
    libWalker.currentNode = target;

    const nativeResult = nativeWalker.previousNode();
    const libResult = libWalker.previousNode();

    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });

  it("previousNode with SKIP parent returns null", () => {
    // root > wrapper(SKIP) > inner(ACCEPT)
    // previousNode from inner: wrapper is SKIP (not acceptable), root is
    // root, so result should match native.
    const root = document.createElement("div");
    root.id = "root";
    const wrapper = document.createElement("div");
    wrapper.id = "wrapper";
    const inner = document.createElement("span");
    inner.id = "inner";
    wrapper.appendChild(inner);
    root.appendChild(wrapper);

    const filter = {
      acceptNode(node) {
        return node.id === "wrapper"
          ? NodeFilter.FILTER_SKIP
          : NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );

    nativeWalker.nextNode(); // inner (wrapper skipped)
    libWalker.nextNode();

    expect(nativeWalker.currentNode.id).toBe("inner");
    expect(libWalker.currentNode.id).toBe("inner");

    const nativeResult = nativeWalker.previousNode();
    const libResult = libWalker.previousNode();

    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });

  it("full forward then backward walk with mixed SKIP and REJECT", () => {
    const root = document.createElement("div");
    const a = document.createElement("div");
    a.id = "a";
    const a1 = document.createElement("span");
    a1.id = "a1";
    const a2 = document.createElement("span");
    a2.id = "a2";
    a.appendChild(a1);
    a.appendChild(a2);
    const b = document.createElement("div");
    b.id = "b";
    const b1 = document.createElement("span");
    b1.id = "b1";
    const b2 = document.createElement("span");
    b2.id = "b2";
    const b2i = document.createElement("em");
    b2i.id = "b2i";
    b2.appendChild(b2i);
    b.appendChild(b1);
    b.appendChild(b2);
    const c = document.createElement("div");
    c.id = "c";
    root.appendChild(a);
    root.appendChild(b);
    root.appendChild(c);

    const filter = {
      acceptNode(node) {
        if (node.id === "b") return NodeFilter.FILTER_SKIP;
        if (node.id === "a2") return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );

    // Walk fully forward
    const nFwd = [];
    const lFwd = [];
    let n;
    while ((n = nativeWalker.nextNode()) !== null) nFwd.push(n.id);
    while ((n = libWalker.nextNode()) !== null) lFwd.push(n.id);
    expect(lFwd).toEqual(nFwd);

    // Walk fully backward
    const nBwd = [];
    const lBwd = [];
    while ((n = nativeWalker.previousNode()) !== null) nBwd.push(n.id);
    while ((n = libWalker.previousNode()) !== null) lBwd.push(n.id);
    expect(lBwd).toEqual(nBwd);
  });

  it("full forward then backward walk with SKIP parent", () => {
    const root = document.createElement("div");
    const a = document.createElement("div");
    a.id = "a";
    const b = document.createElement("div");
    b.id = "b";
    const c = document.createElement("div");
    c.id = "c";
    const c1 = document.createElement("span");
    c1.id = "c1";
    c.appendChild(c1);
    root.appendChild(a);
    root.appendChild(b);
    root.appendChild(c);

    const filter = {
      acceptNode(node) {
        return node.id === "b"
          ? NodeFilter.FILTER_SKIP
          : NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );

    // Walk fully forward
    const nFwd = [];
    const lFwd = [];
    let n;
    while ((n = nativeWalker.nextNode()) !== null) nFwd.push(n.id);
    while ((n = libWalker.nextNode()) !== null) lFwd.push(n.id);
    expect(lFwd).toEqual(nFwd);

    // Walk fully backward
    const nBwd = [];
    const lBwd = [];
    while ((n = nativeWalker.previousNode()) !== null) nBwd.push(n.id);
    while ((n = libWalker.previousNode()) !== null) lBwd.push(n.id);
    expect(lBwd).toEqual(nBwd);
  });
});

// ---------------------------------------------------------------------------
// lastChild – native parity
// ---------------------------------------------------------------------------

describe("native parity – lastChild()", () => {
  it("returns the last element child", () => {
    const { root } = buildSimpleTree();

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    expect(libWalker.lastChild()?.id).toBe(nativeWalker.lastChild()?.id);
  });

  it("lastChild with FILTER_SKIP skips to descendants", () => {
    //   root > a, b(SKIP) > b-inner
    // lastChild of root: b is SKIP, so descend into b and find b-inner.
    const root = document.createElement("div");
    const a = document.createElement("div");
    a.id = "a";
    const b = document.createElement("div");
    b.id = "b";
    const bInner = document.createElement("span");
    bInner.id = "b-inner";
    b.appendChild(bInner);
    root.appendChild(a);
    root.appendChild(b);

    const filter = {
      acceptNode(node) {
        return node.id === "b"
          ? NodeFilter.FILTER_SKIP
          : NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );

    const nativeResult = nativeWalker.lastChild();
    const libResult = libWalker.lastChild();

    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });

  it("lastChild with FILTER_REJECT skips to previous sibling", () => {
    //   root > a, b(REJECT) > b-inner
    // lastChild of root: b is REJECT (prune subtree), try a → ACCEPT.
    const root = document.createElement("div");
    const a = document.createElement("div");
    a.id = "a";
    const b = document.createElement("div");
    b.id = "b";
    const bInner = document.createElement("span");
    bInner.id = "b-inner";
    b.appendChild(bInner);
    root.appendChild(a);
    root.appendChild(b);

    const filter = {
      acceptNode(node) {
        return node.id === "b"
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );

    const nativeResult = nativeWalker.lastChild();
    const libResult = libWalker.lastChild();

    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });

  it("lastChild with SHOW_TEXT descends through invisible elements", () => {
    const root = document.createElement("div");
    const p = document.createElement("p");
    const text = document.createTextNode("hello");
    p.appendChild(text);
    root.appendChild(p);

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_TEXT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_TEXT);

    const nativeResult = nativeWalker.lastChild();
    const libResult = libWalker.lastChild();

    expect(libResult?.textContent ?? null).toBe(
      nativeResult?.textContent ?? null,
    );
  });

  it("lastChild then nextNode returns null at end of tree", () => {
    const root = document.createElement("div");
    const a = document.createElement("div");
    a.id = "a";
    const b = document.createElement("div");
    b.id = "b";
    const c = document.createElement("div");
    c.id = "c";
    root.appendChild(a);
    root.appendChild(b);
    root.appendChild(c);

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    nativeWalker.lastChild();
    libWalker.lastChild();

    expect(libWalker.nextNode()?.id ?? null).toBe(
      nativeWalker.nextNode()?.id ?? null,
    );
  });

  it("lastChild then previousNode walks backward", () => {
    const root = document.createElement("div");
    const a = document.createElement("div");
    a.id = "a";
    const b = document.createElement("div");
    b.id = "b";
    const c = document.createElement("div");
    c.id = "c";
    root.appendChild(a);
    root.appendChild(b);
    root.appendChild(c);

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    nativeWalker.lastChild();
    libWalker.lastChild();

    expect(libWalker.previousNode()?.id ?? null).toBe(
      nativeWalker.previousNode()?.id ?? null,
    );
  });

  it("lastChild then previousSibling walks to prior sibling", () => {
    const root = document.createElement("div");
    const a = document.createElement("div");
    a.id = "a";
    const b = document.createElement("div");
    b.id = "b";
    const c = document.createElement("div");
    c.id = "c";
    root.appendChild(a);
    root.appendChild(b);
    root.appendChild(c);

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    nativeWalker.lastChild();
    libWalker.lastChild();

    expect(libWalker.previousSibling()?.id ?? null).toBe(
      nativeWalker.previousSibling()?.id ?? null,
    );
  });
});

// ---------------------------------------------------------------------------
// Filter that throws an exception
// ---------------------------------------------------------------------------

describe("native parity – filter that throws an exception", () => {
  it("nextNode() propagates the exception from a function filter", () => {
    const root = document.createElement("div");
    const child = document.createElement("span");
    root.appendChild(child);

    const error = new Error("filter boom");
    const filter = () => { throw error; };

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);

    expect(() => nativeWalker.nextNode()).toThrow(error);
    expect(() => libWalker.nextNode()).toThrow(error);
  });

  it("nextNode() propagates the exception from an object filter", () => {
    const root = document.createElement("div");
    const child = document.createElement("span");
    root.appendChild(child);

    const error = new Error("acceptNode boom");
    const filter = {
      acceptNode() { throw error; },
    };

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);

    expect(() => nativeWalker.nextNode()).toThrow(error);
    expect(() => libWalker.nextNode()).toThrow(error);
  });

  it("firstChild() propagates the exception", () => {
    const root = document.createElement("div");
    const child = document.createElement("span");
    root.appendChild(child);

    const error = new Error("filter boom");
    const filter = () => { throw error; };

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);

    expect(() => nativeWalker.firstChild()).toThrow(error);
    expect(() => libWalker.firstChild()).toThrow(error);
  });

  it("lastChild() propagates the exception", () => {
    const root = document.createElement("div");
    const child = document.createElement("span");
    root.appendChild(child);

    const error = new Error("filter boom");
    const filter = () => { throw error; };

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);

    expect(() => nativeWalker.lastChild()).toThrow(error);
    expect(() => libWalker.lastChild()).toThrow(error);
  });

  it("parentNode() propagates the exception", () => {
    const root = document.createElement("div");
    const parent = document.createElement("div");
    parent.id = "parent";
    const child = document.createElement("span");
    child.id = "child";
    parent.appendChild(child);
    root.appendChild(parent);

    const error = new Error("filter boom");
    // Only throw when evaluating the parent, not the child
    const filter = (node) => {
      if (node.id === "parent") throw error;
      return NodeFilter.FILTER_ACCEPT;
    };

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);

    // Position at child
    nativeWalker.currentNode = child;
    libWalker.currentNode = child;

    expect(() => nativeWalker.parentNode()).toThrow(error);
    expect(() => libWalker.parentNode()).toThrow(error);
  });

  it("nextSibling() propagates the exception", () => {
    const root = document.createElement("div");
    const child1 = document.createElement("span");
    child1.id = "child1";
    const child2 = document.createElement("span");
    child2.id = "child2";
    root.appendChild(child1);
    root.appendChild(child2);

    const error = new Error("filter boom");
    const filter = (node) => {
      if (node.id === "child2") throw error;
      return NodeFilter.FILTER_ACCEPT;
    };

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);

    nativeWalker.currentNode = child1;
    libWalker.currentNode = child1;

    expect(() => nativeWalker.nextSibling()).toThrow(error);
    expect(() => libWalker.nextSibling()).toThrow(error);
  });

  it("previousSibling() propagates the exception", () => {
    const root = document.createElement("div");
    const child1 = document.createElement("span");
    child1.id = "child1";
    const child2 = document.createElement("span");
    child2.id = "child2";
    root.appendChild(child1);
    root.appendChild(child2);

    const error = new Error("filter boom");
    const filter = (node) => {
      if (node.id === "child1") throw error;
      return NodeFilter.FILTER_ACCEPT;
    };

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);

    nativeWalker.currentNode = child2;
    libWalker.currentNode = child2;

    expect(() => nativeWalker.previousSibling()).toThrow(error);
    expect(() => libWalker.previousSibling()).toThrow(error);
  });

  it("previousNode() propagates the exception", () => {
    const root = document.createElement("div");
    const child1 = document.createElement("span");
    child1.id = "child1";
    const child2 = document.createElement("span");
    child2.id = "child2";
    root.appendChild(child1);
    root.appendChild(child2);

    const error = new Error("filter boom");
    const filter = (node) => {
      if (node.id === "child1") throw error;
      return NodeFilter.FILTER_ACCEPT;
    };

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);

    nativeWalker.currentNode = child2;
    libWalker.currentNode = child2;

    expect(() => nativeWalker.previousNode()).toThrow(error);
    expect(() => libWalker.previousNode()).toThrow(error);
  });

  it("currentNode is unchanged after nextNode() throws", () => {
    const root = document.createElement("div");
    const child = document.createElement("span");
    root.appendChild(child);

    const error = new Error("filter boom");
    const filter = () => { throw error; };

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);

    expect(() => nativeWalker.nextNode()).toThrow(error);
    expect(() => libWalker.nextNode()).toThrow(error);

    expect(nativeWalker.currentNode).toBe(root);
    expect(libWalker.currentNode).toBe(root);
  });

  it("currentNode is unchanged after firstChild() throws", () => {
    const root = document.createElement("div");
    const child = document.createElement("span");
    root.appendChild(child);

    const error = new Error("filter boom");
    const filter = () => { throw error; };

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);

    expect(() => nativeWalker.firstChild()).toThrow(error);
    expect(() => libWalker.firstChild()).toThrow(error);

    expect(nativeWalker.currentNode).toBe(root);
    expect(libWalker.currentNode).toBe(root);
  });

  it("filter that throws on the second node leaves currentNode at the first accepted node (nextNode)", () => {
    const root = document.createElement("div");
    const child1 = document.createElement("span");
    child1.id = "child1";
    const child2 = document.createElement("span");
    child2.id = "child2";
    root.appendChild(child1);
    root.appendChild(child2);

    const error = new Error("filter boom");
    const filter = (node) => {
      if (node.id === "child2") throw error;
      return NodeFilter.FILTER_ACCEPT;
    };

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);

    // First nextNode succeeds (child1)
    expect(nativeWalker.nextNode()).toBe(child1);
    expect(libWalker.nextNode()).toBe(child1);

    // Second nextNode throws (child2)
    expect(() => nativeWalker.nextNode()).toThrow(error);
    expect(() => libWalker.nextNode()).toThrow(error);

    // currentNode should remain at child1 per native behavior
    expect(nativeWalker.currentNode).toBe(child1);
    expect(libWalker.currentNode).toBe(child1);
  });

  it("exception propagates non-Error throwables (e.g. string)", () => {
    const root = document.createElement("div");
    const child = document.createElement("span");
    root.appendChild(child);

    const filter = () => { throw "string error"; };

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);

    expect(() => nativeWalker.nextNode()).toThrow("string error");
    expect(() => libWalker.nextNode()).toThrow("string error");
  });
});

// ---------------------------------------------------------------------------
// currentNode setter to a node outside the root's subtree
// ---------------------------------------------------------------------------

describe("currentNode set outside root subtree", () => {
  it("recovery: set outside then back to root, nextNode traverses normally", () => {
    const { root } = buildSimpleTree();
    const outside = document.createElement("div");
    outside.id = "outside";

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Set to outside node and back
    nativeWalker.currentNode = outside;
    libWalker.currentNode = outside;
    nativeWalker.currentNode = root;
    libWalker.currentNode = root;

    const nativeResults = collectAll(nativeWalker).map((n) => n.id);
    const libResults = collectAll(libWalker).map((n) => n.id);
    expect(libResults).toEqual(nativeResults);
  });

  it("nextNode from detached node descends into its children", () => {
    const root = document.createElement("div");
    root.id = "root";
    root.appendChild(document.createElement("span"));

    const detached = document.createElement("section");
    const article = document.createElement("article");
    article.id = "article";
    detached.appendChild(article);

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    nativeWalker.currentNode = detached;
    libWalker.currentNode = detached;

    expect(libWalker.nextNode()?.id ?? null).toBe(
      nativeWalker.nextNode()?.id ?? null,
    );
  });

  it("firstChild from detached node returns its child", () => {
    const root = document.createElement("div");
    root.appendChild(document.createElement("span"));

    const detached = document.createElement("section");
    const article = document.createElement("article");
    article.id = "article";
    detached.appendChild(article);

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    nativeWalker.currentNode = detached;
    libWalker.currentNode = detached;

    expect(libWalker.firstChild()?.id ?? null).toBe(
      nativeWalker.firstChild()?.id ?? null,
    );
  });

  it("lastChild from detached node returns its last child", () => {
    const root = document.createElement("div");
    root.appendChild(document.createElement("span"));

    const detached = document.createElement("section");
    const first = document.createElement("article");
    first.id = "first";
    const last = document.createElement("aside");
    last.id = "last";
    detached.appendChild(first);
    detached.appendChild(last);

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    nativeWalker.currentNode = detached;
    libWalker.currentNode = detached;

    expect(libWalker.lastChild()?.id ?? null).toBe(
      nativeWalker.lastChild()?.id ?? null,
    );
  });

  it("parentNode from detached node returns null", () => {
    const root = document.createElement("div");
    root.appendChild(document.createElement("span"));

    const detached = document.createElement("section");

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    nativeWalker.currentNode = detached;
    libWalker.currentNode = detached;

    expect(libWalker.parentNode()).toBe(nativeWalker.parentNode());
  });

  it("previousNode from detached node returns null", () => {
    const root = document.createElement("div");
    root.appendChild(document.createElement("span"));

    const detached = document.createElement("section");

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    nativeWalker.currentNode = detached;
    libWalker.currentNode = detached;

    expect(libWalker.previousNode()).toBe(nativeWalker.previousNode());
  });

  it("nextSibling from detached node returns null", () => {
    const root = document.createElement("div");
    root.appendChild(document.createElement("span"));

    const detached = document.createElement("section");

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    nativeWalker.currentNode = detached;
    libWalker.currentNode = detached;

    expect(libWalker.nextSibling()).toBe(nativeWalker.nextSibling());
  });

  it("previousSibling from detached node returns null", () => {
    const root = document.createElement("div");
    root.appendChild(document.createElement("span"));

    const detached = document.createElement("section");

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    nativeWalker.currentNode = detached;
    libWalker.currentNode = detached;

    expect(libWalker.previousSibling()).toBe(nativeWalker.previousSibling());
  });

  it("nextNode from detached node with nested children traverses them", () => {
    const root = document.createElement("div");
    root.appendChild(document.createElement("span"));

    const detached = document.createElement("section");
    const child = document.createElement("article");
    child.id = "child";
    const grandchild = document.createElement("em");
    grandchild.id = "grandchild";
    child.appendChild(grandchild);
    detached.appendChild(child);

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    nativeWalker.currentNode = detached;
    libWalker.currentNode = detached;

    // First nextNode
    expect(libWalker.nextNode()?.id ?? null).toBe(
      nativeWalker.nextNode()?.id ?? null,
    );
    // Second nextNode (grandchild)
    expect(libWalker.nextNode()?.id ?? null).toBe(
      nativeWalker.nextNode()?.id ?? null,
    );
    // Third nextNode (exhausted)
    expect(libWalker.nextNode()).toBe(nativeWalker.nextNode());
  });

  it("firstChild with SHOW_TEXT from detached node finds text descendants", () => {
    const root = document.createElement("div");
    root.textContent = "root text";

    const detached = document.createElement("section");
    const child = document.createElement("p");
    child.textContent = "detached text";
    detached.appendChild(child);

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_TEXT);

    nativeWalker.currentNode = detached;
    libWalker.currentNode = detached;

    expect(libWalker.firstChild()?.textContent ?? null).toBe(
      nativeWalker.firstChild()?.textContent ?? null,
    );
  });

  it("set to child of detached node, parentNode returns the detached parent", () => {
    const root = document.createElement("div");
    root.appendChild(document.createElement("span"));

    const detached = document.createElement("section");
    const child = document.createElement("article");
    child.id = "child";
    detached.appendChild(child);

    const nativeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    nativeWalker.currentNode = child;
    libWalker.currentNode = child;

    expect(libWalker.parentNode()?.nodeName ?? null).toBe(
      nativeWalker.parentNode()?.nodeName ?? null,
    );
  });
});

// ---------------------------------------------------------------------------
// Tests for sibling walk-up edge cases
// ---------------------------------------------------------------------------

describe("native parity – previousSibling() walking up through FILTER_REJECT parent", () => {
  it("escapes through REJECT parent to reach uncle (previousSibling)", () => {
    //   root > uncle, parent(REJECT) > child
    // Per the DOM spec's "traverse siblings" algorithm, only FILTER_ACCEPT
    // stops the walk-up. FILTER_REJECT is treated identically to
    // FILTER_SKIP, so the walker escapes through the REJECT parent to
    // reach uncle.
    const root = document.createElement("div");
    const uncle = document.createElement("div");
    uncle.id = "uncle";
    const parent = document.createElement("div");
    parent.id = "parent";
    const child = document.createElement("span");
    child.id = "child";
    parent.appendChild(child);
    root.appendChild(uncle);
    root.appendChild(parent);

    const filter = {
      acceptNode(node) {
        return node.id === "parent"
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );

    // Position directly at child via currentNode setter (parent is REJECT
    // so nextNode won't reach child through normal traversal).
    nativeWalker.currentNode = child;
    libWalker.currentNode = child;

    const nativeResult = nativeWalker.previousSibling();
    const libResult = libWalker.previousSibling();

    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });

  it("returns null with multiple children under REJECT parent (previousSibling from first child)", () => {
    //   root > uncle, parent(REJECT) > [child1, child2]
    // previousSibling from child1 should return null.
    const root = document.createElement("div");
    const uncle = document.createElement("div");
    uncle.id = "uncle";
    const parent = document.createElement("div");
    parent.id = "parent";
    const child1 = document.createElement("span");
    child1.id = "child1";
    const child2 = document.createElement("span");
    child2.id = "child2";
    parent.appendChild(child1);
    parent.appendChild(child2);
    root.appendChild(uncle);
    root.appendChild(parent);

    const filter = {
      acceptNode(node) {
        return node.id === "parent"
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );

    nativeWalker.currentNode = child1;
    libWalker.currentNode = child1;

    const nativeResult = nativeWalker.previousSibling();
    const libResult = libWalker.previousSibling();

    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });

  it("returns sibling under REJECT parent (previousSibling from second child)", () => {
    //   root > uncle, parent(REJECT) > [child1, child2]
    // previousSibling from child2 should return child1 (sibling lookup
    // within the rejected parent).
    const root = document.createElement("div");
    const uncle = document.createElement("div");
    uncle.id = "uncle";
    const parent = document.createElement("div");
    parent.id = "parent";
    const child1 = document.createElement("span");
    child1.id = "child1";
    const child2 = document.createElement("span");
    child2.id = "child2";
    parent.appendChild(child1);
    parent.appendChild(child2);
    root.appendChild(uncle);
    root.appendChild(parent);

    const filter = {
      acceptNode(node) {
        return node.id === "parent"
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );

    nativeWalker.currentNode = child2;
    libWalker.currentNode = child2;

    const nativeResult = nativeWalker.previousSibling();
    const libResult = libWalker.previousSibling();

    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });
});

describe("native parity – nextSibling() walking up through multiple FILTER_SKIP parents", () => {
  it("escapes through two levels of SKIP parents to reach great-uncle", () => {
    //   root > grandparent(SKIP) > parent(SKIP) > child
    //        > greatUncle
    // nextSibling from child should walk up through parent (SKIP) and
    // grandparent (SKIP) to reach greatUncle.
    const root = document.createElement("div");
    const grandparent = document.createElement("div");
    grandparent.id = "grandparent";
    const parent = document.createElement("div");
    parent.id = "parent";
    const child = document.createElement("span");
    child.id = "child";
    parent.appendChild(child);
    grandparent.appendChild(parent);
    const greatUncle = document.createElement("div");
    greatUncle.id = "greatUncle";
    root.appendChild(grandparent);
    root.appendChild(greatUncle);

    const filter = {
      acceptNode(node) {
        if (node.id === "grandparent" || node.id === "parent") {
          return NodeFilter.FILTER_SKIP;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );

    // Navigate to child (both parents are skipped)
    nativeWalker.nextNode(); // child
    libWalker.nextNode();

    expect(nativeWalker.currentNode.id).toBe("child");
    expect(libWalker.currentNode.id).toBe("child");

    const nativeResult = nativeWalker.nextSibling();
    const libResult = libWalker.nextSibling();

    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });

  it("escapes through three levels of SKIP parents", () => {
    //   root > gp(SKIP) > p(SKIP) > mid(SKIP) > child
    //        > target
    const root = document.createElement("div");
    const gp = document.createElement("div");
    gp.id = "gp";
    const p = document.createElement("div");
    p.id = "p";
    const mid = document.createElement("div");
    mid.id = "mid";
    const child = document.createElement("span");
    child.id = "child";
    mid.appendChild(child);
    p.appendChild(mid);
    gp.appendChild(p);
    const target = document.createElement("div");
    target.id = "target";
    root.appendChild(gp);
    root.appendChild(target);

    const filter = {
      acceptNode(node) {
        if (node.id === "gp" || node.id === "p" || node.id === "mid") {
          return NodeFilter.FILTER_SKIP;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );

    nativeWalker.nextNode(); // child
    libWalker.nextNode();

    expect(nativeWalker.currentNode.id).toBe("child");
    expect(libWalker.currentNode.id).toBe("child");

    const nativeResult = nativeWalker.nextSibling();
    const libResult = libWalker.nextSibling();

    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });

  it("returns null when all ancestor SKIP parents have no further siblings", () => {
    //   root > gp(SKIP) > parent(SKIP) > child
    // No sibling of grandparent at root level.
    const root = document.createElement("div");
    const gp = document.createElement("div");
    gp.id = "gp";
    const parent = document.createElement("div");
    parent.id = "parent";
    const child = document.createElement("span");
    child.id = "child";
    parent.appendChild(child);
    gp.appendChild(parent);
    root.appendChild(gp);

    const filter = {
      acceptNode(node) {
        if (node.id === "gp" || node.id === "parent") {
          return NodeFilter.FILTER_SKIP;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );

    nativeWalker.nextNode();
    libWalker.nextNode();

    expect(nativeWalker.currentNode.id).toBe("child");
    expect(libWalker.currentNode.id).toBe("child");

    const nativeResult = nativeWalker.nextSibling();
    const libResult = libWalker.nextSibling();

    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });
});

describe("native parity – previousSibling() walking up through multiple FILTER_SKIP parents", () => {
  it("escapes through two levels of SKIP parents to reach uncle", () => {
    //   root > uncle, grandparent(SKIP) > parent(SKIP) > child
    // previousSibling from child should walk up through two SKIP parents.
    const root = document.createElement("div");
    const uncle = document.createElement("div");
    uncle.id = "uncle";
    const grandparent = document.createElement("div");
    grandparent.id = "grandparent";
    const parent = document.createElement("div");
    parent.id = "parent";
    const child = document.createElement("span");
    child.id = "child";
    parent.appendChild(child);
    grandparent.appendChild(parent);
    root.appendChild(uncle);
    root.appendChild(grandparent);

    const filter = {
      acceptNode(node) {
        if (node.id === "grandparent" || node.id === "parent") {
          return NodeFilter.FILTER_SKIP;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );

    // Navigate: uncle, then child (both parents skipped)
    nativeWalker.nextNode(); // uncle
    nativeWalker.nextNode(); // child
    libWalker.nextNode();
    libWalker.nextNode();

    expect(nativeWalker.currentNode.id).toBe("child");
    expect(libWalker.currentNode.id).toBe("child");

    const nativeResult = nativeWalker.previousSibling();
    const libResult = libWalker.previousSibling();

    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });

  it("escapes through three levels of SKIP parents to reach uncle", () => {
    //   root > uncle, gp(SKIP) > p(SKIP) > mid(SKIP) > child
    const root = document.createElement("div");
    const uncle = document.createElement("div");
    uncle.id = "uncle";
    const gp = document.createElement("div");
    gp.id = "gp";
    const p = document.createElement("div");
    p.id = "p";
    const mid = document.createElement("div");
    mid.id = "mid";
    const child = document.createElement("span");
    child.id = "child";
    mid.appendChild(child);
    p.appendChild(mid);
    gp.appendChild(p);
    root.appendChild(uncle);
    root.appendChild(gp);

    const filter = {
      acceptNode(node) {
        if (node.id === "gp" || node.id === "p" || node.id === "mid") {
          return NodeFilter.FILTER_SKIP;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );

    nativeWalker.nextNode(); // uncle
    nativeWalker.nextNode(); // child
    libWalker.nextNode();
    libWalker.nextNode();

    expect(nativeWalker.currentNode.id).toBe("child");
    expect(libWalker.currentNode.id).toBe("child");

    const nativeResult = nativeWalker.previousSibling();
    const libResult = libWalker.previousSibling();

    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });

  it("returns null when all ancestor SKIP parents have no prior siblings", () => {
    //   root > gp(SKIP) > parent(SKIP) > child
    // No sibling before grandparent at root level.
    const root = document.createElement("div");
    const gp = document.createElement("div");
    gp.id = "gp";
    const parent = document.createElement("div");
    parent.id = "parent";
    const child = document.createElement("span");
    child.id = "child";
    parent.appendChild(child);
    gp.appendChild(parent);
    root.appendChild(gp);

    const filter = {
      acceptNode(node) {
        if (node.id === "gp" || node.id === "parent") {
          return NodeFilter.FILTER_SKIP;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );

    nativeWalker.nextNode();
    libWalker.nextNode();

    expect(nativeWalker.currentNode.id).toBe("child");
    expect(libWalker.currentNode.id).toBe("child");

    const nativeResult = nativeWalker.previousSibling();
    const libResult = libWalker.previousSibling();

    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });
});

describe("native parity – firstChild() through multiple FILTER_SKIP levels then nextNode()", () => {
  it("firstChild descends through two SKIP levels, then nextNode continues correctly", () => {
    //   root > wrapper(SKIP) > inner(SKIP) > target
    //        > afterWrapper
    // firstChild from root should descend through both SKIP nodes to
    // reach target. Then nextNode should continue to afterWrapper.
    const root = document.createElement("div");
    const wrapper = document.createElement("div");
    wrapper.id = "wrapper";
    const inner = document.createElement("div");
    inner.id = "inner";
    const target = document.createElement("span");
    target.id = "target";
    inner.appendChild(target);
    wrapper.appendChild(inner);
    const afterWrapper = document.createElement("div");
    afterWrapper.id = "afterWrapper";
    root.appendChild(wrapper);
    root.appendChild(afterWrapper);

    const filter = {
      acceptNode(node) {
        if (node.id === "wrapper" || node.id === "inner") {
          return NodeFilter.FILTER_SKIP;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );

    // firstChild should descend through wrapper(SKIP) > inner(SKIP) > target
    const nativeFC = nativeWalker.firstChild();
    const libFC = libWalker.firstChild();

    expect(libFC?.id ?? null).toBe(nativeFC?.id ?? null);

    // nextNode should continue to afterWrapper
    const nativeNext = nativeWalker.nextNode();
    const libNext = libWalker.nextNode();

    expect(libNext?.id ?? null).toBe(nativeNext?.id ?? null);

    // Should be exhausted
    expect(libWalker.nextNode()).toBe(nativeWalker.nextNode());
  });

  it("firstChild descends through three SKIP levels, then nextNode collects remaining", () => {
    //   root > a(SKIP) > b(SKIP) > c(SKIP) > deep
    //        > sibling1
    //        > sibling2
    const root = document.createElement("div");
    const a = document.createElement("div");
    a.id = "a";
    const b = document.createElement("div");
    b.id = "b";
    const c = document.createElement("div");
    c.id = "c";
    const deep = document.createElement("span");
    deep.id = "deep";
    c.appendChild(deep);
    b.appendChild(c);
    a.appendChild(b);
    const sibling1 = document.createElement("div");
    sibling1.id = "sibling1";
    const sibling2 = document.createElement("div");
    sibling2.id = "sibling2";
    root.appendChild(a);
    root.appendChild(sibling1);
    root.appendChild(sibling2);

    const filter = {
      acceptNode(node) {
        if (node.id === "a" || node.id === "b" || node.id === "c") {
          return NodeFilter.FILTER_SKIP;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );

    const nativeFC = nativeWalker.firstChild();
    const libFC = libWalker.firstChild();

    expect(libFC?.id ?? null).toBe(nativeFC?.id ?? null);

    // Collect remaining
    const nativeRemaining = collectAll(nativeWalker);
    const libRemaining = collectAll(libWalker);

    expect(libRemaining.map((n) => n.id)).toEqual(
      nativeRemaining.map((n) => n.id),
    );
  });

  it("firstChild through SKIP with multiple children at each level, then nextNode", () => {
    //   root > outer(SKIP) > [inner1(SKIP) > [leaf1, leaf2], inner2]
    //        > after
    const root = document.createElement("div");
    const outer = document.createElement("div");
    outer.id = "outer";
    const inner1 = document.createElement("div");
    inner1.id = "inner1";
    const leaf1 = document.createElement("span");
    leaf1.id = "leaf1";
    const leaf2 = document.createElement("span");
    leaf2.id = "leaf2";
    inner1.appendChild(leaf1);
    inner1.appendChild(leaf2);
    const inner2 = document.createElement("div");
    inner2.id = "inner2";
    outer.appendChild(inner1);
    outer.appendChild(inner2);
    const after = document.createElement("div");
    after.id = "after";
    root.appendChild(outer);
    root.appendChild(after);

    const filter = {
      acceptNode(node) {
        if (node.id === "outer" || node.id === "inner1") {
          return NodeFilter.FILTER_SKIP;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );

    const nativeFC = nativeWalker.firstChild();
    const libFC = libWalker.firstChild();

    expect(libFC?.id ?? null).toBe(nativeFC?.id ?? null);

    const nativeRemaining = collectAll(nativeWalker);
    const libRemaining = collectAll(libWalker);

    expect(libRemaining.map((n) => n.id)).toEqual(
      nativeRemaining.map((n) => n.id),
    );
  });
});

describe("native parity – interleaved lastChild / previousSibling / nextNode sequences", () => {
  it("lastChild then previousSibling then nextNode", () => {
    //   root > [a > [a1, a2], b, c]
    // lastChild -> c, previousSibling -> b, nextNode -> c
    const root = document.createElement("div");
    const a = document.createElement("div");
    a.id = "a";
    const a1 = document.createElement("span");
    a1.id = "a1";
    const a2 = document.createElement("span");
    a2.id = "a2";
    a.appendChild(a1);
    a.appendChild(a2);
    const b = document.createElement("div");
    b.id = "b";
    const c = document.createElement("div");
    c.id = "c";
    root.appendChild(a);
    root.appendChild(b);
    root.appendChild(c);

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // lastChild -> c
    expect(libWalker.lastChild()?.id).toBe(nativeWalker.lastChild()?.id);
    // previousSibling -> b
    expect(libWalker.previousSibling()?.id).toBe(
      nativeWalker.previousSibling()?.id,
    );
    // nextNode from b -> should go into b's children or next sibling
    const nativeNext = nativeWalker.nextNode();
    const libNext = libWalker.nextNode();
    expect(libNext?.id ?? null).toBe(nativeNext?.id ?? null);

    // Collect remaining
    const nativeRemaining = collectAll(nativeWalker);
    const libRemaining = collectAll(libWalker);
    expect(libRemaining.map((n) => n.id)).toEqual(
      nativeRemaining.map((n) => n.id),
    );
  });

  it("lastChild, previousSibling, previousSibling, nextNode sequence", () => {
    const root = document.createElement("div");
    const a = document.createElement("div");
    a.id = "a";
    const b = document.createElement("div");
    b.id = "b";
    const c = document.createElement("div");
    c.id = "c";
    const d = document.createElement("div");
    d.id = "d";
    root.appendChild(a);
    root.appendChild(b);
    root.appendChild(c);
    root.appendChild(d);

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // lastChild -> d
    expect(libWalker.lastChild()?.id).toBe(nativeWalker.lastChild()?.id);
    // previousSibling -> c
    expect(libWalker.previousSibling()?.id).toBe(
      nativeWalker.previousSibling()?.id,
    );
    // previousSibling -> b
    expect(libWalker.previousSibling()?.id).toBe(
      nativeWalker.previousSibling()?.id,
    );
    // nextNode from b
    const nativeNext = nativeWalker.nextNode();
    const libNext = libWalker.nextNode();
    expect(libNext?.id ?? null).toBe(nativeNext?.id ?? null);

    // Collect remaining
    const nativeRemaining = collectAll(nativeWalker);
    const libRemaining = collectAll(libWalker);
    expect(libRemaining.map((n) => n.id)).toEqual(
      nativeRemaining.map((n) => n.id),
    );
  });

  it("lastChild into nested tree, previousSibling, nextNode across subtrees", () => {
    //   root > [a > [a1 > [a1i], a2], b > [b1, b2]]
    const root = document.createElement("div");
    const a = document.createElement("div");
    a.id = "a";
    const a1 = document.createElement("div");
    a1.id = "a1";
    const a1i = document.createElement("span");
    a1i.id = "a1i";
    a1.appendChild(a1i);
    const a2 = document.createElement("div");
    a2.id = "a2";
    a.appendChild(a1);
    a.appendChild(a2);
    const b = document.createElement("div");
    b.id = "b";
    const b1 = document.createElement("span");
    b1.id = "b1";
    const b2 = document.createElement("span");
    b2.id = "b2";
    b.appendChild(b1);
    b.appendChild(b2);
    root.appendChild(a);
    root.appendChild(b);

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // lastChild -> b
    expect(libWalker.lastChild()?.id).toBe(nativeWalker.lastChild()?.id);
    // previousSibling -> a
    expect(libWalker.previousSibling()?.id).toBe(
      nativeWalker.previousSibling()?.id,
    );
    // nextNode from a -> a1
    expect(libWalker.nextNode()?.id).toBe(nativeWalker.nextNode()?.id);
    // nextNode from a1 -> a1i
    expect(libWalker.nextNode()?.id).toBe(nativeWalker.nextNode()?.id);

    // Collect remaining
    const nativeRemaining = collectAll(nativeWalker);
    const libRemaining = collectAll(libWalker);
    expect(libRemaining.map((n) => n.id)).toEqual(
      nativeRemaining.map((n) => n.id),
    );
  });

  it("interleaved lastChild, previousSibling, nextNode with FILTER_SKIP", () => {
    //   root > [a, b(SKIP) > [b1, b2], c]
    const root = document.createElement("div");
    const a = document.createElement("div");
    a.id = "a";
    const b = document.createElement("div");
    b.id = "b";
    const b1 = document.createElement("span");
    b1.id = "b1";
    const b2 = document.createElement("span");
    b2.id = "b2";
    b.appendChild(b1);
    b.appendChild(b2);
    const c = document.createElement("div");
    c.id = "c";
    root.appendChild(a);
    root.appendChild(b);
    root.appendChild(c);

    const filter = {
      acceptNode(node) {
        return node.id === "b"
          ? NodeFilter.FILTER_SKIP
          : NodeFilter.FILTER_ACCEPT;
      },
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );

    // lastChild -> c (b is SKIP, but c is the last child and ACCEPT)
    expect(libWalker.lastChild()?.id).toBe(nativeWalker.lastChild()?.id);
    // previousSibling -> b2 (b is SKIP, so b's children are "promoted")
    expect(libWalker.previousSibling()?.id).toBe(
      nativeWalker.previousSibling()?.id,
    );
    // nextNode from b2
    const nativeNext = nativeWalker.nextNode();
    const libNext = libWalker.nextNode();
    expect(libNext?.id ?? null).toBe(nativeNext?.id ?? null);

    // Collect remaining
    const nativeRemaining = collectAll(nativeWalker);
    const libRemaining = collectAll(libWalker);
    expect(libRemaining.map((n) => n.id)).toEqual(
      nativeRemaining.map((n) => n.id),
    );
  });

  it("lastChild, nextNode, previousSibling, nextNode zigzag", () => {
    const root = document.createElement("div");
    const a = document.createElement("div");
    a.id = "a";
    const a1 = document.createElement("span");
    a1.id = "a1";
    const a2 = document.createElement("span");
    a2.id = "a2";
    a.appendChild(a1);
    a.appendChild(a2);
    const b = document.createElement("div");
    b.id = "b";
    root.appendChild(a);
    root.appendChild(b);

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // lastChild -> b
    expect(libWalker.lastChild()?.id).toBe(nativeWalker.lastChild()?.id);
    // nextNode from b -> null (end of tree)
    expect(libWalker.nextNode()?.id ?? null).toBe(
      nativeWalker.nextNode()?.id ?? null,
    );
    // previousSibling from b (currentNode should still be b since nextNode returned null)
    expect(libWalker.previousSibling()?.id ?? null).toBe(
      nativeWalker.previousSibling()?.id ?? null,
    );
    // nextNode from a
    const nativeNext = nativeWalker.nextNode();
    const libNext = libWalker.nextNode();
    expect(libNext?.id ?? null).toBe(nativeNext?.id ?? null);

    // Collect remaining
    const nativeRemaining = collectAll(nativeWalker);
    const libRemaining = collectAll(libWalker);
    expect(libRemaining.map((n) => n.id)).toEqual(
      nativeRemaining.map((n) => n.id),
    );
  });
});

// ---------------------------------------------------------------------------
// DOM mutation during traversal
//
// The native TreeWalker operates on a live DOM — it reads the current state
// of the tree at each navigation step.  These tests verify that the library
// behaves identically when the DOM is mutated between navigation calls.
// ---------------------------------------------------------------------------

describe("native parity – appendChild during traversal", () => {
  it("visits a child appended to root after traversal has started", () => {
    const { root, a } = buildWiderTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Advance both to 'a'
    const nn = nativeWalker.nextNode();
    const ln = libWalker.nextNode();
    expect(nn).toBe(a);
    expect(ln).toBe(a);

    // Mutate: append a new child to root
    const newChild = document.createElement("div");
    newChild.id = "appended";
    root.appendChild(newChild);

    // Collect remaining
    const nativeRemaining = collectAll(nativeWalker).map((n) => n.id ?? n.nodeName);
    const libRemaining = collectAll(libWalker).map((n) => n.id ?? n.nodeName);
    expect(libRemaining).toEqual(nativeRemaining);
  });

  it("visits a child appended to an unvisited node", () => {
    const { root, a, b } = buildWiderTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Advance both to 'a'
    nativeWalker.nextNode();
    libWalker.nextNode();

    // Mutate: append a new child to 'b' (not yet visited)
    const newChild = document.createElement("em");
    newChild.id = "b-new";
    b.appendChild(newChild);

    const nativeRemaining = collectAll(nativeWalker).map((n) => n.id ?? n.nodeName);
    const libRemaining = collectAll(libWalker).map((n) => n.id ?? n.nodeName);
    expect(libRemaining).toEqual(nativeRemaining);
  });

  it("visits a child appended to a node whose children were already snapshotted", () => {
    const { root, a, a1 } = buildWiderTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Advance both to 'a', then to 'a1' (descending into a's children)
    nativeWalker.nextNode(); // a
    libWalker.nextNode(); // a
    nativeWalker.nextNode(); // a1
    libWalker.nextNode(); // a1

    // Mutate: append a new child to 'a' (already descended into)
    const newChild = document.createElement("span");
    newChild.id = "a3";
    a.appendChild(newChild);

    const nativeRemaining = collectAll(nativeWalker).map((n) => n.id ?? n.nodeName);
    const libRemaining = collectAll(libWalker).map((n) => n.id ?? n.nodeName);
    expect(libRemaining).toEqual(nativeRemaining);
  });

  it("finds an appended child via firstChild()", () => {
    const root = document.createElement("div");
    root.id = "root";
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Root starts with no children
    expect(nativeWalker.firstChild()).toBeNull();
    expect(libWalker.firstChild()).toBeNull();

    // Mutate: add a child
    const child = document.createElement("span");
    child.id = "dynamic";
    root.appendChild(child);

    // firstChild should now find it
    const nativeResult = nativeWalker.firstChild();
    const libResult = libWalker.firstChild();
    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });

  it("visits a deeply appended node after ancestor was already pushed to stack", () => {
    const { root, b, b1 } = buildWiderTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Advance to 'a' (first child of root)
    nativeWalker.nextNode();
    libWalker.nextNode();

    // Mutate: append a deep child to b1
    const deepChild = document.createElement("strong");
    deepChild.id = "b1-deep";
    b1.appendChild(deepChild);

    const nativeRemaining = collectAll(nativeWalker).map((n) => n.id ?? n.nodeName);
    const libRemaining = collectAll(libWalker).map((n) => n.id ?? n.nodeName);
    expect(libRemaining).toEqual(nativeRemaining);
  });
});

describe("native parity – removeChild during traversal", () => {
  it("skips a removed next sibling on nextNode()", () => {
    const { root, a, a1, a2 } = buildWiderTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Advance to a1
    nativeWalker.nextNode(); // a
    libWalker.nextNode();
    nativeWalker.nextNode(); // a1
    libWalker.nextNode();

    // Remove a2 (next sibling of a1 under 'a')
    a.removeChild(a2);

    const nativeRemaining = collectAll(nativeWalker).map((n) => n.id ?? n.nodeName);
    const libRemaining = collectAll(libWalker).map((n) => n.id ?? n.nodeName);
    expect(libRemaining).toEqual(nativeRemaining);
  });

  it("handles removal of a node already visited (no effect on future traversal)", () => {
    const { root, a, a1, a2 } = buildWiderTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Advance to a2 (past a1)
    nativeWalker.nextNode(); // a
    libWalker.nextNode();
    nativeWalker.nextNode(); // a1
    libWalker.nextNode();
    nativeWalker.nextNode(); // a2
    libWalker.nextNode();

    // Remove a1 (already visited)
    a.removeChild(a1);

    const nativeRemaining = collectAll(nativeWalker).map((n) => n.id ?? n.nodeName);
    const libRemaining = collectAll(libWalker).map((n) => n.id ?? n.nodeName);
    expect(libRemaining).toEqual(nativeRemaining);
  });

  it("navigates from currentNode after it is removed from the tree", () => {
    const { root, a, a1 } = buildWiderTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Advance to a1
    nativeWalker.nextNode(); // a
    libWalker.nextNode();
    nativeWalker.nextNode(); // a1
    libWalker.nextNode();

    // Remove a1 (currentNode) from its parent
    a.removeChild(a1);

    // Try nextNode from the now-detached node
    const nativeNext = nativeWalker.nextNode();
    const libNext = libWalker.nextNode();
    expect(libNext?.id ?? null).toBe(nativeNext?.id ?? null);

    // Try parentNode from the detached node
    const nativeParent = nativeWalker.parentNode();
    const libParent = libWalker.parentNode();
    expect(libParent?.id ?? null).toBe(nativeParent?.id ?? null);
  });

  it("skips a removed child from a snapshotted stack frame", () => {
    const { root, a, b, b1 } = buildWiderTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Advance to a (root's children are now snapshotted in stack)
    nativeWalker.nextNode(); // a
    libWalker.nextNode();

    // Remove 'b' from root before it's visited
    root.removeChild(b);

    const nativeRemaining = collectAll(nativeWalker).map((n) => n.id ?? n.nodeName);
    const libRemaining = collectAll(libWalker).map((n) => n.id ?? n.nodeName);
    expect(libRemaining).toEqual(nativeRemaining);
  });

  it("reflects removal when calling lastChild()", () => {
    const { root, a, b, c } = buildWiderTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Remove the last child 'c'
    root.removeChild(c);

    // lastChild should now be 'b' (or whatever native says)
    const nativeResult = nativeWalker.lastChild();
    const libResult = libWalker.lastChild();
    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });
});

describe("native parity – insertBefore during traversal", () => {
  it("visits a node inserted between currentNode and the next node", () => {
    const { root, a, a1, a2 } = buildWiderTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Advance to a1
    nativeWalker.nextNode(); // a
    libWalker.nextNode();
    nativeWalker.nextNode(); // a1
    libWalker.nextNode();

    // Insert a new node between a1 and a2
    const inserted = document.createElement("span");
    inserted.id = "a1b";
    a.insertBefore(inserted, a2);

    const nativeRemaining = collectAll(nativeWalker).map((n) => n.id ?? n.nodeName);
    const libRemaining = collectAll(libWalker).map((n) => n.id ?? n.nodeName);
    expect(libRemaining).toEqual(nativeRemaining);
  });

  it("does not revisit a node inserted before currentNode", () => {
    const { root, a, a1 } = buildWiderTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Advance to a1
    nativeWalker.nextNode(); // a
    libWalker.nextNode();
    nativeWalker.nextNode(); // a1
    libWalker.nextNode();

    // Insert a node before a1 (already visited position)
    const inserted = document.createElement("span");
    inserted.id = "a0";
    a.insertBefore(inserted, a1);

    const nativeRemaining = collectAll(nativeWalker).map((n) => n.id ?? n.nodeName);
    const libRemaining = collectAll(libWalker).map((n) => n.id ?? n.nodeName);
    expect(libRemaining).toEqual(nativeRemaining);
  });

  it("visits a new first child inserted into an unvisited parent", () => {
    const { root, c } = buildWiderTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // c is an empty element — insert a child into it before we get there
    const inserted = document.createElement("em");
    inserted.id = "c-child";
    c.appendChild(inserted);

    const nativeAll = collectAll(nativeWalker).map((n) => n.id ?? n.nodeName);
    const libAll = collectAll(libWalker).map((n) => n.id ?? n.nodeName);
    expect(libAll).toEqual(nativeAll);
  });

  it("finds an inserted node via nextSibling()", () => {
    const { root, a, a1, a2 } = buildWiderTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Navigate to a1 via firstChild
    nativeWalker.firstChild(); // a
    libWalker.firstChild();
    nativeWalker.firstChild(); // a1
    libWalker.firstChild();

    // Insert a node right after a1
    const inserted = document.createElement("span");
    inserted.id = "a1b";
    a.insertBefore(inserted, a2);

    // nextSibling should find the inserted node
    const nativeResult = nativeWalker.nextSibling();
    const libResult = libWalker.nextSibling();
    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);

    // Continue collecting
    const nativeRemaining = collectAll(nativeWalker).map((n) => n.id ?? n.nodeName);
    const libRemaining = collectAll(libWalker).map((n) => n.id ?? n.nodeName);
    expect(libRemaining).toEqual(nativeRemaining);
  });
});

describe("native parity – replaceChild during traversal", () => {
  it("visits a replacement node instead of the original", () => {
    const { root, a, a2 } = buildWiderTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Advance to a (descend into root)
    nativeWalker.nextNode(); // a
    libWalker.nextNode();

    // Replace a2 with a new node before we visit it
    const replacement = document.createElement("span");
    replacement.id = "a2-replaced";
    a.replaceChild(replacement, a2);

    const nativeRemaining = collectAll(nativeWalker).map((n) => n.id ?? n.nodeName);
    const libRemaining = collectAll(libWalker).map((n) => n.id ?? n.nodeName);
    expect(libRemaining).toEqual(nativeRemaining);
  });

  it("does not revisit the replacement of an already-visited node", () => {
    const { root, a, a1, a2 } = buildWiderTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Advance past a1
    nativeWalker.nextNode(); // a
    libWalker.nextNode();
    nativeWalker.nextNode(); // a1
    libWalker.nextNode();

    // Replace a1 (already visited) with a new node
    const replacement = document.createElement("span");
    replacement.id = "a1-replaced";
    a.replaceChild(replacement, a1);

    const nativeRemaining = collectAll(nativeWalker).map((n) => n.id ?? n.nodeName);
    const libRemaining = collectAll(libWalker).map((n) => n.id ?? n.nodeName);
    expect(libRemaining).toEqual(nativeRemaining);
  });

  it("handles replacement of currentNode then navigates", () => {
    const { root, a, a1, a2 } = buildWiderTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Advance to a1
    nativeWalker.nextNode(); // a
    libWalker.nextNode();
    nativeWalker.nextNode(); // a1
    libWalker.nextNode();

    // Replace a1 (currentNode) with a different node
    const replacement = document.createElement("span");
    replacement.id = "a1-replaced";
    a.replaceChild(replacement, a1);

    // nextNode from the now-detached currentNode
    const nativeNext = nativeWalker.nextNode();
    const libNext = libWalker.nextNode();
    expect(libNext?.id ?? null).toBe(nativeNext?.id ?? null);
  });
});

describe("native parity – DOM mutation affecting sibling navigation", () => {
  it("reflects a new sibling on consecutive nextSibling() calls", () => {
    const { root, a, a1, a2 } = buildWiderTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Navigate to a1
    nativeWalker.firstChild(); // a
    libWalker.firstChild();
    nativeWalker.firstChild(); // a1
    libWalker.firstChild();

    // First nextSibling to a2
    const ns1n = nativeWalker.nextSibling();
    const ns1l = libWalker.nextSibling();
    expect(ns1l?.id ?? null).toBe(ns1n?.id ?? null);

    // Mutate: add another sibling after a2
    const newSibling = document.createElement("span");
    newSibling.id = "a3";
    a.appendChild(newSibling);

    // Second nextSibling should find the new node
    const ns2n = nativeWalker.nextSibling();
    const ns2l = libWalker.nextSibling();
    expect(ns2l?.id ?? null).toBe(ns2n?.id ?? null);
  });

  it("reflects a new previous sibling on previousSibling()", () => {
    const { root, a, a1, a2 } = buildWiderTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Navigate to a2
    nativeWalker.firstChild(); // a
    libWalker.firstChild();
    nativeWalker.firstChild(); // a1
    libWalker.firstChild();
    nativeWalker.nextSibling(); // a2
    libWalker.nextSibling();

    // Insert a node between a1 and a2
    const inserted = document.createElement("span");
    inserted.id = "a1b";
    a.insertBefore(inserted, a2);

    // previousSibling should find the inserted node (not a1)
    const nativeResult = nativeWalker.previousSibling();
    const libResult = libWalker.previousSibling();
    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });

  it("returns null after all siblings are removed", () => {
    const { root, a, a1, a2 } = buildWiderTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Navigate to a1
    nativeWalker.firstChild(); // a
    libWalker.firstChild();
    nativeWalker.firstChild(); // a1
    libWalker.firstChild();

    // Remove a2 (the only sibling of a1)
    a.removeChild(a2);

    const nativeResult = nativeWalker.nextSibling();
    const libResult = libWalker.nextSibling();
    expect(libResult).toBe(nativeResult); // both null
  });

  it("interleaves nextSibling/previousSibling with mutations under same parent", () => {
    const root = document.createElement("div");
    const parent = document.createElement("div");
    parent.id = "parent";
    const c1 = document.createElement("span");
    c1.id = "c1";
    const c2 = document.createElement("span");
    c2.id = "c2";
    const c3 = document.createElement("span");
    c3.id = "c3";
    parent.appendChild(c1);
    parent.appendChild(c2);
    parent.appendChild(c3);
    root.appendChild(parent);

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Navigate to c1
    nativeWalker.firstChild(); // parent
    libWalker.firstChild();
    nativeWalker.firstChild(); // c1
    libWalker.firstChild();

    // nextSibling to c2
    expect(libWalker.nextSibling()?.id).toBe(nativeWalker.nextSibling()?.id);

    // Insert c2b after c2
    const c2b = document.createElement("span");
    c2b.id = "c2b";
    parent.insertBefore(c2b, c3);

    // nextSibling should find c2b
    expect(libWalker.nextSibling()?.id ?? null).toBe(
      nativeWalker.nextSibling()?.id ?? null,
    );

    // Remove c2 (already visited)
    parent.removeChild(c2);

    // previousSibling from c2b should now be c1 (c2 is gone)
    expect(libWalker.previousSibling()?.id ?? null).toBe(
      nativeWalker.previousSibling()?.id ?? null,
    );
  });
});

describe("native parity – DOM mutation with filters", () => {
  it("applies filter correctly to a dynamically appended node", () => {
    const { root, a } = buildWiderTree();
    // Filter that rejects <em> elements
    const filter = {
      acceptNode(node) {
        return node.tagName === "EM"
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT;
      },
    };
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);

    // Advance to 'a'
    nativeWalker.nextNode();
    libWalker.nextNode();

    // Append an <em> to 'a' — it should be rejected by the filter
    const em = document.createElement("em");
    em.id = "dynamic-em";
    a.appendChild(em);

    const nativeRemaining = collectAll(nativeWalker).map((n) => n.id ?? n.nodeName);
    const libRemaining = collectAll(libWalker).map((n) => n.id ?? n.nodeName);
    expect(libRemaining).toEqual(nativeRemaining);
  });

  it("handles removal of a SKIP node's only child", () => {
    // Build tree: root > parent(SKIP) > child(ACCEPT)
    const root = document.createElement("div");
    const parent = document.createElement("div");
    parent.id = "skip-parent";
    const child = document.createElement("span");
    child.id = "only-child";
    parent.appendChild(child);
    root.appendChild(parent);

    const filter = {
      acceptNode(node) {
        return node.id === "skip-parent"
          ? NodeFilter.FILTER_SKIP
          : NodeFilter.FILTER_ACCEPT;
      },
    };
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);

    // Remove the only child of the SKIP parent
    parent.removeChild(child);

    // firstChild through the SKIP node should now find nothing
    const nativeResult = nativeWalker.firstChild();
    const libResult = libWalker.firstChild();
    expect(libResult).toBe(nativeResult); // both null
  });

  it("skips a replacement node's subtree when it is REJECT", () => {
    const { root, a, a2 } = buildWiderTree();
    const filter = {
      acceptNode(node) {
        return node.id === "a2-rejected"
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT;
      },
    };
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);

    // Advance to 'a'
    nativeWalker.nextNode();
    libWalker.nextNode();

    // Replace a2 with a REJECT node that has children
    const rejected = document.createElement("span");
    rejected.id = "a2-rejected";
    const rejectedChild = document.createElement("em");
    rejectedChild.id = "hidden-child";
    rejected.appendChild(rejectedChild);
    a.replaceChild(rejected, a2);

    const nativeRemaining = collectAll(nativeWalker).map((n) => n.id ?? n.nodeName);
    const libRemaining = collectAll(libWalker).map((n) => n.id ?? n.nodeName);
    expect(libRemaining).toEqual(nativeRemaining);
  });

  it("finds a newly matching node after mutation creates one", () => {
    // Tree with only non-matching text nodes, then we add an element
    const root = document.createElement("div");
    const text1 = document.createTextNode("hello");
    root.appendChild(text1);

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Initially no elements to visit
    expect(nativeWalker.firstChild()).toBeNull();
    expect(libWalker.firstChild()).toBeNull();

    // Add an element
    const span = document.createElement("span");
    span.id = "dynamic-span";
    root.appendChild(span);

    // Now firstChild should find it
    const nativeResult = nativeWalker.firstChild();
    const libResult = libWalker.firstChild();
    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });
});

describe("native parity – DOM mutation: stale stack in parentNode() and firstChild()", () => {
  it("parentNode() returns correct ancestor after currentNode is moved elsewhere", () => {
    // Reproduce: navigate to a node, move that node to a different parent,
    // then call parentNode().  The stack should be refreshed so parentNode()
    // finds the new ancestor.
    const { root, a, a1, b } = buildWiderTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Navigate to a1 (child of a)
    nativeWalker.nextNode(); // a
    libWalker.nextNode();
    nativeWalker.nextNode(); // a1
    libWalker.nextNode();

    // Move a1 to b
    b.appendChild(a1);

    // parentNode() should now reflect the new parent (b), not the old one (a)
    const nativeResult = nativeWalker.parentNode();
    const libResult = libWalker.parentNode();
    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });

  it("parentNode() returns null after currentNode is detached from root's tree", () => {
    const { root, a, a1 } = buildWiderTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Navigate to a1
    nativeWalker.nextNode(); // a
    libWalker.nextNode();
    nativeWalker.nextNode(); // a1
    libWalker.nextNode();

    // Remove a1 from the tree entirely
    a.removeChild(a1);

    // parentNode() on a detached node — native returns null
    const nativeResult = nativeWalker.parentNode();
    const libResult = libWalker.parentNode();
    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });

  it("firstChild() works correctly after currentNode is moved to a node with different children", () => {
    const { root, a, a1, b, b1 } = buildWiderTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Navigate to a (has children a1, a2)
    nativeWalker.nextNode(); // a
    libWalker.nextNode();

    // Move a under b (so a is now a child of b instead of root)
    b.appendChild(a);

    // firstChild() should still find a's children correctly
    const nativeResult = nativeWalker.firstChild();
    const libResult = libWalker.firstChild();
    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });

  it("firstChild() then nextNode() works after currentNode is moved", () => {
    const { root, a, a1, a2, b } = buildWiderTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Navigate to a
    nativeWalker.nextNode(); // a
    libWalker.nextNode();

    // Move a under b
    b.appendChild(a);

    // firstChild should work
    const nativeFC = nativeWalker.firstChild();
    const libFC = libWalker.firstChild();
    expect(libFC?.id ?? null).toBe(nativeFC?.id ?? null);

    // nextNode from the child should also continue correctly
    const nativeRemaining = collectAll(nativeWalker).map((n) => n.id ?? n.nodeName);
    const libRemaining = collectAll(libWalker).map((n) => n.id ?? n.nodeName);
    expect(libRemaining).toEqual(nativeRemaining);
  });

  it("parentNode() after moving currentNode to a different subtree returns new ancestor", () => {
    // Build a tree where we move a deep node to a completely different branch
    const { root, a, a1, b, b1, b1i, c } = buildWiderTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Navigate to b1i (deep child of b > b1)
    let n;
    while ((n = nativeWalker.nextNode()) !== null && n !== b1i) {}
    let l;
    while ((l = libWalker.nextNode()) !== null && l !== b1i) {}
    expect(nativeWalker.currentNode).toBe(b1i);
    expect(libWalker.currentNode).toBe(b1i);

    // Move b1i to be a child of 'c' instead
    c.appendChild(b1i);

    // parentNode should now return c, not b1
    const nativeResult = nativeWalker.parentNode();
    const libResult = libWalker.parentNode();
    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });
});

describe("native parity – DOM mutation during backward traversal", () => {
  it("reflects an appended child during previousNode() traversal", () => {
    const { root, a, a1, a2, b, b1, b1i, c } = buildWiderTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Walk forward to 'c' (the last element)
    let n;
    while ((n = nativeWalker.nextNode()) !== null && n !== c) {}
    let l;
    while ((l = libWalker.nextNode()) !== null && l !== c) {}
    expect(nativeWalker.currentNode).toBe(c);
    expect(libWalker.currentNode).toBe(c);

    // Append a child to 'c' before walking backwards
    const newChild = document.createElement("em");
    newChild.id = "c-child";
    c.appendChild(newChild);

    // previousNode from c — native should descend into c's new child
    const nativeResult = nativeWalker.previousNode();
    const libResult = libWalker.previousNode();
    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });

  it("skips a removed previous sibling during previousNode()", () => {
    const { root, a, a1, a2, b } = buildWiderTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Walk forward to 'b'
    let n;
    while ((n = nativeWalker.nextNode()) !== null && n !== b) {}
    let l;
    while ((l = libWalker.nextNode()) !== null && l !== b) {}

    // Remove a2 (which would be visited during backward walk)
    a.removeChild(a2);

    // Walk backward collecting all
    const nativeBackward = [];
    const libBackward = [];
    while ((n = nativeWalker.previousNode()) !== null) nativeBackward.push(n.id);
    while ((l = libWalker.previousNode()) !== null) libBackward.push(l.id);
    expect(libBackward).toEqual(nativeBackward);
  });

  it("reflects insertion during forward then backward walk", () => {
    const { root, a, a1, a2, b, b1 } = buildWiderTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Walk forward to b1
    let n;
    while ((n = nativeWalker.nextNode()) !== null && n !== b1) {}
    let l;
    while ((l = libWalker.nextNode()) !== null && l !== b1) {}

    // Insert a new sibling in 'a' between a1 and a2
    const inserted = document.createElement("span");
    inserted.id = "a-inserted";
    a.insertBefore(inserted, a2);

    // Walk backward collecting all
    const nativeBackward = [];
    const libBackward = [];
    while ((n = nativeWalker.previousNode()) !== null) nativeBackward.push(n.id);
    while ((l = libWalker.previousNode()) !== null) libBackward.push(l.id);
    expect(libBackward).toEqual(nativeBackward);
  });

  it("finds the new last child via lastChild() after mutation", () => {
    const { root, a } = buildWiderTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Navigate to 'a'
    nativeWalker.firstChild();
    libWalker.firstChild();

    // Append a new last child to 'a'
    const newLast = document.createElement("span");
    newLast.id = "a-last";
    a.appendChild(newLast);

    // lastChild should find the new node
    const nativeResult = nativeWalker.lastChild();
    const libResult = libWalker.lastChild();
    expect(libResult?.id ?? null).toBe(nativeResult?.id ?? null);
  });
});

describe("native parity – DOM mutation: stale deep ancestors in parentNode()", () => {
  it("parentNode() reflects grandparent removal from the DOM", () => {
    // Issue #1: parentNodeImpl() reads deep into the internal stack, but
    // ensureStackFresh() only validates the immediate parent.  If a
    // grandparent is removed from the tree, the stack contains a stale
    // reference that parentNodeImpl() could return.
    //
    // Tree: root > b > b1 > b1i
    // Navigate to b1i, then move b (grandparent of b1i) out of root.
    // parentNode() should match the native walker's live-DOM behaviour.
    const { root, a, b, b1, b1i } = buildWiderTree();

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Navigate both walkers to b1i (root -> a -> a1 -> a2 -> b -> b1 -> b1i)
    for (let i = 0; i < 6; i++) {
      nativeWalker.nextNode();
      libWalker.nextNode();
    }
    // Verify we're at b1i
    expect(nativeWalker.currentNode).toBe(b1i);
    expect(libWalker.currentNode).toBe(b1i);

    // Move grandparent 'b' to a detached node (out of root's subtree).
    // b1 and b1i stay inside b, but b is no longer under root.
    const detached = document.createElement("div");
    detached.appendChild(b);

    // parentNode() should walk the live DOM.
    // Native walker will see that b is no longer under root.
    const nativeParent = nativeWalker.parentNode();
    const libParent = libWalker.parentNode();
    expect(libParent?.id ?? null).toBe(nativeParent?.id ?? null);

    // Continue calling parentNode() to walk up the entire ancestor chain
    const nativeParent2 = nativeWalker.parentNode();
    const libParent2 = libWalker.parentNode();
    expect(libParent2?.id ?? null).toBe(nativeParent2?.id ?? null);
  });

  it("parentNode() reflects grandparent moved to different subtree", () => {
    // Navigate to b1i, then move 'b' (grandparent) under 'a' instead of root.
    // parentNode() chain should reflect the new position.
    const { root, a, b, b1, b1i } = buildWiderTree();

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Navigate both walkers to b1i
    for (let i = 0; i < 6; i++) {
      nativeWalker.nextNode();
      libWalker.nextNode();
    }
    expect(nativeWalker.currentNode).toBe(b1i);
    expect(libWalker.currentNode).toBe(b1i);

    // Move 'b' under 'a' — b is still in root's subtree but at a different
    // position.  The grandparent chain is now: b1i -> b1 -> b -> a -> root.
    a.appendChild(b);

    // Collect parentNode() results until null
    const nativeAncestors = [];
    const libAncestors = [];
    let n;
    while ((n = nativeWalker.parentNode()) !== null) nativeAncestors.push(n.id);
    while ((n = libWalker.parentNode()) !== null) libAncestors.push(n.id);
    expect(libAncestors).toEqual(nativeAncestors);
  });

  it("parentNode() skips stale grandparent when filter SKIPs the immediate parent", () => {
    // The core bug: ensureStackFresh() only validates the immediate parent
    // of currentNode, so if that parent hasn't moved but a deeper ancestor
    // has, the stack is stale and parentNodeImpl() reads stale entries.
    //
    // By using a filter that SKIPs the immediate parent (b1), parentNode()
    // must look deeper in the stack where the stale grandparent (b) lives.
    const { root, a, b, b1, b1i } = buildWiderTree();

    const filter = (node) => {
      if (node.id === "b1") return NodeFilter.FILTER_SKIP;
      return NodeFilter.FILTER_ACCEPT;
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);

    // Navigate to b1i.  With b1 SKIPped, traversal order is:
    // root -> a -> a1 -> a2 -> b -> b1i -> c
    for (let i = 0; i < 5; i++) {
      nativeWalker.nextNode();
      libWalker.nextNode();
    }
    expect(nativeWalker.currentNode).toBe(b1i);
    expect(libWalker.currentNode).toBe(b1i);

    // Move b1 (with b1i inside) from b to a.
    // ensureStackFresh() sees b1i.parentNode === b1 (unchanged), so it
    // does NOT rebuild.  But the stack still references b as grandparent.
    // Live DOM: root > a > b1 > b1i.
    a.appendChild(b1);

    // Native walker walks the live DOM: skips b1 (SKIP), returns 'a'.
    // Bug: lib returns 'b' (stale stack entry) instead of 'a'.
    const nativeParent = nativeWalker.parentNode();
    const libParent = libWalker.parentNode();
    expect(libParent?.id ?? null).toBe(nativeParent?.id ?? null);
  });

  it("parentNode() ancestor chain is correct after grandparent moved with SKIP filter", () => {
    // Same setup as above, but verify the full ancestor chain.
    const { root, a, b, b1, b1i } = buildWiderTree();

    const filter = (node) => {
      if (node.id === "b1") return NodeFilter.FILTER_SKIP;
      return NodeFilter.FILTER_ACCEPT;
    };

    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      filter,
    );
    const libWalker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);

    for (let i = 0; i < 5; i++) {
      nativeWalker.nextNode();
      libWalker.nextNode();
    }
    expect(nativeWalker.currentNode).toBe(b1i);
    expect(libWalker.currentNode).toBe(b1i);

    // Move b1 (with b1i) under a.
    a.appendChild(b1);

    // Collect full parentNode() chain.
    // Native: a -> root -> null.
    // Bug would produce: b -> root -> null (stale).
    const nativeAncestors = [];
    const libAncestors = [];
    let n;
    while ((n = nativeWalker.parentNode()) !== null) nativeAncestors.push(n.id);
    while ((n = libWalker.parentNode()) !== null) libAncestors.push(n.id);
    expect(libAncestors).toEqual(nativeAncestors);
  });
});
