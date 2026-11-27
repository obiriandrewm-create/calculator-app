/**
 * Exact decimal arithmetic and the calculator state machine.
 *
 * Why not plain JS numbers: 0.1 + 0.2 === 0.30000000000000004, and a calculator
 * that shows that looks broken to anyone who tries it. Money-grade tools solve
 * this with scaled integers, so this module does the same using BigInt:
 * a value is {mantissa: BigInt, scale: number} and means mantissa / 10^scale.
 *
 * Arithmetic is evaluated strictly left to right, like a phone calculator, not
 * with operator precedence. That is a deliberate choice for a keypad UI: what
 * you press is what you see. It is documented in the README so nobody files it
 * as a bug.
 *
 * @module calc
 */

const MAX_SCALE = 12;
const MAX_DIGITS = 20;

/** Thrown for input the calculator cannot represent. */
export class CalculatorError extends Error {}

const pow10 = (n) => 10n ** BigInt(n);

/**
 * Parse a decimal string into a scaled BigInt value.
 * @param {string} text - e.g. "-12.75"
 * @returns {{mantissa: bigint, scale: number}}
 */
export function parse(text) {
  const source = String(text).trim();
  const match = /^([+-]?)(\d*)(?:\.(\d*))?$/.exec(source);
  const [, sign, whole = "", fraction = ""] = match ?? [];
  if (!match || (whole === "" && fraction === "")) {
    throw new CalculatorError(`Not a decimal number: ${JSON.stringify(source)}`);
  }
  const signed = sign === "-" ? -1n : 1n;
  return {
    mantissa: signed * BigInt(`${whole || "0"}${fraction}`),
    scale: fraction.length,
  };
}

/** @param {{mantissa: bigint, scale: number}} value */
export function format({ mantissa, scale }) {
  const negative = mantissa < 0n;
  let digits = (negative ? -mantissa : mantissa).toString();

  if (scale > 0) {
    digits = digits.padStart(scale + 1, "0");
    const cut = digits.length - scale;
    digits = `${digits.slice(0, cut)}.${digits.slice(cut)}`.replace(/\.?0+$/, "");
  }
  if (digits === "" || digits === ".") digits = "0";
  return `${negative && digits !== "0" ? "-" : ""}${digits}`;
}

/** Put both values on the same scale. */
function align(a, b) {
  const scale = Math.max(a.scale, b.scale);
  return {
    scale,
    a: a.mantissa * pow10(scale - a.scale),
    b: b.mantissa * pow10(scale - b.scale),
  };
}

export function add(a, b) {
  const { scale, a: x, b: y } = align(a, b);
  return { mantissa: x + y, scale };
}

export function subtract(a, b) {
  const { scale, a: x, b: y } = align(a, b);
  return { mantissa: x - y, scale };
}

export function multiply(a, b) {
  return { mantissa: a.mantissa * b.mantissa, scale: a.scale + b.scale };
}

/** Divide with round-half-away-from-zero, capped at MAX_SCALE decimals. */
export function divide(a, b) {
  if (b.mantissa === 0n) throw new CalculatorError("Cannot divide by zero");

  const scale = MAX_SCALE;
  const numerator = a.mantissa * pow10(scale + b.scale);
  const denominator = b.mantissa * pow10(a.scale);

  let quotient = numerator / denominator;
  const remainder = numerator % denominator;
  if (2n * (remainder < 0n ? -remainder : remainder) >= (denominator < 0n ? -denominator : denominator)) {
    quotient += numerator < 0n === denominator < 0n ? 1n : -1n;
  }
  return { mantissa: quotient, scale };
}

/** Digit count of the integer part, used for overflow detection. */
function magnitude(value) {
  const digits = format(value).replace(/[-.]/g, "").replace(/^0+/, "");
  return digits.length;
}

function check(value) {
  if (magnitude(value) > MAX_DIGITS) {
    throw new CalculatorError("Result too large");
  }
  return value;
}

const OPERATORS = new Set(["+", "-", "*", "/"]);
const SYMBOL = { "+": "+", "-": "−", "*": "×", "/": "÷" };

/**
 * A keypad calculator.
 *
 * The engine is pure: it does not touch the DOM, which is what makes it
 * testable without a browser. `press()` is the only mutator.
 */
export class Calculator {
  constructor() {
    this.clear();
  }

  /** Reset to the initial state. */
  clear() {
    /** @type {string|null} digits currently being typed */
    this.entry = null;
    /** @type {{mantissa: bigint, scale: number}|null} */
    this.accumulator = null;
    /** @type {string|null} */
    this.operator = null;
    /** @type {string|null} */
    this.errorMessage = null;
    /** @type {string} */
    this.history = "";
    /** @type {number} */
    this.lastOperand = 0;
    /** @type {string|null} */
    this.repeatOperator = null;
  }

  /** Current display text. */
  get display() {
    if (this.errorMessage) return this.errorMessage;
    if (this.entry !== null) return this.entry;
    if (this.accumulator) return format(check(this.accumulator));
    return "0";
  }

  /** Expression line shown above the display, e.g. "12 × ". */
  get expression() {
    if (this.errorMessage) return "";
    const parts = [this.history];
    if (this.operator) parts.push(SYMBOL[this.operator]);
    return parts.filter(Boolean).join(" ").trim();
  }

  /**
   * Feed one key.
   * @param {string} key - "0"-"9", ".", "+", "-", "*", "/", "=", "clear",
   *   "back", "percent", "sign"
   */
  press(key) {
    if (this.errorMessage && key !== "clear") {
      // A real keypad needs an explicit clear after an error, otherwise the
      // next digit silently builds on a value the user never saw.
      return;
    }

    if (/^\d$/.test(key)) return this.#digit(key);
    if (key === ".") return this.#point();
    if (OPERATORS.has(key)) return this.#operator(key);
    if (key === "=") return this.#equals();
    if (key === "clear") return this.clear();
    if (key === "back") return this.#backspace();
    if (key === "percent") return this.#percent();
    if (key === "sign") return this.#toggleSign();

    throw new CalculatorError(`Unknown key: ${JSON.stringify(key)}`);
  }

  #fail(message) {
    this.errorMessage = message;
    this.entry = null;
    this.operator = null;
    this.accumulator = null;
  }

  #value() {
    return parse(this.entry ?? format(this.accumulator ?? parse("0")));
  }

  #digit(digit) {
    if (this.entry === null) {
      this.entry = digit === "0" ? "0" : digit;
      this.repeatOperator = null;
      return;
    }
    if (this.entry === "0") {
      this.entry = digit;
      return;
    }
    if (this.entry.replace(/[-.]/g, "").length >= MAX_DIGITS) return;
    this.entry += digit;
  }

  #point() {
    if (this.entry === null) {
      this.entry = "0.";
      this.repeatOperator = null;
      return;
    }
    if (!this.entry.includes(".")) this.entry += ".";
  }

  #operator(operator) {
    // Pressing two operators in a row just changes which one is pending.
    if (this.entry === null && this.accumulator === null) return;
    if (this.entry === null && this.operator !== null) {
      this.operator = operator;
      return;
    }

    const value = this.#value();
    if (this.accumulator === null) {
      this.accumulator = value;
    } else {
      const result = this.#apply(this.accumulator, value, this.operator);
      if (result === null) return;
      this.accumulator = result;
    }

    this.history = format(this.accumulator);
    this.operator = operator;
    this.entry = null;
    this.repeatOperator = null;
  }

  #equals() {
    const pending = this.operator;
    const value = this.entry === null ? this.accumulator : this.#value();

    // "=" with nothing pending repeats the last operation, like a desktop
    // calculator: 2 + 3 = = gives 8.
    if (pending === null) {
      if (this.repeatOperator === null || this.accumulator === null) return;
      const result = this.#apply(this.accumulator, parse(String(this.lastOperand)), this.repeatOperator);
      if (result === null) return;
      this.accumulator = result;
      this.entry = null;
      this.history = format(result);
      return;
    }

    if (value === null || this.accumulator === null) return;
    const result = this.#apply(this.accumulator, value, pending);
    if (result === null) return;

    this.lastOperand = Number(format(value));
    this.repeatOperator = pending;
    this.history = `${format(this.accumulator)} ${SYMBOL[pending]} ${format(value)} =`;
    this.accumulator = result;
    this.entry = null;
    this.operator = null;
  }

  /** Apply one operation, converting errors into display state. */
  #apply(left, right, operator) {
    try {
      if (operator === "+") return check(add(left, right));
      if (operator === "-") return check(subtract(left, right));
      if (operator === "*") return check(multiply(left, right));
      if (operator === "/") return check(divide(left, right));
      return left;
    } catch (error) {
      if (error instanceof CalculatorError) {
        this.#fail(error.message);
        return null;
      }
      throw error;
    }
  }

  #backspace() {
    if (this.entry === null) return;
    this.entry = this.entry.slice(0, -1);
    if (this.entry === "" || this.entry === "-") this.entry = null;
  }

  /**
   * Percent is context aware, matching what people expect from a keypad:
   * "200 + 10 %" is 200 + 10% *of 200*, while "200 × 10 %" is 200 × 0.10.
   */
  #percent() {
    if (this.entry === null) return;
    const value = this.#value();

    if ((this.operator === "+" || this.operator === "-") && this.accumulator) {
      const base = this.accumulator.mantissa * value.mantissa;
      const shifted = divide({ mantissa: base, scale: this.accumulator.scale + value.scale }, parse("100"));
      this.entry = format(check(shifted));
      return;
    }

    this.entry = format(check(divide(value, parse("100"))));
  }

  #toggleSign() {
    if (this.entry !== null) {
      this.entry = this.entry.startsWith("-") ? this.entry.slice(1) : `-${this.entry}`;
      return;
    }
    if (this.accumulator) {
      this.accumulator = { mantissa: -this.accumulator.mantissa, scale: this.accumulator.scale };
    }
  }
}

export const keymap = {
  0: "0", 1: "1", 2: "2", 3: "3", 4: "4", 5: "5", 6: "6", 7: "7", 8: "8", 9: "9",
  ".": ".", ",": ".",
  "+": "+", "-": "-", "*": "*", "/": "/",
  x: "*", X: "*",
  Enter: "=", "=": "=",
  Escape: "clear", Delete: "clear", c: "clear", C: "clear",
  Backspace: "back",
  "%": "percent",
  n: "sign", N: "sign",
};
