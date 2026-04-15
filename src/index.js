export default function createTreeWalker(root, whatToShow = NodeFilter.SHOW_ALL, filter = null) {
  function accept(node) {
    if (!filter) return NodeFilter.FILTER_ACCEPT;

    let result;
    if (typeof filter === "function") {
      result = filter(node);
    } else if (filter.acceptNode) {
      result = filter.acceptNode(node);
    } else {
      return NodeFilter.FILTER_ACCEPT;
    }

    // Normalize return value
    if (result === true) return NodeFilter.FILTER_ACCEPT;
    if (result === false) return NodeFilter.FILTER_SKIP;

    // Coerce to unsigned long, matching native TreeWalker behavior.
    // This handles strings, floats, and other types.
    return (Number(result) | 0) & 0x3;
  }

  function isVisible(node) {
    return (whatToShow & (1 << (node.nodeType - 1))) !== 0;
  }

  function getChildren(node) {
    const children = [];

    // Light DOM
    if (node.childNodes) {
      children.push(...node.childNodes);
    }

    // Shadow DOM (flattened)
    if (node.shadowRoot) {
      children.push(...node.shadowRoot.childNodes);
    }

    return children;
  }

  // Traversal stack
  const stack = [{
    node: root,
    children: getChildren(root),
    index: -1
  }];

  let currentNode = root;

  function advance() {
    while (stack.length) {
      const top = stack[stack.length - 1];
      top.index++;

      if (top.index >= top.children.length) {
        stack.pop();
        continue;
      }

      const node = top.children[top.index];

      // Always descend unless explicitly rejected
      let decision = NodeFilter.FILTER_ACCEPT;

      const visible = isVisible(node);

      if (visible) {
        decision = accept(node);
      }

      if (decision === NodeFilter.FILTER_REJECT) {
        continue; // skip subtree entirely
      }

      // Descend into children (DFS)
      stack.push({
        node,
        children: getChildren(node),
        index: -1
      });

      if (visible && decision === NodeFilter.FILTER_ACCEPT) {
        currentNode = node;
        return node;
      }

      // FILTER_SKIP → continue traversal but don't return node
    }

    return null;
  }

  function firstChild() {
    const queue = [getChildren(currentNode)];

    while (queue.length) {
      const siblings = queue[queue.length - 1];
      let found = false;

      for (let i = 0; i < siblings.length; i++) {
        const node = siblings[i];

        let decision = NodeFilter.FILTER_ACCEPT;
        const visible = isVisible(node);

        if (visible) {
          decision = accept(node);
        }

        if (decision === NodeFilter.FILTER_REJECT) continue;

        if (visible && decision === NodeFilter.FILTER_ACCEPT) {
          // Push a stack frame so parentNode() and subsequent nextNode()
          // calls remain consistent.
          stack.push({
            node,
            children: getChildren(node),
            index: -1
          });
          currentNode = node;
          return node;
        }

        // FILTER_SKIP or not visible — descend into this node's children
        const grandchildren = getChildren(node);
        if (grandchildren.length) {
          // Continue searching depth-first: replace remaining siblings
          // with grandchildren, then re-process from the start of the
          // new level. Save remaining siblings to resume later.
          siblings.splice(0, i + 1);
          queue.push(grandchildren);
          found = true;
          break;
        }
      }

      if (!found) {
        queue.pop();
      }
    }

    return null;
  }

  function parentNode() {
    if (stack.length <= 1) return null;

    stack.pop(); // remove current
    const parentCtx = stack[stack.length - 1];

    currentNode = parentCtx.node;
    return currentNode;
  }

  function nextNode() {
    return advance();
  }

  return {
    get currentNode() {
      return currentNode;
    },
    parentNode,
    firstChild,
    nextNode
  };
}
