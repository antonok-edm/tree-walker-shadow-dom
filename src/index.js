function isNode(value) {
  return value != null && typeof value === "object" && typeof value.nodeType === "number";
}

export default function createTreeWalker(root, whatToShow = NodeFilter.SHOW_ALL, filter = null) {
  if (!isNode(root)) {
    throw new TypeError("Failed to execute 'createTreeWalker': parameter 1 is not of type 'Node'.");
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
    // DFS from currentNode to find the first acceptable descendant child,
    // building a proper stack path so that advance() (nextNode) can resume
    // correctly without revisiting nodes.
    const pendingFrames = [];
    const searchStack = [{
      children: getChildren(currentNode),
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
      const nodeChildren = getChildren(node);
      pendingFrames.push({
        node,
        children: nodeChildren,
        index: -1
      });

      if (visible && decision === NodeFilter.FILTER_ACCEPT) {
        // Found an acceptable child. Commit the search path to the real
        // stack so that advance() (nextNode) resumes from the correct
        // position without revisiting earlier siblings.

        // Update currentNode's stack frame to reflect which child we
        // descended through (searchStack[0] tracks currentNode's children).
        const currentTop = stack[stack.length - 1];
        currentTop.children = searchStack[0].children;
        currentTop.index = searchStack[0].index;

        // Push frames for each intermediate (skipped/invisible) node and
        // the found node itself. Intermediate frames get their index set
        // from the next searchStack level; the final frame keeps index: -1.
        for (let i = 0; i < pendingFrames.length; i++) {
          const frame = pendingFrames[i];
          if (i < searchStack.length - 1) {
            frame.index = searchStack[i + 1].index;
            frame.children = searchStack[i + 1].children;
          }
          stack.push(frame);
        }

        currentNode = node;
        return node;
      }

      // FILTER_SKIP or not visible — descend into this node's children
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
    // Walk up the stack from current position toward root.
    // stack[0] is root, stack[stack.length-1] is current node.
    // We check ancestors from stack.length-2 down to 0 (inclusive).
    for (let i = stack.length - 2; i >= 0; i--) {
      const ancestor = stack[i].node;
      if (isVisible(ancestor) && accept(ancestor) === NodeFilter.FILTER_ACCEPT) {
        // Pop the stack down to this ancestor and reset its index so that
        // subsequent nextNode()/firstChild() calls re-enter the subtree
        // from the beginning, matching native TreeWalker behavior.
        stack.length = i + 1;
        stack[i].index = -1;
        stack[i].children = getChildren(ancestor);
        currentNode = ancestor;
        return currentNode;
      }
    }
    return null;
  }

  function nextNode() {
    return advance();
  }

  function previousNode() {
    // Walk backwards in document order from currentNode.
    // First, try to go to the last descendant of the previous sibling.
    // If no previous sibling, go to the parent.
    let node = currentNode;

    while (node && node !== root) {
      // Try previous siblings
      let sibling = findPreviousSiblingOf(node);
      while (sibling) {
        const visible = isVisible(sibling);
        const decision = visible ? accept(sibling) : NodeFilter.FILTER_ACCEPT;

        if (decision === NodeFilter.FILTER_REJECT) {
          sibling = findPreviousSiblingOf(sibling);
          continue;
        }

        // Try to descend to last inclusive descendant
        let candidate = sibling;
        let candidateDecision = decision; // reuse the decision from the sibling check above
        let descended = true;
        while (descended) {
          descended = false;
          const children = getChildren(candidate);
          for (let i = children.length - 1; i >= 0; i--) {
            const child = children[i];
            const childVisible = isVisible(child);
            const childDecision = childVisible ? accept(child) : NodeFilter.FILTER_ACCEPT;
            if (childDecision === NodeFilter.FILTER_REJECT) continue;
            candidate = child;
            candidateDecision = childDecision;
            descended = true;
            break; // found last acceptable child, try to descend further
          }
        }

        // candidate is now the deepest last descendant (or sibling itself)
        if (isVisible(candidate) && candidateDecision === NodeFilter.FILTER_ACCEPT) {
          currentNode = candidate;
          rebuildStack(currentNode);
          return currentNode;
        }

        // If candidate is the sibling itself and not acceptable, try previous sibling
        if (candidate === sibling) {
          sibling = findPreviousSiblingOf(sibling);
          continue;
        }

        // candidate is a descendant but not acceptable — we need to walk back up
        // from candidate toward sibling, looking for an acceptable node
        let walk = candidate;
        while (walk && walk !== sibling) {
          const parent = getLogicalParent(walk);
          if (!parent) break;
          // Try previous siblings of walk
          const prevSib = findPreviousSiblingOf(walk);
          if (prevSib) {
            sibling = prevSib;
            // Re-enter the outer while loop to process this sibling
            break;
          }
          // Check parent
          if (parent === sibling) break;
          walk = parent;
        }

        // If we exhausted descendants, check if sibling itself is acceptable
        if (isVisible(sibling) && accept(sibling) === NodeFilter.FILTER_ACCEPT) {
          currentNode = sibling;
          rebuildStack(currentNode);
          return currentNode;
        }

        sibling = findPreviousSiblingOf(sibling);
      }

      // No previous sibling found, go to parent
      const parent = getLogicalParent(node);
      if (!parent || parent === root.parentNode) break;

      if (parent === root) {
        // root is as far up as we go; only return it if acceptable
        if (isVisible(parent) && accept(parent) === NodeFilter.FILTER_ACCEPT) {
          currentNode = parent;
          rebuildStack(currentNode);
          return currentNode;
        }
        return null;
      }

      if (isVisible(parent) && accept(parent) === NodeFilter.FILTER_ACCEPT) {
        currentNode = parent;
        rebuildStack(currentNode);
        return currentNode;
      }

      // Parent is skipped/invisible, continue looking backwards from parent
      node = parent;
    }

    return null;
  }

  function findPreviousSiblingOf(node) {
    const parent = getLogicalParent(node);
    if (!parent) return null;
    const siblings = getChildren(parent);
    const idx = siblings.indexOf(node);
    if (idx > 0) return siblings[idx - 1];
    return null;
  }

  function findNextSiblingOf(node) {
    const parent = getLogicalParent(node);
    if (!parent) return null;
    const siblings = getChildren(parent);
    const idx = siblings.indexOf(node);
    if (idx >= 0 && idx < siblings.length - 1) return siblings[idx + 1];
    return null;
  }

  function lastChild() {
    // Find the last acceptable child of currentNode, searching in reverse.
    // For FILTER_SKIP nodes, descend into their children (also in reverse).
    const searchStack = [{
      children: getChildren(currentNode),
      index: null, // will start from end
    }];

    // Initialize: start from last child
    if (searchStack[0].children.length > 0) {
      searchStack[0].index = searchStack[0].children.length; // will be decremented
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

    // Root frame
    const rootChildren = getChildren(root);
    let idx = path.length > 0 ? rootChildren.indexOf(path[0]) : -1;
    stack.push({ node: root, children: rootChildren, index: idx });

    // Intermediate frames
    for (let i = 0; i < path.length; i++) {
      const frameNode = path[i];
      const frameChildren = getChildren(frameNode);
      let frameIdx = -1;
      if (i + 1 < path.length) {
        frameIdx = frameChildren.indexOf(path[i + 1]);
      }
      stack.push({ node: frameNode, children: frameChildren, index: frameIdx });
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
