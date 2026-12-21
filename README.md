# Exact Calculator

A dependency-free calculator that computes in **exact decimal arithmetic**, so `0.1 + 0.2` is `0.3`.

Most keypad demos use IEEE-754 floats and show `0.30000000000000004`. This one does the arithmetic in scaled integers with `BigInt`, the way money is handled in production systems, then formats the result for display. No framework, no build step, no runtime dependencies — three files and a test suite.

## Run it locally

```bash
npm start          # http://localhost:4173
npm test           # 15 tests, node:test, no install required
```

`npm start` is a 40-line static server (`scripts/serve.js`, standard library only). Opening `index.html` directly from disk will not work: browsers block ES modules over `file://`, so you get a CORS error that looks like a broken app. A banner will appear if you open the page from `file://`.


`npm start` is a 40-line static server (`scripts/serve.js`, standard library only). Opening `index.html` directly from disk will not work: browsers block ES modules over `file://`, so you get a CORS error that looks like a broken app.

Node 20+ is required (`node --test`, `import.meta.dirname`).

## What it does

- `0.1 + 0.2` → `0.3`, not `0.30000000000000004`
- Divide by zero → a named error, and further digits are ignored until you press `AC`
  - silently continuing from a value the user never saw is how people trust a wrong number
- Results too large to represent → `Result too large`, not `Infinity`
- `200 + 10 %` → `220` (percent is context aware); `200 × 10 %` → `20`
- `=` pressed twice repeats the last operation, like a desktop calculator
- Full keyboard support, `aria-live` on the display, 44px minimum key targets

## Deliberate choices

**Operations evaluate left to right, with no operator precedence.** `2 + 3 × 4` is `20`, not `14`. That is what a phone keypad does and what the button sequence implies; anything else surprises people mid-calculation. It is tested, so it is a decision rather than an oversight.

**A pending operator is highlighted**, and a keypress only ever changes one thing. Pressing `+` twice replaces the operator instead of stacking it.

**The engine has no DOM access.** `src/calc.js` is a pure module, which is why the whole thing is testable with `node --test` and no browser harness.

## Layout

```
index.html               markup only
assets/tokens.css        design tokens — the shared file, identical in the cafe-finder repo
assets/app.css           layout and components, consumes tokens only
src/calc.js              decimal primitives + Calculator state machine (no DOM)
src/ui.js                DOM binding: rendering, keyboard, pressed states
scripts/serve.js         zero-dependency static server
test/calc.test.js        15 tests covering arithmetic, rounding, errors, key sequences
.github/workflows/ci.yml the same tests, on every push
```

## State model

The whole calculator is one object with seven fields. `press(key)` is the only mutator.

| Field | Type | Meaning |
|---|---|---|
| `entry` | `string \| null` | digits being typed, kept as text so `1.20` stays `1.20` while typing |
| `accumulator` | `{mantissa: BigInt, scale: number} \| null` | committed value; means `mantissa / 10^scale` |
| `operator` | `"+" \| "-" \| "*" \| "/" \| null` | pending operation |
| `errorMessage` | `string \| null` | non-null blocks input until `clear` |
| `history` | `string` | the expression line above the display |
| `lastOperand` | `number` | for repeated `=` |
| `repeatOperator` | `string \| null` | for repeated `=` |

Limits: 12 decimal places (`MAX_SCALE`), 20 significant integer digits (`MAX_DIGITS`).

## License

MIT — see [LICENSE](LICENSE).

[![Vercel Deployment](https://vercel.com/api/v1/badge?project=exact-calculator&repo=obiriandrewm-create/calculator-app)](https://vercel.com/obiriandrewm-create/calculator-app)
