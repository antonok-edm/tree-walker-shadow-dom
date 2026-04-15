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

    return result;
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
    const children = getChildren(currentNode);

    for (const node of children) {
      if (accept(node) === NodeFilter.FILTER_REJECT) continue;

      stack.push({
        node,
        children: getChildren(node),
        index: -1
      });

      if (
        accept(node) === NodeFilter.FILTER_ACCEPT &&
        isVisible(node)
      ) {
        currentNode = node;
        return node;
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
