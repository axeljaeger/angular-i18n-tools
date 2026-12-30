import { describe, expect, it } from "vitest";
import {
  applyTextEdits,
  buildTree,
  compareTranslations,
  createCatalog,
  createRenameEdits,
  findDuplicateIds,
  findReferences,
  getCatalogDiagnostics,
  isIgnoredWorkspacePath,
  parseLocalizationIds,
  scanFile,
  scanJsonTranslationFile,
  scanTemplateFile,
  scanTypeScriptFile
} from "./index";

describe("parseLocalizationIds", () => {
  it("finds custom Angular localization IDs", () => {
    expect(parseLocalizationIds('<button i18n="Button@@settingsDialog.applyButton">Apply</button>')).toEqual([
      "settingsDialog.applyButton"
    ]);
  });
});

describe("scanTemplateFile", () => {
  it("finds template i18n custom IDs", () => {
    expect(
      scanTemplateFile({
        path: "app.component.html",
        content: '<h1 i18n="Title@@home.title">Home</h1>\n<button i18n-title="Tooltip@@home.tooltip"></button>'
      })
    ).toMatchObject([
      { id: "home.title", kind: "template", sourceFile: "app.component.html", line: 1, column: 5 },
      { id: "home.tooltip", kind: "template", sourceFile: "app.component.html", line: 2, column: 9 }
    ]);
  });
});

describe("scanTypeScriptFile", () => {
  it("finds $localize custom IDs", () => {
    expect(
      scanTypeScriptFile({
        path: "app.component.ts",
        content: 'const title = $localize`:Application title@@app.title:Localization tooling sample`;'
      })
    ).toMatchObject([{ id: "app.title", kind: "localize", sourceFile: "app.component.ts", line: 1, column: 15 }]);
  });
});

describe("inline templates", () => {
  const component = (template: string) => `@Component({\n  selector: 'app-root',\n  template: ${template},\n})\nexport class App {}\n`;
  const scan = (content: string) => scanFile({ path: "app.ts", content });

  it("finds i18n and i18n-<attribute> IDs as template entries", () => {
    const content = component('`\n    <h1 i18n="@@app.title">Hello</h1>\n    <a i18n-title="Tip@@app.tip"></a>`');
    const entries = scan(content);

    expect(entries).toMatchObject([
      { id: "app.title", kind: "template", line: 4, column: 9 },
      { id: "app.tip", kind: "template", line: 5, column: 8 }
    ]);
    expect(entries.map(({ range }) => content.slice(range.start.offset, range.end.offset))).toEqual(["app.title", "app.tip"]);
    expect(createCatalog([{ path: "app.ts", content }]).sourceEntries).toHaveLength(2);
  });

  it("reports missing translations at the line in the TypeScript file", () => {
    const files = [
      { path: "app.ts", content: component('`<h1 i18n="@@app.title">Hello</h1>`') },
      { path: "messages.de.json", content: '{"locale":"de","translations":{}}' }
    ];

    expect(getCatalogDiagnostics(createCatalog(files))).toMatchObject([
      { kind: "missing-translation", id: "app.title", entry: { sourceFile: "app.ts", line: 3 } }
    ]);
  });

  it("finds each ID once in a file with $localize and an inline template", () => {
    const content = `const before = $localize\`:@@before:Before\`;\n${component('`<h1 i18n="@@app.title">{{ text }}</h1>`')}const after = $localize\`:@@after:After\`;`;

    expect(scan(content).map(({ id, kind }) => [id, kind])).toEqual([
      ["before", "localize"],
      ["app.title", "template"],
      ["after", "localize"]
    ]);
  });

  it("renames the ID in the inline template, not the same text in its description", () => {
    const files = [
      { path: "app.ts", content: component('`<h1 i18n="title@@title">title</h1>`') },
      { path: "messages.de.json", content: '{"translations":{"title":"Titel"}}' }
    ];
    const edits = createRenameEdits(files, "title", "heading");

    expect(files.map((file) => applyTextEdits(file.content, edits.filter((edit) => edit.sourceFile === file.path)))).toEqual([
      component('`<h1 i18n="title@@heading">title</h1>`'),
      '{"translations":{"heading":"Titel"}}'
    ]);
  });

  it.each([
    ["single quotes", `'<h1 i18n="@@a">A</h1>'`],
    ["escaped quotes", String.raw`"<h1 i18n=\"Say \'hi\'@@a\">A</h1>"`],
    ["concatenation", `'<h1>' +\n '<b i18n="@@a">A</b></h1>'`],
    ["interpolation", '`${icons["`"]}<h1 i18n="@@a">A</h1>`']
  ])("supports %s", (_, template) => {
    const content = component(template);
    const entries = scan(content);

    expect(entries.map(({ id }) => id)).toEqual(["a"]);
    expect(content.slice(entries[0]!.range.start.offset, entries[0]!.range.end.offset)).toBe("a");
  });

  it("is not confused by quotes in comments and regular expressions", () => {
    const content = `// don't\nconst quote = /["'\`/]/;\nconst half = 4 / 2;\n${component(`/* it's */ '<h1 i18n="@@a">A</h1>'`)}`;

    expect(scan(content).map(({ id }) => id)).toEqual(["a"]);
  });

  it("ignores comments, unrelated strings and other properties", () => {
    const markup = `'<h1 i18n="@@sample">A</h1>'`;
    const content = [
      `// @Component({ template: ${markup} })`,
      `const sample = ${markup};`,
      `const code = \`@Component({ template: ${markup} })\`;`,
      `const story = { template: ${markup} };`,
      `@Component({ /* template: ${markup} */ host: { template: ${markup} }, template: '', selector: ${markup} }) class A {}`
    ].join("\n");

    expect(scan(content)).toEqual([]);
  });
});

describe("scanJsonTranslationFile", () => {
  it("finds runtime translation keys with locale from the file name", () => {
    expect(
      scanJsonTranslationFile({
        path: "src/locale/messages.de.json",
        content: '{\n  "locale": "de",\n  "translations": {\n    "app.title": "Beispiel"\n  }\n}'
      })
    ).toMatchObject([
      { id: "app.title", kind: "translation", locale: "de", sourceFile: "src/locale/messages.de.json", line: 4 }
    ]);
  });
});

describe("findReferences", () => {
  it("returns all source and translation references for an ID", () => {
    const references = findReferences(
      createCatalog([
        { path: "a.html", content: '<h1 i18n="Title@@home.title">Home</h1>' },
        { path: "b.ts", content: 'const title = $localize`:Title@@home.title:Home`;' },
        { path: "messages.de.json", content: '{ "home.title": "Startseite" }' }
      ]),
      "home.title"
    );

    expect(references.map((entry) => entry.kind)).toEqual(["template", "localize", "translation"]);
  });
});

describe("createRenameEdits", () => {
  it("creates exact replacement edits for supported file types", () => {
    const files = [
      { path: "a.html", content: '<h1 i18n="Title@@home.title">Home</h1>' },
      { path: "b.ts", content: 'const title = $localize`:Title@@home.title:Home`;' },
      { path: "messages.de.json", content: '{ "home.title": "Startseite" }' }
    ];

    const edits = createRenameEdits(files, "home.title", "home.heading");

    expect(edits.map((edit) => edit.sourceFile)).toEqual(["a.html", "b.ts", "messages.de.json"]);
    expect(
      files.map((file) =>
        applyTextEdits(
          file.content,
          edits.filter((edit) => edit.sourceFile === file.path)
        )
      )
    ).toEqual([
      '<h1 i18n="Title@@home.heading">Home</h1>',
      "const title = $localize`:Title@@home.heading:Home`;",
      '{ "home.heading": "Startseite" }'
    ]);
  });
});

describe("createCatalog", () => {
  it("separates source and translation entries", () => {
    const catalog = createCatalog([
      {
        path: "app.component.html",
        content: '<h1 i18n="Title@@home.title">Home</h1>'
      },
      {
        path: "messages.de.json",
        content: '{ "home.title": "Startseite" }'
      }
    ]);

    expect(catalog.sourceEntries).toHaveLength(1);
    expect(catalog.translationEntries).toHaveLength(1);
    expect(catalog.entries).toHaveLength(2);
  });
});

describe("scanFile", () => {
  it("ignores generated output paths", () => {
    expect(
      scanFile({
        path: "dist/app.component.html",
        content: '<h1 i18n="Title@@home.title">Home</h1>'
      })
    ).toEqual([]);
  });
});

describe("findDuplicateIds", () => {
  it("returns duplicated source IDs and ignores translation entries", () => {
    const duplicates = findDuplicateIds(
      createCatalog([
        { path: "a.html", content: '<h1 i18n="Title@@home.title">Home</h1>' },
        { path: "b.ts", content: 'const title = $localize`:Title@@home.title:Home`;' },
        { path: "messages.de.json", content: '{ "home.title": "Startseite" }' }
      ])
    );

    expect([...duplicates.keys()]).toEqual(["home.title"]);
  });
});

describe("compareTranslations", () => {
  it("reports missing and extra translation IDs by locale", () => {
    const coverage = compareTranslations(
      createCatalog([
        { path: "a.html", content: '<h1 i18n="Title@@home.title">Home</h1>' },
        { path: "b.html", content: '<p i18n="Intro@@home.intro">Intro</p>' },
        {
          path: "messages.de.json",
          content: '{ "home.title": "Startseite", "home.extra": "Extra" }'
        }
      ])
    );

    expect(coverage).toEqual([{ locale: "de", missing: ["home.intro"], extra: ["home.extra"] }]);
  });
});

describe("getCatalogDiagnostics", () => {
  it("reports duplicate, missing, and extra catalog issues", () => {
    const diagnostics = getCatalogDiagnostics(createCatalog(createBrokenCatalogFixture()));

    expect(diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "duplicate-source-id", id: "home.title", entry: expect.any(Object) }),
        expect.objectContaining({ kind: "missing-translation", id: "home.intro", locale: "de" }),
        expect.objectContaining({ kind: "extra-translation", id: "home.extra", locale: "de", entry: expect.any(Object) })
      ])
    );
  });

  it("keeps diagnostic locations on entries that can be edited", () => {
    const diagnostics = getCatalogDiagnostics(createCatalog(createBrokenCatalogFixture()));
    const entryDiagnostics = diagnostics.filter((diagnostic) => diagnostic.entry);

    expect(entryDiagnostics).toHaveLength(4);
    expect(
      entryDiagnostics.map((diagnostic) => ({
        kind: diagnostic.kind,
        file: diagnostic.entry?.sourceFile,
        rangeText: diagnostic.entry?.id
      }))
    ).toEqual(
      expect.arrayContaining([
        { kind: "duplicate-source-id", file: "a.html", rangeText: "home.title" },
        { kind: "duplicate-source-id", file: "b.ts", rangeText: "home.title" },
        { kind: "missing-translation", file: "c.html", rangeText: "home.intro" },
        { kind: "extra-translation", file: "messages.de.json", rangeText: "home.extra" }
      ])
    );
  });
});

describe("buildTree", () => {
  it("builds a hierarchy from source IDs", () => {
    const tree = buildTree(
      createCatalog([
        { path: "a.html", content: '<h1 i18n="Title@@settingsDialog.title">Settings</h1>' },
        { path: "a.html", content: '<button i18n="Apply@@settingsDialog.applyButton">Apply</button>' },
        { path: "messages.de.json", content: '{ "settingsDialog.title": "Einstellungen" }' }
      ])
    );

    expect(tree).toMatchObject([
      {
        name: "settingsDialog",
        children: [{ name: "applyButton" }, { name: "title" }]
      }
    ]);
  });
});

describe("isIgnoredWorkspacePath", () => {
  it("identifies ignored workspace output folders", () => {
    expect(isIgnoredWorkspacePath("apps/sample-angular/storybook-static/index.html")).toBe(true);
    expect(isIgnoredWorkspacePath("apps/sample-angular/src/app.component.html")).toBe(false);
  });
});

describe("empty runtime catalogs", () => {
  it("retains catalog locales even when there are no translated entries", () => {
    const catalog = createCatalog([{ path: "view.html", content: '<p i18n="@@hello">Hello</p>' }, { path: "messages.de.json", content: '{"locale":"de","translations":{}}' }]);
    expect(compareTranslations(catalog)).toEqual([{ locale: "de", missing: ["hello"], extra: [] }]);
    expect(getCatalogDiagnostics(catalog)).toContainEqual(expect.objectContaining({ kind: "missing-translation", locale: "de", id: "hello" }));
  });
});

function createBrokenCatalogFixture() {
  return [
    { path: "a.html", content: '<h1 i18n="Title@@home.title">Home</h1>' },
    { path: "b.ts", content: 'const title = $localize`:Title@@home.title:Home`;' },
    { path: "c.html", content: '<p i18n="Intro@@home.intro">Intro</p>' },
    {
      path: "messages.de.json",
      content: '{ "home.title": "Startseite", "home.extra": "Extra" }'
    }
  ];
}
