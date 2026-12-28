/** What a real VS Code gives in a light, a dark and a gray theme, for the pictures of the checks. */
export const THEMES = {
  light: ['vscode-light', { foreground: '#3b3b3b', descriptionForeground: '#616161', 'editor-foreground': '#3b3b3b', 'editor-background': '#ffffff', 'editorWidget-background': '#f8f8f8', 'sideBar-background': '#f8f8f8', 'input-background': '#ffffff', 'input-foreground': '#3b3b3b', 'input-border': '#cecece', 'widget-border': '#e5e5e5', 'panel-border': '#e5e5e5' }],
  dark: ['vscode-dark', { foreground: '#cccccc', descriptionForeground: '#9d9d9d', 'editor-foreground': '#cccccc', 'editor-background': '#1f1f1f', 'editorWidget-background': '#202020', 'sideBar-background': '#181818', 'input-background': '#313131', 'input-foreground': '#cccccc', 'input-border': '#3c3c3c', 'widget-border': '#313131', 'panel-border': '#2b2b2b' }],
  gray: ['vscode-light', { foreground: '#202020', descriptionForeground: '#505050', 'editor-foreground': '#202020', 'editor-background': '#f0f0f0', 'editorWidget-background': '#e6e6e6', 'sideBar-background': '#dbdbdb', 'input-background': '#fafafa', 'input-foreground': '#202020', 'input-border': '#a8a8a8', 'widget-border': '#b4b4b4', 'panel-border': '#b4b4b4' }],
};
/** Draws the page in one of them, and without a name as it was before the first. */
export const drawIn = (page, name) => page.evaluate(([kind, colors]) => {
  window.__plainPage ??= { classes: document.body.className, style: document.documentElement.style.cssText };
  document.body.className = window.__plainPage.classes; document.documentElement.style.cssText = window.__plainPage.style; if (!kind) { delete window.__plainPage; return; }
  document.body.classList.remove('vscode-light', 'vscode-dark'); document.body.classList.add(kind); for (const [color, value] of Object.entries(colors)) document.documentElement.style.setProperty(`--vscode-${color}`, value);
}, name ? THEMES[name] : [null, {}]);
