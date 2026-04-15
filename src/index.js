function isNode(value) {
  return value != null && typeof value === "object" && typeof value.nodeType === "number";
}

export default function createTreeWalker(root, whatToShow, filter = null) {
  if (!isNode(root)) {
    throw new TypeError("Failed to execute 'createTreeWalker': parameter 1 is not of type 'Node'.");
  }

  // Coerce whatToShow to an unsigned long (Web IDL ToUint32)
  if (whatToShow === undefined) {
    whatToShow = NodeFilter.SHOW_ALL;
  } else {
    whatToShow = whatToShow >>> 0;
  }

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

    // Coerce to unsigned long, matching native TreeWalker behavior.
    // This handles booleans, strings, floats, and other types.
    return (Number(result) | 0) & 0x3;
  }

  function isVisible(node) {
    return (whatToShow & (1 << (node.nodeType - 1))) !== 0;
  }

  function getChildren(node) {
    // Fast path: no shadow root — return the live NodeList directly,
    // avoiding an array allocation on every call.
    if (!node.shadowRoot) {
      return node.childNodes || [];
    }

    // Shadow DOM (flattened): light DOM children followed by shadow children.
    const children = [];
    if (node.childNodes) {
      children.push(...node.childNodes);
    }
    children.push(...node.shadowRoot.childNodes);
    return children;
  }

  // indexOf that works on both Array and NodeList (which lacks indexOf).
  function indexOfChild(children, target) {
    for (let i = 0; i < children.length; i++) {
      if (children[i] === target) return i;
    }
    return -1;
  }

  function getLogicalParent(node) {
    const parent = node.parentNode;
    if (!parent) return null;
    // If we're inside a shadow root, the logical parent is the host element
    if (parent.nodeType === Node.DOCUMENT_FRAGMENT_NODE && parent.host) {
      return parent.host;
    }
    return parent;
  }

  // Traversal stack
  const stack = [{
    // DOM node represented by the frame
    node: root,
    // last child of `node` that was visited/consumed by the traversal
    childRef: null
  }];

  let currentNode = root;

  // Given a frame, return the index of the next child to visit.
  // If childRef is still in the live children, returns indexOf(childRef) + 1.
  // If childRef was removed, falls back to the stored index hint.
  function nextChildIndex(frame) {
    if (frame.childRef === null) return 0;
    const children = getChildren(frame.node);
    const idx = indexOfChild(children, frame.childRef);
    if (idx >= 0) return idx + 1;
    // childRef was removed from the DOM.  Use _indexHint (the index that was
    // current when childRef was set) as a best-effort fallback.  Clamp it so
    // we never exceed the (possibly shorter) live children length.
    const hint = frame._indexHint !== undefined ? frame._indexHint + 1 : 0;
    return Math.min(hint, children.length);
  }

  // Save a snapshot of the stack so it can be restored if a filter throws.
  function saveStack() {
    return stack.map(frame => ({
      node: frame.node,
      childRef: frame.childRef,
      _indexHint: frame._indexHint
    }));
  }

  // Restore the stack from a snapshot.
  function restoreStack(snapshot) {
    stack.length = 0;
    for (const frame of snapshot) {
      stack.push({
        node: frame.node,
        childRef: frame.childRef,
        _indexHint: frame._indexHint
      });
    }
  }

  // Check whether the live DOM still connects currentNode to the stack.
  // If any ancestor in the stack no longer matches the live DOM, rebuild the
  // stack so that subsequent navigation operates from the actual DOM position.
  function ensureStackFresh() {
    if (stack.length < 2) return;
    // The top of the stack should be currentNode.
    const topNode = stack[stack.length - 1].node;
    if (topNode !== currentNode) return; // stack was already adjusted
    // Validate every parent-child link in the stack from top to bottom.
    // If any frame's node no longer has the expected logical parent, the
    // stack is stale and must be rebuilt.
    for (let i = stack.length - 1; i >= 1; i--) {
      const liveParent = getLogicalParent(stack[i].node);
      if (liveParent !== stack[i - 1].node) {
        rebuildStack(currentNode);
        return;
      }
    }
  }

  function advance() {
    while (stack.length) {
      const top = stack[stack.length - 1];
      const children = getChildren(top.node);
      const idx = nextChildIndex(top);

      if (idx >= children.length) {
        stack.pop();
        continue;
      }

      const node = children[idx];
      top.childRef = node;
      top._indexHint = idx;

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
        childRef: null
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
    // DFS from currentNode to find the first acceptable descendant child,
    // building a proper stack path so that advance() (nextNode) can resume
    // correctly without revisiting nodes.
    ensureStackFresh();
    const savedStack = saveStack();
    const savedCurrentNode = currentNode;
    try {
      return firstChildImpl();
    } catch (e) {
      restoreStack(savedStack);
      currentNode = savedCurrentNode;
      throw e;
    }
  }

  function firstChildImpl() {
    const pendingFrames = [];
    const currentChildren = getChildren(currentNode);
    const searchStack = [{
      children: currentChildren,
      index: -1,
      parentNode: currentNode
    }];

    while (searchStack.length) {
      const top = searchStack[searchStack.length - 1];
      top.index++;

      if (top.index >= top.children.length) {
        searchStack.pop();
        pendingFrames.pop();
        continue;
      }

      const node = top.children[top.index];

      let decision = NodeFilter.FILTER_ACCEPT;
      const visible = isVisible(node);

      if (visible) {
        decision = accept(node);
      }

      if (decision === NodeFilter.FILTER_REJECT) continue;

      // Push a pending frame for this node (we descend into it)
      pendingFrames.push({
        node,
        childRef: null
      });

      if (visible && decision === NodeFilter.FILTER_ACCEPT) {
        // Found an acceptable child. Commit the search path to the real
        // stack so that advance() (nextNode) resumes from the correct
        // position without revisiting earlier siblings.

        // Update currentNode's stack frame to reflect which child we
        // descended through (searchStack[0] tracks currentNode's children).
        const currentTop = stack[stack.length - 1];
        currentTop.childRef = searchStack[0].children[searchStack[0].index];
        currentTop._indexHint = searchStack[0].index;

        // Push frames for each intermediate (skipped/invisible) node and
        // the found node itself. Intermediate frames record which child was
        // descended through; the final frame keeps childRef: null.
        for (let i = 0; i < pendingFrames.length; i++) {
          const frame = pendingFrames[i];
          if (i < searchStack.length - 1) {
            const ss = searchStack[i + 1];
            frame.childRef = ss.children[ss.index];
            frame._indexHint = ss.index;
          }
          stack.push(frame);
        }

        currentNode = node;
        return node;
      }

      // FILTER_SKIP or not visible — descend into this node's children
      const nodeChildren = getChildren(node);
      if (nodeChildren.length) {
        searchStack.push({
          children: nodeChildren,
          index: -1,
          parentNode: node
        });
      } else {
        // No children to descend into, remove the pending frame
        pendingFrames.pop();
      }
    }

    return null;
  }

  function parentNode() {
    ensureStackFresh();
    const savedStack = saveStack();
    const savedCurrentNode = currentNode;
    try {
      return parentNodeImpl();
    } catch (e) {
      restoreStack(savedStack);
      currentNode = savedCurrentNode;
      throw e;
    }
  }

  function parentNodeImpl() {
    // Walk up the stack from current position toward root.
    // stack[0] is root, stack[stack.length-1] is current node.
    // We check ancestors from stack.length-2 down to 0 (inclusive).
    for (let i = stack.length - 2; i >= 0; i--) {
      const ancestor = stack[i].node;
      if (isVisible(ancestor) && accept(ancestor) === NodeFilter.FILTER_ACCEPT) {
        // Pop the stack down to this ancestor and reset its childRef so that
        // subsequent nextNode()/firstChild() calls re-enter the subtree
        // from the beginning, matching native TreeWalker behavior.
        stack.length = i + 1;
        stack[i].childRef = null;
        stack[i]._indexHint = undefined;
        currentNode = ancestor;
        return currentNode;
      }
    }
    return null;
  }

  function nextNode() {
    ensureStackFresh();
    const savedStack = saveStack();
    const savedCurrentNode = currentNode;
    try {
      return advance();
    } catch (e) {
      restoreStack(savedStack);
      currentNode = savedCurrentNode;
      throw e;
    }
  }

  function previousNode() {
    const savedStack = saveStack();
    const savedCurrentNode = currentNode;
    try {
      return previousNodeImpl();
    } catch (e) {
      restoreStack(savedStack);
      currentNode = savedCurrentNode;
      throw e;
    }
  }

  function previousNodeImpl() {
    // Walk backwards in document order from currentNode, following the
    // DOM spec algorithm for TreeWalker.previousNode().
    let node = currentNode;

    while (node && node !== root) {
      let sibling = findPreviousSiblingOf(node);

      while (sibling) {
        // Move node to the sibling and evaluate it.
        node = sibling;
        let result = isVisible(node) ? accept(node) : NodeFilter.FILTER_SKIP;

        // Descend to the deepest last non-rejected child.
        while (result !== NodeFilter.FILTER_REJECT) {
          const children = getChildren(node);
          let found = false;
          for (let i = children.length - 1; i >= 0; i--) {
            const child = children[i];
            const childResult = isVisible(child) ? accept(child) : NodeFilter.FILTER_SKIP;
            if (childResult === NodeFilter.FILTER_REJECT) continue;
            node = child;
            result = childResult;
            found = true;
            break;
          }
          if (!found) break;
        }

        // If we landed on an acceptable node, return it.
        if (isVisible(node) && result === NodeFilter.FILTER_ACCEPT) {
          currentNode = node;
          rebuildStack(currentNode);
          return currentNode;
        }

        // Continue from the previous sibling of wherever node ended up.
        sibling = findPreviousSiblingOf(node);
      }

      // No more siblings — move to the parent.
      const parent = getLogicalParent(node);
      if (!parent || parent === root) {
        // If parent is root, check if root is acceptable.
        if (parent === root && isVisible(parent) && accept(parent) === NodeFilter.FILTER_ACCEPT) {
          currentNode = parent;
          rebuildStack(currentNode);
          return currentNode;
        }
        return null;
      }

      node = parent;

      if (isVisible(node) && accept(node) === NodeFilter.FILTER_ACCEPT) {
        currentNode = node;
        rebuildStack(currentNode);
        return currentNode;
      }
    }

    return null;
  }

  function findPreviousSiblingOf(node) {
    const parent = getLogicalParent(node);
    if (!parent) return null;
    const siblings = getChildren(parent);
    const idx = indexOfChild(siblings, node);
    if (idx > 0) return siblings[idx - 1];
    return null;
  }

  function findNextSiblingOf(node) {
    const parent = getLogicalParent(node);
    if (!parent) return null;
    const siblings = getChildren(parent);
    const idx = indexOfChild(siblings, node);
    if (idx >= 0 && idx < siblings.length - 1) return siblings[idx + 1];
    return null;
  }

  function lastChild() {
    const savedStack = saveStack();
    const savedCurrentNode = currentNode;
    try {
      return lastChildImpl();
    } catch (e) {
      restoreStack(savedStack);
      currentNode = savedCurrentNode;
      throw e;
    }
  }

  function lastChildImpl() {
    // Find the last acceptable child of currentNode, searching in reverse.
    // For FILTER_SKIP nodes, descend into their children (also in reverse).
    const children = getChildren(currentNode);
    const searchStack = [{
      children,
      index: null, // will start from end
    }];

    // Initialize: start from last child
    if (children.length > 0) {
      searchStack[0].index = children.length; // will be decremented
    } else {
      return null;
    }

    while (searchStack.length) {
      const top = searchStack[searchStack.length - 1];

      if (top.index === null) {
        top.index = top.children.length;
      }
      top.index--;

      if (top.index < 0) {
        searchStack.pop();
        continue;
      }

      const node = top.children[top.index];
      const visible = isVisible(node);
      let decision = NodeFilter.FILTER_ACCEPT;
      if (visible) {
        decision = accept(node);
      }

      if (decision === NodeFilter.FILTER_REJECT) continue;

      if (visible && decision === NodeFilter.FILTER_ACCEPT) {
        currentNode = node;
        rebuildStack(currentNode);
        return currentNode;
      }

      // FILTER_SKIP or not visible — descend into children (in reverse)
      const nodeChildren = getChildren(node);
      if (nodeChildren.length) {
        searchStack.push({
          children: nodeChildren,
          index: null,
        });
      }
    }

    return null;
  }

  function nextSibling() {
    const savedStack = saveStack();
    const savedCurrentNode = currentNode;
    try {
      return nextSiblingImpl();
    } catch (e) {
      restoreStack(savedStack);
      currentNode = savedCurrentNode;
      throw e;
    }
  }

  function nextSiblingImpl() {
    // Move to the next sibling of currentNode.
    // If FILTER_SKIP, children of skipped nodes count as siblings.
    // Walk up ancestors until we find a next sibling or reach root.
    let node = currentNode;

    while (node && node !== root) {
      let sibling = findNextSiblingOf(node);

      while (sibling) {
        const visible = isVisible(sibling);
        let decision = NodeFilter.FILTER_ACCEPT;
        if (visible) {
          decision = accept(sibling);
        }

        if (decision === NodeFilter.FILTER_ACCEPT && visible) {
          currentNode = sibling;
          rebuildStack(currentNode);
          return currentNode;
        }

        if (decision === NodeFilter.FILTER_SKIP || !visible) {
          // Descend into children to find acceptable descendant
          const found = firstChildOf(sibling);
          if (found) {
            currentNode = found;
            rebuildStack(currentNode);
            return currentNode;
          }
        }

        // Try next sibling of this sibling
        sibling = findNextSiblingOf(sibling);
      }

      // No more siblings at this level, walk up to parent
      const parent = getLogicalParent(node);
      if (!parent || parent === root) break;

      // Only walk up through SKIP/invisible parents.
      // If the parent is ACCEPT, the current node has no next sibling.
      const parentVisible = isVisible(parent);
      const parentDecision = parentVisible ? accept(parent) : NodeFilter.FILTER_SKIP;
      if (parentVisible && parentDecision === NodeFilter.FILTER_ACCEPT) break;

      node = parent;
    }

    return null;
  }

  function previousSibling() {
    const savedStack = saveStack();
    const savedCurrentNode = currentNode;
    try {
      return previousSiblingImpl();
    } catch (e) {
      restoreStack(savedStack);
      currentNode = savedCurrentNode;
      throw e;
    }
  }

  function previousSiblingImpl() {
    // Move to the previous sibling of currentNode.
    let node = currentNode;

    while (node && node !== root) {
      let sibling = findPreviousSiblingOf(node);

      while (sibling) {
        const visible = isVisible(sibling);
        let decision = NodeFilter.FILTER_ACCEPT;
        if (visible) {
          decision = accept(sibling);
        }

        if (decision === NodeFilter.FILTER_ACCEPT && visible) {
          currentNode = sibling;
          rebuildStack(currentNode);
          return currentNode;
        }

        if (decision === NodeFilter.FILTER_SKIP || !visible) {
          // Descend into children (in reverse) to find last acceptable descendant
          const found = lastChildOf(sibling);
          if (found) {
            currentNode = found;
            rebuildStack(currentNode);
            return currentNode;
          }
        }

        sibling = findPreviousSiblingOf(sibling);
      }

      // Walk up to parent
      const parent = getLogicalParent(node);
      if (!parent || parent === root) break;

      // Only walk up through SKIP/invisible parents.
      // If the parent is ACCEPT, the current node has no previous sibling.
      const parentVisible = isVisible(parent);
      const parentDecision = parentVisible ? accept(parent) : NodeFilter.FILTER_SKIP;
      if (parentVisible && parentDecision === NodeFilter.FILTER_ACCEPT) break;

      node = parent;
    }

    return null;
  }

  // Helper: find first acceptable descendant of a given node
  function firstChildOf(node) {
    const searchStack = [{ children: getChildren(node), index: -1 }];

    while (searchStack.length) {
      const top = searchStack[searchStack.length - 1];
      top.index++;
      if (top.index >= top.children.length) {
        searchStack.pop();
        continue;
      }
      const child = top.children[top.index];
      const visible = isVisible(child);
      let decision = NodeFilter.FILTER_ACCEPT;
      if (visible) decision = accept(child);

      if (decision === NodeFilter.FILTER_REJECT) continue;

      if (visible && decision === NodeFilter.FILTER_ACCEPT) return child;

      // SKIP — descend
      const children = getChildren(child);
      if (children.length) {
        searchStack.push({ children, index: -1 });
      }
    }
    return null;
  }

  // Helper: find last acceptable descendant of a given node (reverse order)
  function lastChildOf(node) {
    const searchStack = [{ children: getChildren(node), index: null }];

    while (searchStack.length) {
      const top = searchStack[searchStack.length - 1];
      if (top.index === null) top.index = top.children.length;
      top.index--;
      if (top.index < 0) {
        searchStack.pop();
        continue;
      }
      const child = top.children[top.index];
      const visible = isVisible(child);
      let decision = NodeFilter.FILTER_ACCEPT;
      if (visible) decision = accept(child);

      if (decision === NodeFilter.FILTER_REJECT) continue;

      if (visible && decision === NodeFilter.FILTER_ACCEPT) return child;

      // SKIP — descend in reverse
      const children = getChildren(child);
      if (children.length) {
        searchStack.push({ children, index: null });
      }
    }
    return null;
  }

  // Rebuild the internal stack from root to the given node so that
  // advance() (nextNode) can resume DFS correctly.
  function rebuildStack(targetNode) {
    stack.length = 0;

    // Build path from root to targetNode
    const path = [];
    let n = targetNode;
    while (n && n !== root) {
      path.push(n);
      n = getLogicalParent(n);
    }
    // path is [targetNode, parent, grandparent, ..., child-of-root]
    path.reverse();
    // path is now [child-of-root, ..., parent, targetNode]

    const reachedRoot = n === root;

    if (reachedRoot) {
      // Normal case: targetNode is inside root's subtree.
      // Root frame — childRef points to the child we descended through.
      const childRef = path.length > 0 ? path[0] : null;
      const rootChildren = getChildren(root);
      stack.push({
        node: root,
        childRef,
        _indexHint: childRef ? indexOfChild(rootChildren, childRef) : undefined
      });
    }
    // If root was not reached, targetNode is outside root's subtree.
    // Do not include root in the stack so that navigation methods
    // (advance, parentNode, etc.) stay within the outside node's
    // ancestor chain and do not bleed into root's tree.

    // Intermediate frames (or all frames when outside root)
    for (let i = 0; i < path.length; i++) {
      const frameNode = path[i];
      let childRef = null;
      let _indexHint;
      if (i + 1 < path.length) {
        childRef = path[i + 1];
        const frameChildren = getChildren(frameNode);
        _indexHint = indexOfChild(frameChildren, childRef);
      }
      stack.push({ node: frameNode, childRef, _indexHint });
    }
  }

  return {
    get currentNode() {
      return currentNode;
    },
    set currentNode(newNode) {
      if (!isNode(newNode)) {
        throw new TypeError("Failed to set the 'currentNode' property on 'TreeWalker': The provided value is not of type 'Node'.");
      }
      currentNode = newNode;
      rebuildStack(newNode);
    },
    get root() {
      return root;
    },
    get whatToShow() {
      return whatToShow;
    },
    get filter() {
      return filter;
    },
    parentNode,
    firstChild,
    lastChild,
    nextNode,
    previousNode,
    nextSibling,
    previousSibling
  };
}
