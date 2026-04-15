/**
 * Type-level tests for tree-walker-shadow-dom.
 *
 * This file is checked with `tsc --noEmit` and is never executed at runtime.
 * If any of the type assertions here fail, the TypeScript compiler will report
 * an error. Lines marked with `@ts-expect-error` verify that invalid usages
 * are correctly rejected by the type system.
 */

import createTreeWalker, { ShadowTreeWalker } from "../src/index.js";

// ---------------------------------------------------------------------------
// Helper: compile-time assignability assertion
// ---------------------------------------------------------------------------
// `expectType<T>(value: T)` is a no-op at runtime but ensures `value` is
// assignable to `T` at compile time.
function expectType<T>(_value: T): void {}

// Ensure a type is exactly T (not a wider supertype).
// `expectExactType<T>(expected: T, actual: T)` will fail if the types differ.
function expectExactType<T>(_expected: T, _actual: T): void {}

// ---------------------------------------------------------------------------
// Setup: obtain a walker instance for testing
// ---------------------------------------------------------------------------
declare const node: Node;
declare const element: HTMLElement;

// === createTreeWalker call signatures ======================================

// All three arguments
const walker: ShadowTreeWalker = createTreeWalker(
  node,
  NodeFilter.SHOW_ELEMENT,
  null,
);

// Only root (whatToShow and filter are optional)
const walkerMinimal: ShadowTreeWalker = createTreeWalker(node);

// Root + whatToShow, no filter
const walkerNoFilter: ShadowTreeWalker = createTreeWalker(
  node,
  NodeFilter.SHOW_ALL,
);

// Filter as a function
const walkerFnFilter: ShadowTreeWalker = createTreeWalker(
  node,
  NodeFilter.SHOW_ELEMENT,
  (node: Node) => NodeFilter.FILTER_ACCEPT,
);

// Filter as a NodeFilter object
const walkerObjFilter: ShadowTreeWalker = createTreeWalker(
  node,
  NodeFilter.SHOW_ELEMENT,
  { acceptNode: (node: Node) => NodeFilter.FILTER_ACCEPT },
);

// Filter explicitly set to null
const walkerNullFilter: ShadowTreeWalker = createTreeWalker(
  node,
  NodeFilter.SHOW_ALL,
  null,
);

// HTMLElement is a subtype of Node, so it should be accepted as root
const walkerWithElement: ShadowTreeWalker = createTreeWalker(element);

// === Invalid createTreeWalker calls ========================================

// @ts-expect-error -- no arguments at all
createTreeWalker();

// @ts-expect-error -- root must be a Node, not a string
createTreeWalker("not a node");

// @ts-expect-error -- root must be a Node, not a number
createTreeWalker(42);

// @ts-expect-error -- root must be a Node, not null
createTreeWalker(null);

// @ts-expect-error -- root must be a Node, not undefined
createTreeWalker(undefined);

// === Return type ===========================================================

// The return type is ShadowTreeWalker
expectType<ShadowTreeWalker>(createTreeWalker(node));

// === ShadowTreeWalker.root =================================================

expectType<Node>(walker.root);

// root is readonly
// @ts-expect-error -- cannot assign to readonly property
walker.root = node;

// === ShadowTreeWalker.whatToShow ===========================================

expectType<number>(walker.whatToShow);

// whatToShow is readonly
// @ts-expect-error -- cannot assign to readonly property
walker.whatToShow = NodeFilter.SHOW_ALL;

// === ShadowTreeWalker.filter ===============================================

expectType<NodeFilter | null>(walker.filter);

// filter is readonly
// @ts-expect-error -- cannot assign to readonly property
walker.filter = null;

// === ShadowTreeWalker.currentNode ==========================================

expectType<Node>(walker.currentNode);

// currentNode is writable (this should compile without error)
walker.currentNode = node;
walker.currentNode = element; // HTMLElement extends Node

// @ts-expect-error -- currentNode must be a Node, not a string
walker.currentNode = "not a node";

// @ts-expect-error -- currentNode must be a Node, not null
walker.currentNode = null;

// === Navigation methods: return types ======================================

expectType<Node | null>(walker.parentNode());
expectType<Node | null>(walker.firstChild());
expectType<Node | null>(walker.lastChild());
expectType<Node | null>(walker.nextNode());
expectType<Node | null>(walker.previousNode());
expectType<Node | null>(walker.nextSibling());
expectType<Node | null>(walker.previousSibling());

// === Navigation methods: take no arguments =================================

// @ts-expect-error -- parentNode takes no arguments
walker.parentNode(node);

// @ts-expect-error -- firstChild takes no arguments
walker.firstChild(node);

// @ts-expect-error -- lastChild takes no arguments
walker.lastChild(node);

// @ts-expect-error -- nextNode takes no arguments
walker.nextNode(node);

// @ts-expect-error -- previousNode takes no arguments
walker.previousNode(node);

// @ts-expect-error -- nextSibling takes no arguments
walker.nextSibling(node);

// @ts-expect-error -- previousSibling takes no arguments
walker.previousSibling(node);

// === ShadowTreeWalker interface is exported and usable as a type ===========

// Can be used as a type annotation
const w: ShadowTreeWalker = createTreeWalker(node);

// Can be used in function signatures
function acceptsWalker(_w: ShadowTreeWalker): void {}
acceptsWalker(createTreeWalker(node));

// Can be used as a return type
function returnsWalker(): ShadowTreeWalker {
  return createTreeWalker(node);
}

// === Navigation methods return values are narrowable =======================

const maybeNode: Node | null = walker.nextNode();
if (maybeNode !== null) {
  // Inside the narrowed branch, the type is Node
  expectType<Node>(maybeNode);
}

// === Structural compatibility with native TreeWalker =======================

// The ShadowTreeWalker interface should be structurally compatible for the
// overlapping properties/methods with the native TreeWalker.
// This means a ShadowTreeWalker can be used where these common properties
// are expected.
function usesTreeWalkerProperties(tw: {
  readonly root: Node;
  readonly whatToShow: number;
  readonly filter: NodeFilter | null;
  currentNode: Node;
  parentNode(): Node | null;
  firstChild(): Node | null;
  lastChild(): Node | null;
  nextNode(): Node | null;
  previousNode(): Node | null;
  nextSibling(): Node | null;
  previousSibling(): Node | null;
}): void {}

// ShadowTreeWalker should satisfy this structural type
usesTreeWalkerProperties(walker);
