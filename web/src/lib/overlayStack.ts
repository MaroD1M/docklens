const stack: string[] = [];

export function pushOverlay(id: string): () => void {
  stack.push(id);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const index = stack.lastIndexOf(id);
    if (index >= 0) stack.splice(index, 1);
  };
}

export function isTopOverlay(id: string): boolean {
  return stack[stack.length - 1] === id;
}

export function hasOverlay(): boolean {
  return stack.length > 0;
}
