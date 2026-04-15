# tree-walker-shadow-dom

A drop-in replacement for the native [`TreeWalker`](https://developer.mozilla.org/en-US/docs/Web/API/TreeWalker) browser DOM API that can walk across shadow root boundaries.

```js
import createTreeWalker from 'tree-walker-shadow-dom';
```

# Known limitations

This library can only traverse `open` shadow roots. `closed` shadow roots are isolated by design and cannot be inspected by external code.
