/**
 * The dotted leader's CSS: a flexible one-pixel cell between a row's left text and its right column, drawing a
 * dashed line from the text color. A container query hides the line when the cell is too narrow to read.
 */
export const LEADER_STYLE = `
.ow-leader {
  flex: 1 1 0;
  min-width: 0;
  align-self: center;
  height: 1px;
  pointer-events: none;
  container: ow-leader / inline-size;
}

.ow-leader-line {
  display: block;
  height: 100%;
  opacity: 0.28;
  background-image: repeating-linear-gradient(to right, currentColor 0 1px, transparent 1px 4px);
  visibility: hidden;
}

@container ow-leader (min-width: 24px) {
  .ow-leader-line {
    visibility: visible;
  }
}
`
