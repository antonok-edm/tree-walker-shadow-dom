import { describe, it, expect, beforeEach } from "vitest";
import createTreeWalker from "../src/index.js";

// Helper: collect all nodes returned by nextNode() into an array
function collectAll(walker) {
  const nodes = [];
  let node;
  while ((node = walker.nextNode()) !== null) {
    nodes.push(node);
  }
  return nodes;
}

// Helper: build a simple DOM tree and return references to named nodes
//
//   <div id="root">
//     <p id="p1">
//       "hello"
//       <span id="span1">"world"</span>
//     </p>
//     <p id="p2">"foo"</p>
//   </div>
//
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

describe("basic DFS traversal", () => {
  it("visits all nodes in depth-first pre-order", () => {
    const { root, p1, text1, span1, text2, p2, text3 } = buildSimpleTree();
    const walker = createTreeWalker(root);
    const visited = collectAll(walker);

    expect(visited).toEqual([p1, text1, span1, text2, p2, text3]);
  });

  it("does not include the root node itself", () => {
    const { root } = buildSimpleTree();
    const walker = createTreeWalker(root);
    const visited = collectAll(walker);

    expect(visited).not.toContain(root);
  });

  it("returns null when there are no more nodes", () => {
    const { root } = buildSimpleTree();
    const walker = createTreeWalker(root);
    collectAll(walker); // exhaust all nodes
    expect(walker.nextNode()).toBeNull();
    expect(walker.nextNode()).toBeNull(); // calling again still returns null
  });

  it("handles an empty root (no children)", () => {
    const root = document.createElement("div");
    const walker = createTreeWalker(root);
    expect(walker.nextNode()).toBeNull();
  });

  it("handles a single child", () => {
    const root = document.createElement("div");
    const child = document.createElement("span");
    root.appendChild(child);

    const walker = createTreeWalker(root);
    expect(walker.nextNode()).toBe(child);
    expect(walker.nextNode()).toBeNull();
  });
});

describe("whatToShow filtering", () => {
  it("SHOW_ALL returns all nodes", () => {
    const { root, p1, text1, span1, text2, p2, text3 } = buildSimpleTree();
    const walker = createTreeWalker(root, NodeFilter.SHOW_ALL);
    const visited = collectAll(walker);

    expect(visited).toEqual([p1, text1, span1, text2, p2, text3]);
  });

  it("SHOW_ELEMENT returns only element nodes", () => {
    const { root, p1, span1, p2 } = buildSimpleTree();
    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const visited = collectAll(walker);

    expect(visited).toEqual([p1, span1, p2]);
  });

  it("SHOW_TEXT returns only text nodes", () => {
    const { root, text1, text2, text3 } = buildSimpleTree();
    const walker = createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const visited = collectAll(walker);

    expect(visited).toEqual([text1, text2, text3]);
  });

  it("SHOW_ELEMENT still descends through non-element nodes", () => {
    // Ensure that even though text nodes are not returned,
    // the traversal still passes through them to find deeper elements
    const root = document.createElement("div");
    const child = document.createElement("p");
    const grandchild = document.createElement("span");
    child.appendChild(grandchild);
    root.appendChild(child);

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const visited = collectAll(walker);

    expect(visited).toEqual([child, grandchild]);
  });
});

describe("filter parameter", () => {
  it("null filter accepts all visible nodes", () => {
    const { root, p1, text1, span1, text2, p2, text3 } = buildSimpleTree();
    const walker = createTreeWalker(root, NodeFilter.SHOW_ALL, null);
    const visited = collectAll(walker);

    expect(visited).toEqual([p1, text1, span1, text2, p2, text3]);
  });

  it("supports filter as a function", () => {
    const { root, p1, p2 } = buildSimpleTree();
    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, (node) => {
      return node.tagName === "P"
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_SKIP;
    });
    const visited = collectAll(walker);

    expect(visited).toEqual([p1, p2]);
  });

  it("supports filter as an object with acceptNode method", () => {
    const { root, p1, p2 } = buildSimpleTree();
    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
      acceptNode(node) {
        return node.tagName === "P"
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_SKIP;
      },
    });
    const visited = collectAll(walker);

    expect(visited).toEqual([p1, p2]);
  });

  it("FILTER_SKIP skips the node but still descends into children", () => {
    const { root, text1, span1, text2, text3 } = buildSimpleTree();
    // Skip all <p> elements, but still traverse into their children
    const walker = createTreeWalker(root, NodeFilter.SHOW_ALL, (node) => {
      if (node.nodeType === Node.ELEMENT_NODE && node.tagName === "P") {
        return NodeFilter.FILTER_SKIP;
      }
      return NodeFilter.FILTER_ACCEPT;
    });
    const visited = collectAll(walker);

    // p1 and p2 are skipped, but their children should still appear
    expect(visited).toContain(text1);
    expect(visited).toContain(span1);
    expect(visited).toContain(text2);
    expect(visited).toContain(text3);
  });

  it("FILTER_REJECT skips the node and its entire subtree", () => {
    const { root, p2, text3 } = buildSimpleTree();
    // Reject the first <p> entirely (p1 and all its children)
    let firstP = true;
    const walker = createTreeWalker(root, NodeFilter.SHOW_ALL, (node) => {
      if (
        node.nodeType === Node.ELEMENT_NODE &&
        node.tagName === "P" &&
        firstP
      ) {
        firstP = false;
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    });
    const visited = collectAll(walker);

    // p1, text1, span1, text2 should all be missing
    expect(visited).toEqual([p2, text3]);
  });

  it("normalizes boolean true to FILTER_ACCEPT", () => {
    const { root, p1, text1, span1, text2, p2, text3 } = buildSimpleTree();
    const walker = createTreeWalker(root, NodeFilter.SHOW_ALL, () => true);
    const visited = collectAll(walker);

    expect(visited).toEqual([p1, text1, span1, text2, p2, text3]);
  });

  it("normalizes boolean false to FILTER_SKIP", () => {
    const { root } = buildSimpleTree();
    const walker = createTreeWalker(root, NodeFilter.SHOW_ALL, () => false);
    const visited = collectAll(walker);

    // FILTER_SKIP means skip every node but still descend — since no node
    // is ever accepted, the result should be empty
    expect(visited).toEqual([]);
  });

  it("treats a filter object without acceptNode as no filter", () => {
    const { root, p1, text1, span1, text2, p2, text3 } = buildSimpleTree();
    const walker = createTreeWalker(root, NodeFilter.SHOW_ALL, {});
    const visited = collectAll(walker);

    expect(visited).toEqual([p1, text1, span1, text2, p2, text3]);
  });
});

describe("shadow DOM traversal", () => {
  it("traverses into shadow roots", () => {
    const root = document.createElement("div");
    const host = document.createElement("div");
    host.id = "host";
    root.appendChild(host);

    const shadow = host.attachShadow({ mode: "open" });
    const shadowChild = document.createElement("span");
    shadowChild.id = "shadow-child";
    shadow.appendChild(shadowChild);

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const visited = collectAll(walker);

    expect(visited).toContain(host);
    expect(visited).toContain(shadowChild);
  });

  it("includes both light DOM and shadow DOM children", () => {
    const root = document.createElement("div");
    const host = document.createElement("div");
    root.appendChild(host);

    // Light DOM child
    const lightChild = document.createElement("span");
    lightChild.id = "light";
    host.appendChild(lightChild);

    // Shadow DOM child
    const shadow = host.attachShadow({ mode: "open" });
    const shadowChild = document.createElement("span");
    shadowChild.id = "shadow";
    shadow.appendChild(shadowChild);

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const visited = collectAll(walker);

    expect(visited).toContain(lightChild);
    expect(visited).toContain(shadowChild);
  });

  it("light DOM children appear before shadow DOM children", () => {
    const root = document.createElement("div");
    const host = document.createElement("div");
    root.appendChild(host);

    const lightChild = document.createElement("span");
    lightChild.id = "light";
    host.appendChild(lightChild);

    const shadow = host.attachShadow({ mode: "open" });
    const shadowChild = document.createElement("span");
    shadowChild.id = "shadow";
    shadow.appendChild(shadowChild);

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const visited = collectAll(walker);

    const lightIndex = visited.indexOf(lightChild);
    const shadowIndex = visited.indexOf(shadowChild);
    expect(lightIndex).toBeLessThan(shadowIndex);
  });

  it("handles nested shadow roots", () => {
    const root = document.createElement("div");

    // Outer host
    const outerHost = document.createElement("div");
    outerHost.id = "outer-host";
    root.appendChild(outerHost);
    const outerShadow = outerHost.attachShadow({ mode: "open" });

    // Inner host inside outer shadow
    const innerHost = document.createElement("div");
    innerHost.id = "inner-host";
    outerShadow.appendChild(innerHost);
    const innerShadow = innerHost.attachShadow({ mode: "open" });

    // Deepest node
    const deepNode = document.createElement("span");
    deepNode.id = "deep";
    innerShadow.appendChild(deepNode);

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const visited = collectAll(walker);

    expect(visited).toContain(outerHost);
    expect(visited).toContain(innerHost);
    expect(visited).toContain(deepNode);
  });

  it("applies whatToShow and filter inside shadow DOM", () => {
    const root = document.createElement("div");
    const host = document.createElement("div");
    root.appendChild(host);

    const shadow = host.attachShadow({ mode: "open" });
    const shadowText = document.createTextNode("shadow text");
    const shadowSpan = document.createElement("span");
    shadow.appendChild(shadowText);
    shadow.appendChild(shadowSpan);

    // Only show elements — the shadow text node should be excluded
    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const visited = collectAll(walker);

    expect(visited).toContain(host);
    expect(visited).toContain(shadowSpan);
    expect(visited).not.toContain(shadowText);
  });
});

describe("shadow DOM navigation methods", () => {
  it("firstChild descends into shadow root", () => {
    const root = document.createElement("div");
    const host = document.createElement("div");
    host.id = "host";
    root.appendChild(host);
    const shadow = host.attachShadow({ mode: "open" });
    const shadowChild = document.createElement("span");
    shadowChild.id = "shadow-child";
    shadow.appendChild(shadowChild);

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.firstChild(); // host
    const result = walker.firstChild(); // should enter shadow
    expect(result?.id).toBe("shadow-child");
  });

  it("parentNode from shadow child returns host", () => {
    const root = document.createElement("div");
    const host = document.createElement("div");
    host.id = "host";
    root.appendChild(host);
    const shadow = host.attachShadow({ mode: "open" });
    const shadowChild = document.createElement("span");
    shadowChild.id = "shadow-child";
    shadow.appendChild(shadowChild);

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.nextNode(); // host
    walker.nextNode(); // shadow-child
    expect(walker.currentNode.id).toBe("shadow-child");

    const result = walker.parentNode();
    expect(result?.id).toBe("host");
  });

  it("lastChild reaches into shadow root", () => {
    const root = document.createElement("div");
    const host = document.createElement("div");
    host.id = "host";
    root.appendChild(host);
    const shadow = host.attachShadow({ mode: "open" });
    const shadowChild = document.createElement("span");
    shadowChild.id = "shadow-child";
    shadow.appendChild(shadowChild);

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.firstChild(); // host
    const result = walker.lastChild(); // shadow-child (last child of host)
    expect(result?.id).toBe("shadow-child");
  });

  it("nextSibling between light and shadow children", () => {
    const root = document.createElement("div");
    const host = document.createElement("div");
    host.id = "host";
    root.appendChild(host);

    const lightChild = document.createElement("span");
    lightChild.id = "light";
    host.appendChild(lightChild);

    const shadow = host.attachShadow({ mode: "open" });
    const shadowChild = document.createElement("span");
    shadowChild.id = "shadow";
    shadow.appendChild(shadowChild);

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.nextNode(); // host
    walker.nextNode(); // light (first in document order)
    expect(walker.currentNode.id).toBe("light");

    const result = walker.nextSibling();
    expect(result?.id).toBe("shadow");
  });

  it("previousSibling between shadow and light children", () => {
    const root = document.createElement("div");
    const host = document.createElement("div");
    host.id = "host";
    root.appendChild(host);

    const lightChild = document.createElement("span");
    lightChild.id = "light";
    host.appendChild(lightChild);

    const shadow = host.attachShadow({ mode: "open" });
    const shadowChild = document.createElement("span");
    shadowChild.id = "shadow";
    shadow.appendChild(shadowChild);

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.nextNode(); // host
    walker.nextNode(); // light
    walker.nextNode(); // shadow
    expect(walker.currentNode.id).toBe("shadow");

    const result = walker.previousSibling();
    expect(result?.id).toBe("light");
  });

  it("previousNode across shadow boundary", () => {
    const root = document.createElement("div");
    const host = document.createElement("div");
    host.id = "host";
    root.appendChild(host);
    const shadow = host.attachShadow({ mode: "open" });
    const shadowChild = document.createElement("span");
    shadowChild.id = "shadow-child";
    shadow.appendChild(shadowChild);

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.nextNode(); // host
    walker.nextNode(); // shadow-child

    const result = walker.previousNode();
    expect(result?.id).toBe("host");
  });

  it("currentNode setter to shadow child rebuilds stack correctly", () => {
    const root = document.createElement("div");
    const host = document.createElement("div");
    host.id = "host";
    root.appendChild(host);
    const shadow = host.attachShadow({ mode: "open" });
    const sc1 = document.createElement("span");
    sc1.id = "sc1";
    const sc2 = document.createElement("span");
    sc2.id = "sc2";
    shadow.appendChild(sc1);
    shadow.appendChild(sc2);

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = sc1;

    // nextNode from sc1 should be sc2
    const result = walker.nextNode();
    expect(result?.id).toBe("sc2");
  });

  it("currentNode setter to nested shadow child then parentNode", () => {
    const root = document.createElement("div");
    const outerHost = document.createElement("div");
    outerHost.id = "outer-host";
    root.appendChild(outerHost);
    const outerShadow = outerHost.attachShadow({ mode: "open" });
    const innerHost = document.createElement("div");
    innerHost.id = "inner-host";
    outerShadow.appendChild(innerHost);
    const innerShadow = innerHost.attachShadow({ mode: "open" });
    const deep = document.createElement("span");
    deep.id = "deep";
    innerShadow.appendChild(deep);

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = deep;

    // parentNode should navigate up through shadow boundaries
    const result = walker.parentNode();
    expect(result?.id).toBe("inner-host");
  });
});

describe("navigation methods", () => {
  describe("currentNode", () => {
    it("starts at the root", () => {
      const { root } = buildSimpleTree();
      const walker = createTreeWalker(root);
      expect(walker.currentNode).toBe(root);
    });

    it("updates after nextNode()", () => {
      const { root, p1 } = buildSimpleTree();
      const walker = createTreeWalker(root);
      walker.nextNode();
      expect(walker.currentNode).toBe(p1);
    });
  });

  describe("firstChild()", () => {
    it("moves to the first acceptable child", () => {
      const { root, p1 } = buildSimpleTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      const result = walker.firstChild();

      expect(result).toBe(p1);
      expect(walker.currentNode).toBe(p1);
    });

    it("returns null if there are no acceptable children", () => {
      const root = document.createElement("div");
      const text = document.createTextNode("hello");
      root.appendChild(text);

      // Only show elements — the text node won't match
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      const result = walker.firstChild();

      expect(result).toBeNull();
    });

    it("skips FILTER_REJECT children in firstChild", () => {
      const root = document.createElement("div");
      const bad = document.createElement("span");
      bad.className = "bad";
      const good = document.createElement("span");
      good.className = "good";
      root.appendChild(bad);
      root.appendChild(good);

      const walker = createTreeWalker(
        root,
        NodeFilter.SHOW_ELEMENT,
        (node) => {
          return node.className === "bad"
            ? NodeFilter.FILTER_REJECT
            : NodeFilter.FILTER_ACCEPT;
        },
      );
      const result = walker.firstChild();

      expect(result).toBe(good);
    });
  });

  describe("parentNode()", () => {
    it("moves back to the parent", () => {
      const { root, p1 } = buildSimpleTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.nextNode(); // at p1

      const result = walker.parentNode();
      expect(result).toBe(root);
      expect(walker.currentNode).toBe(root);
    });

    it("returns null when already at root", () => {
      const { root } = buildSimpleTree();
      const walker = createTreeWalker(root);
      const result = walker.parentNode();

      expect(result).toBeNull();
      expect(walker.currentNode).toBe(root);
    });

    it("can navigate parent then continue with nextNode", () => {
      const { root, p1, span1 } = buildSimpleTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

      walker.nextNode(); // p1
      walker.nextNode(); // span1
      expect(walker.currentNode).toBe(span1);

      walker.parentNode(); // back to p1
      expect(walker.currentNode).toBe(p1);
    });
  });
});

describe("API surface", () => {
  it("exposes root property", () => {
    const { root } = buildSimpleTree();
    const nativeWalker = document.createTreeWalker(root);
    const walker = createTreeWalker(root);

    expect(nativeWalker.root).toBe(root);
    expect(walker.root).toBe(root);
  });

  it("exposes whatToShow property", () => {
    const { root } = buildSimpleTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    expect(nativeWalker.whatToShow).toBe(NodeFilter.SHOW_ELEMENT);
    expect(walker.whatToShow).toBe(NodeFilter.SHOW_ELEMENT);
  });

  it("exposes filter property", () => {
    const { root } = buildSimpleTree();
    const filter = { acceptNode: () => NodeFilter.FILTER_ACCEPT };
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ALL,
      filter,
    );
    const walker = createTreeWalker(root, NodeFilter.SHOW_ALL, filter);

    expect(nativeWalker.filter).toBe(filter);
    expect(walker.filter).toBe(filter);
  });

  it("supports setting currentNode", () => {
    const { root, p1, p2 } = buildSimpleTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    nativeWalker.currentNode = p2;
    walker.currentNode = p2;

    expect(nativeWalker.currentNode).toBe(p2);
    expect(walker.currentNode).toBe(p2);
  });

  it("provides previousNode()", () => {
    const { root, p1, span1 } = buildSimpleTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    nativeWalker.nextNode(); // p1
    nativeWalker.nextNode(); // span1
    walker.nextNode();
    walker.nextNode();

    expect(nativeWalker.previousNode()).toBe(p1);
    expect(walker.previousNode()).toBe(p1);
  });

  it("provides lastChild()", () => {
    const { root, p2 } = buildSimpleTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    expect(nativeWalker.lastChild()).toBe(p2);
    expect(walker.lastChild()).toBe(p2);
  });

  it("provides nextSibling()", () => {
    const { root, p1, p2 } = buildSimpleTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    nativeWalker.firstChild(); // p1
    walker.firstChild();

    expect(nativeWalker.nextSibling()).toBe(p2);
    expect(walker.nextSibling()).toBe(p2);
  });

  it("provides previousSibling()", () => {
    const { root, p1, p2 } = buildSimpleTree();
    const nativeWalker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
    );
    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    nativeWalker.firstChild(); // p1
    nativeWalker.nextSibling(); // p2
    walker.firstChild();
    walker.nextSibling();

    expect(nativeWalker.previousSibling()).toBe(p1);
    expect(walker.previousSibling()).toBe(p1);
  });
});

describe("input validation", () => {
  describe("createTreeWalker root argument", () => {
    it("throws TypeError when root is null", () => {
      expect(() => createTreeWalker(null)).toThrow(TypeError);
    });

    it("throws TypeError when root is undefined", () => {
      expect(() => createTreeWalker(undefined)).toThrow(TypeError);
    });

    it("throws TypeError when root is a string", () => {
      expect(() => createTreeWalker("not a node")).toThrow(TypeError);
    });

    it("throws TypeError when root is a number", () => {
      expect(() => createTreeWalker(42)).toThrow(TypeError);
    });

    it("throws TypeError when root is a plain object", () => {
      expect(() => createTreeWalker({})).toThrow(TypeError);
    });

    it("throws TypeError when root is a boolean", () => {
      expect(() => createTreeWalker(true)).toThrow(TypeError);
    });

    it("accepts a valid DOM node", () => {
      const root = document.createElement("div");
      expect(() => createTreeWalker(root)).not.toThrow();
    });
  });

  describe("currentNode setter", () => {
    it("throws TypeError when set to null", () => {
      const root = document.createElement("div");
      const walker = createTreeWalker(root);
      expect(() => { walker.currentNode = null; }).toThrow(TypeError);
    });

    it("throws TypeError when set to undefined", () => {
      const root = document.createElement("div");
      const walker = createTreeWalker(root);
      expect(() => { walker.currentNode = undefined; }).toThrow(TypeError);
    });

    it("throws TypeError when set to a string", () => {
      const root = document.createElement("div");
      const walker = createTreeWalker(root);
      expect(() => { walker.currentNode = "not a node"; }).toThrow(TypeError);
    });

    it("throws TypeError when set to a number", () => {
      const root = document.createElement("div");
      const walker = createTreeWalker(root);
      expect(() => { walker.currentNode = 42; }).toThrow(TypeError);
    });

    it("accepts a valid DOM node", () => {
      const root = document.createElement("div");
      const child = document.createElement("span");
      root.appendChild(child);
      const walker = createTreeWalker(root);
      expect(() => { walker.currentNode = child; }).not.toThrow();
    });

    it("accepts a node outside the root subtree (matches native behavior)", () => {
      const root = document.createElement("div");
      const unrelated = document.createElement("p");
      const walker = createTreeWalker(root);
      expect(() => { walker.currentNode = unrelated; }).not.toThrow();
      expect(walker.currentNode).toBe(unrelated);
    });
  });
});

describe("previousNode() with stateful filter across shadow boundary", () => {
  it("returns the correct node when sibling has a SKIP descendant inside shadow DOM", () => {
    // Tree with shadow DOM that triggers the walk-back path in
    // previousNode():
    //
    //   root
    //     └── host
    //           ├── lightChild (light DOM)
    //           └── [shadowRoot]
    //                 ├── target (FILTER_ACCEPT)
    //                 │     └── skipped (FILTER_SKIP, no children)
    //                 └── start
    //
    // Starting from "start", previousNode() tries the previous sibling
    // "target", calls accept(target), then descends into "skipped".
    // The descent fails (SKIP with no children), so the walk-back loop
    // runs and falls back to "target". A stateful filter tracks the
    // sequence of nodes evaluated to verify correctness.

    const root = document.createElement("div");
    const host = document.createElement("div");
    host.id = "host";
    root.appendChild(host);

    // Light DOM child — present so the shadow boundary is meaningful
    const lightChild = document.createElement("span");
    lightChild.id = "light";
    host.appendChild(lightChild);

    const shadow = host.attachShadow({ mode: "open" });

    const target = document.createElement("div");
    target.id = "target";
    shadow.appendChild(target);

    const skipped = document.createElement("span");
    skipped.id = "skipped";
    target.appendChild(skipped);

    const start = document.createElement("div");
    start.id = "start";
    shadow.appendChild(start);

    // Stateful filter: records the order of nodes seen
    const seen = [];
    const filter = (node) => {
      seen.push(node);
      if (node.id === "skipped") return NodeFilter.FILTER_SKIP;
      return NodeFilter.FILTER_ACCEPT;
    };

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);

    // Navigate to "start" inside the shadow root
    walker.currentNode = start;
    seen.length = 0;

    const result = walker.previousNode();

    // previousNode should correctly return "target"
    expect(result).toBe(target);

    // The filter was invoked on both target and skipped during traversal
    expect(seen).toContain(target);
    expect(seen).toContain(skipped);
  });

  it("previousNode traverses backward through shadow DOM children with FILTER_SKIP", () => {
    // Verify previousNode works correctly when a shadow child is SKIP
    // and the previous sibling (in light DOM) should be returned.
    //
    //   root
    //     └── host
    //           ├── lightTarget (light DOM, FILTER_ACCEPT)
    //           └── [shadowRoot]
    //                 └── shadowSkipped (FILTER_SKIP)
    //                 └── start (FILTER_ACCEPT)

    const root = document.createElement("div");
    const host = document.createElement("div");
    host.id = "host";
    root.appendChild(host);

    const lightTarget = document.createElement("span");
    lightTarget.id = "light-target";
    host.appendChild(lightTarget);

    const shadow = host.attachShadow({ mode: "open" });

    const shadowSkipped = document.createElement("div");
    shadowSkipped.id = "shadow-skipped";
    shadow.appendChild(shadowSkipped);

    const start = document.createElement("div");
    start.id = "start";
    shadow.appendChild(start);

    const filter = (node) => {
      if (node.id === "shadow-skipped") return NodeFilter.FILTER_SKIP;
      return NodeFilter.FILTER_ACCEPT;
    };

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
    walker.currentNode = start;

    const result = walker.previousNode();

    // shadow-skipped is SKIP so it should be bypassed; the previous
    // acceptable node in document order is light-target.
    expect(result?.id).toBe("light-target");
  });
});

// Helper: install a spy on the `childNodes` getter of a specific element.
// Returns an object with a `count` property and a `restore` method.
function spyOnChildNodes(element) {
  // Walk the prototype chain to find the original `childNodes` getter
  // (in jsdom it lives on the Node prototype).
  let original;
  let proto = element;
  while (proto) {
    original = Object.getOwnPropertyDescriptor(proto, "childNodes");
    if (original) break;
    proto = Object.getPrototypeOf(proto);
  }
  if (!original || !original.get) {
    throw new Error("Could not find childNodes getter on prototype chain");
  }
  const getter = original.get;
  const spy = { count: 0, restore: null };
  Object.defineProperty(element, "childNodes", {
    configurable: true,
    get() {
      spy.count++;
      return getter.call(this);
    },
  });
  spy.restore = () => {
    delete element.childNodes; // remove instance override, restore prototype
  };
  return spy;
}

describe("sibling lookup efficiency", () => {
  it("caches children for consecutive nextSibling lookups under the same parent", () => {
    //   root
    //     └── parent
    //           ├── c0, c1, ..., c9
    //
    // Walking c0 -> c9 via nextSibling() calls findNextSiblingOf on
    // each step (which needs parent's children list). Without caching,
    // every findNextSiblingOf call would re-allocate the children array
    // via getChildren(parent). With caching, consecutive sibling lookups
    // under the same parent reuse the cached array.
    //
    // Note: rebuildStack() also calls getChildren(parent) independently
    // on each successful step, so the cache only eliminates the
    // findNextSiblingOf allocations. Without caching, each of the 10
    // nextSibling() calls triggers 2 getChildren(parent) calls (one
    // from findNextSiblingOf, one from rebuildStack); with caching only
    // the first findNextSiblingOf call is uncached.
    const root = document.createElement("div");
    const parent = document.createElement("div");
    parent.id = "parent";
    root.appendChild(parent);

    const N = 10;
    const children = [];
    for (let i = 0; i < N; i++) {
      const child = document.createElement("span");
      child.id = `c${i}`;
      parent.appendChild(child);
      children.push(child);
    }

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.firstChild(); // parent
    walker.firstChild(); // c0

    const spy = spyOnChildNodes(parent);

    const visited = [walker.currentNode];
    let node;
    while ((node = walker.nextSibling()) !== null) {
      visited.push(node);
    }
    spy.restore();

    // Correctness: all siblings visited
    expect(visited).toEqual(children);
    // Efficiency: without the sibling cache, both findNextSiblingOf and
    // rebuildStack call getChildren(parent) per step, for roughly
    // N * 4 parent.childNodes accesses. With caching, the sibling
    // lookups are cache hits after the first, reducing the total to
    // roughly N * 2 (just rebuildStack). Assert we're below the midpoint.
    expect(spy.count).toBeLessThan(N * 3);
  });

  it("caches children for consecutive previousSibling lookups under the same parent", () => {
    const root = document.createElement("div");
    const parent = document.createElement("div");
    parent.id = "parent";
    root.appendChild(parent);

    const N = 10;
    const children = [];
    for (let i = 0; i < N; i++) {
      const child = document.createElement("span");
      child.id = `c${i}`;
      parent.appendChild(child);
      children.push(child);
    }

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.firstChild(); // parent
    walker.lastChild(); // c9

    const spy = spyOnChildNodes(parent);

    const visited = [walker.currentNode];
    let node;
    while ((node = walker.previousSibling()) !== null) {
      visited.push(node);
    }
    spy.restore();

    // Correctness
    expect(visited).toEqual([...children].reverse());
    // Efficiency: same reasoning as nextSibling test above.
    expect(spy.count).toBeLessThan(N * 3);
  });

  it("caches children for consecutive findPreviousSiblingOf calls in previousNode", () => {
    // previousNode() from c9 must skip through c8..c1 (all FILTER_SKIP)
    // to reach c0. Each skipped sibling triggers findPreviousSiblingOf.
    // Unlike nextSibling/previousSibling, previousNode does NOT call
    // rebuildStack on every skipped sibling — only on the final accepted
    // node. So the savings from caching are more pronounced here:
    // without caching every skip re-computes getChildren(root), but
    // with caching only the first one does.
    //
    //   root
    //     ├── c0 (ACCEPT)
    //     ├── c1..c8 (SKIP, no children)
    //     └── c9 (ACCEPT)
    const root = document.createElement("div");
    const N = 10;
    const children = [];
    for (let i = 0; i < N; i++) {
      const child = document.createElement("span");
      child.id = `c${i}`;
      root.appendChild(child);
      children.push(child);
    }

    const filter = (node) => {
      const id = node.id;
      if (id && id !== "c0" && id !== `c${N - 1}`) return NodeFilter.FILTER_SKIP;
      return NodeFilter.FILTER_ACCEPT;
    };

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
    walker.currentNode = children[N - 1]; // c9

    const spy = spyOnChildNodes(root);

    const result = walker.previousNode();
    spy.restore();

    // Correctness
    expect(result).toBe(children[0]); // c0
    // Efficiency: without caching, each of the 8 skipped siblings would
    // call getChildren(root) (2 childNodes reads each) = ~16+ reads.
    // With caching, the children array is computed once and reused for
    // all subsequent findPreviousSiblingOf calls.
    const skippedSiblings = N - 2;
    const uncachedReads = skippedSiblings * 2; // 2 childNodes reads per getChildren
    expect(spy.count).toBeLessThan(uncachedReads);
  });
});

describe("deeply nested trees", () => {
  it("handles a deeply nested chain of elements", () => {
    const root = document.createElement("div");
    let current = root;
    const chain = [];

    for (let i = 0; i < 50; i++) {
      const child = document.createElement("div");
      current.appendChild(child);
      chain.push(child);
      current = child;
    }

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const visited = collectAll(walker);

    expect(visited).toEqual(chain);
  });
});
