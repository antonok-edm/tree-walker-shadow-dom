/**
 * A TreeWalker-like object that traverses DOM trees including shadow roots.
 */
export interface ShadowTreeWalker {
  /** The root node that was passed to `createTreeWalker`. */
  readonly root: Node;

  /** Bitmask of `NodeFilter.SHOW_*` constants controlling which node types are visible. */
  readonly whatToShow: number;

  /** The node filter passed to `createTreeWalker`, or `null` if none was provided. */
  readonly filter: NodeFilter | null;

  /** The current position of the tree walker. Can be set to reposition the walker. */
  currentNode: Node;

  /** Moves to and returns the closest visible ancestor, or `null` if none exists. */
  parentNode(): Node | null;

  /** Moves to and returns the first visible child, or `null` if none exists. */
  firstChild(): Node | null;

  /** Moves to and returns the last visible child, or `null` if none exists. */
  lastChild(): Node | null;

  /** Moves to and returns the next visible node in document order, or `null` if none exists. */
  nextNode(): Node | null;

  /** Moves to and returns the previous visible node in document order, or `null` if none exists. */
  previousNode(): Node | null;

  /** Moves to and returns the next visible sibling, or `null` if none exists. */
  nextSibling(): Node | null;

  /** Moves to and returns the previous visible sibling, or `null` if none exists. */
  previousSibling(): Node | null;
}

/**
 * Creates a TreeWalker-like object that traverses DOM trees across shadow root
 * boundaries.
 *
 * @param root - The root node of the traversal.
 * @param whatToShow - A bitmask of `NodeFilter.SHOW_*` constants. Defaults to
 *   `NodeFilter.SHOW_ALL`.
 * @param filter - An optional filter callback or `NodeFilter` object.
 * @returns A `ShadowTreeWalker` positioned at the root node.
 */
export default function createTreeWalker(
  root: Node,
  whatToShow?: number,
  filter?: NodeFilter | null,
): ShadowTreeWalker;
