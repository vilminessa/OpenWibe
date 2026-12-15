/**
 * The widget settings view's CSS. It follows the widget's neutral translucent grays, so it reads under both the
 * light and the dark theme.
 */
export const SETTINGS_STYLE = `
.ow-settings {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 14px;
}

.ow-settings-head {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.ow-settings-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
}

.ow-settings-description {
  margin: 0;
  opacity: 0.65;
}

.ow-settings-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ow-settings-label {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  opacity: 0.7;
}

.ow-settings-choices {
  display: inline-flex;
  align-self: flex-start;
  gap: 2px;
  padding: 2px;
  border-radius: 999px;
  background: rgba(127, 127, 127, 0.14);
}

.ow-settings-choice {
  border: 0;
  border-radius: 999px;
  padding: 3px 12px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 12px;
  opacity: 0.7;
  cursor: pointer;
}

.ow-settings-choice[data-active="true"] {
  background: rgba(127, 127, 127, 0.28);
  opacity: 1;
}

.ow-settings-hint {
  font-size: 11px;
  opacity: 0.6;
}

.ow-settings-select {
  align-self: flex-start;
  padding: 3px 8px;
  border: 1px solid rgba(127, 127, 127, 0.4);
  border-radius: 6px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

.ow-settings-action {
  align-self: flex-start;
  padding: 4px 12px;
  border: 1px solid rgba(127, 127, 127, 0.4);
  border-radius: 6px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

.ow-settings-action:hover {
  background: rgba(127, 127, 127, 0.16);
}
`
