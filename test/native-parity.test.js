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
