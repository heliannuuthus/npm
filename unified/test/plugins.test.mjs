import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkDirective from "remark-directive";
import remarkRehype from "remark-rehype";
import rehypeSlug from "rehype-slug";
import rehypeStringify from "rehype-stringify";
import {
  directiveHandlers,
  remarkDirectives,
} from "@heliannuuthus/unified";
import { remarkMdxImports, stripFrontmatter } from "@heliannuuthus/unified/remark-mdx-imports";
import { remarkCodeImport } from "@heliannuuthus/unified/remark-code-import";
import { rehypeToc } from "@heliannuuthus/unified/rehype-toc";

function createMemoryResolver(files, { asyncMode = false } = {}) {
  return (specifier, fromSource) => {
    const baseDir = fromSource ? path.posix.dirname(fromSource) : "/";
    const resolvedPath = specifier.startsWith("/")
      ? path.posix.normalize(specifier)
      : path.posix.normalize(path.posix.join(baseDir, specifier));
    const content = files[resolvedPath];
    const result = content === undefined ? undefined : { path: resolvedPath, content };
    return asyncMode ? Promise.resolve(result) : result;
  };
}

function createPipeline({ source, resolveFile, stripTruncate, resolveTerm } = {}) {
  return unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMath)
    .use(remarkDirective)
    .use(remarkMdxImports, { source, resolveFile, stripTruncate })
    .use(remarkCodeImport, { source, resolveFile })
    .use(remarkDirectives({ source, resolveTerm }))
    .use(remarkRehype, { allowDangerousHtml: true, handlers: directiveHandlers })
    .use(rehypeSlug)
    .use(rehypeToc)
    .use(rehypeStringify, { allowDangerousHtml: true });
}

describe("remark-mdx-imports", () => {
  it("expands multi-level nested partials with sync and async resolvers and strips frontmatter", async () => {
    const files = {
      "/posts/_partials/outer.mdx": [
        "---",
        "title: Outer Partial",
        "---",
        "",
        'import Inner from "./nested/inner.mdx";',
        "",
        "## Outer Section",
        "",
        "<Inner />",
      ].join("\n"),
      "/posts/_partials/nested/inner.mdx": [
        "---",
        "draft: true",
        "---",
        "",
        "### Inner Section",
        "",
        "Hello from nested partial.",
      ].join("\n"),
    };

    const doc = [
      'import Legacy from "@components/Legacy";',
      'import Outer from "./_partials/outer.mdx";',
      "",
      "Intro paragraph.",
      "",
      "<!-- truncate -->",
      "",
      "<Outer />",
      "",
      "```ts",
      'import keepMe from "./not-a-partial.mdx";',
      "```",
    ].join("\n");

    for (const asyncMode of [false, true]) {
      const vfile = await createPipeline({
        source: "/posts/index.mdx",
        resolveFile: createMemoryResolver(files, { asyncMode }),
      }).process(doc);

      const html = String(vfile);
      assert.doesNotMatch(html, /Intro paragraph/);
      assert.doesNotMatch(html, /Legacy/);
      assert.doesNotMatch(html, /Outer Partial/);
      assert.match(html, /<h2 id="outer-section">Outer Section<\/h2>/);
      assert.match(html, /<h3 id="inner-section">Inner Section<\/h3>/);
      assert.match(html, /Hello from nested partial\./);
      assert.match(html, /import keepMe from/);
      assert.deepEqual(vfile.data.toc, [
        {
          depth: 2,
          text: "Outer Section",
          id: "outer-section",
          children: [
            {
              depth: 3,
              text: "Inner Section",
              id: "inner-section",
              children: [],
            },
          ],
        },
      ]);
    }
  });

  it("handles merged HTML and inline truncate comments and respects stripTruncate: false", async () => {
    const mergedHtmlDoc = [
      "Excerpt text",
      "",
      "<!-- truncate -->",
      '<div class="after">Keep me</div>',
    ].join("\n");

    const mergedOut = String(
      await createPipeline({ source: "/posts/a.mdx" }).process(mergedHtmlDoc)
    );
    assert.doesNotMatch(mergedOut, /Excerpt text/);
    assert.match(mergedOut, /<div class="after">Keep me<\/div>/);

    const inlineTruncateDoc = "Excerpt <!-- truncate -->\nVisible tail";
    const inlineOut = String(
      await createPipeline({ source: "/posts/b.mdx" }).process(inlineTruncateDoc)
    );
    assert.doesNotMatch(inlineOut, /Excerpt/);
    assert.match(inlineOut, /Visible tail/);

    const keepTruncateOut = String(
      await createPipeline({ source: "/posts/c.mdx", stripTruncate: false }).process(mergedHtmlDoc)
    );
    assert.match(keepTruncateOut, /Excerpt text/);
    assert.match(keepTruncateOut, /Keep me/);
  });

  it("detects circular partial imports", async () => {
    const files = {
      "/posts/a.mdx": 'import B from "./b.mdx";\n\n<B />\n',
      "/posts/b.mdx": 'import A from "./a.mdx";\n\n<A />\n',
    };

    await assert.rejects(
      () =>
        createPipeline({
          source: "/posts/a.mdx",
          resolveFile: createMemoryResolver(files),
        }).process(files["/posts/a.mdx"]),
      /Circular Markdown import/
    );
  });

  it("throws a clear error when run without a unified parser", () => {
    const plugin = remarkMdxImports.call(undefined, {
      resolveFile: createMemoryResolver({
        "/a.mdx": "hello",
      }),
    });

    assert.throws(
      () =>
        plugin(
          {
            type: "root",
            children: [
              { type: "paragraph", children: [{ type: "text", value: 'import A from "./a.mdx";' }] },
              { type: "html", value: "<A />" },
            ],
          },
          { value: 'import A from "./a.mdx";\n\n<A />' }
        ),
      /requires a unified processor with a parser/
    );
  });

  it("stripFrontmatter preserves horizontal rules that are not YAML frontmatter", () => {
    assert.equal(stripFrontmatter("---\ntitle: hi\n---\nBody"), "Body");
    assert.equal(stripFrontmatter("---\nNot valid yaml without colon\n---\nBody"), "---\nNot valid yaml without colon\n---\nBody");
  });
});

describe("remark-code-import", () => {
  it("loads external code files, slices ranges with dedent, infers lang, and updates showLineNumbers", async () => {
    const files = {
      "/posts/_codes/Demo.java": [
        "public class Demo {",
        "    public static void main(String[] args) {",
        '        System.out.println("hello");',
        "    }",
        "}",
        "",
      ].join("\n"),
      "/posts/_codes/service.proto": 'syntax = "proto3";\nmessage Ping {}\n',
      "/posts/_codes/Dockerfile": "FROM node:24-alpine\n",
    };

    const md = [
      '``` file="./_codes/Demo.java#L2-L4" title="Demo.java" showLineNumbers',
      "```",
      "",
      "``` file=./_codes/service.proto",
      "```",
      "",
      "``` file=./_codes/Dockerfile",
      "```",
    ].join("\n");

    const processor = unified()
      .use(remarkParse)
      .use(remarkCodeImport, {
        source: "/posts/article.mdx",
        resolveFile: createMemoryResolver(files),
      });

    const tree = await processor.run(processor.parse(md));
    const codeNodes = tree.children.filter((n) => n.type === "code");
    assert.equal(codeNodes.length, 3);

    assert.equal(codeNodes[0].lang, "java");
    assert.equal(codeNodes[0].meta, 'title="Demo.java" showLineNumbers{2}');
    assert.equal(
      codeNodes[0].value,
      ['public static void main(String[] args) {', '    System.out.println("hello");', "}"].join(
        "\n"
      )
    );

    assert.equal(codeNodes[1].lang, "protobuf");
    assert.equal(codeNodes[1].meta, null);
    assert.equal(codeNodes[1].value, 'syntax = "proto3";\nmessage Ping {}');

    assert.equal(codeNodes[2].lang, "dockerfile");
    assert.equal(codeNodes[2].value, "FROM node:24-alpine");
  });

  it("preserves explicit showLineNumbers{N} and guards invalid reverse line ranges", async () => {
    const files = {
      "/posts/sample.ts": "line1\nline2\nline3\n",
    };

    const md = [
      "```ts file=./sample.ts#L2-L3 showLineNumbers{42}",
      "```",
      "",
      "```ts file=./sample.ts#L3-L1",
      "fallback",
      "```",
    ].join("\n");

    const warnings = [];
    const origWarn = console.warn;
    console.warn = (...args) => warnings.push(args.join(" "));
    try {
      const processor = unified()
        .use(remarkParse)
        .use(remarkCodeImport, {
          source: "/posts/index.mdx",
          resolveFile: createMemoryResolver(files),
        });

      const tree = await processor.run(processor.parse(md));
      const codeNodes = tree.children.filter((n) => n.type === "code");
      assert.equal(codeNodes[0].meta, "showLineNumbers{42}");
      assert.equal(codeNodes[0].value, "line2\nline3");

      assert.equal(codeNodes[1].value, "fallback");
      assert.ok(warnings.some((w) => w.includes("invalid line range")));
    } finally {
      console.warn = origWarn;
    }
  });

  it("resolves code imports relative to nested MDX partials via node.data.source", async () => {
    const files = {
      "/posts/_partials/sub/snippet.mdx": [
        "```java file=./Example.java#L2",
        "```",
      ].join("\n"),
      "/posts/_partials/sub/Example.java": "class A {\n  int x = 1;\n}\n",
    };

    const doc = [
      'import Snippet from "./_partials/sub/snippet.mdx";',
      "",
      "<Snippet />",
    ].join("\n");

    const html = String(
      await createPipeline({
        source: "/posts/index.mdx",
        resolveFile: createMemoryResolver(files, { asyncMode: true }),
      }).process(doc)
    );

    assert.match(html, /language-java/);
    assert.match(html, /int x = 1;/);
  });
});

describe("remarkDirectives preset, directiveHandlers, and rehype-toc", () => {
  it("renders directives, supports tabs title fallback, and collects terms and TOC", async () => {
    const doc = [
      "## Overview",
      "",
      ":::tip[Heads up]",
      "Read about :term[OAuth]{slug=oauth2}.",
      ":::",
      "",
      "::::tabs",
      ':::tab{title="pnpm"}',
      "pnpm install",
      ":::",
      "::::",
    ].join("\n");

    const vfile = await createPipeline({
      source: "/posts/guide.mdx",
      resolveTerm: (slug) =>
        slug === "oauth2" ? { title: "OAuth 2.0", definition: "Authorization framework" } : undefined,
    }).process(doc);

    const html = String(vfile);
    assert.match(html, /data-admonition="tip"/);
    assert.match(html, /data-island="TermPreview"/);
    assert.match(html, /data-slug="oauth2"/);
    assert.match(html, /data-tab="pnpm"/);
    assert.deepEqual(vfile.data.terms, ["oauth2"]);
    assert.deepEqual(vfile.data.toc, [
      { depth: 2, text: "Overview", id: "overview", children: [] },
    ]);
  });

  it("supports custom minDepth/maxDepth options in rehypeToc", async () => {
    const vfile = await unified()
      .use(remarkParse)
      .use(remarkRehype)
      .use(rehypeSlug)
      .use(rehypeToc, { minDepth: 1, maxDepth: 2 })
      .use(rehypeStringify)
      .process("# Title\n\n## Section\n\n### Ignored\n");

    assert.deepEqual(vfile.data.toc, [
      {
        depth: 1,
        text: "Title",
        id: "title",
        children: [{ depth: 2, text: "Section", id: "section", children: [] }],
      },
    ]);
  });
});
