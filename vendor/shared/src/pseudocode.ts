/**
 * Reads LaTeX pseudocode of pseudocode.js, algpseudocode and algorithm2e, mixed as it comes. The
 * text is a stranger's: size and nesting are bounded, and unknown or unbalanced parts still show.
 */

export const MAX_PSEUDOCODE_BYTES = 128 * 1024;
export const MAX_PSEUDOCODE_LINES = 5000;
export const MAX_PSEUDOCODE_DEPTH = 32;
/** Each formula is laid out on its own, on the page's thread. */
export const MAX_PSEUDOCODE_FORMULAS = 5000;
/** KaTeX's time grows with the square of one formula's length. */
const MAX_FORMULA = 4096;
/** A short formula can draw as thousands of elements, such as the cells of a matrix. */
const MAX_FORMULA_ELEMENTS = 50_000;
/** A command defined in a formula can double its text again and again. */
const DEFINES_COMMAND =
  /\\(?:[egx]?def|let|futurelet|(?:re)?newcommand|providecommand|global|long)(?![A-Za-z])/;
/** Braces nested deeper than this in a line show as written: each level is a recursion. */
const MAX_GROUP_DEPTH = 32;
/** Commands a text defines can repeat their text. */
const MAX_EXPANDED = 512 * 1024;
const MAX_MACRO = 1024;
/** A long text is kept in pieces: looking at the end of a string that grows copies all of it. */
const TEXT_PIECE = 512;

export type PseudocodeStyle = "bold" | "italic" | "mono" | "caps";

export type PseudocodeInline =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "math"; readonly tex: string }
  | { readonly kind: "break" }
  | { readonly kind: PseudocodeStyle; readonly children: ReadonlyArray<PseudocodeInline> };

export interface PseudocodeRow {
  /** Open blocks around the row: each has a vertical line. */
  readonly level: number;
  /** Levels moved in by `\Indp`, which have no vertical line. */
  readonly shift: number;
  readonly number: number | null;
  /** False for `Input:` and the like, which stand outside the blocks. */
  readonly statement: boolean;
  /** Levels whose vertical line ends in a foot under this row. */
  readonly feet: ReadonlyArray<number>;
  readonly content: ReadonlyArray<PseudocodeInline>;
}

export interface Pseudocode {
  readonly caption: ReadonlyArray<PseudocodeInline>;
  readonly verticalLines: boolean;
  readonly rows: ReadonlyArray<PseudocodeRow>;
}

type Frame = "if" | "for" | "while" | "repeat" | "procedure" | "function";
type Nodes = Array<PseudocodeInline>;

type Macro =
  | { readonly kind: "function" | "keyword" | "data" | "inOut"; readonly text: Nodes }
  | { readonly kind: "prog"; readonly text: Nodes; readonly after: Nodes; readonly end: Nodes }
  | { readonly kind: "block"; readonly text: Nodes; readonly end: Nodes };

interface Row {
  readonly level: number;
  readonly shift: number;
  readonly statement: boolean;
  numbered: boolean;
  readonly feet: Array<number>;
  content: Nodes;
  /** Made by `\State` and still empty: algpseudocode writes `\State \Return x`. */
  bareState: boolean;
}

interface Range {
  readonly from: number;
  readonly to: number;
}

/** algorithm2e's settings and how many arguments each takes. They change nothing here. */
const SETTINGS = new Map<string, number>([
  ...[
    "DontPrintSemicolon",
    "PrintSemicolon",
    "LinesNumberedHidden",
    "SetNoFillComment",
    "SetFillComment",
    "SetSideCommentLeft",
    "SetSideCommentRight",
    "nl",
    "BlankLine",
    "centering",
  ].map((name) => [name, 0] as const),
  ...[
    "IncMargin",
    "DecMargin",
    "SetAlgoNlRelativeSize",
    "SetAlgoCaptionSeparator",
    "SetAlgoHangIndent",
    "SetAlgoSkip",
    "SetAlgoInsideSkip",
    "SetVlineSkip",
    "SetAlCapFnt",
    "SetAlCapNameFnt",
    "SetAlTitleFnt",
    "SetAlFnt",
    "SetAlCapSty",
    "SetAlCapNameSty",
    "SetAlgoRefName",
    "RestyleAlgo",
    "SetCommentSty",
    "SetFuncSty",
    "SetFuncArgSty",
    "SetKwSty",
    "SetArgSty",
    "SetDataSty",
    "SetProcNameSty",
    "SetProcArgSty",
  ].map((name) => [name, 1] as const),
  ["SetInd", 2],
  ["SetKwComment", 3],
  ["SetNlSty", 3],
  ["SetAlgorithmName", 3],
]);

/** LaTeX's font declarations: the block has its own type. */
const IGNORED = new Set(
  "tiny scriptsize footnotesize small normalsize large Large LARGE huge Huge HUGE rmfamily sffamily ttfamily upshape itshape slshape scshape bfseries mdseries lfseries noindent".split(
    " ",
  ),
);

const INLINE_KEYWORDS = new Map(
  Object.entries({
    AND: "and",
    OR: "or",
    XOR: "xor",
    NOT: "not",
    TO: "to",
    DOWNTO: "downto",
    TRUE: "true",
    FALSE: "false",
    KwTo: "to",
    KwDownto: "downto",
    KwTrue: "true",
    KwFalse: "false",
    KwAnd: "and",
    KwOr: "or",
    KwNot: "not",
  }),
);

const TEXT_STYLES = new Map<string, PseudocodeStyle | "plain">([
  ...["textbf", "KwSty"].map((name) => [name, "bold"] as const),
  ...["textit", "emph", "textsl", "ArgSty"].map((name) => [name, "italic"] as const),
  ...["texttt", "FuncSty", "CommentSty"].map((name) => [name, "mono"] as const),
  ["textsc", "caps"],
  ..."DataSty FuncArgSty ProcArgSty TitleSty FuncSf FuncSF ProcNameSty textrm textsf textnormal textup textmd textlf uppercase lowercase mbox text"
    .split(" ")
    .map((name) => [name, "plain"] as const),
]);

/** Lines without a number whose text follows (pseudocode.js, algpseudocode). */
const CONDITION_LINES = new Map([
  ["REQUIRE", "Require:"],
  ["Require", "Require:"],
  ["ENSURE", "Ensure:"],
  ["Ensure", "Ensure:"],
  ["INPUT", "Input:"],
  ["Input", "Input:"],
  ["OUTPUT", "Output:"],
  ["Output", "Output:"],
]);

/** The same with their text as an argument (algorithm2e). */
const CONDITION_ARGUMENTS = new Map([
  ["KwIn", "Input:"],
  ["KwOut", "Output:"],
  ["KwData", "Data:"],
  ["KwResult", "Result:"],
]);

const END_COMMANDS = new Map<string, readonly [Frame, string]>([
  ["ENDIF", ["if", "end if"]],
  ["EndIf", ["if", "end if"]],
  ["ENDFOR", ["for", "end for"]],
  ["EndFor", ["for", "end for"]],
  ["ENDWHILE", ["while", "end while"]],
  ["EndWhile", ["while", "end while"]],
  ["ENDPROCEDURE", ["procedure", "end procedure"]],
  ["EndProcedure", ["procedure", "end procedure"]],
  ["ENDFUNCTION", ["function", "end function"]],
  ["EndFunction", ["function", "end function"]],
]);

/** algorithm2e's one-line forms: the word, and whether a condition and `then` or `do` follow. */
const ONE_LINE_COMMANDS = new Map<string, readonly [string, boolean, string | null]>([
  ["lIf", ["if", true, "then"]],
  ["lElseIf", ["else if", true, "then"]],
  ["lElse", ["else", false, null]],
  ["lFor", ["for", true, "do"]],
  ["lForEach", ["foreach", true, "do"]],
  ["lForAll", ["forall", true, "do"]],
  ["lWhile", ["while", true, "do"]],
  ["lCase", ["case", true, "do"]],
  ["lOther", ["otherwise", false, "do"]],
]);

const isSpace = (char: string) => /\s/.test(char);

function pushText(out: Nodes, text: string) {
  if (text === "") return;
  const last = out.at(-1);
  if (last?.kind === "text" && last.text.length < TEXT_PIECE) {
    out[out.length - 1] = { kind: "text", text: last.text + text };
  } else {
    out.push({ kind: "text", text });
  }
}

function pushNodes(out: Nodes, nodes: ReadonlyArray<PseudocodeInline>) {
  for (const node of nodes) {
    if (node.kind === "text") pushText(out, node.text);
    else out.push(node);
  }
}

/** One space between words: none at the start or after another. */
function pushSpace(out: Nodes) {
  const last = out.at(-1);
  if (last !== undefined && !(last.kind === "text" && last.text.endsWith(" "))) pushText(out, " ");
}

const styled = (
  kind: PseudocodeStyle,
  children: ReadonlyArray<PseudocodeInline>,
): PseudocodeInline => ({ kind, children });

const bold = (text: string) => styled("bold", [{ kind: "text", text }]);

/** Strings are plain text; everything else is put in as it is. */
function line(...parts: ReadonlyArray<string | PseudocodeInline | Nodes>): Nodes {
  const out: Nodes = [];
  for (const part of parts) {
    if (typeof part === "string") pushText(out, part);
    else pushNodes(out, Array.isArray(part) ? part : [part]);
  }
  return out;
}

/** Length with a share for each node, so that nodes without text count as well. */
function sizeOf(nodes: ReadonlyArray<PseudocodeInline>): number {
  return nodes.reduce((size, node) => {
    if (node.kind === "text") return size + node.text.length;
    if (node.kind === "math") return size + 8 + node.tex.length;
    return size + 8 + (node.kind === "break" ? 0 : sizeOf(node.children));
  }, 0);
}

function formulasIn(nodes: ReadonlyArray<PseudocodeInline>): number {
  return nodes.reduce((count, node) => {
    if (node.kind === "math") return count + 1;
    return node.kind === "text" || node.kind === "break"
      ? count
      : count + formulasIn(node.children);
  }, 0);
}

function trimmed(nodes: ReadonlyArray<PseudocodeInline>): Nodes {
  const out = [...nodes];
  const first = out[0];
  if (first?.kind === "text") out[0] = { kind: "text", text: first.text.replace(/^ +/, "") };
  const last = out.at(-1);
  if (last?.kind === "text") {
    out[out.length - 1] = { kind: "text", text: last.text.replace(/ +$/, "") };
  }
  return out.filter((node) => node.kind !== "text" || node.text !== "");
}

class PseudocodeReader {
  readonly rows: Array<Row> = [];
  caption: Nodes | null = null;
  /** Whether a command made or ended a line. Without one it is some other text. */
  hasLines = false;
  expanded = 0;
  verticals: "lined" | "vlined" | "none" = "lined";

  private readonly source: string;
  private readonly math: boolean;
  private position = 0;
  /** Where the text being read ends, such as the end of a body in braces. */
  private end: number;
  private endLines: "long" | "short" | "none" = "long";
  /** Blocks that their own end command closes, with the level of their first line. */
  private stack: Array<{ readonly frame: Frame; readonly level: number }> = [];
  private level = 0;
  /** Whether text that follows goes on the last row. `\;` and a body in braces end it. */
  private rowIsOpen = false;
  /** Bodies in braces being read, one inside the other. */
  private bodies = 0;
  /** Blocks opened outside the innermost braces: nothing in the braces closes them. */
  private outerBlocks = 0;
  private numbering = true;
  private shift = 0;
  private readonly macros = new Map<string, Macro>();
  /**
   * Offsets from which no closing mark was found, for each mark and end. Without them every
   * unclosed `\(` would search to the end again.
   */
  private readonly unclosed = new Map<string, Set<number>>();

  constructor(source: string, math: boolean) {
    this.source = source;
    this.math = math;
    this.end = source.length;
  }

  read() {
    while (this.position < this.end) {
      const char = this.peek();
      if (char === "\\") {
        const start = this.position;
        this.position += 1;
        const name = this.commandName();
        const macro = this.macros.get(name);
        if (macro !== undefined ? this.macroLine(macro) : this.lineCommand(name)) {
          this.hasLines = true;
        } else if (macro !== undefined || (!IGNORED.has(name) && !this.setting(name))) {
          this.textOntoRow(start);
        }
      } else if (char === "%") {
        this.skipComment();
      } else if (isSpace(char)) {
        this.position += 1;
        const row = this.rows.at(-1);
        if (row !== undefined && this.rowIsOpen) pushSpace(row.content);
      } else {
        this.textOntoRow(this.position);
      }
    }
  }

  private peek() {
    return this.position < this.end ? this.source.charAt(this.position) : "";
  }

  /** After a `\`: letters, or one other character. Empty at the end of the text. */
  private commandName() {
    const start = this.position;
    let at = start;
    while (at < this.end && /[A-Za-z]/.test(this.source.charAt(at))) at += 1;
    if (at === start && at < this.end) {
      at += String.fromCodePoint(this.source.codePointAt(at)!).length;
    }
    this.position = Math.min(at, this.end);
    return this.source.slice(start, this.position);
  }

  private skipSpaces() {
    for (let char = this.peek(); char !== ""; char = this.peek()) {
      if (char === "%") this.skipComment();
      else if (isSpace(char)) this.position += 1;
      else return;
    }
  }

  private skipComment() {
    const lineEnd = this.source.indexOf("\n", this.position);
    this.position = lineEnd === -1 ? this.end : Math.min(lineEnd + 1, this.end);
  }

  private braceFollows() {
    const back = this.position;
    this.skipSpaces();
    const found = this.peek() === "{";
    this.position = back;
    return found;
  }

  private group(): Range | null {
    if (!this.braceFollows()) return null;
    this.skipSpaces();
    return this.braces();
  }

  /** At a `{`: moves past its `}`. Braces left open take the rest of the text. */
  private braces(): Range {
    const from = this.position + 1;
    let depth = 1;
    for (let at = from; at < this.end; at += 1) {
      const char = this.source.charAt(at);
      if (char === "\\") at += 1;
      else if (char === "{") depth += 1;
      else if (char === "}") {
        depth -= 1;
        if (depth === 0) {
          this.position = at + 1;
          return { from, to: at };
        }
      }
    }
    this.position = this.end;
    return { from, to: this.end };
  }

  private skipOptions() {
    const back = this.position;
    this.skipSpaces();
    if (this.peek() !== "[") {
      this.position = back;
      return;
    }
    const close = this.source.indexOf("]", this.position);
    this.position = close === -1 ? this.end : Math.min(close + 1, this.end);
  }

  private starAndOptions() {
    if (this.peek() === "*") this.position += 1;
    this.skipOptions();
  }

  private setting(name: string) {
    const settingArguments = SETTINGS.get(name);
    if (settingArguments === undefined) return false;
    this.starAndOptions();
    for (let index = 0; index < settingArguments; index += 1) this.group();
    return true;
  }

  private argument(depth: number): Nodes {
    const group = this.group();
    return group === null ? [] : this.inline(group, depth);
  }

  private condition(): Nodes {
    const text = this.argument(0);
    return text.length === 0 ? text : [styled("italic", text)];
  }

  private inline({ from, to }: Range, depth: number): Nodes {
    if (depth > MAX_GROUP_DEPTH) return line(this.source.slice(from, to));
    const { position, end } = this;
    this.position = from;
    this.end = to;
    const out: Nodes = [];
    while (this.position < this.end) this.inlineItem(out, depth);
    this.position = position;
    this.end = end;
    return out;
  }

  private inlineItem(out: Nodes, depth: number) {
    const char = this.peek();
    if (char === "\\") {
      this.position += 1;
      this.inlineCommand(this.commandName(), out, depth);
    } else if (char === "{") {
      pushNodes(out, this.inline(this.braces(), depth + 1));
    } else if (char === "%") {
      this.skipComment();
    } else if (char === "~") {
      this.position += 1;
      pushText(out, "\u00a0");
    } else if (char === "$" && this.math) {
      const mark = this.source.startsWith("$$", this.position) ? "$$" : "$";
      this.formula(mark, mark, out);
    } else if (isSpace(char)) {
      this.position += 1;
      pushSpace(out);
    } else {
      const rest = /[^\\{%~$\s]+/y;
      rest.lastIndex = this.position;
      const text = rest.exec(this.source)?.[0].slice(0, this.end - this.position) ?? char;
      this.position += text.length;
      pushText(out, text);
    }
  }

  /** A formula up to `close`. One that is not closed shows its opening mark as text. */
  private formula(open: string, close: string, out: Nodes) {
    const from = this.position + open.length;
    const key = `${close}${this.end}`;
    const unclosed = this.unclosed.get(key) ?? new Set<number>();
    this.unclosed.set(key, unclosed);
    const passed: Array<number> = [];
    for (let at = from; at < this.end && !unclosed.has(at); at += 1) {
      if (this.source.startsWith(close, at) && at + close.length <= this.end) {
        const tex = this.source.slice(from, at).trim();
        if (tex.length > MAX_FORMULA)
          throw new Error(`a formula longer than ${MAX_FORMULA} letters`);
        if (DEFINES_COMMAND.test(tex)) throw new Error("a formula that defines a command");
        out.push({ kind: "math", tex });
        this.position = at + close.length;
        return;
      }
      passed.push(at);
      if (this.source.charAt(at) === "\\") at += 1;
    }
    for (const at of passed) unclosed.add(at);
    pushText(out, open);
    this.position = Math.min(from, this.end);
  }

  private inlineCommand(name: string, out: Nodes, depth: number) {
    const macro = this.macros.get(name);
    if (macro !== undefined) {
      this.expanded += sizeOf(macro.text);
      if (this.expanded > MAX_EXPANDED) return;
      if (macro.kind === "data") {
        pushNodes(out, macro.text);
      } else if (macro.kind === "function") {
        out.push(styled("mono", macro.text));
        const group = this.group();
        if (group !== null) pushNodes(out, line("(", this.inline(group, depth + 1), ")"));
      } else if (macro.kind === "inOut") {
        pushNodes(out, line(styled("bold", line(macro.text, ":")), " "));
      } else {
        out.push(styled("bold", macro.text));
      }
      return;
    }
    if (this.setting(name) || IGNORED.has(name)) return;
    const keyword = INLINE_KEYWORDS.get(name);
    if (keyword !== undefined) {
      out.push(bold(keyword));
      return;
    }
    const style = TEXT_STYLES.get(name);
    if (style !== undefined) {
      const text = this.argument(depth + 1);
      if (style === "plain") pushNodes(out, text);
      else out.push(styled(style, text));
      return;
    }
    if (name === "(" && this.math) {
      this.position -= 2;
      this.formula("\\(", "\\)", out);
      return;
    }
    switch (name) {
      case "\\":
        out.push({ kind: "break" });
        return;
      case "{":
      case "}":
      case "$":
      case "&":
      case "#":
      case "%":
      case "_":
        pushText(out, name);
        return;
      case " ":
      case "\n":
      case ",":
      case ";":
      case ":":
      case "!":
        pushSpace(out);
        return;
      case "tcp":
      case "tcc": {
        const comment = this.comment(name, depth + 1);
        pushSpace(out);
        out.push(comment);
        return;
      }
      case "COMMENT":
      case "Comment": {
        const text = this.argument(depth + 1);
        pushSpace(out);
        out.push(styled("mono", line("// ", text)));
        return;
      }
      case "CALL":
      case "Call": {
        const callee = this.argument(depth + 1);
        pushNodes(out, line(styled("caps", callee), "(", this.argument(depth + 1), ")"));
        return;
      }
      case "label":
        this.group();
        return;
      default: {
        const start = this.position;
        while (this.peek() === "{") this.braces();
        pushText(out, `\\${name}${this.source.slice(start, this.position)}`);
      }
    }
  }

  private comment(name: "tcp" | "tcc", depth: number) {
    this.starAndOptions();
    const text = this.argument(depth);
    return styled("mono", name === "tcc" ? line("/* ", text, " */") : line("// ", text));
  }

  /** algorithm2e's `(\tcp*{...})` right after a block's command. */
  private sideComment(): Nodes {
    if (this.peek() !== "(") return [];
    const from = this.position + 1;
    let parens = 1;
    let braces = 0;
    let at = from;
    for (; at < this.end; at += 1) {
      const char = this.source.charAt(at);
      if (char === "\\") at += 1;
      else if (char === "{") braces += 1;
      else if (char === "}") braces = Math.max(0, braces - 1);
      else if (char === "(" && braces === 0) parens += 1;
      else if (char === ")" && braces === 0) {
        parens -= 1;
        if (parens === 0) break;
      }
    }
    const to = Math.min(at, this.end);
    this.position = Math.min(to + 1, this.end);
    const text = this.inline({ from, to }, 1);
    return text.length === 0 ? text : line(" ", text);
  }

  /** The name a definition gives, without its backslash. */
  private definedName() {
    const group = this.group();
    if (group === null) return "";
    return this.source.slice(group.from, group.to).trim().replace(/^\\+/, "");
  }

  private define(name: string, macro: Macro) {
    const size =
      sizeOf(macro.text) +
      (macro.kind === "prog" ? sizeOf(macro.after) : 0) +
      (macro.kind === "prog" || macro.kind === "block" ? sizeOf(macro.end) : 0);
    if (name !== "" && size <= MAX_MACRO) this.macros.set(name, macro);
  }

  private newRow(level: number, content: Nodes, statement = true) {
    if (this.rows.length >= MAX_PSEUDOCODE_LINES) {
      throw new Error(`more than ${MAX_PSEUDOCODE_LINES} lines`);
    }
    const row: Row = {
      level,
      shift: this.shift,
      statement,
      numbered: statement && this.numbering,
      feet: [],
      content,
      bareState: false,
    };
    this.rows.push(row);
    this.rowIsOpen = true;
    return row;
  }

  private textOntoRow(start: number) {
    this.position = start;
    const last = this.rows.at(-1);
    const row = last !== undefined && this.rowIsOpen ? last : this.newRow(this.level, []);
    this.inlineItem(row.content, 0);
    if (row.content.some((node) => node.kind !== "text" || node.text.trim() !== "")) {
      row.bareState = false;
    }
  }

  private checkDepth() {
    if (this.bodies + this.stack.length >= MAX_PSEUDOCODE_DEPTH) {
      throw new Error(`blocks nested more than ${MAX_PSEUDOCODE_DEPTH} deep`);
    }
  }

  private openBlock(frame: Frame, content: Nodes) {
    this.checkDepth();
    this.newRow(this.level, content);
    this.stack.push({ frame, level: this.level });
    this.level += 1;
  }

  private innermost(frame: Frame) {
    const index = this.stack.findLastIndex((block) => block.frame === frame);
    return index >= this.outerBlocks ? index : -1;
  }

  /** Closes the innermost `frame` and what is still open in it. Closing nothing stays in place. */
  private closeBlock(frame: Frame, content: Nodes) {
    const index = this.innermost(frame);
    if (index !== -1) {
      this.level = this.stack[index]!.level;
      this.stack.length = index;
    }
    this.newRow(this.level, content);
  }

  /** `\Else` and the like, at the level of their `\If`. */
  private middle(content: Nodes) {
    const index = this.innermost("if");
    if (index === -1) {
      this.newRow(this.level, content);
      return;
    }
    const { level } = this.stack[index]!;
    this.stack.length = index + 1;
    this.level = level + 1;
    this.newRow(level, content);
  }

  /** The rows in braces, one level deeper. Blocks left open in them end with them. */
  private body({ from, to }: Range) {
    this.checkDepth();
    const { position, end, level, shift, outerBlocks } = this;
    const blocks = this.stack.length;
    this.outerBlocks = blocks;
    this.bodies += 1;
    this.position = from;
    this.end = to;
    this.level = level + 1;
    this.rowIsOpen = false;
    this.read();
    this.bodies -= 1;
    this.position = position;
    this.end = end;
    this.level = level;
    this.shift = shift;
    this.outerBlocks = outerBlocks;
    this.stack.length = Math.min(this.stack.length, blocks);
    this.rowIsOpen = false;
  }

  /** An algorithm2e block: `head`, the rows in the braces that follow, and `end` when it has one. */
  private bracedBlock(head: Nodes, end: Nodes) {
    const { level } = this;
    this.newRow(level, head);
    const group = this.group();
    if (group !== null) this.body(group);
    if (end.length > 0 && this.endLines !== "none") {
      if (this.verticals === "vlined") {
        const last = this.rows.at(-1);
        if (last !== undefined && last.level > level) last.feet.push(level);
      } else {
        const [only] = end;
        const short =
          this.endLines === "short" && end.length === 1 && only?.kind === "text"
            ? line(only.text.trim().split(" ")[0] ?? "")
            : end;
        this.newRow(level, [styled("bold", short)]);
      }
    }
    this.rowIsOpen = false;
  }

  /** The row a defined command makes. False for one that only stands for text. */
  private macroLine(macro: Macro) {
    if (macro.kind === "inOut") {
      this.expanded += sizeOf(macro.text);
      const text = this.argument(0);
      this.newRow(0, line(styled("bold", line(macro.text, ":")), " ", text), false);
      this.rowIsOpen = false;
      return true;
    }
    if (macro.kind === "prog") {
      this.expanded += sizeOf(macro.text) + sizeOf(macro.after) + sizeOf(macro.end);
      const comment = this.sideComment();
      const name = this.argument(0);
      const after = macro.after.length === 0 ? [] : [styled("bold", macro.after)];
      this.bracedBlock(line(styled("bold", macro.text), " ", name, after, comment), macro.end);
      return true;
    }
    if (macro.kind === "block") {
      this.expanded += sizeOf(macro.text) + sizeOf(macro.end);
      const comment = this.sideComment();
      this.bracedBlock(line(styled("bold", macro.text), comment), macro.end);
      return true;
    }
    return false;
  }

  /** A command that makes rows or changes them. False for any other. */
  private lineCommand(name: string): boolean {
    const conditionLine = CONDITION_LINES.get(name);
    if (conditionLine !== undefined) {
      this.newRow(0, [bold(conditionLine)], false);
      return true;
    }
    const conditionArgument = CONDITION_ARGUMENTS.get(name);
    if (conditionArgument !== undefined) {
      this.newRow(0, line(bold(conditionArgument), " ", this.argument(0)), false);
      this.rowIsOpen = false;
      return true;
    }
    const end = END_COMMANDS.get(name);
    if (end !== undefined) {
      this.closeBlock(end[0], [bold(end[1])]);
      return true;
    }
    const oneLine = ONE_LINE_COMMANDS.get(name);
    if (oneLine !== undefined) {
      const [word, hasCondition, joint] = oneLine;
      const condition = hasCondition ? line(" ", this.condition()) : [];
      const after = joint === null ? [] : line(" ", bold(joint));
      this.newRow(this.level, line(bold(word), condition, after, " ", this.argument(0)));
      this.rowIsOpen = false;
      return true;
    }

    // Only mixed case is algorithm2e's, which may hold its rows in braces.
    const mixed = /[a-z]/.test(name.slice(1));
    const sideComment = () => (mixed ? this.sideComment() : []);
    const text = (value: string): Nodes => [{ kind: "text", text: value }];

    switch (name) {
      case "begin":
        this.group();
        this.skipOptions();
        return true;
      case "end":
      case "label":
        this.group();
        return true;
      case "caption":
        // The short one in brackets is for a list of algorithms.
        this.starAndOptions();
        this.caption = this.argument(0);
        return true;
      case "STATE":
      case "State":
        this.newRow(this.level, []).bareState = true;
        return true;
      case "RETURN":
      case "Return":
      case "KwRet":
      case "PRINT":
      case "Print": {
        const word = bold(name.toLowerCase() === "print" ? "print" : "return");
        const content = this.braceFollows() ? line(word, " ", this.argument(0)) : [word];
        const last = this.rows.at(-1);
        if (last?.bareState === true) {
          last.content = content;
          last.bareState = false;
        } else {
          this.newRow(this.level, content);
        }
        return true;
      }
      case "BREAK":
      case "CONTINUE":
        this.newRow(this.level, [bold(name.toLowerCase())]);
        return true;
      case "IF":
      case "If":
      case "uIf":
      case "ElseIf":
      case "uElseIf": {
        const comment = sideComment();
        const starts = name === "IF" || name === "If" || name === "uIf";
        const word = bold(starts ? "if" : "else if");
        const head = line(word, " ", this.condition(), " ", bold("then"), comment);
        if (name === "uIf" || name === "uElseIf") this.bracedBlock(head, []);
        else if (mixed && this.braceFollows()) this.bracedBlock(head, text("end if"));
        else if (starts) this.openBlock("if", head);
        else this.middle(head);
        return true;
      }
      case "ELSIF":
      case "ELIF":
      case "ElsIf":
        this.middle(line(bold("else if"), " ", this.condition(), " ", bold("then")));
        return true;
      case "ELSE":
      case "Else":
      case "uElse": {
        const head = line(bold("else"), sideComment());
        if (name === "uElse") this.bracedBlock(head, []);
        else if (mixed && this.braceFollows()) this.bracedBlock(head, text("end if"));
        else this.middle(head);
        return true;
      }
      case "eIf": {
        const comment = this.sideComment();
        this.bracedBlock(line(bold("if"), " ", this.condition(), " ", bold("then"), comment), []);
        this.bracedBlock([bold("else")], text("end if"));
        return true;
      }
      case "FOR":
      case "For":
      case "FORALL":
      case "ForAll":
      case "ForEach":
      case "WHILE":
      case "While": {
        const comment = sideComment();
        const condition = this.condition();
        const braced = mixed && this.braceFollows();
        const word =
          name === "ForAll" || name === "FORALL"
            ? braced
              ? "forall"
              : "for all"
            : name.toLowerCase();
        const head = line(bold(word), " ", condition, " ", bold("do"), comment);
        if (braced) this.bracedBlock(head, text(`end ${word}`));
        else this.openBlock(word === "while" ? "while" : "for", head);
        return true;
      }
      case "REPEAT":
      case "Repeat": {
        // algorithm2e's \Repeat{until}{rows} has its brace right after the name.
        if (!mixed || !"{(".includes(this.peek() || " ")) {
          this.openBlock("repeat", [bold("repeat")]);
          return true;
        }
        const comment = this.sideComment();
        const until = this.condition();
        this.newRow(this.level, line(bold("repeat"), comment));
        const group = this.group();
        if (group !== null) this.body(group);
        this.newRow(this.level, line(bold("until"), " ", until));
        this.rowIsOpen = false;
        return true;
      }
      case "UNTIL":
      case "Until":
        this.closeBlock("repeat", line(bold("until"), " ", this.condition()));
        return true;
      case "PROCEDURE":
      case "Procedure":
      case "FUNCTION":
      case "Function": {
        const frame = name.toLowerCase() === "procedure" ? "procedure" : "function";
        const title = styled("caps", this.argument(0));
        this.openBlock(frame, line(bold(frame), " ", title, "(", this.argument(0), ")"));
        return true;
      }
      case "Switch":
      case "Case":
      case "uCase": {
        const comment = this.sideComment();
        const word = name === "Switch" ? "switch" : "case";
        const head = line(bold(word), " ", this.condition(), " ", bold("do"), comment);
        this.bracedBlock(head, name === "uCase" ? [] : text(`end ${word}`));
        return true;
      }
      case "Other":
        this.bracedBlock(line(bold("otherwise"), " ", bold("do"), this.sideComment()), text("end"));
        return true;
      case "Begin":
        this.bracedBlock(line(bold("begin"), this.sideComment()), text("end"));
        return true;
      case ";":
        this.rowIsOpen = false;
        return true;
      case "tcp":
      case "tcc": {
        // A side comment goes on the row before it, also one that \; has ended.
        const isSide = this.peek() === "*";
        const comment = this.comment(name, 1);
        const last = this.rows.at(-1);
        if (isSide && last !== undefined) {
          pushSpace(last.content);
          last.content.push(comment);
        } else {
          this.newRow(this.level, [comment]).numbered = false;
        }
        this.rowIsOpen = false;
        return true;
      }
      case "SetKwFunction":
      case "SetKw":
      case "SetKwData":
      case "SetKwInOut":
      case "SetKwInput": {
        const kind =
          name === "SetKwFunction"
            ? "function"
            : name === "SetKw"
              ? "keyword"
              : name === "SetKwData"
                ? "data"
                : "inOut";
        this.define(this.definedName(), { kind, text: this.argument(1) });
        return true;
      }
      case "SetKwProg": {
        const defined = this.definedName();
        const title = this.argument(1);
        const group = this.group();
        const after = group === null ? [] : this.inline(group, 1);
        const spaced =
          group !== null && after.length > 0 && isSpace(this.source.charAt(group.from));
        this.define(defined, {
          kind: "prog",
          text: title,
          after: spaced ? line(" ", after) : after,
          end: this.argument(1),
        });
        return true;
      }
      case "SetKwBlock": {
        const defined = this.definedName();
        this.define(defined, { kind: "block", text: this.argument(1), end: this.argument(1) });
        return true;
      }
      case "LinesNumbered":
        this.numbering = true;
        return true;
      case "LinesNotNumbered":
        this.numbering = false;
        return true;
      case "SetAlgoLined":
        this.verticals = "lined";
        return true;
      case "SetAlgoVlined":
        this.verticals = "vlined";
        return true;
      case "SetAlgoNoLine":
        this.verticals = "none";
        return true;
      case "SetAlgoLongEnd":
        this.endLines = "long";
        return true;
      case "SetAlgoShortEnd":
        this.endLines = "short";
        return true;
      case "SetAlgoNoEnd":
        this.endLines = "none";
        return true;
      case "Indp":
        this.shift = Math.min(this.shift + 1, MAX_PSEUDOCODE_DEPTH);
        return true;
      case "Indm":
        this.shift = Math.max(0, this.shift - 1);
        return true;
      default:
        return false;
    }
  }
}

/** The markup of each formula by its TeX. Throws when all of them together are too much to show. */
export function drawPseudocodeFormulas(
  { caption, rows }: Pseudocode,
  draw: (tex: string) => string,
): ReadonlyMap<string, string> {
  const drawn = new Map<string, { readonly markup: string; readonly elements: number }>();
  let elements = 0;
  const visit = (nodes: ReadonlyArray<PseudocodeInline>) => {
    for (const node of nodes) {
      if (node.kind === "text" || node.kind === "break") continue;
      if (node.kind !== "math") {
        visit(node.children);
        continue;
      }
      let formula = drawn.get(node.tex);
      if (formula === undefined) {
        const markup = draw(node.tex);
        formula = { markup, elements: markup.split("</").length };
        drawn.set(node.tex, formula);
      }
      elements += formula.elements;
      if (elements > MAX_FORMULA_ELEMENTS) throw new Error("too many or too large formulas");
    }
  };
  visit(caption);
  for (const row of rows) visit(row.content);
  return new Map(Array.from(drawn, ([tex, { markup }]) => [tex, markup] as const));
}

/** Throws when the source is over a limit or has no algorithm lines. */
export function readPseudocode(source: string, options: { readonly math: boolean }): Pseudocode {
  if (
    source.length > MAX_PSEUDOCODE_BYTES ||
    new TextEncoder().encode(source).length > MAX_PSEUDOCODE_BYTES
  ) {
    throw new Error(`longer than ${MAX_PSEUDOCODE_BYTES / 1024} KiB`);
  }
  const reader = new PseudocodeReader(source, options.math);
  reader.read();
  if (!reader.hasLines || (reader.rows.length === 0 && reader.caption === null)) {
    throw new Error("no algorithm lines (\\STATE, \\IF, ...)");
  }
  if (reader.expanded > MAX_EXPANDED) {
    throw new Error(`longer than ${MAX_EXPANDED / 1024} KiB typeset`);
  }
  const formulas = reader.rows.reduce(
    (count, row) => count + formulasIn(row.content),
    formulasIn(reader.caption ?? []),
  );
  if (formulas > MAX_PSEUDOCODE_FORMULAS) {
    throw new Error(`more than ${MAX_PSEUDOCODE_FORMULAS} formulas`);
  }
  let number = 0;
  return {
    caption: trimmed(reader.caption ?? []),
    verticalLines: reader.verticals !== "none",
    rows: reader.rows.map((row) => ({
      level: row.level,
      shift: row.shift,
      statement: row.statement,
      number: row.numbered ? (number += 1) : null,
      feet: row.feet,
      content: trimmed(row.content),
    })),
  };
}
