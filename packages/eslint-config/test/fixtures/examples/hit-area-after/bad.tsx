export function CloseButton() {
  return (
    <button
      // expect: ruleo/no-hit-area-after, ruleo/no-hit-area-after
      className="hit-2 after:size-2 after:bg-red-500"
      type="button"
    >
      ×
    </button>
  )
}
