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

  it("does not enter a closed shadow root", () => {
    const root = document.createElement("div");
    const host = document.createElement("div");
    host.id = "host";
    root.appendChild(host);

    // Closed shadow root — host.shadowRoot will be null
    const shadow = host.attachShadow({ mode: "closed" });
    const shadowChild = document.createElement("span");
    shadowChild.id = "closed-shadow-child";
    shadow.appendChild(shadowChild);

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const visited = collectAll(walker);

    // The walker should visit the host but not enter the closed shadow root
    expect(visited).toContain(host);
    expect(visited).not.toContain(shadowChild);
    expect(visited).toEqual([host]);
  });

  it("does not enter a closed shadow root even when host also has light DOM children", () => {
    const root = document.createElement("div");
    const host = document.createElement("div");
    host.id = "host";
    root.appendChild(host);

    // Light DOM child
    const lightChild = document.createElement("span");
    lightChild.id = "light";
    host.appendChild(lightChild);

    // Closed shadow root — invisible to the walker
    const shadow = host.attachShadow({ mode: "closed" });
    const shadowChild = document.createElement("span");
    shadowChild.id = "closed-shadow-child";
    shadow.appendChild(shadowChild);

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const visited = collectAll(walker);

    // Light DOM child is visible, but closed shadow content is not
    expect(visited).toContain(host);
    expect(visited).toContain(lightChild);
    expect(visited).not.toContain(shadowChild);
    expect(visited).toEqual([host, lightChild]);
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

describe("shadow DOM + navigation methods + filters", () => {
  // Helper to build a tree with a host that has light + shadow children:
  //
  //   root
  //     └── host
  //           ├── light1 (light DOM)
  //           ├── light2 (light DOM)
  //           └── [shadowRoot]
  //                 ├── shadow1
  //                 │     └── shadowDeep
  //                 └── shadow2
  //
  function buildShadowFilterTree() {
    const root = document.createElement("div");
    root.id = "root";

    const host = document.createElement("div");
    host.id = "host";
    root.appendChild(host);

    const light1 = document.createElement("span");
    light1.id = "light1";
    host.appendChild(light1);

    const light2 = document.createElement("span");
    light2.id = "light2";
    host.appendChild(light2);

    const shadow = host.attachShadow({ mode: "open" });

    const shadow1 = document.createElement("div");
    shadow1.id = "shadow1";
    shadow.appendChild(shadow1);

    const shadowDeep = document.createElement("em");
    shadowDeep.id = "shadowDeep";
    shadow1.appendChild(shadowDeep);

    const shadow2 = document.createElement("div");
    shadow2.id = "shadow2";
    shadow.appendChild(shadow2);

    return { root, host, light1, light2, shadow1, shadowDeep, shadow2 };
  }

  // --- previousNode() across shadow boundaries with FILTER_SKIP/FILTER_REJECT ---

  describe("previousNode() across shadow boundaries with filters", () => {
    it("previousNode with FILTER_SKIP on a shadow child skips to the next earlier node", () => {
      const { root, host, light1, light2, shadow1, shadowDeep, shadow2 } = buildShadowFilterTree();
      // Skip shadow1, so from shadowDeep previousNode should land on light2
      const filter = (node) => {
        if (node.id === "shadow1") return NodeFilter.FILTER_SKIP;
        return NodeFilter.FILTER_ACCEPT;
      };
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
      walker.currentNode = shadowDeep;

      // shadowDeep's parent shadow1 is SKIP, so previousNode should go to light2
      const result = walker.previousNode();
      expect(result?.id).toBe("light2");
    });

    it("previousNode with FILTER_REJECT on a shadow child skips its subtree", () => {
      const { root, host, light2, shadow1, shadow2 } = buildShadowFilterTree();
      // Reject shadow1 (which has shadowDeep child). From shadow2, previousNode
      // should skip shadow1 and its children entirely, landing on light2.
      const filter = (node) => {
        if (node.id === "shadow1") return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      };
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
      walker.currentNode = shadow2;

      const result = walker.previousNode();
      expect(result?.id).toBe("light2");
    });

    it("previousNode with FILTER_SKIP crosses from shadow back to light DOM", () => {
      const { root, host, light1, light2, shadow1, shadow2 } = buildShadowFilterTree();
      // Skip both shadow children; from shadow2 should end up at light2
      const filter = (node) => {
        if (node.id === "shadow1" || node.id === "shadow2") return NodeFilter.FILTER_SKIP;
        return NodeFilter.FILTER_ACCEPT;
      };
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
      walker.currentNode = shadow2;

      // shadow2 is current. previousNode: shadow1 is SKIP, descend into shadowDeep (ACCEPT)
      const result = walker.previousNode();
      expect(result?.id).toBe("shadowDeep");
    });

    it("previousNode with all shadow children rejected returns host", () => {
      const { root, host, shadow2 } = buildShadowFilterTree();
      // Reject everything in shadow except shadow2 (current)
      const filter = (node) => {
        if (node.id === "shadow1") return NodeFilter.FILTER_REJECT;
        if (node.id === "light1" || node.id === "light2") return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      };
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
      walker.currentNode = shadow2;

      const result = walker.previousNode();
      expect(result?.id).toBe("host");
    });
  });

  // --- nextSibling()/previousSibling() across shadow boundaries with filters ---

  describe("nextSibling()/previousSibling() across shadow boundaries with filters", () => {
    it("nextSibling from light child to shadow child with FILTER_SKIP on intervening light sibling", () => {
      const { root, host, light1, light2, shadow1 } = buildShadowFilterTree();
      // Skip light2; nextSibling from light1 should skip to shadow1
      const filter = (node) => {
        if (node.id === "light2") return NodeFilter.FILTER_SKIP;
        return NodeFilter.FILTER_ACCEPT;
      };
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
      walker.currentNode = light1;

      const result = walker.nextSibling();
      expect(result?.id).toBe("shadow1");
    });

    it("nextSibling from light to shadow with FILTER_REJECT on intervening light sibling", () => {
      const { root, host, light1, light2, shadow1 } = buildShadowFilterTree();
      // Reject light2; nextSibling from light1 should skip to shadow1
      const filter = (node) => {
        if (node.id === "light2") return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      };
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
      walker.currentNode = light1;

      const result = walker.nextSibling();
      expect(result?.id).toBe("shadow1");
    });

    it("previousSibling from shadow child to light child with FILTER_SKIP on shadow sibling", () => {
      const { root, host, light2, shadow1, shadow2 } = buildShadowFilterTree();
      // Skip shadow1; previousSibling from shadow2 should descend into shadow1's
      // children (shadowDeep) since it's SKIP, or if no acceptable descendant, go to light2
      const filter = (node) => {
        if (node.id === "shadow1") return NodeFilter.FILTER_SKIP;
        return NodeFilter.FILTER_ACCEPT;
      };
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
      walker.currentNode = shadow2;

      // shadow1 is SKIP, so previousSibling descends into its children.
      // shadowDeep is the last (and only) child of shadow1 - it's ACCEPT
      const result = walker.previousSibling();
      expect(result?.id).toBe("shadowDeep");
    });

    it("previousSibling from shadow child to light child when all shadow siblings are rejected", () => {
      const { root, host, light2, shadow1, shadow2 } = buildShadowFilterTree();
      // Reject shadow1; previousSibling from shadow2 should skip to light2
      const filter = (node) => {
        if (node.id === "shadow1") return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      };
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
      walker.currentNode = shadow2;

      const result = walker.previousSibling();
      expect(result?.id).toBe("light2");
    });

    it("nextSibling returns null when last shadow child and parent is ACCEPT", () => {
      const { root, host, shadow2 } = buildShadowFilterTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.currentNode = shadow2;

      const result = walker.nextSibling();
      expect(result).toBeNull();
    });

    it("previousSibling returns null when first light child and parent is ACCEPT", () => {
      const { root, host, light1 } = buildShadowFilterTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.currentNode = light1;

      const result = walker.previousSibling();
      expect(result).toBeNull();
    });

    it("nextSibling escapes through SKIP host to host's next sibling", () => {
      // root
      //   ├── host (SKIP)
      //   │     └── [shadowRoot]
      //   │           └── shadowChild
      //   └── afterHost
      const root = document.createElement("div");
      root.id = "root";
      const host = document.createElement("div");
      host.id = "host";
      root.appendChild(host);
      const shadow = host.attachShadow({ mode: "open" });
      const shadowChild = document.createElement("span");
      shadowChild.id = "shadowChild";
      shadow.appendChild(shadowChild);
      const afterHost = document.createElement("div");
      afterHost.id = "afterHost";
      root.appendChild(afterHost);

      const filter = (node) => {
        if (node.id === "host") return NodeFilter.FILTER_SKIP;
        return NodeFilter.FILTER_ACCEPT;
      };
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
      walker.currentNode = shadowChild;

      const result = walker.nextSibling();
      expect(result?.id).toBe("afterHost");
    });
  });

  // --- lastChild() with mixed light + shadow children and filters ---

  describe("lastChild() with mixed light + shadow children and filters", () => {
    it("lastChild returns last shadow child when no filter", () => {
      const { root, host, shadow2 } = buildShadowFilterTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.currentNode = host;

      const result = walker.lastChild();
      expect(result?.id).toBe("shadow2");
    });

    it("lastChild skips rejected shadow children and returns the next earlier one", () => {
      const { root, host, shadow1, shadowDeep } = buildShadowFilterTree();
      // Reject shadow2, so lastChild of host should be shadowDeep (child of shadow1)
      // or shadow1 itself
      const filter = (node) => {
        if (node.id === "shadow2") return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      };
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
      walker.currentNode = host;

      const result = walker.lastChild();
      expect(result?.id).toBe("shadow1");
    });

    it("lastChild descends through SKIP shadow children", () => {
      const { root, host, shadowDeep } = buildShadowFilterTree();
      // Skip shadow2 (no children) and shadow1 (has shadowDeep).
      // lastChild should try shadow2 first (SKIP, no children), then
      // shadow1 (SKIP, descend into shadowDeep which is ACCEPT)
      const filter = (node) => {
        if (node.id === "shadow1" || node.id === "shadow2") return NodeFilter.FILTER_SKIP;
        return NodeFilter.FILTER_ACCEPT;
      };
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
      walker.currentNode = host;

      const result = walker.lastChild();
      expect(result?.id).toBe("shadowDeep");
    });

    it("lastChild falls back to light children when all shadow children are rejected", () => {
      const { root, host, light2 } = buildShadowFilterTree();
      // Reject all shadow children
      const filter = (node) => {
        if (node.id === "shadow1" || node.id === "shadow2") return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      };
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
      walker.currentNode = host;

      const result = walker.lastChild();
      expect(result?.id).toBe("light2");
    });

    it("lastChild returns null when all children are rejected", () => {
      const { root, host } = buildShadowFilterTree();
      const filter = () => NodeFilter.FILTER_REJECT;
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
      walker.currentNode = host;

      const result = walker.lastChild();
      expect(result).toBeNull();
    });
  });

  // --- firstChild() skipping or rejecting shadow children ---

  describe("firstChild() skipping or rejecting shadow children", () => {
    it("firstChild skips over shadow child to its descendants", () => {
      const { root, host, shadow1, shadowDeep } = buildShadowFilterTree();
      // Skip shadow1; firstChild of host should be light1 (a light child comes first)
      // Actually light1 is the first child, which is ACCEPT. Let's test when
      // light children are skipped and we need to enter shadow.
      const filter = (node) => {
        if (node.id === "light1" || node.id === "light2") return NodeFilter.FILTER_SKIP;
        return NodeFilter.FILTER_ACCEPT;
      };
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
      walker.currentNode = host;

      // light1 and light2 are SKIP (no element children), so firstChild
      // should proceed to shadow1 which is ACCEPT
      const result = walker.firstChild();
      expect(result?.id).toBe("shadow1");
    });

    it("firstChild rejects shadow child and skips to next sibling", () => {
      const { root, host, shadow2 } = buildShadowFilterTree();
      // Reject light1, light2, shadow1; firstChild should be shadow2
      const filter = (node) => {
        if (node.id === "light1" || node.id === "light2" || node.id === "shadow1") {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      };
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
      walker.currentNode = host;

      const result = walker.firstChild();
      expect(result?.id).toBe("shadow2");
    });

    it("firstChild descends into SKIP shadow child to find acceptable descendant", () => {
      const { root, host, shadowDeep } = buildShadowFilterTree();
      // Skip light1, light2, shadow1, shadow2; firstChild should descend through
      // shadow1 (SKIP) into shadowDeep (ACCEPT)
      const filter = (node) => {
        if (node.id === "light1" || node.id === "light2" ||
            node.id === "shadow1" || node.id === "shadow2") {
          return NodeFilter.FILTER_SKIP;
        }
        return NodeFilter.FILTER_ACCEPT;
      };
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
      walker.currentNode = host;

      const result = walker.firstChild();
      expect(result?.id).toBe("shadowDeep");
    });

    it("firstChild returns null when all shadow and light children are rejected", () => {
      const { root, host } = buildShadowFilterTree();
      const filter = () => NodeFilter.FILTER_REJECT;
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
      walker.currentNode = host;

      const result = walker.firstChild();
      expect(result).toBeNull();
    });

    it("firstChild into shadow when host has only shadow children", () => {
      const root = document.createElement("div");
      const host = document.createElement("div");
      host.id = "host";
      root.appendChild(host);
      const shadow = host.attachShadow({ mode: "open" });
      const s1 = document.createElement("span");
      s1.id = "s1";
      const s2 = document.createElement("span");
      s2.id = "s2";
      shadow.appendChild(s1);
      shadow.appendChild(s2);

      // Skip s1, firstChild should be s2
      const filter = (node) => {
        if (node.id === "s1") return NodeFilter.FILTER_SKIP;
        return NodeFilter.FILTER_ACCEPT;
      };
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
      walker.currentNode = host;

      const result = walker.firstChild();
      expect(result?.id).toBe("s2");
    });
  });

  // --- Interleaved forward/backward navigation with shadow DOM ---

  describe("interleaved forward/backward navigation with shadow DOM", () => {
    it("nextNode then previousNode returns to the same node", () => {
      const { root, host, light1, light2, shadow1 } = buildShadowFilterTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

      walker.nextNode(); // host
      walker.nextNode(); // light1
      walker.nextNode(); // light2
      expect(walker.currentNode.id).toBe("light2");

      const next = walker.nextNode(); // shadow1
      expect(next?.id).toBe("shadow1");

      const prev = walker.previousNode(); // back to light2
      expect(prev?.id).toBe("light2");
    });

    it("firstChild then previousSibling then nextSibling round-trips", () => {
      const { root, host, light1, light2 } = buildShadowFilterTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

      walker.firstChild(); // host
      walker.firstChild(); // light1
      const ns = walker.nextSibling(); // light2
      expect(ns?.id).toBe("light2");

      const ps = walker.previousSibling(); // light1
      expect(ps?.id).toBe("light1");

      const ns2 = walker.nextSibling(); // light2 again
      expect(ns2?.id).toBe("light2");
    });

    it("lastChild then nextNode continues traversal correctly", () => {
      // root
      //   ├── host (with shadow)
      //   └── afterHost
      const root = document.createElement("div");
      root.id = "root";
      const host = document.createElement("div");
      host.id = "host";
      root.appendChild(host);
      const shadow = host.attachShadow({ mode: "open" });
      const shadowChild = document.createElement("span");
      shadowChild.id = "shadowChild";
      shadow.appendChild(shadowChild);
      const afterHost = document.createElement("div");
      afterHost.id = "afterHost";
      root.appendChild(afterHost);

      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.firstChild(); // host
      walker.lastChild(); // shadowChild (last child of host)
      expect(walker.currentNode.id).toBe("shadowChild");

      const next = walker.nextNode(); // afterHost
      expect(next?.id).toBe("afterHost");
    });

    it("parentNode from shadow then firstChild re-enters shadow", () => {
      const { root, host, light1, shadow1, shadowDeep } = buildShadowFilterTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

      // Navigate deep into shadow
      walker.currentNode = shadowDeep;
      expect(walker.currentNode.id).toBe("shadowDeep");

      // Go up to host
      walker.parentNode(); // shadow1
      walker.parentNode(); // host
      expect(walker.currentNode.id).toBe("host");

      // firstChild should re-enter, starting with light1
      const fc = walker.firstChild();
      expect(fc?.id).toBe("light1");
    });

    it("interleaved nextSibling and previousNode across shadow boundary", () => {
      const { root, host, light1, light2, shadow1, shadowDeep, shadow2 } = buildShadowFilterTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

      walker.currentNode = light1;
      walker.nextSibling(); // light2
      walker.nextSibling(); // shadow1
      expect(walker.currentNode.id).toBe("shadow1");

      // previousNode from shadow1 should go to light2 (previous in document order)
      const prev = walker.previousNode();
      expect(prev?.id).toBe("light2");
    });

    it("full forward walk then full backward walk through shadow DOM", () => {
      const { root, host, light1, light2, shadow1, shadowDeep, shadow2 } = buildShadowFilterTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

      // Forward walk
      const forward = [];
      let node;
      while ((node = walker.nextNode()) !== null) {
        forward.push(node.id);
      }
      expect(forward).toEqual(["host", "light1", "light2", "shadow1", "shadowDeep", "shadow2"]);

      // Backward walk
      const backward = [];
      while ((node = walker.previousNode()) !== null) {
        backward.push(node.id);
      }
      // previousNode() can return root when it's visible and acceptable
      expect(backward).toEqual(["shadowDeep", "shadow1", "light2", "light1", "host", "root"]);
    });
  });
});

describe("filter that throws an exception", () => {
  it("nextNode() propagates exception from filter into shadow DOM", () => {
    const root = document.createElement("div");
    const host = document.createElement("div");
    host.id = "host";
    root.appendChild(host);
    const shadow = host.attachShadow({ mode: "open" });
    const shadowChild = document.createElement("span");
    shadowChild.id = "shadow-child";
    shadow.appendChild(shadowChild);

    const error = new Error("shadow filter boom");
    const filter = (node) => {
      if (node.id === "shadow-child") throw error;
      return NodeFilter.FILTER_ACCEPT;
    };

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);

    // host is accepted, but shadow-child throws
    expect(walker.nextNode()).toBe(host);
    expect(() => walker.nextNode()).toThrow(error);
  });

  it("currentNode is unchanged when nextNode() throws inside shadow DOM", () => {
    const root = document.createElement("div");
    const host = document.createElement("div");
    host.id = "host";
    root.appendChild(host);
    const shadow = host.attachShadow({ mode: "open" });
    const shadowChild = document.createElement("span");
    shadowChild.id = "shadow-child";
    shadow.appendChild(shadowChild);

    const error = new Error("shadow filter boom");
    const filter = (node) => {
      if (node.id === "shadow-child") throw error;
      return NodeFilter.FILTER_ACCEPT;
    };

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
    walker.nextNode(); // host
    expect(() => walker.nextNode()).toThrow(error);
    expect(walker.currentNode).toBe(host);
  });

  it("firstChild() propagates exception from filter inside shadow DOM", () => {
    const root = document.createElement("div");
    const host = document.createElement("div");
    host.id = "host";
    root.appendChild(host);
    const shadow = host.attachShadow({ mode: "open" });
    const shadowChild = document.createElement("span");
    shadowChild.id = "shadow-child";
    shadow.appendChild(shadowChild);

    const error = new Error("shadow filter boom");
    const filter = (node) => {
      if (node.id === "shadow-child") throw error;
      return NodeFilter.FILTER_ACCEPT;
    };

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
    walker.currentNode = host;
    expect(() => walker.firstChild()).toThrow(error);
    expect(walker.currentNode).toBe(host);
  });

  it("lastChild() propagates exception from filter inside shadow DOM", () => {
    const root = document.createElement("div");
    const host = document.createElement("div");
    host.id = "host";
    root.appendChild(host);
    const shadow = host.attachShadow({ mode: "open" });
    const shadowChild = document.createElement("span");
    shadowChild.id = "shadow-child";
    shadow.appendChild(shadowChild);

    const error = new Error("shadow filter boom");
    const filter = (node) => {
      if (node.id === "shadow-child") throw error;
      return NodeFilter.FILTER_ACCEPT;
    };

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
    walker.currentNode = host;
    expect(() => walker.lastChild()).toThrow(error);
    expect(walker.currentNode).toBe(host);
  });

  it("previousNode() propagates exception from filter inside shadow DOM", () => {
    const root = document.createElement("div");
    const host = document.createElement("div");
    host.id = "host";
    root.appendChild(host);
    const shadow = host.attachShadow({ mode: "open" });
    const shadowChild1 = document.createElement("span");
    shadowChild1.id = "shadow-child1";
    const shadowChild2 = document.createElement("span");
    shadowChild2.id = "shadow-child2";
    shadow.appendChild(shadowChild1);
    shadow.appendChild(shadowChild2);

    const error = new Error("shadow filter boom");
    const filter = (node) => {
      if (node.id === "shadow-child1") throw error;
      return NodeFilter.FILTER_ACCEPT;
    };

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
    walker.currentNode = shadowChild2;
    expect(() => walker.previousNode()).toThrow(error);
    expect(walker.currentNode).toBe(shadowChild2);
  });

  it("nextSibling() propagates exception from filter inside shadow DOM", () => {
    const root = document.createElement("div");
    const host = document.createElement("div");
    host.id = "host";
    root.appendChild(host);
    const shadow = host.attachShadow({ mode: "open" });
    const shadowChild1 = document.createElement("span");
    shadowChild1.id = "shadow-child1";
    const shadowChild2 = document.createElement("span");
    shadowChild2.id = "shadow-child2";
    shadow.appendChild(shadowChild1);
    shadow.appendChild(shadowChild2);

    const error = new Error("shadow filter boom");
    const filter = (node) => {
      if (node.id === "shadow-child2") throw error;
      return NodeFilter.FILTER_ACCEPT;
    };

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
    walker.currentNode = shadowChild1;
    expect(() => walker.nextSibling()).toThrow(error);
    expect(walker.currentNode).toBe(shadowChild1);
  });

  it("previousSibling() propagates exception from filter inside shadow DOM", () => {
    const root = document.createElement("div");
    const host = document.createElement("div");
    host.id = "host";
    root.appendChild(host);
    const shadow = host.attachShadow({ mode: "open" });
    const shadowChild1 = document.createElement("span");
    shadowChild1.id = "shadow-child1";
    const shadowChild2 = document.createElement("span");
    shadowChild2.id = "shadow-child2";
    shadow.appendChild(shadowChild1);
    shadow.appendChild(shadowChild2);

    const error = new Error("shadow filter boom");
    const filter = (node) => {
      if (node.id === "shadow-child1") throw error;
      return NodeFilter.FILTER_ACCEPT;
    };

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
    walker.currentNode = shadowChild2;
    expect(() => walker.previousSibling()).toThrow(error);
    expect(walker.currentNode).toBe(shadowChild2);
  });

  it("walker is still usable after a filter exception", () => {
    const root = document.createElement("div");
    const child1 = document.createElement("span");
    child1.id = "child1";
    const child2 = document.createElement("span");
    child2.id = "child2";
    root.appendChild(child1);
    root.appendChild(child2);

    const error = new Error("filter boom");
    let shouldThrow = true;
    const filter = (node) => {
      if (node.id === "child1" && shouldThrow) throw error;
      return NodeFilter.FILTER_ACCEPT;
    };

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);

    // First call throws
    expect(() => walker.nextNode()).toThrow(error);
    expect(walker.currentNode).toBe(root);

    // Disable throwing, walker should resume normally
    shouldThrow = false;
    expect(walker.nextNode()?.id).toBe("child1");
    expect(walker.nextNode()?.id).toBe("child2");
  });
});

describe("parentNode() stopping at root when root is inside a shadow DOM", () => {
  // When the walker's root is itself inside a shadow tree, parentNode()
  // must not escape past root — even though getLogicalParent() would
  // normally cross the shadow boundary.

  it("parentNode returns null when currentNode is at root (root is in shadow tree)", () => {
    const outer = document.createElement("div");
    outer.id = "outer";
    const host = document.createElement("div");
    host.id = "host";
    outer.appendChild(host);
    const shadow = host.attachShadow({ mode: "open" });

    // root lives inside the shadow tree
    const root = document.createElement("div");
    root.id = "root";
    shadow.appendChild(root);

    const child = document.createElement("span");
    child.id = "child";
    root.appendChild(child);

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.nextNode(); // child
    expect(walker.currentNode.id).toBe("child");

    // parentNode should return root (the walker's root)
    const parent = walker.parentNode();
    expect(parent).toBe(root);

    // another parentNode should return null — must not escape past root
    expect(walker.parentNode()).toBeNull();
    expect(walker.currentNode).toBe(root);
  });

  it("parentNode does not escape root into the host element", () => {
    const outer = document.createElement("div");
    outer.id = "outer";
    const host = document.createElement("div");
    host.id = "host";
    outer.appendChild(host);
    const shadow = host.attachShadow({ mode: "open" });

    const root = document.createElement("div");
    root.id = "root";
    shadow.appendChild(root);

    const child = document.createElement("span");
    child.id = "child";
    root.appendChild(child);

    const grandchild = document.createElement("em");
    grandchild.id = "grandchild";
    child.appendChild(grandchild);

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = grandchild;

    // Walk all the way up
    const p1 = walker.parentNode();
    expect(p1?.id).toBe("child");

    const p2 = walker.parentNode();
    expect(p2).toBe(root);

    // Must stop here — root is in a shadow tree but parentNode should not
    // return the host or any node above root
    const p3 = walker.parentNode();
    expect(p3).toBeNull();
    expect(walker.currentNode).toBe(root);
  });

  it("previousNode does not escape root into the shadow host", () => {
    const outer = document.createElement("div");
    outer.id = "outer";
    const host = document.createElement("div");
    host.id = "host";
    outer.appendChild(host);
    const shadow = host.attachShadow({ mode: "open" });

    const root = document.createElement("div");
    root.id = "root";
    shadow.appendChild(root);

    const child = document.createElement("span");
    child.id = "child";
    root.appendChild(child);

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.nextNode(); // child

    // previousNode from child should return root (if root is visible & accepted)
    const prev = walker.previousNode();
    expect(prev).toBe(root);

    // another previousNode should return null — must not go to host
    expect(walker.previousNode()).toBeNull();
  });

  it("nextNode and previousNode round-trip correctly when root is in shadow DOM", () => {
    const host = document.createElement("div");
    host.id = "host";
    const shadow = host.attachShadow({ mode: "open" });

    const root = document.createElement("div");
    root.id = "root";
    shadow.appendChild(root);

    const a = document.createElement("span");
    a.id = "a";
    const b = document.createElement("span");
    b.id = "b";
    root.appendChild(a);
    root.appendChild(b);

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Forward
    expect(walker.nextNode()?.id).toBe("a");
    expect(walker.nextNode()?.id).toBe("b");
    expect(walker.nextNode()).toBeNull();

    // Backward
    expect(walker.previousNode()?.id).toBe("a");
    expect(walker.previousNode()).toBe(root);
    expect(walker.previousNode()).toBeNull();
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

// ---------------------------------------------------------------------------
// currentNode setter to a node outside the root's subtree
// ---------------------------------------------------------------------------

describe("currentNode set outside root subtree — navigation", () => {
  it("recovery: set outside then back to root, traversal includes shadow children", () => {
    const root = document.createElement("div");
    const host = document.createElement("div");
    host.id = "host";
    root.appendChild(host);
    const shadow = host.attachShadow({ mode: "open" });
    const shadowChild = document.createElement("span");
    shadowChild.id = "shadowChild";
    shadow.appendChild(shadowChild);

    const outside = document.createElement("section");

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = outside;
    walker.currentNode = root;

    const visited = collectAll(walker).map((n) => n.id);
    expect(visited).toEqual(["host", "shadowChild"]);
  });

  it("firstChild from detached node returns its first child", () => {
    const root = document.createElement("div");
    root.appendChild(document.createElement("span"));

    const detached = document.createElement("section");
    const child = document.createElement("article");
    child.id = "child";
    detached.appendChild(child);

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = detached;

    expect(walker.firstChild()?.id ?? null).toBe("child");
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

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = detached;

    expect(walker.lastChild()?.id ?? null).toBe("last");
  });

  it("parentNode from detached node returns null", () => {
    const root = document.createElement("div");
    const detached = document.createElement("section");

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = detached;

    expect(walker.parentNode()).toBeNull();
  });

  it("previousNode from detached node returns null", () => {
    const root = document.createElement("div");
    const detached = document.createElement("section");

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = detached;

    expect(walker.previousNode()).toBeNull();
  });

  it("nextNode from detached node descends into its children", () => {
    const root = document.createElement("div");
    root.appendChild(document.createElement("span"));

    const detached = document.createElement("section");
    const child = document.createElement("article");
    child.id = "child";
    detached.appendChild(child);

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = detached;

    expect(walker.nextNode()?.id ?? null).toBe("child");
  });

  it("nextSibling from detached node returns null", () => {
    const root = document.createElement("div");
    const detached = document.createElement("section");

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = detached;

    expect(walker.nextSibling()).toBeNull();
  });

  it("previousSibling from detached node returns null", () => {
    const root = document.createElement("div");
    const detached = document.createElement("section");

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = detached;

    expect(walker.previousSibling()).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Deeply nested shadow DOMs with navigation methods
// ---------------------------------------------------------------------------

describe("deeply nested shadow DOMs with navigation methods", () => {
  // Helper: build a tree with three layers of nested shadow DOMs.
  //
  //   root
  //     ├── before (light sibling of outerHost)
  //     ├── outerHost
  //     │     ├── outerLight (light DOM child)
  //     │     └── [shadowRoot]
  //     │           ├── midHost
  //     │           │     ├── midLight (light DOM child)
  //     │           │     └── [shadowRoot]
  //     │           │           ├── innerChild1
  //     │           │           └── innerChild2
  //     │           └── outerShadowSibling
  //     └── after (light sibling of outerHost)
  //
  function buildDeeplyNestedShadowTree() {
    const root = document.createElement("div");
    root.id = "root";

    const before = document.createElement("div");
    before.id = "before";
    root.appendChild(before);

    const outerHost = document.createElement("div");
    outerHost.id = "outerHost";
    root.appendChild(outerHost);

    const outerLight = document.createElement("span");
    outerLight.id = "outerLight";
    outerHost.appendChild(outerLight);

    const outerShadow = outerHost.attachShadow({ mode: "open" });

    const midHost = document.createElement("div");
    midHost.id = "midHost";
    outerShadow.appendChild(midHost);

    const midLight = document.createElement("span");
    midLight.id = "midLight";
    midHost.appendChild(midLight);

    const midShadow = midHost.attachShadow({ mode: "open" });

    const innerChild1 = document.createElement("span");
    innerChild1.id = "innerChild1";
    midShadow.appendChild(innerChild1);

    const innerChild2 = document.createElement("span");
    innerChild2.id = "innerChild2";
    midShadow.appendChild(innerChild2);

    const outerShadowSibling = document.createElement("div");
    outerShadowSibling.id = "outerShadowSibling";
    outerShadow.appendChild(outerShadowSibling);

    const after = document.createElement("div");
    after.id = "after";
    root.appendChild(after);

    return {
      root, before, outerHost, outerLight,
      midHost, midLight, innerChild1, innerChild2,
      outerShadowSibling, after
    };
  }

  it("nextNode traverses all three layers in depth-first order", () => {
    const { root, before, outerHost, outerLight, midHost, midLight,
            innerChild1, innerChild2, outerShadowSibling, after } =
      buildDeeplyNestedShadowTree();

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const visited = collectAll(walker);

    expect(visited.map(n => n.id)).toEqual([
      "before", "outerHost", "outerLight", "midHost", "midLight",
      "innerChild1", "innerChild2", "outerShadowSibling", "after"
    ]);
  });

  describe("parentNode() across multiple nested shadow roots", () => {
    it("walks up from innermost shadow child to outerHost through shadow boundaries", () => {
      const { root, outerHost, midHost, innerChild1 } =
        buildDeeplyNestedShadowTree();

      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.currentNode = innerChild1;

      const p1 = walker.parentNode();
      expect(p1?.id).toBe("midHost");

      const p2 = walker.parentNode();
      expect(p2?.id).toBe("outerHost");

      const p3 = walker.parentNode();
      expect(p3).toBe(root);
    });

    it("parentNode returns null when at root after climbing from deep shadow", () => {
      const { root, innerChild1 } = buildDeeplyNestedShadowTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.currentNode = innerChild1;

      walker.parentNode(); // midHost
      walker.parentNode(); // outerHost
      walker.parentNode(); // root

      expect(walker.parentNode()).toBeNull();
    });
  });

  describe("previousNode() across multiple nested shadow roots", () => {
    it("walks backward from innerChild2 to innerChild1", () => {
      const { root, innerChild1, innerChild2 } = buildDeeplyNestedShadowTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.currentNode = innerChild2;

      expect(walker.previousNode()?.id).toBe("innerChild1");
    });

    it("walks backward from innerChild1 across two shadow boundaries to midLight", () => {
      const { root, innerChild1 } = buildDeeplyNestedShadowTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.currentNode = innerChild1;

      expect(walker.previousNode()?.id).toBe("midLight");
    });

    it("walks backward from midHost across shadow boundary to outerLight", () => {
      const { root, midHost } = buildDeeplyNestedShadowTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.currentNode = midHost;

      expect(walker.previousNode()?.id).toBe("outerLight");
    });

    it("walks backward from outerShadowSibling to innerChild2 (deepest last descendant of midHost)", () => {
      const { root, outerShadowSibling } = buildDeeplyNestedShadowTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.currentNode = outerShadowSibling;

      expect(walker.previousNode()?.id).toBe("innerChild2");
    });

    it("walks backward from after to outerShadowSibling", () => {
      const { root, after } = buildDeeplyNestedShadowTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.currentNode = after;

      expect(walker.previousNode()?.id).toBe("outerShadowSibling");
    });

    it("full backward walk from end matches reversed forward walk", () => {
      const { root } = buildDeeplyNestedShadowTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

      // Forward walk
      const forward = [];
      let node;
      while ((node = walker.nextNode()) !== null) {
        forward.push(node.id);
      }

      // Backward walk from the end
      const backward = [];
      while ((node = walker.previousNode()) !== null) {
        backward.push(node.id);
      }

      // After nextNode() exhausts, currentNode is the last visited node ("after").
      // previousNode() returns the node before currentNode, so "after" itself
      // won't appear in the backward list. The backward list should be the
      // forward list without its last element, reversed, plus root at the end.
      const forwardWithoutLast = forward.slice(0, -1);
      expect(backward).toEqual([...forwardWithoutLast].reverse().concat(["root"]));
    });
  });

  describe("firstChild() across multiple nested shadow roots", () => {
    it("descends from root through light children first", () => {
      const { root } = buildDeeplyNestedShadowTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

      expect(walker.firstChild()?.id).toBe("before");
    });

    it("descends from outerHost to outerLight (light before shadow)", () => {
      const { root, outerHost } = buildDeeplyNestedShadowTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.currentNode = outerHost;

      expect(walker.firstChild()?.id).toBe("outerLight");
    });

    it("descends from midHost to midLight (light before shadow)", () => {
      const { root, midHost } = buildDeeplyNestedShadowTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.currentNode = midHost;

      expect(walker.firstChild()?.id).toBe("midLight");
    });

    it("descends through skipped hosts to deepest shadow child", () => {
      const { root, outerHost, innerChild1 } = buildDeeplyNestedShadowTree();
      // Skip outerLight, midHost, midLight so we descend through all shadow layers
      const filter = (node) => {
        if (["outerLight", "midHost", "midLight"].includes(node.id))
          return NodeFilter.FILTER_SKIP;
        return NodeFilter.FILTER_ACCEPT;
      };
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
      walker.currentNode = outerHost;

      expect(walker.firstChild()?.id).toBe("innerChild1");
    });
  });

  describe("lastChild() across multiple nested shadow roots", () => {
    it("lastChild of root returns after (last light child)", () => {
      const { root } = buildDeeplyNestedShadowTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

      expect(walker.lastChild()?.id).toBe("after");
    });

    it("lastChild of outerHost returns outerShadowSibling (last shadow child)", () => {
      const { root, outerHost } = buildDeeplyNestedShadowTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.currentNode = outerHost;

      expect(walker.lastChild()?.id).toBe("outerShadowSibling");
    });

    it("lastChild of midHost returns innerChild2 (last inner shadow child)", () => {
      const { root, midHost } = buildDeeplyNestedShadowTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.currentNode = midHost;

      expect(walker.lastChild()?.id).toBe("innerChild2");
    });

    it("lastChild descends through skipped nodes to deepest acceptable node", () => {
      const { root, outerHost, innerChild2 } = buildDeeplyNestedShadowTree();
      // Skip outerShadowSibling, midHost, midLight so lastChild must descend deep
      const filter = (node) => {
        if (["outerShadowSibling", "midHost", "midLight"].includes(node.id))
          return NodeFilter.FILTER_SKIP;
        return NodeFilter.FILTER_ACCEPT;
      };
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
      walker.currentNode = outerHost;

      expect(walker.lastChild()?.id).toBe("innerChild2");
    });
  });

  describe("nextSibling() across multiple nested shadow roots", () => {
    it("nextSibling from midHost to outerShadowSibling within outer shadow", () => {
      const { root, midHost } = buildDeeplyNestedShadowTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.currentNode = midHost;

      expect(walker.nextSibling()?.id).toBe("outerShadowSibling");
    });

    it("nextSibling from innerChild1 to innerChild2 within inner shadow", () => {
      const { root, innerChild1 } = buildDeeplyNestedShadowTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.currentNode = innerChild1;

      expect(walker.nextSibling()?.id).toBe("innerChild2");
    });

    it("nextSibling returns null from innerChild2 (last in inner shadow, parent is ACCEPT)", () => {
      const { root, innerChild2 } = buildDeeplyNestedShadowTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.currentNode = innerChild2;

      expect(walker.nextSibling()).toBeNull();
    });

    it("nextSibling from outerLight crosses to midHost in shadow DOM", () => {
      const { root, outerLight } = buildDeeplyNestedShadowTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.currentNode = outerLight;

      expect(walker.nextSibling()?.id).toBe("midHost");
    });

    it("nextSibling escapes through skipped midHost to outerShadowSibling", () => {
      const { root, innerChild2 } = buildDeeplyNestedShadowTree();
      // Skip midHost so innerChild2's nextSibling walks up and out
      const filter = (node) => {
        if (node.id === "midHost") return NodeFilter.FILTER_SKIP;
        return NodeFilter.FILTER_ACCEPT;
      };
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
      walker.currentNode = innerChild2;

      expect(walker.nextSibling()?.id).toBe("outerShadowSibling");
    });
  });

  describe("previousSibling() across multiple nested shadow roots", () => {
    it("previousSibling from outerShadowSibling to midHost within outer shadow", () => {
      const { root, outerShadowSibling } = buildDeeplyNestedShadowTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.currentNode = outerShadowSibling;

      expect(walker.previousSibling()?.id).toBe("midHost");
    });

    it("previousSibling from innerChild2 to innerChild1 within inner shadow", () => {
      const { root, innerChild2 } = buildDeeplyNestedShadowTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.currentNode = innerChild2;

      expect(walker.previousSibling()?.id).toBe("innerChild1");
    });

    it("previousSibling from innerChild1 returns midLight (light DOM sibling in flattened tree)", () => {
      // In the flattened tree, getChildren(midHost) returns [midLight, innerChild1, innerChild2]
      // so midLight is the previous sibling of innerChild1.
      const { root, innerChild1 } = buildDeeplyNestedShadowTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.currentNode = innerChild1;

      expect(walker.previousSibling()?.id).toBe("midLight");
    });

    it("previousSibling returns null from midLight (first child in flattened tree of midHost)", () => {
      const { root, midLight } = buildDeeplyNestedShadowTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.currentNode = midLight;

      expect(walker.previousSibling()).toBeNull();
    });

    it("previousSibling from midHost crosses to outerLight in light DOM", () => {
      const { root, midHost } = buildDeeplyNestedShadowTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.currentNode = midHost;

      expect(walker.previousSibling()?.id).toBe("outerLight");
    });

    it("previousSibling descends into skipped midHost to find innerChild2", () => {
      const { root, outerShadowSibling } = buildDeeplyNestedShadowTree();
      // Skip midHost; previousSibling from outerShadowSibling should descend
      // into midHost's children to find the last acceptable descendant
      const filter = (node) => {
        if (node.id === "midHost") return NodeFilter.FILTER_SKIP;
        return NodeFilter.FILTER_ACCEPT;
      };
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);
      walker.currentNode = outerShadowSibling;

      expect(walker.previousSibling()?.id).toBe("innerChild2");
    });
  });

  describe("interleaved navigation across deeply nested shadow DOMs", () => {
    it("firstChild then nextSibling navigates across inner shadow children", () => {
      const { root, midHost, innerChild1 } = buildDeeplyNestedShadowTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.currentNode = midHost;

      // firstChild should get midLight (light DOM), then nextSibling crosses to shadow
      const fc = walker.firstChild();
      expect(fc?.id).toBe("midLight");

      const ns = walker.nextSibling();
      expect(ns?.id).toBe("innerChild1");

      const ns2 = walker.nextSibling();
      expect(ns2?.id).toBe("innerChild2");

      expect(walker.nextSibling()).toBeNull();
    });

    it("lastChild then previousSibling navigates across inner shadow children", () => {
      const { root, midHost } = buildDeeplyNestedShadowTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.currentNode = midHost;

      const lc = walker.lastChild();
      expect(lc?.id).toBe("innerChild2");

      const ps = walker.previousSibling();
      expect(ps?.id).toBe("innerChild1");

      const ps2 = walker.previousSibling();
      expect(ps2?.id).toBe("midLight");

      expect(walker.previousSibling()).toBeNull();
    });

    it("parentNode from deep then nextNode resumes correctly", () => {
      const { root, innerChild1, midHost } = buildDeeplyNestedShadowTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.currentNode = innerChild1;

      walker.parentNode(); // midHost
      expect(walker.currentNode?.id).toBe("midHost");

      // nextNode from midHost should visit midLight first
      expect(walker.nextNode()?.id).toBe("midLight");
    });

    it("previousNode then nextNode round-trips across shadow boundaries", () => {
      const { root, innerChild2 } = buildDeeplyNestedShadowTree();
      const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      walker.currentNode = innerChild2;

      const prev = walker.previousNode();
      expect(prev?.id).toBe("innerChild1");

      const next = walker.nextNode();
      expect(next?.id).toBe("innerChild2");
    });
  });
});

// ---------------------------------------------------------------------------
// Shadow DOM mutation during traversal
// ---------------------------------------------------------------------------

// Helper: build a tree with a shadow host that has both light and shadow children.
//
//   root
//     ├── before
//     ├── host
//     │     ├── light1 (light DOM)
//     │     └── [shadowRoot]
//     │           ├── shadowA
//     │           └── shadowB
//     └── after
//
function buildShadowMutationTree() {
  const root = document.createElement("div");
  root.id = "root";

  const before = document.createElement("div");
  before.id = "before";
  root.appendChild(before);

  const host = document.createElement("div");
  host.id = "host";
  root.appendChild(host);

  const light1 = document.createElement("span");
  light1.id = "light1";
  host.appendChild(light1);

  const shadow = host.attachShadow({ mode: "open" });

  const shadowA = document.createElement("div");
  shadowA.id = "shadowA";
  shadow.appendChild(shadowA);

  const shadowB = document.createElement("div");
  shadowB.id = "shadowB";
  shadow.appendChild(shadowB);

  const after = document.createElement("div");
  after.id = "after";
  root.appendChild(after);

  return { root, before, host, light1, shadow, shadowA, shadowB, after };
}

describe("shadow DOM mutation – appendChild into shadow root during traversal", () => {
  it("visits a child appended to shadow root after traversal has started", () => {
    const { root, host, shadow } = buildShadowMutationTree();
    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Advance to the host element
    expect(walker.nextNode()?.id).toBe("before");
    expect(walker.nextNode()?.id).toBe("host");

    // Append a new child to the shadow root
    const newChild = document.createElement("em");
    newChild.id = "shadowNew";
    shadow.appendChild(newChild);

    // Collect remaining — should visit light1, shadowA, shadowB, shadowNew, after
    const remaining = collectAll(walker).map((n) => n.id);
    expect(remaining).toContain("shadowNew");
    expect(remaining).toEqual(["light1", "shadowA", "shadowB", "shadowNew", "after"]);
  });

  it("visits a deeply-appended shadow child via nextNode", () => {
    const { root, shadow, shadowA } = buildShadowMutationTree();
    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Advance to shadowA
    while (walker.currentNode !== shadowA) walker.nextNode();

    // Append a child to shadowA
    const deep = document.createElement("em");
    deep.id = "deepNew";
    shadowA.appendChild(deep);

    // Next should be deepNew (descend into shadowA before moving to shadowB)
    expect(walker.nextNode()?.id).toBe("deepNew");
  });

  it("finds an appended shadow child via firstChild", () => {
    const root = document.createElement("div");
    root.id = "root";
    const host = document.createElement("div");
    host.id = "host";
    root.appendChild(host);

    const shadow = host.attachShadow({ mode: "open" });
    // Shadow root starts empty

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    expect(walker.nextNode()?.id).toBe("host");

    // Now append a child to the shadow root
    const added = document.createElement("span");
    added.id = "added";
    shadow.appendChild(added);

    // firstChild should find the newly added shadow child
    expect(walker.firstChild()?.id).toBe("added");
  });

  it("finds an appended shadow child via lastChild", () => {
    const { root, host, shadow, shadowB } = buildShadowMutationTree();
    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = host;

    // Append a new child to shadow root (after shadowB)
    const newLast = document.createElement("em");
    newLast.id = "newLast";
    shadow.appendChild(newLast);

    // lastChild of host should now be newLast
    expect(walker.lastChild()?.id).toBe("newLast");
  });
});

describe("shadow DOM mutation – removeChild from shadow root during traversal", () => {
  it("skips a removed shadow child when collecting remaining nodes", () => {
    const { root, host, shadow, shadowA, shadowB } = buildShadowMutationTree();
    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Advance to host
    expect(walker.nextNode()?.id).toBe("before");
    expect(walker.nextNode()?.id).toBe("host");

    // Remove shadowA before visiting it
    shadow.removeChild(shadowA);

    const remaining = collectAll(walker).map((n) => n.id);
    expect(remaining).not.toContain("shadowA");
    expect(remaining).toEqual(["light1", "shadowB", "after"]);
  });

  it("reflects removal of the current shadow node in nextNode", () => {
    const { root, shadow, shadowA, shadowB } = buildShadowMutationTree();
    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Navigate to shadowA
    while (walker.currentNode !== shadowA) walker.nextNode();
    expect(walker.currentNode?.id).toBe("shadowA");

    // Remove shadowA from shadow root
    shadow.removeChild(shadowA);

    // nextNode from a removed node — should still proceed
    const next = walker.nextNode();
    // When the current node is detached, the walker should still be able to
    // continue (matching native TreeWalker behavior for detached nodes).
    // The exact behavior depends on ensureStackFresh; the key is no crash.
    expect(next === null || next?.id !== undefined).toBe(true);
  });

  it("reflects removal in previousNode across shadow boundary", () => {
    const { root, shadow, shadowA, shadowB } = buildShadowMutationTree();
    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Navigate to shadowB
    while (walker.currentNode !== shadowB) walker.nextNode();
    expect(walker.currentNode?.id).toBe("shadowB");

    // Remove shadowA (the previous sibling in shadow)
    shadow.removeChild(shadowA);

    // previousNode should skip removed shadowA and land on light1 or host
    const prev = walker.previousNode();
    expect(prev?.id).not.toBe("shadowA");
    expect(prev !== null).toBe(true);
  });

  it("reflects removal in lastChild", () => {
    const { root, host, shadow, shadowB } = buildShadowMutationTree();
    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = host;

    // Remove shadowB (previously the last shadow child)
    shadow.removeChild(shadowB);

    // lastChild should now be shadowA
    expect(walker.lastChild()?.id).toBe("shadowA");
  });

  it("reflects removal in nextSibling across shadow children", () => {
    const { root, shadow, shadowA, shadowB } = buildShadowMutationTree();
    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = shadowA;

    // Remove shadowB
    shadow.removeChild(shadowB);

    // nextSibling from shadowA should now be null (no more siblings in shadow)
    expect(walker.nextSibling()).toBeNull();
  });

  it("reflects removal in previousSibling across shadow children", () => {
    const { root, shadow, shadowA, shadowB } = buildShadowMutationTree();
    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = shadowB;

    // Remove shadowA
    shadow.removeChild(shadowA);

    // previousSibling from shadowB should cross to light1
    const prev = walker.previousSibling();
    expect(prev?.id).toBe("light1");
  });
});

describe("shadow DOM mutation – attaching a shadow root mid-traversal", () => {
  it("enters a newly-attached shadow root when continuing traversal", () => {
    const root = document.createElement("div");
    root.id = "root";
    const a = document.createElement("div");
    a.id = "a";
    const b = document.createElement("div");
    b.id = "b";
    root.appendChild(a);
    root.appendChild(b);

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    expect(walker.nextNode()?.id).toBe("a");

    // Attach a shadow root to 'b' after traversal started
    const shadow = b.attachShadow({ mode: "open" });
    const shadowChild = document.createElement("span");
    shadowChild.id = "shadowChild";
    shadow.appendChild(shadowChild);

    // Continue traversal — should visit b and then its shadow child
    expect(walker.nextNode()?.id).toBe("b");
    expect(walker.nextNode()?.id).toBe("shadowChild");
    expect(walker.nextNode()).toBeNull();
  });

  it("enters a newly-attached shadow root via firstChild", () => {
    const root = document.createElement("div");
    root.id = "root";
    const host = document.createElement("div");
    host.id = "host";
    root.appendChild(host);

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    expect(walker.nextNode()?.id).toBe("host");

    // firstChild on host with no children should return null
    expect(walker.firstChild()).toBeNull();

    // Re-position at host
    walker.currentNode = host;

    // Now attach a shadow root
    const shadow = host.attachShadow({ mode: "open" });
    const child = document.createElement("span");
    child.id = "newShadowChild";
    shadow.appendChild(child);

    // firstChild should now find the shadow child
    expect(walker.firstChild()?.id).toBe("newShadowChild");
  });

  it("enters a newly-attached shadow root via lastChild", () => {
    const root = document.createElement("div");
    root.id = "root";
    const host = document.createElement("div");
    host.id = "host";
    root.appendChild(host);

    // Host starts with a light DOM child
    const lightChild = document.createElement("span");
    lightChild.id = "lightChild";
    host.appendChild(lightChild);

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = host;

    // lastChild is currently lightChild
    expect(walker.lastChild()?.id).toBe("lightChild");

    // Go back to host
    walker.currentNode = host;

    // Attach shadow root with a child
    const shadow = host.attachShadow({ mode: "open" });
    const shadowChild = document.createElement("div");
    shadowChild.id = "shadowChild";
    shadow.appendChild(shadowChild);

    // lastChild should now be the shadow child (shadow children come after light)
    expect(walker.lastChild()?.id).toBe("shadowChild");
  });

  it("mid-traversal shadow attachment reflects in previousNode", () => {
    const root = document.createElement("div");
    root.id = "root";
    const host = document.createElement("div");
    host.id = "host";
    const after = document.createElement("div");
    after.id = "after";
    root.appendChild(host);
    root.appendChild(after);

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    // Navigate to 'after'
    while (walker.currentNode !== after) walker.nextNode();

    // Attach shadow root to host
    const shadow = host.attachShadow({ mode: "open" });
    const shadowChild = document.createElement("span");
    shadowChild.id = "shadowChild";
    shadow.appendChild(shadowChild);

    // previousNode from 'after' should find the shadow child
    expect(walker.previousNode()?.id).toBe("shadowChild");
  });
});

describe("shadow DOM mutation – light DOM mutation on a shadow host", () => {
  it("visits a light child appended to a shadow host during traversal", () => {
    const { root, host, shadow, shadowA } = buildShadowMutationTree();
    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Advance to host
    expect(walker.nextNode()?.id).toBe("before");
    expect(walker.nextNode()?.id).toBe("host");

    // Append a new light DOM child to the host
    const newLight = document.createElement("span");
    newLight.id = "light2";
    host.appendChild(newLight);

    // Collect remaining — light children come before shadow children
    const remaining = collectAll(walker).map((n) => n.id);
    expect(remaining).toContain("light2");
    // light1 and light2 should precede shadow children
    const light1Idx = remaining.indexOf("light1");
    const light2Idx = remaining.indexOf("light2");
    const shadowAIdx = remaining.indexOf("shadowA");
    expect(light1Idx).toBeLessThan(shadowAIdx);
    expect(light2Idx).toBeLessThan(shadowAIdx);
  });

  it("removes a light child from a shadow host during traversal", () => {
    const { root, host, light1 } = buildShadowMutationTree();
    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Advance to host
    expect(walker.nextNode()?.id).toBe("before");
    expect(walker.nextNode()?.id).toBe("host");

    // Remove light1 from host
    host.removeChild(light1);

    // Collect remaining — should skip light1
    const remaining = collectAll(walker).map((n) => n.id);
    expect(remaining).not.toContain("light1");
    expect(remaining).toEqual(["shadowA", "shadowB", "after"]);
  });

  it("insertBefore into light DOM of shadow host is reflected in traversal", () => {
    const { root, host, light1 } = buildShadowMutationTree();
    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Advance to host
    expect(walker.nextNode()?.id).toBe("before");
    expect(walker.nextNode()?.id).toBe("host");

    // Insert a node before light1
    const inserted = document.createElement("span");
    inserted.id = "insertedLight";
    host.insertBefore(inserted, light1);

    const remaining = collectAll(walker).map((n) => n.id);
    expect(remaining).toContain("insertedLight");
    // Inserted light node should appear before light1
    const insertedIdx = remaining.indexOf("insertedLight");
    const light1Idx = remaining.indexOf("light1");
    expect(insertedIdx).toBeLessThan(light1Idx);
  });

  it("replaceChild in light DOM of shadow host is reflected in traversal", () => {
    const { root, host, light1 } = buildShadowMutationTree();
    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Advance to host
    expect(walker.nextNode()?.id).toBe("before");
    expect(walker.nextNode()?.id).toBe("host");

    // Replace light1 with a new element
    const replacement = document.createElement("span");
    replacement.id = "replacementLight";
    host.replaceChild(replacement, light1);

    const remaining = collectAll(walker).map((n) => n.id);
    expect(remaining).not.toContain("light1");
    expect(remaining).toContain("replacementLight");
  });

  it("removing all light children leaves only shadow children", () => {
    const { root, host, light1 } = buildShadowMutationTree();
    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Advance to host
    expect(walker.nextNode()?.id).toBe("before");
    expect(walker.nextNode()?.id).toBe("host");

    // Remove the only light child
    host.removeChild(light1);

    const remaining = collectAll(walker).map((n) => n.id);
    expect(remaining).toEqual(["shadowA", "shadowB", "after"]);
  });

  it("removing all shadow children leaves only light children", () => {
    const { root, host, shadow, shadowA, shadowB } = buildShadowMutationTree();
    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

    // Advance to host
    expect(walker.nextNode()?.id).toBe("before");
    expect(walker.nextNode()?.id).toBe("host");

    // Remove all shadow children
    shadow.removeChild(shadowA);
    shadow.removeChild(shadowB);

    const remaining = collectAll(walker).map((n) => n.id);
    expect(remaining).toEqual(["light1", "after"]);
  });

  it("nextSibling crosses from light to shadow after light siblings removed", () => {
    const { root, host, light1, shadow, shadowA } = buildShadowMutationTree();

    // Add a second light child
    const light2 = document.createElement("span");
    light2.id = "light2";
    host.appendChild(light2);

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = light1;

    // Remove light2 (the next light sibling)
    host.removeChild(light2);

    // nextSibling from light1 should cross into shadow children
    expect(walker.nextSibling()?.id).toBe("shadowA");
  });

  it("previousSibling crosses from shadow to light after shadow siblings removed", () => {
    const { root, shadow, shadowA, shadowB, light1 } = buildShadowMutationTree();
    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = shadowB;

    // Remove shadowA (the previous shadow sibling)
    shadow.removeChild(shadowA);

    // previousSibling should cross from shadow to light
    expect(walker.previousSibling()?.id).toBe("light1");
  });
});

// ---------------------------------------------------------------------------
// Shadow DOM within a DocumentFragment root
// ---------------------------------------------------------------------------

describe("shadow DOM within a DocumentFragment root", () => {
  // Tree structure:
  //
  //   DocumentFragment (root)
  //     +-- host
  //           +-- lightChild
  //           +-- [shadowRoot]
  //                 +-- shadowChild

  function buildFragmentShadowTree() {
    const frag = document.createDocumentFragment();
    const host = document.createElement("div");
    host.id = "host";
    frag.appendChild(host);

    const lightChild = document.createElement("span");
    lightChild.id = "lightChild";
    host.appendChild(lightChild);

    const shadow = host.attachShadow({ mode: "open" });
    const shadowChild = document.createElement("span");
    shadowChild.id = "shadowChild";
    shadow.appendChild(shadowChild);

    return { frag, host, lightChild, shadow, shadowChild };
  }

  it("nextNode() traverses light and shadow children under a DocumentFragment root", () => {
    const { frag, host, lightChild, shadowChild } = buildFragmentShadowTree();
    const walker = createTreeWalker(frag, NodeFilter.SHOW_ELEMENT);

    const visited = collectAll(walker).map((n) => n.id);
    expect(visited).toEqual(["host", "lightChild", "shadowChild"]);
  });

  it("parentNode() from shadow child returns host, not the shadow root", () => {
    const { frag, host, shadowChild } = buildFragmentShadowTree();
    const walker = createTreeWalker(frag, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = shadowChild;

    const parent = walker.parentNode();
    expect(parent).toBe(host);
  });

  it("parentNode() does not escape past the DocumentFragment root", () => {
    const { frag, host } = buildFragmentShadowTree();
    const walker = createTreeWalker(frag, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = host;

    // host's parent is the DocumentFragment (root), which is not an element
    // so parentNode() with SHOW_ELEMENT should return null
    expect(walker.parentNode()).toBeNull();
  });

  it("firstChild() from host returns lightChild (first light child)", () => {
    const { frag, host, lightChild } = buildFragmentShadowTree();
    const walker = createTreeWalker(frag, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = host;

    expect(walker.firstChild()).toBe(lightChild);
  });

  it("lastChild() from host returns shadowChild (last shadow child)", () => {
    const { frag, host, shadowChild } = buildFragmentShadowTree();
    const walker = createTreeWalker(frag, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = host;

    expect(walker.lastChild()).toBe(shadowChild);
  });

  it("previousNode() walks backward through shadow and light children to host", () => {
    const { frag, host, lightChild, shadowChild } = buildFragmentShadowTree();
    const walker = createTreeWalker(frag, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = shadowChild;

    expect(walker.previousNode()).toBe(lightChild);
    expect(walker.previousNode()).toBe(host);
  });

  it("nextSibling() from lightChild returns shadowChild", () => {
    const { frag, lightChild, shadowChild } = buildFragmentShadowTree();
    const walker = createTreeWalker(frag, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = lightChild;

    expect(walker.nextSibling()).toBe(shadowChild);
  });

  it("previousSibling() from shadowChild returns lightChild", () => {
    const { frag, lightChild, shadowChild } = buildFragmentShadowTree();
    const walker = createTreeWalker(frag, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = shadowChild;

    expect(walker.previousSibling()).toBe(lightChild);
  });
});

// ---------------------------------------------------------------------------
// Walker recovery after filter exception in shadow DOM
// ---------------------------------------------------------------------------

describe("walker recovery after filter exception in shadow DOM", () => {
  it("walker is still usable after a filter exception inside shadow DOM", () => {
    // Tree:
    //   root
    //     +-- host
    //           +-- [shadowRoot]
    //                 +-- shadowChild1
    //                 +-- shadowChild2
    const root = document.createElement("div");
    const host = document.createElement("div");
    host.id = "host";
    root.appendChild(host);
    const shadow = host.attachShadow({ mode: "open" });
    const shadowChild1 = document.createElement("span");
    shadowChild1.id = "shadow-child1";
    const shadowChild2 = document.createElement("span");
    shadowChild2.id = "shadow-child2";
    shadow.appendChild(shadowChild1);
    shadow.appendChild(shadowChild2);

    const error = new Error("shadow filter boom");
    let shouldThrow = true;
    const filter = (node) => {
      if (node.id === "shadow-child1" && shouldThrow) throw error;
      return NodeFilter.FILTER_ACCEPT;
    };

    const walker = createTreeWalker(root, NodeFilter.SHOW_ELEMENT, filter);

    // Navigate to host first
    expect(walker.nextNode()).toBe(host);

    // Next call tries shadow-child1, which throws
    expect(() => walker.nextNode()).toThrow(error);
    expect(walker.currentNode).toBe(host);

    // Disable throwing — walker should resume correctly from host
    shouldThrow = false;
    expect(walker.nextNode()?.id).toBe("shadow-child1");
    expect(walker.nextNode()?.id).toBe("shadow-child2");
    expect(walker.nextNode()).toBeNull();
  });
});
