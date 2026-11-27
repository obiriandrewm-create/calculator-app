/**
 * DOM layer: binds the pure engine in calc.js to the keypad.
 *
 * The engine knows nothing about the page, so all rendering rules live here:
 * grouping thousands for legibility, marking the active operator, and keeping
 * the live region quiet enough that a screen reader announces a result once
 * rather than on every keystroke.
 *
 * @module ui
 */

import { Calculator, CalculatorError, keymap } from "./calc.js";

const calc = new Calculator();
const displayEl = document.querySelector("[data-display]");
const expressionEl = document.querySelector("[data-expression]");
const padEl = document.querySelector("[data-pad]");

/** Group the integer part with thin spaces; never touch the fractional part. */
function group(text) {
  if (!/^-?\d/.test(text)) return text;
  const negative = text.startsWith("-");
  const body = negative ? text.slice(1) : text;
  const [whole, fraction] = body.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f");
  return `${negative ? "-" : ""}${grouped}${fraction === undefined ? "" : `.${fraction}`}`;
}

function render() {
  const isError = Boolean(calc.errorMessage);
  displayEl.textContent = isError ? calc.display : group(calc.display);
  expressionEl.textContent = calc.expression;
  displayEl.dataset.state = isError ? "error" : "ok";

  // Mark the pending operator so the keypad shows where you are in the sum.
  for (const button of padEl.querySelectorAll("[data-key]")) {
    const key = button.dataset.key;
    const isOperator = ["+", "-", "*", "/"].includes(key);
    button.setAttribute("aria-pressed", String(isOperator && calc.operator === key));
  }
}

function press(key) {
  try {
    calc.press(key);
  } catch (error) {
    if (!(error instanceof CalculatorError)) throw error;
    displayEl.textContent = error.message;
    displayEl.dataset.state = "error";
    return;
  }
  render();
}

padEl.addEventListener("click", (event) => {
  const button = event.target.closest("[data-key]");
  if (button) press(button.dataset.key);
});

document.addEventListener("keydown", (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const key = keymap[event.key];
  if (!key) return;
  // Enter and Backspace would otherwise scroll the page or navigate back.
  event.preventDefault();
  press(key);
});

render();
