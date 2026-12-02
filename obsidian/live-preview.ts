import {
  type EditorSelection,
  type EditorState,
  type Extension,
  RangeSetBuilder,
  StateField,
} from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from "@codemirror/view";
import { type App, type Component, editorInfoField, editorLivePreviewField, setIcon } from "obsidian";
import {
  type DocumentScan,
  type InlineDirectiveMatch,
  scanDocument,
  scanInlineDirectives,
} from "./directive-scanner";
import {
  createInlineDirectiveElement,
  renderMarkdownFragment,
  type TermEntry,
} from "./render-markdown";


const INTERACTIVE_SELECTOR =
  'a, button, summary, input, select, textarea, [data-island="Markmap"], .heliannuuthus-unified-markmap';

function selectionOverlaps(selection: EditorSelection, from: number, to: number): boolean {
  for (const range of selection.ranges) {
    if (range.from <= to && range.to >= from) return true;
  }
  return false;
}

function focusSourceAt(view: EditorView, dom: HTMLElement, fallbackPos: number) {
  let pos = fallbackPos;
  try {
    const resolved = view.posAtDOM(dom);
    if (typeof resolved === "number" && resolved >= 0 && resolved <= view.state.doc.length) {
      pos = resolved;
    }
  } catch {
    pos = Math.min(Math.max(0, fallbackPos), view.state.doc.length);
  }
  view.dispatch({
    selection: { anchor: pos },
    scrollIntoView: true,
  });
  view.focus();
}

const documentScanField = StateField.define<DocumentScan>({
  create(state) {
    return scanDocument(state.doc.toString());
  },
  update(value, tr) {
    return tr.docChanged ? scanDocument(tr.state.doc.toString()) : value;
  },
});

class UnifiedBlockWidget extends WidgetType {
  private component?: Component;
  private destroyed = false;

  constructor(
    private readonly app: App,
    private readonly sourcePath: string,
    private readonly raw: string,
    private readonly from: number,
    private readonly getTerms: () => ReadonlyMap<string, TermEntry>
  ) {
    super();
  }

  eq(other: UnifiedBlockWidget): boolean {
    return other.raw === this.raw && other.sourcePath === this.sourcePath;
  }

  toDOM(view: EditorView): HTMLElement {
    const wrapper = createDiv({ cls: "heliannuuthus-unified-live-block" });
    const editBtn = wrapper.createEl("button", {
      cls: "heliannuuthus-unified-edit-btn clickable-icon",
      attr: { type: "button", "aria-label": "Edit directive source" },
    });
    setIcon(editBtn, "code-2");
    editBtn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      focusSourceAt(view, wrapper, this.from);
    });

    const contentHost = wrapper.createDiv({ cls: "heliannuuthus-unified-live-host" });
    wrapper.addEventListener("click", (event) => {
      const target = event.target as Element | null;
      if (!target || target.closest(INTERACTIVE_SELECTOR)) return;
      const sel = wrapper.ownerDocument.getSelection();
      if (sel && !sel.isCollapsed) return;
      event.preventDefault();
      focusSourceAt(view, wrapper, this.from);
    });

    this.destroyed = false;
    void renderMarkdownFragment(this.app, this.sourcePath, this.raw, this.getTerms())
      .then((preview) => {
        if (this.destroyed) {
          preview.component.unload();
          return;
        }
        this.component = preview.component;
        preview.component.load();
        contentHost.replaceChildren(preview.element);
        preview.enhance();
      })
      .catch((error: unknown) => {
        if (this.destroyed) return;
        contentHost.setText(
          `Unable to render directive. ${error instanceof Error ? error.message : String(error)}`
        );
      });

    return wrapper;
  }

  destroy(): void {
    this.destroyed = true;
    this.component?.unload();
    this.component = undefined;
  }

  ignoreEvent(event: Event): boolean {
    if (event.type === "mousedown" || event.type === "mouseup" || event.type === "click") {
      return true;
    }
    const target = event.target as Element | null;
    return Boolean(target?.closest(INTERACTIVE_SELECTOR));
  }
}

class UnifiedInlineWidget extends WidgetType {
  constructor(
    private readonly app: App,
    private readonly match: InlineDirectiveMatch,
    private readonly from: number,
    private readonly getTerms: () => ReadonlyMap<string, TermEntry>
  ) {
    super();
  }

  eq(other: UnifiedInlineWidget): boolean {
    return other.match.raw === this.match.raw;
  }

  toDOM(view: EditorView): HTMLElement {
    const el = createInlineDirectiveElement(this.app, this.match, this.getTerms());
    el.addClass("heliannuuthus-unified-live-inline");

    if (this.match.name === "hint" || this.match.name === "term") {
      el.addEventListener("mousedown", (event) => {
        if (event.altKey) {
          event.preventDefault();
          event.stopPropagation();
          focusSourceAt(view, el, this.from);
        }
      });
    }

    return el;
  }

  ignoreEvent(event: Event): boolean {
    if (this.match.name === "hint" || this.match.name === "term") {
      if (event instanceof MouseEvent && event.altKey) return false;
      return event.type === "mousedown" || event.type === "mouseup" || event.type === "click";
    }
    return false;
  }
}

function buildContainerDecorations(
  state: EditorState,
  app: App,
  getTerms: () => ReadonlyMap<string, TermEntry>
): DecorationSet {
  if (!state.field(editorLivePreviewField, false)) return Decoration.none;

  const scan = state.field(documentScanField);
  if (!scan.containers.length) return Decoration.none;

  const sourcePath = state.field(editorInfoField, false)?.file?.path ?? "";
  const builder = new RangeSetBuilder<Decoration>();

  for (const block of scan.containers) {
    if (selectionOverlaps(state.selection, block.from, block.to)) continue;
    builder.add(
      block.from,
      block.to,
      Decoration.replace({
        widget: new UnifiedBlockWidget(app, sourcePath, block.raw, block.from, getTerms),
        block: true,
      })
    );
  }

  return builder.finish();
}

function buildInlineDecorations(
  view: EditorView,
  app: App,
  getTerms: () => ReadonlyMap<string, TermEntry>
): DecorationSet {
  const { state } = view;
  if (!state.field(editorLivePreviewField, false)) return Decoration.none;

  const scan = state.field(documentScanField);
  const builder = new RangeSetBuilder<Decoration>();
  const visitedLines = new Set<number>();

  for (const { from, to } of view.visibleRanges) {
    let pos = from;
    while (pos <= to) {
      const line = state.doc.lineAt(pos);
      const lineIdx = line.number - 1;
      if (!visitedLines.has(lineIdx) && !scan.ignoredLines.has(lineIdx)) {
        visitedLines.add(lineIdx);
        const matches = scanInlineDirectives(line.text);
        for (const match of matches) {
          const absFrom = line.from + match.from;
          const absTo = line.from + match.to;
          if (selectionOverlaps(state.selection, absFrom, absTo)) continue;
          builder.add(
            absFrom,
            absTo,
            Decoration.replace({
              widget: new UnifiedInlineWidget(app, match, absFrom, getTerms),
            })
          );
        }
      }
      if (line.to >= state.doc.length) break;
      pos = line.to + 1;
    }
  }

  return builder.finish();
}

export function createLivePreviewExtension(
  app: App,
  getTerms: () => ReadonlyMap<string, TermEntry>
): Extension {
  const containerField = StateField.define<DecorationSet>({
    create(state) {
      return buildContainerDecorations(state, app, getTerms);
    },
    update(decorations, tr) {
      const wasLive = tr.startState.field(editorLivePreviewField, false);
      const isLive = tr.state.field(editorLivePreviewField, false);
      if (!isLive) return Decoration.none;
      if (tr.docChanged || tr.selection || wasLive !== isLive) {
        return buildContainerDecorations(tr.state, app, getTerms);
      }
      return decorations;
    },
    provide: (field) => EditorView.decorations.from(field),
  });

  const inlinePlugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;

      constructor(view: EditorView) {
        this.decorations = buildInlineDecorations(view, app, getTerms);
      }

      update(update: ViewUpdate) {
        const wasLive = update.startState.field(editorLivePreviewField, false);
        const isLive = update.state.field(editorLivePreviewField, false);
        if (!isLive) {
          this.decorations = Decoration.none;
          return;
        }
        if (
          update.docChanged ||
          update.selectionSet ||
          update.viewportChanged ||
          wasLive !== isLive
        ) {
          this.decorations = buildInlineDecorations(update.view, app, getTerms);
        }
      }
    },
    { decorations: (plugin) => plugin.decorations }
  );

  return [documentScanField, containerField, inlinePlugin];
}
