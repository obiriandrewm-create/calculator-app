import test from "node:test";
import assert from "node:assert/strict";

import { Calculator, CalculatorError, add, divide, format, multiply, parse, subtract } from "../src/calc.js";

/** Drive the calculator with a list of keys and return the display. */
function press(keys, calc = new Calculator()) {
  for (const key of keys) calc.press(key);
  return calc.display;
}

const type = (text) => [...text];

test("decimal arithmetic is exact, not floating point", () => {
  assert.equal(press([..."0.1"]), "0.1");
  assert.equal(press(["0", ".", "1", "+", "0", ".", "2", "="]), "0.3");
  assert.equal(press(["1", ".", "1", "*", "3", "="]), "3.3");
  assert.equal(press(["0", ".", "3", "-", "0", ".", "1", "="]), "0.2");
});

test("division rounds half away from zero at 12 decimals", () => {
  assert.equal(press(["1", "/", "3", "="]), "0.333333333333");
  assert.equal(press(["2", "/", "3", "="]), "0.666666666667");
  assert.equal(press(["1", "/", "8", "="]), "0.125");
});

test("a long multiplication keeps its trailing precision", () => {
  assert.equal(press([..."1.005", "*", "1", "0", "0", "="]), "100.5");
});

test("dividing by zero shows an error and requires a clear", () => {
  const calc = new Calculator();
  for (const key of ["5", "/", "0", "="]) calc.press(key);
  assert.equal(calc.display, "Cannot divide by zero");

  // Digits are ignored while the error is showing, so a keypress cannot quietly
  // build on a value the user never saw.
  calc.press("7");
  assert.equal(calc.display, "Cannot divide by zero");

  calc.press("clear");
  assert.equal(calc.display, "0");
  assert.equal(press(["9"], calc), "9");
});

test("overflow is reported instead of printing Infinity", () => {
  const calc = new Calculator();
  for (const key of [..."9999999999999999", "*", ..."9999999999999999", "="]) calc.press(key);
  assert.equal(calc.display, "Result too large");
});

test("operations evaluate left to right, like a phone keypad", () => {
  // 2 + 3 * 4 is 20 here, not 14: no operator precedence by design.
  assert.equal(press(["2", "+", "3", "*", "4", "="]), "20");
  assert.equal(press(["1", "0", "-", "2", "-", "3", "="]), "5");
});

test("percent is context aware", () => {
  // 10% of 200 added to 200
  assert.equal(press(["2", "0", "0", "+", "1", "0", "percent", "="]), "220");
  // 10% of 200 subtracted
  assert.equal(press(["2", "0", "0", "-", "1", "0", "percent", "="]), "180");
  // multiplication takes a plain 0.10
  assert.equal(press(["2", "0", "0", "*", "1", "0", "percent", "="]), "20");
});

test("sign toggle works on an entry and on a result", () => {
  assert.equal(press(["5", "sign"]), "-5");
  assert.equal(press(["5", "sign", "sign"]), "5");
  assert.equal(press(["2", "+", "3", "=", "sign"]), "-5");
});

test("backspace cannot produce an empty or lone-minus display", () => {
  const calc = new Calculator();
  for (const key of ["1", "2", "back"]) calc.press(key);
  assert.equal(calc.display, "1");
  calc.press("back");
  assert.equal(calc.display, "0");
  calc.press("back");
  assert.equal(calc.display, "0");
});

test("repeated equals repeats the last operation", () => {
  assert.equal(press(["2", "+", "3", "=", "="]), "8");
});

test("pressing two operators changes the pending one", () => {
  assert.equal(press(["8", "+", "*", "2", "="]), "16");
});

test("expression line shows what is pending", () => {
  const calc = new Calculator();
  for (const key of ["1", "2", "+"]) calc.press(key);
  assert.equal(calc.expression, "12 +");
  calc.press("3");
  calc.press("=");
  assert.equal(calc.expression, "12 + 3 =");
});

test("unknown keys are rejected loudly", () => {
  assert.throws(() => new Calculator().press("?"), CalculatorError);
});

test("primitive decimal helpers round-trip", () => {
  assert.equal(format(add(parse("0.1"), parse("0.2"))), "0.3");
  assert.equal(format(subtract(parse("1"), parse("0.9"))), "0.1");
  assert.equal(format(multiply(parse("1.5"), parse("2"))), "3");
  assert.equal(format(divide(parse("10"), parse("4"))), "2.5");
  assert.equal(format(parse("007.500")), "7.5");
  assert.equal(format(parse("-0")), "0");
});

test("divide by zero throws rather than returning Infinity", () => {
  assert.throws(() => divide(parse("1"), parse("0")), /Cannot divide by zero/);
});
