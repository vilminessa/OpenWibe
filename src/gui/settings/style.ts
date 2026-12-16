/**
 * The widget settings view's CSS. It follows the widget's neutral translucent grays, so it reads under both the
 * light and the dark theme. The layout answers to the card's width, not the window's: `.ow-settings` is the outer
 * query container for the section grid, and every section is one for its rows. The grid sits in a child of the
 * container, since a container cannot query itself.
 */
export const SETTINGS_STYLE = `
.ow-settings {
  container: ow-settings / inline-size;
  min-inline-size: 0;
  padding: 14px;
}

.ow-settings-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  min-inline-size: 0;
}

.ow-settings-head {
  grid-column: 1 / -1;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-inline-size: 0;
}

.ow-settings-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
}

.ow-settings-description {
  margin: 0;
  opacity: 0.65;
  overflow-wrap: break-word;
}

.ow-settings-section {
  container: ow-section / inline-size;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-inline-size: 0;
}

.ow-settings-section-title {
  margin: 0;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  text-align: start;
  opacity: 0.7;
}

.ow-settings-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: center;
  gap: 6px;
  min-inline-size: 0;
}

.ow-settings-row-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-inline-size: 0;
}

.ow-settings-row-title {
  font-size: 12px;
  font-weight: 600;
  line-height: 1.3;
}

.ow-settings-row-description {
  font-size: 11px;
  line-height: 1.35;
  opacity: 0.65;
  overflow-wrap: break-word;
}

.ow-settings-control {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  min-inline-size: 0;
  max-inline-size: 100%;
}

.ow-settings-control > * {
  max-inline-size: 100%;
}

.ow-settings-status {
  font-size: 11px;
  line-height: 1.35;
  opacity: 0.6;
  overflow-wrap: break-word;
}

.ow-settings-hint {
  font-size: 11px;
  opacity: 0.6;
  overflow-wrap: break-word;
}

/* A demo row for the leader lines: the same name/leader/value pattern as a real row, kept narrow. */
.ow-settings-preview {
  display: flex;
  align-items: baseline;
  gap: 6px;
  inline-size: 100%;
  max-inline-size: 240px;
  min-inline-size: 0;
  padding-inline: 2px;
  font-size: 11px;
  line-height: 1.4;
}

.ow-settings-preview-name,
.ow-settings-preview-value {
  flex: none;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.ow-settings-preview-name {
  opacity: 0.65;
}

.ow-settings-preview-value {
  opacity: 0.55;
}

.ow-settings-details {
  min-inline-size: 0;
}

.ow-settings-details > summary {
  cursor: pointer;
}

.ow-settings-about {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-block-start: 6px;
  font-size: 11px;
  opacity: 0.65;
  overflow-wrap: anywhere;
}

/* Two columns of section cards once the card itself is wide enough; never more than two. */
@container ow-settings (min-width: 520px) {
  .ow-settings-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .ow-settings-section {
    padding-block: 10px;
    padding-inline: 12px;
    border: 1px solid color-mix(in srgb, currentColor 12%, transparent);
    border-radius: 10px;
    background: color-mix(in srgb, currentColor 4%, transparent);
  }

  .ow-settings-section[data-span="full"] {
    grid-column: 1 / -1;
  }
}

/* A compact row moves its control beside the text as soon as the section is wide enough; a full row, such as one
   with a button, waits for more room. */
@container ow-section (min-width: 320px) {
  .ow-settings-row[data-control="compact"] {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .ow-settings-row[data-control="compact"] .ow-settings-control {
    align-items: flex-end;
    justify-self: end;
  }
}

@container ow-section (min-width: 420px) {
  .ow-settings-row[data-control="full"] {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .ow-settings-row[data-control="full"] .ow-settings-control {
    align-items: flex-end;
    justify-self: end;
  }
}
`
