import assert from "node:assert/strict";
import { test } from "node:test";
import {
  interpretMarkdown,
  markdownInlineText,
  markdownTokenSpans,
} from "../operations/lib/rendered-markdown.mjs";
import { runtimeDirectory } from "../scripts/babysit-runtime.mjs";
import { lexer } from "../vendor/marked/marked.esm.js";
import { parseFragment } from "../vendor/parse5/parse5.esm.js";

function shape(blocks) {
  return blocks.map((block) => ({
    tag: block.tag,
    text: block.text,
    links: block.links.map((link) => link.target),
    blocks: shape(block.blocks),
  }));
}

function section(document, name) {
  return document.headings.find((heading) => heading.folded === name).body;
}

test("each heading section exposes its ordered top-level blocks", () => {
  const document = interpretMarkdown(`# Harbor

## Usage

Read [the guide](guide.md) first.

- [Queues](queues.md)
- Topics

<div align="center"><p><a href="status.md">Status</a></p></div>

### Details

## License
`);
  const usage = section(document, "usage");

  assert.deepEqual(shape(usage.blocks), [
    {
      tag: "p",
      text: "Read the guide first.",
      links: ["guide.md"],
      blocks: [],
    },
    {
      tag: "ul",
      text: "Queues\nTopics",
      links: ["queues.md"],
      blocks: [
        { tag: "li", text: "Queues", links: ["queues.md"], blocks: [] },
        { tag: "li", text: "Topics", links: [], blocks: [] },
      ],
    },
    {
      tag: "div",
      text: "Status",
      links: ["status.md"],
      blocks: [{ tag: "p", text: "Status", links: ["status.md"], blocks: [] }],
    },
    { tag: "h3", text: "Details", links: [], blocks: [] },
  ]);
  assert.equal(
    usage.blocks[0].links[0],
    usage.elements.find((element) => element.target === "guide.md"),
    "block links are the section elements themselves",
  );
  assert.deepEqual(section(document, "license").blocks, []);
});

test("the document exposes its ordered top-level blocks, headings included", () => {
  const document = interpretMarkdown(`<!-- A comment. -->

# [Harbor](README.md)

Harbor routes [messages](usage/messages.md).

<p hidden>Hidden</p>

## Usage

- [Queues](queues.md): durable queues.
`);

  assert.deepEqual(shape(document.blocks), [
    { tag: "h1", text: "Harbor", links: [], blocks: [] },
    {
      tag: "p",
      text: "Harbor routes messages.",
      links: ["usage/messages.md"],
      blocks: [],
    },
    { tag: "h2", text: "Usage", links: [], blocks: [] },
    {
      tag: "ul",
      text: "Queues: durable queues.",
      links: ["queues.md"],
      blocks: [
        {
          tag: "li",
          text: "Queues: durable queues.",
          links: ["queues.md"],
          blocks: [],
        },
      ],
    },
  ]);
  assert.deepEqual(
    interpretMarkdown("<!-- Nothing rendered. -->\n").blocks,
    [],
  );
});

test("section blocks hold only the section content of a block they share", () => {
  const document = interpretMarkdown(`<div>

## Contributing

[Guide](CONTRIBUTING.md)

## License

[MIT License](LICENSE)

</div>
`);

  assert.deepEqual(shape(section(document, "contributing").blocks), [
    {
      tag: "div",
      text: "Guide",
      links: ["CONTRIBUTING.md"],
      blocks: [
        { tag: "p", text: "Guide", links: ["CONTRIBUTING.md"], blocks: [] },
      ],
    },
  ]);
  assert.deepEqual(shape(section(document, "license").blocks), [
    {
      tag: "div",
      text: "MIT License",
      links: ["LICENSE"],
      blocks: [
        { tag: "p", text: "MIT License", links: ["LICENSE"], blocks: [] },
      ],
    },
  ]);
});

test("section blocks omit hidden and empty blocks and heading-owned links", () => {
  const document = interpretMarkdown(`## Contributing

<p hidden>Hidden</p>

<div></div>

[Guide](CONTRIBUTING.md) <a href="#license">

## License

</a>

[MIT License](LICENSE)
`);

  assert.deepEqual(shape(section(document, "contributing").blocks), [
    { tag: "p", text: "Guide", links: ["CONTRIBUTING.md"], blocks: [] },
  ]);
});

test("section blocks include a non-div block the section shares with its heading", () => {
  const document = interpretMarkdown(
    "> ## Summary\n>\n> Quoted [link](a.md).\n",
  );

  assert.deepEqual(shape(section(document, "summary").blocks), [
    {
      tag: "blockquote",
      text: "Quoted link.",
      links: ["a.md"],
      blocks: [{ tag: "p", text: "Quoted link.", links: ["a.md"], blocks: [] }],
    },
  ]);
});

test("exports the Markdown token-span and inline-text helpers", () => {
  const markdown = "# Title\n\nSome **bold `code`** <b>html</b>.\n";
  const spans = markdownTokenSpans(markdown, lexer(markdown));

  assert.deepEqual(
    spans.map(({ token, index }) => [token.type, index]),
    [
      ["heading", 0],
      ["space", 7],
      ["paragraph", 9],
    ],
  );
  assert.equal(
    markdownInlineText(spans[2].token.tokens),
    "Some bold code html.",
  );
  assert.deepEqual(
    markdownTokenSpans(markdown.replace(/\n/g, "\r\n")).map(
      ({ index }) => index,
    ),
    [0, 7, 9],
    "indexes refer to the Markdown with normalized line endings",
  );
  assert.throws(
    () => markdownTokenSpans("abc", [{ raw: "xyz" }]),
    /Could not locate parsed Markdown token after offset 0/,
  );
});

test("trailing empty list items keep their source offsets and render normally", () => {
  /** @type {[string, number[]][]} */
  const examples = [
    ["Hello.\n\n- ", [0, 6, 8]],
    ["- a\n- ", [0]],
    ["- a\n  - ", [0]],
    ["- a\r\n- ", [0]],
    ["* ", [0]],
    ["+ ", [0]],
    ["1. ", [0]],
    ["1) ", [0]],
    ["- [ ] ", [0]],
    ["- [x] ", [0]],
    ["- a\n  -\t", [0]],
  ];
  for (const [markdown, indexes] of examples) {
    const tokens = lexer(markdown);
    const spans = markdownTokenSpans(markdown, tokens);
    assert.deepEqual(
      spans.map(({ token }) => token),
      [...tokens],
      markdown,
    );
    assert.deepEqual(
      spans.map(({ index }) => index),
      indexes,
      markdown,
    );
    assert.equal(spans.at(-1).token.type, "list", markdown);

    const actual = interpretMarkdown(markdown);
    const expected = interpretMarkdown(`${markdown}\n`);
    assert.deepEqual(
      actual.content.elements,
      expected.content.elements,
      markdown,
    );
    assert.equal(
      actual.content.hasContent,
      expected.content.hasContent,
      markdown,
    );
    assert.deepEqual(actual.content.text(), expected.content.text(), markdown);
    assert.deepEqual(actual.blocks, expected.blocks, markdown);
  }
});

test("blocks and linked images expose centering without changing title policy", () => {
  const document = interpretMarkdown(`<div align="CENTER">
<h1>Harbor</h1><p>A delivery service for operators.</p>
<a href="https://nodejs.org/"><img src="node.svg" alt="Node.js 24"></a>
</div>
<p align="center"><a href="https://example.com/"><img src="runtime.svg"></a></p>
<p><img align="center" src="own.svg"><img data-align="center" src="data.svg"></p>
<div align="centerpiece"><img src="left.svg"></div>
<!-- <div align="center"> --><p>Left aligned.</p><!-- </div> -->
<div hidden align="center"><p>Hidden.</p><img src="hidden.svg"></div>
<p align="center"><h1>Uncentered title</h1></p>
`);
  const [
    wrapper,
    centeredParagraph,
    plainParagraph,
    falseCenter,
    leftParagraph,
  ] = document.blocks;
  assert.equal(wrapper.centered, true);
  assert.equal(wrapper.blocks[1].centered, true);
  assert.equal(centeredParagraph.centered, true);
  assert.equal(plainParagraph.centered, false);
  assert.equal(falseCenter.centered, false);
  assert.equal(leftParagraph.centered, false);
  assert.deepEqual(
    document.content.elements
      .flatMap((element) =>
        element.type === "link" ? element.elements : [element],
      )
      .filter((element) => element.type === "image")
      .map((image) => [image.target, image.centered]),
    [
      ["node.svg", true],
      ["runtime.svg", true],
      ["own.svg", false],
      ["data.svg", false],
      ["left.svg", false],
    ],
  );
  assert.equal(wrapper.elements[1], wrapper.blocks[1].elements[0]);
  assert.deepEqual(
    document.headings.map((heading) => heading.centered),
    [true, false],
  );
});

test("image and picture centering comes from rendered containers", () => {
  for (const image of [
    '<img align="CeNtEr" src="harbor.svg">',
    '<picture align="CENTER"><source srcset="dark.svg"><img src="harbor.svg"></picture>',
    '<picture><source srcset="dark.svg"><img align="center" src="harbor.svg"></picture>',
  ]) {
    for (const container of [null, "p", "div"]) {
      const markup = container
        ? `<${container} align="CeNtEr">${image}</${container}>`
        : image;
      const elements = interpretMarkdown(markup).content.elements;
      assert.deepEqual(
        elements.map((element) => [
          element.tag ?? element.type,
          element.centered,
        ]),
        image.startsWith("<picture")
          ? [
              ["picture", container !== null],
              ["image", container !== null],
            ]
          : [["image", container !== null]],
        markup,
      );
    }
  }
});

test("heading targets retain rendered children and centering without entering section bodies", () => {
  const document = interpretMarkdown(`<div align="center">
<h2><img src="plain.svg" alt=""></h2>
<h2><a href="https://example.com"><img src="linked.svg" alt=""></a></h2>
<h1><a href="home.md">Harbor</a></h1>
<p>A delivery service for operators.</p>
</div>
<h2><a href="https://example.com"><img align="CENTER" src="own.svg" alt=""></a></h2>

## [License](license-info.md)

[MIT License](LICENSE)
`);
  const images = document.content.elements.filter(
    (element) => element.type === "image",
  );
  assert.deepEqual(
    images.map((image) => [image.target, image.centered, image.insideHeading]),
    [
      ["plain.svg", true, true],
      ["linked.svg", true, true],
      ["own.svg", false, true],
    ],
  );
  const link = document.content.elements.find(
    (element) => element.target === "https://example.com",
  );
  assert.equal(link.elements[0], images[1]);
  assert.deepEqual(
    document.headings.map((heading) => heading.name),
    ["Harbor", "License"],
  );
  assert.deepEqual(
    section(document, "license").elements.map((element) => element.target),
    ["LICENSE"],
  );
});

test("unpaired surrogates stay text instead of crashing the parser", async () => {
  const shipped = `../${runtimeDirectory}/vendor/parse5/parse5.esm.mjs`;
  const { parseFragment: parseShipped } = await import(shipped);
  for (const text of [
    "\udc00\udc00",
    "\udc00\udfff\udc00",
    "a\udc00\udc00\ud83d\ude00",
    "\udc00",
    "\ud800",
    "\u{1f600}",
  ]) {
    for (const parse of [parseFragment, parseShipped])
      assert.equal(parse(text).childNodes[0].value, text);
    for (const markdown of [text, `<div>${text}</div>`])
      assert.equal(interpretMarkdown(markdown).blocks[0].text, text);
  }
});
