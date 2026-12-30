export interface InlineTemplateText {
  /** Offset of `text` in the TypeScript source. */
  offset: number;
  /** Literal contents without delimiters. Escapes are blanked out, so its length matches the source. */
  text: string;
}

interface Token {
  kind: "word" | "string" | "punctuation";
  text: string;
  offset: number;
}

const REGEX_LITERAL_PATTERN = /\/(?![*\/])(?:\\.|\[(?:\\.|[^\]\\\r\n])*\]|[^\/\\\[\r\n])+\/\w*/y;
const WORD_PATTERN = /[\w$\u0080-\uffff]+/y;
const KEYWORDS_BEFORE_EXPRESSION = new Set([
  "await", "case", "delete", "do", "else", "in", "instanceof", "new", "of", "return", "throw", "typeof", "void", "yield"
]);

/** Finds the string literals in the `template` property of `@Component({ ... })` decorators. */
export function findInlineTemplates(content: string): InlineTemplateText[] {
  if (!content.includes("Component")) {
    return [];
  }

  const { tokens } = tokenize(content, 0, false);

  return tokens.flatMap((token, index) =>
    isPunctuation(token, "@") &&
    tokens[index + 1]?.text === "Component" &&
    isPunctuation(tokens[index + 2], "(") &&
    isPunctuation(tokens[index + 3], "{")
      ? templateLiterals(tokens, index + 3)
      : []
  );
}

function templateLiterals(tokens: Token[], objectStart: number): InlineTemplateText[] {
  const literals: InlineTemplateText[] = [];
  let depth = 0;
  let inTemplate = false;

  for (let index = objectStart; index < tokens.length; index += 1) {
    const token = tokens[index]!;

    if (token.kind === "punctuation") {
      if ("([{".includes(token.text)) {
        depth += 1;
      } else if (")]}".includes(token.text)) {
        depth -= 1;
        if (depth === 0) {
          break;
        }
      } else if (token.text === "," && depth === 1) {
        inTemplate = false;
      }
    } else if (inTemplate) {
      if (token.kind === "string") {
        literals.push({ offset: token.offset + 1, text: blankEscapes(token.text.slice(1, -1)) });
      }
    } else if (
      depth === 1 &&
      /^(["']?)template\1$/.test(token.text) &&
      (isPunctuation(tokens[index - 1], ",") || index - 1 === objectStart) &&
      isPunctuation(tokens[index + 1], ":")
    ) {
      inTemplate = true;
    }
  }

  return literals;
}

/** Keeps escaped quotes usable as attribute delimiters without shifting any offset. */
function blankEscapes(text: string): string {
  return text.replace(/\\([\s\S])/g, (_, escaped: string) => (/["'`\r\n]/.test(escaped) ? ` ${escaped}` : "  "));
}

function isPunctuation(token: Token | undefined, text: string): boolean {
  return token?.kind === "punctuation" && token.text === text;
}

/** Splits TypeScript into just enough tokens to tell code from comments, strings and regular expressions. */
function tokenize(content: string, start: number, stopAtClosingBrace: boolean): { tokens: Token[]; end: number } {
  const tokens: Token[] = [];
  let braces = 0;
  let index = start;

  while (index < content.length) {
    const character = content[index]!;
    let kind: Token["kind"] = "punctuation";
    let end = index + 1;

    if (/\s/.test(character)) {
      index = end;
      continue;
    }

    if (content.startsWith("//", index) || content.startsWith("/*", index)) {
      const isLineComment = content[index + 1] === "/";
      const close = content.indexOf(isLineComment ? "\n" : "*/", index + 2);
      index = close === -1 ? content.length : close + (isLineComment ? 1 : 2);
      continue;
    }

    if (character === "}" && stopAtClosingBrace && braces === 0) {
      return { tokens, end };
    }

    if (character === "{") {
      braces += 1;
    } else if (character === "}") {
      braces -= 1;
    } else if (character === '"' || character === "'") {
      kind = "string";
      end = quotedStringEnd(content, index);
    } else if (character === "`") {
      kind = "string";
      end = templateLiteralEnd(content, index);
    } else if (character === "/" && startsExpression(tokens.at(-1))) {
      end = matchEnd(REGEX_LITERAL_PATTERN, content, index) ?? end;
    } else {
      const wordEnd = matchEnd(WORD_PATTERN, content, index);
      if (wordEnd !== undefined) {
        kind = "word";
        end = wordEnd;
      }
    }

    tokens.push({ kind, text: content.slice(index, end), offset: index });
    index = end;
  }

  return { tokens, end: index };
}

function startsExpression(previous: Token | undefined): boolean {
  if (!previous) {
    return true;
  }

  return previous.kind === "punctuation"
    ? !")]}".includes(previous.text)
    : previous.kind === "word" && KEYWORDS_BEFORE_EXPRESSION.has(previous.text);
}

function matchEnd(pattern: RegExp, content: string, index: number): number | undefined {
  pattern.lastIndex = index;
  return pattern.test(content) ? pattern.lastIndex : undefined;
}

function quotedStringEnd(content: string, start: number): number {
  for (let index = start + 1; index < content.length; index += 1) {
    if (content[index] === "\\") {
      index += content.startsWith("\r\n", index + 1) ? 2 : 1;
    } else if (content[index] === content[start]) {
      return index + 1;
    } else if (content[index] === "\n") {
      // Unterminated, for example while the user is typing.
      return index;
    }
  }

  return content.length;
}

function templateLiteralEnd(content: string, start: number): number {
  let index = start + 1;

  while (index < content.length) {
    if (content[index] === "\\") {
      index += 2;
    } else if (content[index] === "`") {
      return index + 1;
    } else if (content.startsWith("${", index)) {
      index = tokenize(content, index + 2, true).end;
    } else {
      index += 1;
    }
  }

  return content.length;
}
